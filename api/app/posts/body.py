"""正文派生出的公开信息：读者看得见哪些图，摘要读起来是什么。"""

import re

from sqlalchemy import event, inspect, select
from sqlalchemy.orm import Session

from app.common.markdown import (
    MEDIA_PLACEHOLDER_RE,
    file_ids_in_html,
    media_ids_in_html,
    media_ids_in_markdown,
    plain_text_from_html,
    render_safe_markdown_document,
)
from app.models import Attachment, Media, Post


def shown_media_ids(body, content_format):
    if not body:
        return set()
    if content_format == "markdown":
        return media_ids_in_html(render_safe_markdown_document(body)["html"])
    return media_ids_in_markdown(body)


def shown_file_ids(body, content_format):
    """正文里读者看得到的附件。只有 Markdown 文章渲染附件，代码里的占位符不算（D-179）。"""
    if not body or content_format != "markdown":
        return set()
    return file_ids_in_html(render_safe_markdown_document(body)["html"])


SHORT_ESSAY_MAX_RAW = 80
SHORT_ESSAY_MAX_PLAIN = 45
OPENING_HTML_LIMIT = 4096


def article_opening_html(rendered_html, *, has_cover=False):
    """Give the reader the first paragraph and an optional preceding title.

    The reader applies the same promotion rule to this sanitized fragment and
    the full article. None leaves the layout to the full article.
    """
    html = rendered_html.lstrip()
    prefix = html[:OPENING_HTML_LIMIT]
    heading = ""
    if prefix.startswith(("<h1>", "<h1 ")):
        title, closed, prefix = prefix.partition("</h1>")
        if not closed:
            return None
        heading = title + closed
        prefix = prefix.lstrip()
        if len(prefix) < len("<p>") and len(html) > OPENING_HTML_LIMIT:
            return None
    # The full reader can remove an inline copy of the cover before promoting a lead.
    if has_cover and prefix.startswith("<img"):
        return None
    if not prefix.startswith("<p>"):
        return ""
    paragraph, closed, _ = prefix.partition("</p>")
    if not closed or (has_cover and "<img" in paragraph):
        return None
    return heading + paragraph + closed


def plain_body_text(post, limit=None, *, rendered_html=None):
    """取正文里读者看得到的文字（不含代码、公式块、标题、表格、图片占位），不回退摘要。"""
    if not post.body:
        return ""
    if post.content_format == "markdown":
        if rendered_html is None:
            rendered_html = render_safe_markdown_document(post.body)["html"]
        text = plain_text_from_html(rendered_html)
    else:
        lines = (" ".join(line.split()) for line in MEDIA_PLACEHOLDER_RE.sub("", post.body).splitlines())
        text = "\n".join(line for line in lines if line)
    return text if limit is None else text[:limit]


# 句子或分句到这里已经收住，后面接下一段不必再补标点。收尾的引号、括号不算。
_CLAUSE_ENDS = "。！？!?…；;：:，,、"
_CLOSERS = "”’」』）)】》\"'"
_CJK_RE = re.compile(r"[\u3400-\u9fff\uf900-\ufaff]")


def _close_line(line):
    if line.rstrip(_CLOSERS)[-1:] in tuple(_CLAUSE_ENDS):
        return line
    return line + ("。" if _CJK_RE.search(line) else ".")


def _joined_excerpt(text):
    """自成一段的小标题、引语和列表项读到摘要里会和下一段粘成一串；在段与段的接缝补上句号。

    只补接缝，不补最后一段，所以单段短文与作者原话不变。
    """
    lines = text.split("\n")
    return "\n".join([_close_line(line) for line in lines[:-1]] + lines[-1:])


def plain_excerpt(post, limit, *, rendered_html=None):
    """作者写了摘要就用摘要，否则取正文里读者看得到的文字（不含代码、公式块、标题、表格、页内目录、图片占位）。

    文章的自动摘要在段落接缝补句号；随记按原文，不加标点。
    """
    if post.summary and post.summary.strip():
        return post.summary.strip()[:limit]
    if post.post_type != "article":
        return plain_body_text(post, limit, rendered_html=rendered_html)
    return _joined_excerpt(plain_body_text(post, rendered_html=rendered_html))[:limit]


def is_short_essay(post, cover=None, *, rendered_html=None):
    """一句话换气短文：无封面、无正文插图、单段短文本（D-072）。"""
    if cover is not None or post.cover_media_id is not None:
        return False
    raw = (post.body or "").strip()
    if not raw or len(raw) > SHORT_ESSAY_MAX_RAW or "\n" in raw:
        return False
    if MEDIA_PLACEHOLDER_RE.search(raw):
        return False
    if raw.startswith(("#", ">", "```", "~~~", "$$", "- ", "* ", "+ ")):
        return False
    plain = plain_body_text(post, rendered_html=rendered_html)
    if not plain or "\n" in plain or len(plain) > SHORT_ESSAY_MAX_PLAIN:
        return False
    if post.summary and len(post.summary.strip()) > SHORT_ESSAY_MAX_PLAIN:
        return False
    return True


def _changed(instance, *names):
    state = inspect(instance)
    return any(state.attrs[name].history.has_changes() for name in names)


@event.listens_for(Session, "before_flush")
def sync_shown_in_body(session, _flush_context, _instances):
    """照片绑在文章上不等于公开：只有正文里真的显示出来，才算读者看得见（D-034）。

    正文或绑定一变就重算，任何写入路径（编辑、自动保存、恢复修订、绑定、解绑、演示数据）都不会漏。
    """
    posts = {}
    candidates = []
    files = []
    for instance in (*session.new, *session.dirty):
        if isinstance(instance, Post) and instance.id is not None and _changed(instance, "body", "content_format"):
            posts[instance.id] = instance
        elif isinstance(instance, Media) and _changed(instance, "bound_type", "bound_id"):
            candidates.append(instance)
        elif isinstance(instance, Attachment) and _changed(instance, "post_id"):
            files.append(instance)
    if posts:
        candidates += session.scalars(
            select(Media).where(Media.bound_type == "post", Media.bound_id.in_(list(posts)))
        ).all()
        files += session.scalars(
            select(Attachment).where(Attachment.post_id.in_(list(posts)))
        ).all()

    files_by_post = {}
    for attachment in files:
        if attachment.post_id is None or attachment.id is None:
            attachment.shown_in_body = False
            continue
        if attachment.post_id not in files_by_post:
            post = posts.get(attachment.post_id) or session.get(Post, attachment.post_id)
            files_by_post[attachment.post_id] = shown_file_ids(post.body, post.content_format) if post else set()
        attachment.shown_in_body = attachment.id in files_by_post[attachment.post_id]

    shown_by_post = {}
    for media in candidates:
        if media.bound_type != "post" or media.bound_id is None or media.id is None:
            media.shown_in_body = False
            continue
        if media.bound_id not in shown_by_post:
            post = posts.get(media.bound_id) or session.get(Post, media.bound_id)
            shown_by_post[media.bound_id] = shown_media_ids(post.body, post.content_format) if post else set()
        media.shown_in_body = media.id in shown_by_post[media.bound_id]

