from flask import Blueprint
from sqlalchemy import func

from app.access import semantic_time_expression
from app.common.responses import success_response
from app.common.time import isoformat_utc
from app.extensions import db
from app.media_memory import public_album_images
from app.models import Media, Post, PostType
from app.posts.browsing import public_post_entries

bp = Blueprint("home_contents", __name__)


def _entry_summary(post_type):
    time_expr = semantic_time_expression()
    stmt = public_post_entries().where(Post.post_type == post_type)
    count, latest = db.session.execute(
        stmt.with_only_columns(func.count(Post.id), func.max(time_expr))
    ).one()
    return {"count": count, "latest_at": isoformat_utc(latest)}


@bp.get("/contents")
def contents():
    # 访客首页的目次只看数量和日期：不返回标题、摘要、链接、图片或地点（D-109）。
    first_at = db.session.scalar(
        public_post_entries().with_only_columns(func.min(semantic_time_expression()))
    )
    photos = db.session.scalar(public_album_images().with_only_columns(func.count(Media.id)))
    return success_response({
        "articles": _entry_summary(PostType.ARTICLE.value),
        "notes": _entry_summary(PostType.NOTE.value),
        "photos": {"count": photos},
        "archive": {"first_at": isoformat_utc(first_at)},
    })
