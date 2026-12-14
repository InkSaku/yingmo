from datetime import datetime, timezone
import uuid

from app.common.time import isoformat_utc
from app.extensions import db


def utcnow():
    return datetime.now(timezone.utc)


class Attachment(db.Model):
    """文章正文里的文件（D-179、D-181）。

    作者上传后先不归属任何一篇；正文写进 [[ym-file:ID]] 并保存，就归到那一篇。
    读者能取到的只有公开文章正文里真的显示出来的附件（shown_in_body），与照片同一条规则（D-032）。
    PDF 上传时额外生成首页 WebP 缩略图并提取页数、文档标题与首页摘录；其余常见文本与压缩包提取轻量摘要。
    """

    __tablename__ = "attachments"

    id = db.Column(db.Integer, primary_key=True)
    public_id = db.Column(db.String(36), nullable=False, unique=True, default=lambda: str(uuid.uuid4()), index=True)
    owner_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    post_id = db.Column(db.Integer, db.ForeignKey("posts.id", ondelete="SET NULL"), nullable=True, index=True)
    filename = db.Column(db.String(255), nullable=False)
    mime_type = db.Column(db.String(120), nullable=False)
    byte_size = db.Column(db.Integer, nullable=False)
    content_sha256 = db.Column(db.String(64), nullable=False, index=True)
    storage_key = db.Column(db.String(500), nullable=False, unique=True)
    preview_title = db.Column(db.String(300), nullable=True)
    preview_excerpt = db.Column(db.String(600), nullable=True)
    preview_is_code = db.Column(db.Boolean, nullable=False, default=False, server_default=db.false())
    preview_meta = db.Column(db.String(120), nullable=True)
    page_count = db.Column(db.Integer, nullable=True)
    thumbnail_key = db.Column(db.String(500), nullable=True, unique=True)
    thumbnail_width = db.Column(db.Integer, nullable=True)
    thumbnail_height = db.Column(db.Integer, nullable=True)
    # 正文里真的显示出来才为真；由 app/posts/body.py 在每次写入时重算，别手动改。
    shown_in_body = db.Column(db.Boolean, nullable=False, default=False, server_default=db.false())
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    @property
    def is_pdf(self):
        return self.mime_type == "application/pdf"

    def to_dict(self, *, management=False):
        thumbnail = (
            {
                "path": f"/api/v1/uploads/files/{self.public_id}/thumbnail",
                "width": self.thumbnail_width,
                "height": self.thumbnail_height,
            }
            if self.thumbnail_key and self.thumbnail_width and self.thumbnail_height
            else None
        )
        data = {
            "id": self.id,
            "public_id": self.public_id,
            "filename": self.filename,
            "mime_type": self.mime_type,
            "byte_size": self.byte_size,
            "opens_inline": self.is_pdf,
            "path": f"/api/v1/uploads/files/{self.public_id}",
            "preview_title": self.preview_title,
            "preview_excerpt": self.preview_excerpt,
            "preview_is_code": bool(self.preview_is_code),
            "preview_meta": self.preview_meta,
            "page_count": self.page_count,
            "thumbnail": thumbnail,
        }
        if management:
            data.update(
                post_id=self.post_id,
                shown_in_body=self.shown_in_body,
                created_at=isoformat_utc(self.created_at),
                manage_thumbnail_path=(
                    f"/api/v1/uploads/manage/files/{self.public_id}/thumbnail"
                    if thumbnail else None
                ),
            )
        return data
