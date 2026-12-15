from sqlalchemy import and_, case, func, or_

from app.extensions import db
from app.models import (
    Post,
    PostModerationStatus,
    PostStatus,
    PostVisibility,
)


def readable_post_predicate(user_id, *, include_archived=True):
    public = and_(
        Post.visibility == PostVisibility.PUBLIC.value,
        Post.status == PostStatus.PUBLISHED.value,
        Post.published_at.is_not(None),
        Post.moderation_status == PostModerationStatus.ACTIVE.value,
    )
    if user_id is None:
        return and_(Post.deleted_at.is_(None), public)
    own = Post.author_id == user_id
    if not include_archived:
        own = and_(own, Post.status != PostStatus.ARCHIVED.value)
    return and_(Post.deleted_at.is_(None), or_(own, public))


def can_read_post(user_id, post, *, include_archived=True):
    if post is None or post.deleted_at is not None:
        return False
    if user_id is not None and post.author_id == user_id:
        return include_archived or post.status != PostStatus.ARCHIVED.value
    return (
        post.visibility == PostVisibility.PUBLIC.value
        and post.status == PostStatus.PUBLISHED.value
        and post.published_at is not None
        and post.moderation_status == PostModerationStatus.ACTIVE.value
    )


def post_access(post_id):
    """取出判断可见性要用的几列，可以直接交给 can_read_post。

    每张图、每个附件都要核对一次权限，正文可能上百 KB，不跟着读出来（D-188）。
    """
    return db.session.execute(
        db.select(
            Post.author_id, Post.post_type, Post.status, Post.visibility,
            Post.published_at, Post.moderation_status, Post.deleted_at,
        ).where(Post.id == post_id)
    ).one_or_none()


def can_manage_post_as_author(user_id, post):
    return bool(post and post.author_id == user_id)


def semantic_time_expression():
    """SQL expression used by every public timeline and archive."""
    return case(
        (Post.post_type == "note", func.coalesce(Post.occurred_at, Post.published_at)),
        else_=Post.published_at,
    )


def author_managed_post_predicate(user_id):
    """Scope for author management screens."""
    return and_(Post.author_id == user_id, Post.deleted_at.is_(None))
