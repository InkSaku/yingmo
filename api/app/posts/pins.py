from sqlalchemy import case, event, inspect

from app.access import can_read_post, readable_post_predicate
from app.extensions import db
from app.models import ArticlePin, Media, Post, PostType
from app.posts.service import DomainError


ARTICLE_PIN_LIMIT = 3


def featured_article_rows(statement):
    """Select from the same readable articles as the current list or category."""
    return db.session.execute(
        statement.outerjoin(ArticlePin, ArticlePin.post_id == Post.id)
        .add_columns(ArticlePin.position)
        .order_by(
            case((ArticlePin.position.is_(None), 1), else_=0),
            ArticlePin.position,
            Post.published_at.desc(),
            Post.id.desc(),
        )
        .limit(ARTICLE_PIN_LIMIT)
    ).all()


def article_pins(author_id):
    # 名单独立于右侧的搜索结果和分页。只带回题图小样需要的字段。
    rows = db.session.execute(
        db.select(Post.id, Post.title, Media)
        .join(ArticlePin, ArticlePin.post_id == Post.id)
        .outerjoin(Media, Media.id == Post.cover_media_id)
        .where(
            Post.author_id == author_id,
            Post.post_type == PostType.ARTICLE.value,
            readable_post_predicate(None),
        )
        .order_by(ArticlePin.position)
    )
    pins = []
    for post_id, title, cover in rows:
        item = {"id": post_id, "title": title}
        if cover and cover.owner_id == author_id and cover.status == "active" and cover.deleted_at is None:
            data = cover.to_dict(include_manage_paths=True)
            item["cover_media"] = {key: data[key] for key in ("width", "height", "manage_thumbnail_path")}
        pins.append(item)
    return pins


def pin_article(post_id):
    pins = db.session.execute(
        db.select(ArticlePin.position, ArticlePin.post_id)
        .order_by(ArticlePin.position)
        .with_for_update()
    ).all()
    if any(pin.post_id == post_id for pin in pins):
        return
    if len(pins) >= ARTICLE_PIN_LIMIT:
        raise DomainError("ARTICLE_PIN_LIMIT", "已经置顶三篇，请先取消一篇。", 409)

    # 取消置顶可能留下空位。按原顺序收紧，再把新文章接在最后。
    for position, pin in enumerate(pins, start=1):
        if pin.position != position:
            db.session.execute(
                db.update(ArticlePin).where(ArticlePin.position == pin.position).values(position=position)
            )
    db.session.add(ArticlePin(position=len(pins) + 1, post_id=post_id))


def unpin_article(post_id):
    db.session.execute(db.delete(ArticlePin).where(ArticlePin.post_id == post_id))


@event.listens_for(Post, "after_update")
def remove_unreadable_article_pin(_mapper, connection, post):
    # 与文章更新同事务执行，覆盖整串可见范围变更、归档和修订恢复。
    if post.post_type != PostType.ARTICLE.value or not post.was_published or can_read_post(None, post):
        return
    attrs = inspect(post).attrs
    if any(attrs[name].history.has_changes() for name in ("visibility", "status", "deleted_at", "moderation_status")):
        table = ArticlePin.__table__
        connection.execute(table.delete().where(table.c.post_id == post.id))
