from datetime import datetime, timezone
import uuid

from app.extensions import db
from app.common.time import isoformat_utc


def utcnow():
    return datetime.now(timezone.utc)


NOTEBOOK_IMAGE_PREFIX = "notebook-image-"


class MediaKind:
    IMAGE = "image"
    LIVE_PHOTO_IMAGE = "live_photo_image"
    LIVE_PHOTO_VIDEO = "live_photo_video"


class Media(db.Model):
    __tablename__ = "media"
    __table_args__ = (
        db.CheckConstraint(
            "kind IN ('image', 'live_photo_image', 'live_photo_video')",
            name="ck_media_kind",
        ),
        db.CheckConstraint(
            "bound_type IS NULL OR bound_type IN ('post', 'avatar')",
            name="ck_media_bound_type",
        ),
        db.CheckConstraint("status IN ('active', 'hidden')", name="ck_media_status"),
        db.CheckConstraint(
            "display_size IN ('small', 'medium', 'large', 'full')",
            name="ck_media_display_size",
        ),
        db.CheckConstraint(
            "alignment IN ('left', 'center', 'right')",
            name="ck_media_alignment",
        ),
        db.Index("ix_media_bound_active", "bound_type", "bound_id", "status", "deleted_at"),
    )

    id = db.Column(db.Integer, primary_key=True)
    public_id = db.Column(db.String(36), nullable=False, unique=True, default=lambda: str(uuid.uuid4()), index=True)
    owner_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    kind = db.Column(db.String(40), nullable=False, default=MediaKind.IMAGE)
    mime_type = db.Column(db.String(100), nullable=False)
    byte_size = db.Column(db.Integer, nullable=False)
    content_sha256 = db.Column(db.String(64), nullable=True, index=True)
    original_filename = db.Column(db.String(255), nullable=True)
    alt_text = db.Column(db.String(300), nullable=True)
    caption = db.Column(db.String(500), nullable=True)
    display_size = db.Column(db.String(20), nullable=False, default="medium", server_default="medium")
    alignment = db.Column(db.String(20), nullable=False, default="center", server_default="center")
    is_illustration = db.Column(db.Boolean, nullable=False, default=False, server_default=db.false())
    width = db.Column(db.Integer, nullable=True)
    height = db.Column(db.Integer, nullable=True)
    storage_key = db.Column(db.String(500), nullable=False, unique=True)
    display_key = db.Column(db.String(500), nullable=True, unique=True)
    # 长边 1280 的中间图；原图本来就不大、或旧图还没回填时为空，前端改用展示图（D-185）。
    medium_key = db.Column(db.String(500), nullable=True)
    thumbnail_key = db.Column(db.String(500), nullable=True)
    live_photo_pair_id = db.Column(db.String(36), nullable=True, index=True)
    bound_type = db.Column(db.String(30), nullable=True)
    bound_id = db.Column(db.Integer, nullable=True)
    # 正文里真的显示出来才为真；由 app/posts/body.py 在每次写入时重算，别手动改。
    shown_in_body = db.Column(db.Boolean, nullable=False, default=False, server_default=db.false())
    # 随记里照片的先后，作者排过才有值；没排过的按上传先后接在后面。
    gallery_position = db.Column(db.Integer, nullable=True)
    status = db.Column(db.String(20), nullable=False, default="active", server_default="active")
    deleted_at = db.Column(db.DateTime(timezone=True), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    owner = db.relationship("User", foreign_keys=[owner_id])

    def public_image_dict(self):
        data = self.to_dict()
        public = {
            key: data[key] for key in (
                "id", "public_id", "kind", "width", "height", "alt_text", "caption", "alignment",
                "display_size", "is_illustration", "read_path", "display_path", "medium_path", "thumbnail_path", "created_at",
            )
        }
        public["is_notebook_diagram"] = bool(
            self.original_filename and self.original_filename.startswith(NOTEBOOK_IMAGE_PREFIX)
        )
        return public

    def to_dict(self, *, include_manage_paths=False):
        data = {
            "id": self.id,
            "public_id": self.public_id,
            "kind": self.kind,
            "mime_type": self.mime_type,
            "byte_size": self.byte_size,
            "alt_text": self.alt_text,
            "caption": self.caption,
            "display_size": self.display_size,
            "alignment": self.alignment,
            "is_illustration": self.is_illustration,
            "width": self.width,
            "height": self.height,
            "display_key_ready": bool(self.display_key),
            "live_photo_pair_id": self.live_photo_pair_id,
            "bound_type": self.bound_type,
            "bound_id": self.bound_id,
            "status": self.status,
            "deleted_at": isoformat_utc(self.deleted_at),
            "created_at": isoformat_utc(self.created_at),
        }
        data["read_path"] = f"/api/v1/uploads/images/{self.public_id}"
        data["display_path"] = data["read_path"]
        data["medium_path"] = f"/api/v1/uploads/images/{self.public_id}/medium" if self.medium_key else None
        data["thumbnail_path"] = (
            None
            if self.kind == MediaKind.LIVE_PHOTO_VIDEO
            else f"/api/v1/uploads/images/{self.public_id}/thumbnail"
        )
        data["live_photo_manifest_path"] = (
            f"/api/v1/uploads/live-photos/{self.live_photo_pair_id}"
            if self.live_photo_pair_id
            else None
        )
        if include_manage_paths:
            data["content_sha256"] = self.content_sha256
            data["original_filename"] = self.original_filename
            data["manage_path"] = f"/api/v1/uploads/manage/images/{self.public_id}"
            data["manage_display_path"] = (
                None
                if self.kind == MediaKind.LIVE_PHOTO_VIDEO
                else f"/api/v1/uploads/manage/images/{self.public_id}/display"
            )
            data["manage_thumbnail_path"] = (
                None
                if self.kind == MediaKind.LIVE_PHOTO_VIDEO
                else f"/api/v1/uploads/manage/images/{self.public_id}/thumbnail"
            )
            data["original_download_path"] = f"/api/v1/uploads/manage/images/{self.public_id}/original"
        return data


def gallery_order():
    """一篇里照片的先后：作者排过的按排好的位置在前，其余按上传先后。"""
    return (
        Media.gallery_position.is_(None), Media.gallery_position.asc(),
        Media.created_at.asc(), Media.id.asc(),
    )
