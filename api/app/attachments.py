"""文章正文里的附件（D-179）：归属哪一篇、谁能取。

作者上传的文件先不归属任何一篇。正文写进 [[ym-file:ID]] 并保存时，它归到这一篇；
之后只要正文里真的显示它（不在代码里），读这篇的人就能打开或下载，与照片同一条规则（D-032）。
"""

from sqlalchemy import select

from app.access import can_read_post
from app.common.auth import is_author
from app.common.markdown import file_ids_in_markdown
from app.extensions import db
from app.models import Attachment, Post, PostType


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
    post = db.session.get(Post, attachment.post_id)
    if post is None or post.author_id != attachment.owner_id or post.post_type != PostType.ARTICLE.value:
        return False
    return can_read_post(actor.id if actor else None, post)
