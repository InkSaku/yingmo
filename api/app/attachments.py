"""文章正文里的附件（D-179、D-181）：归属哪一篇、谁能取，以及上传时的预览提取。

作者上传的文件先不归属任何一篇。正文写进 [[ym-file:ID]] 并保存时，它归到这一篇；
之后只要正文里真的显示它（不在代码里），读这篇的人就能打开或下载，与照片同一条规则（D-032）。
PDF 上传时由 pypdfium2 渲染第 1 页 WebP 缩略图并提取页数、文档标题与首页摘录；
ZIP、CSV 与常见纯文本文件只读目录或前几行做轻量摘要，解析失败时安静留空，不影响上传。
"""

import csv
from io import BytesIO, StringIO
from pathlib import Path, PurePosixPath
import re
from zipfile import BadZipFile, ZipFile

from PIL import Image
from sqlalchemy import select

from app.access import can_read_post, post_access
from app.common.auth import is_author
from app.common.markdown import file_ids_in_markdown
from app.extensions import db
from app.models import Attachment, Post, PostType
from app.storage import get_storage


PDF_THUMB_MAX_EDGE = 640
PDF_THUMB_MIN_EDGE = 64
TITLE_LIMIT = 300
EXCERPT_LIMIT = 320
TEXT_READ_LIMIT = 128 * 1024
TEXT_EXTENSIONS = frozenset({
    ".txt", ".md", ".markdown", ".json", ".yaml", ".yml", ".toml", ".ini", ".cfg",
    ".py", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".css", ".scss", ".html",
    ".xml", ".sql", ".sh", ".bash", ".zsh", ".c", ".h", ".cpp", ".hpp", ".rs",
    ".go", ".java", ".tex", ".bib", ".log", ".env", ".r",
})
TABULAR_EXTENSIONS = frozenset({".csv", ".tsv"})
ZIP_MIMES = frozenset({"application/zip", "application/x-zip-compressed"})
GENERIC_PDF_TITLE_RE = re.compile(
    r"^(?:untitled|document|presentation|slide\s*1|powerpoint presentation|"
    r"microsoft\s+(?:word|powerpoint|excel)\s*-\s*.*|pdf\s+document)$",
    re.I,
)
ARXIV_STAMP_RE = re.compile(r"\barXiv:\d{4}\.\d{4,5}(?:v\d+)?\s*(?:\[[^\]]+\])?(?:\s+\d{1,2}\s+[A-Za-z]{3}\s+\d{4})?", re.I)


def _clean_text(value, limit):
    text = " ".join((value or "").split())
    if not text:
        return None
    if len(text) > limit:
        text = text[: limit - 1].rstrip() + "…"
    return text


def _clean_pdf_title(raw_title, filename):
    cleaned = _clean_text(raw_title, TITLE_LIMIT)
    if not cleaned:
        return None
    if GENERIC_PDF_TITLE_RE.fullmatch(cleaned):
        return None
    # 有些导出工具把源文件路径（如 C:\Users\...\foo.docx）塞进 PDF Title，跳过这种噪声。
    if re.search(r"^[a-zA-Z]:\\|/", cleaned) and len(cleaned) < 200 and " " not in cleaned:
        return None
    if cleaned.lower() == (filename or "").lower():
        return None
    return cleaned


def _extract_pdf_excerpt(raw_text, title):
    if not raw_text:
        return None
    cleaned = ARXIV_STAMP_RE.sub(" ", raw_text)
    cleaned = re.sub(r"-\s*\r?\n\s*", "", cleaned)
    lines = [" ".join(line.split()) for line in cleaned.splitlines()]
    lines = [line for line in lines if len(line) >= 2]
    if not lines:
        return None
    # 如果第一行就是标题或紧跟着 Abstract 标签，跳过标题重复，让摘录直接落到正文内容。
    joined = " ".join(lines)
    if title:
        low_title = title.lower()
        low_joined = joined.lower()
        if low_joined.startswith(low_title):
            joined = joined[len(title):].lstrip(" .,:;—–-")
    abstract_match = re.search(r"\bAbstract\b[:.\s—–-]+", joined)
    if abstract_match and abstract_match.start() < 260:
        joined = joined[abstract_match.end():].strip()
    return _clean_text(joined, EXCERPT_LIMIT)


def _extract_pdf_preview(raw, filename):
    try:
        import pypdfium2 as pdfium
    except ImportError:
        return {}
    doc = None
    page = None
    textpage = None
    bitmap = None
    try:
        doc = pdfium.PdfDocument(raw)
        page_count = len(doc)
        if page_count <= 0:
            return {}
        title = _clean_pdf_title(doc.get_metadata_value("Title"), filename)
        page = doc[0]
        width_pt, height_pt = page.get_size()
        thumbnail = None
        if width_pt > 0 and height_pt > 0:
            longest = max(width_pt, height_pt)
            scale = min(3.0, max(0.2, PDF_THUMB_MAX_EDGE / longest))
            bitmap = page.render(scale=scale)
            image = bitmap.to_pil()
            if image.mode in {"RGBA", "LA", "P", "PA"}:
                rgba = image.convert("RGBA")
                paper = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
                paper.alpha_composite(rgba)
                image = paper.convert("RGB")
            elif image.mode != "RGB":
                image = image.convert("RGB")
            if min(image.size) >= PDF_THUMB_MIN_EDGE:
                if max(image.size) > PDF_THUMB_MAX_EDGE:
                    image.thumbnail((PDF_THUMB_MAX_EDGE, PDF_THUMB_MAX_EDGE), Image.Resampling.LANCZOS)
                output = BytesIO()
                image.save(output, "WEBP", quality=80, method=4)
                thumbnail = (output.getvalue(), image.width, image.height)
        excerpt = None
        try:
            textpage = page.get_textpage()
            excerpt = _extract_pdf_excerpt(textpage.get_text_bounded(), title)
        except Exception:
            excerpt = None
        return {
            "preview_title": title,
            "preview_excerpt": excerpt,
            "preview_is_code": False,
            "preview_meta": None,
            "page_count": page_count,
            "thumbnail": thumbnail,
        }
    except Exception:
        return {}
    finally:
        for handle in (bitmap, textpage, page, doc):
            if handle is not None:
                try:
                    handle.close()
                except Exception:
                    pass


def _extract_zip_preview(raw):
    try:
        with ZipFile(BytesIO(raw), "r") as archive:
            entries = []
            for info in archive.infolist():
                if info.is_dir():
                    continue
                parts = PurePosixPath(info.filename).parts
                if not parts or parts[0] == "__MACOSX" or parts[-1] == ".DS_Store":
                    continue
                entries.append("/".join(parts))
    except (BadZipFile, OSError, ValueError):
        return {}
    count = len(entries)
    if count == 0:
        return {"preview_meta": "空压缩包"}
    shown = entries[:3]
    names = "、".join(shown)
    excerpt = f"包含 {names} 等 {count} 个文件" if count > len(shown) else f"包含 {names}"
    return {
        "preview_meta": f"{count} 个文件",
        "preview_excerpt": _clean_text(excerpt, EXCERPT_LIMIT),
        "preview_is_code": False,
    }


def _decode_text_sample(raw):
    sample = raw[:TEXT_READ_LIMIT]
    if b"\x00" in sample[:8192]:
        return None, False
    truncated = len(raw) > TEXT_READ_LIMIT
    for encoding in ("utf-8-sig", "utf-8", "gb18030"):
        try:
            return sample.decode(encoding), truncated
        except UnicodeDecodeError:
            continue
    return None, False


def _extract_tabular_preview(raw, suffix):
    text, truncated = _decode_text_sample(raw)
    if not text:
        return {}
    delimiter = "\t" if suffix == ".tsv" else ","
    raw_lines = [line for line in text.splitlines() if line.strip()]
    if not raw_lines:
        return {}
    try:
        rows = list(csv.reader(StringIO("\n".join(raw_lines)), delimiter=delimiter))
    except csv.Error:
        rows = []
    cols = max((len(row) for row in rows[:20]), default=0)
    row_count = len(raw_lines)
    row_label = f"{row_count}+ 行" if truncated else f"{row_count} 行"
    meta = f"{row_label} × {cols} 列" if cols > 1 else row_label
    preview_lines = [line.strip()[:140] for line in raw_lines[:2]]
    return {
        "preview_meta": meta,
        "preview_excerpt": "\n".join(preview_lines)[:EXCERPT_LIMIT],
        "preview_is_code": True,
    }


def _extract_text_preview(raw):
    text, truncated = _decode_text_sample(raw)
    if not text:
        return {}
    all_lines = text.splitlines()
    line_count = len(all_lines)
    non_empty = [line.rstrip()[:140] for line in all_lines if line.strip()]
    if not non_empty:
        return {}
    meta = f"{line_count}+ 行" if truncated else f"{line_count} 行"
    return {
        "preview_meta": meta,
        "preview_excerpt": "\n".join(non_empty[:2])[:EXCERPT_LIMIT],
        "preview_is_code": True,
    }


def extract_attachment_preview(raw, filename, mime_type):
    """提取附件的轻量预览信息；任何格式异常都安静返回空字典，不阻断上传。"""
    if mime_type == "application/pdf":
        return _extract_pdf_preview(raw, filename)
    suffix = Path(filename or "").suffix.lower()
    if suffix == ".zip" or mime_type in ZIP_MIMES:
        return _extract_zip_preview(raw)
    if suffix in TABULAR_EXTENSIONS:
        return _extract_tabular_preview(raw, suffix)
    if suffix in TEXT_EXTENSIONS or (mime_type or "").startswith("text/"):
        return _extract_text_preview(raw)
    return {}


def apply_attachment_preview(attachment, raw):
    """为附件写入预览字段并保存 PDF 首页缩略图，返回本次新写入的存储键（失败时便于回滚清理）。"""
    info = extract_attachment_preview(raw, attachment.filename, attachment.mime_type)
    attachment.preview_title = info.get("preview_title")
    attachment.preview_excerpt = info.get("preview_excerpt")
    attachment.preview_is_code = bool(info.get("preview_is_code", False))
    attachment.preview_meta = info.get("preview_meta")
    attachment.page_count = info.get("page_count")
    thumbnail = info.get("thumbnail")
    if thumbnail:
        content, width, height = thumbnail
        key = f"file-thumbnails/{attachment.public_id}.webp"
        get_storage().put(key, content, "image/webp")
        attachment.thumbnail_key = key
        attachment.thumbnail_width = width
        attachment.thumbnail_height = height
        return key
    attachment.thumbnail_key = None
    attachment.thumbnail_width = None
    attachment.thumbnail_height = None
    return None


def bind_body_attachments(post, actor):
    """把正文里出现、还没归属的附件归到这一篇。已经归到别篇的不动，在这一篇里也不会显示。"""
    if post.id is None or post.post_type != PostType.ARTICLE.value:
        return
    ids = file_ids_in_markdown(post.body)
    if not ids:
        return
    with db.session.no_autoflush:
        rows = db.session.scalars(select(Attachment).where(
            Attachment.id.in_(ids),
            Attachment.owner_id == actor.id,
            Attachment.post_id.is_(None),
        )).all()
    for row in rows:
        row.post_id = post.id


def public_post_attachments(post):
    """读者在这一篇正文里看得到的附件，按上传先后。"""
    return db.session.scalars(select(Attachment).where(
        Attachment.post_id == post.id,
        Attachment.owner_id == post.author_id,
        Attachment.shown_in_body.is_(True),
    ).order_by(Attachment.created_at, Attachment.id)).all()


def owner_body_attachments(actor, body):
    """写作后台校样用：正文里提到的、作者自己的附件，不论有没有归属。"""
    ids = file_ids_in_markdown(body)
    if not ids or actor is None:
        return []
    return db.session.scalars(select(Attachment).where(
        Attachment.id.in_(ids), Attachment.owner_id == actor.id,
    ).order_by(Attachment.created_at, Attachment.id)).all()


def can_read_attachment(actor, attachment):
    if attachment is None:
        return False
    if is_author(actor) and attachment.owner_id == actor.id:
        return True
    if attachment.post_id is None or not attachment.shown_in_body:
        return False
    post = post_access(attachment.post_id)
    if post is None or post.author_id != attachment.owner_id or post.post_type != PostType.ARTICLE.value:
        return False
    return can_read_post(actor.id if actor else None, post)
