from datetime import datetime, timezone
import uuid

from app.extensions import db


def utcnow():
    return datetime.now(timezone.utc)


class LinkPreview(db.Model):
    """正文里单独成段的外站链接，作者写稿时抓一次的标题、简介和小图（D-180）。

    按网址缓存，几篇文章引用同一个网址共用一行。读者打开文章只读这里，
    不会替读者去连对方网站。整站备份不带这张表：它只是缓存，作者再打开写作后台会重新抓。
    """

    __tablename__ = "link_previews"

    id = db.Column(db.Integer, primary_key=True)
    url = db.Column(db.Text, nullable=False)
    url_sha256 = db.Column(db.String(64), nullable=False, unique=True, index=True)
    ok = db.Column(db.Boolean, nullable=False, default=False, server_default=db.false())
    title = db.Column(db.String(300), nullable=True)
    description = db.Column(db.String(600), nullable=True)
    image_public_id = db.Column(db.String(36), nullable=True, unique=True, index=True)
    image_key = db.Column(db.String(500), nullable=True, unique=True)
    image_width = db.Column(db.Integer, nullable=True)
    image_height = db.Column(db.Integer, nullable=True)
    error = db.Column(db.String(120), nullable=True)
    fetched_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    @staticmethod
    def new_image_id():
        return str(uuid.uuid4())

    def to_dict(self):
        image = None
        if self.image_public_id and self.image_width and self.image_height:
            image = {
                "path": f"/api/v1/uploads/link-previews/{self.image_public_id}",
                "width": self.image_width,
                "height": self.image_height,
            }
        return {
            "kind": "external",
            "url": self.url,
            "title": self.title,
            "description": self.description,
            "image": image,
        }
