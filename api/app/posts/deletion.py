"""短时撤销只针对作者刚才那一次删除，不开放已删除稿件的查询。"""
from flask import current_app
from itsdangerous import BadData, URLSafeTimedSerializer

from app.access import can_read_post
from app.extensions import db
from app.models import ArticlePin, PostContinuation, PostStatus, PostVisibility
from app.posts.continuations import can_continue, chain_post_ids, discard_draft_link
from app.posts.pins import ARTICLE_PIN_LIMIT
from app.posts.service import DomainError, lock_posts


def _signer():
    return URLSafeTimedSerializer(current_app.secret_key, salt="studio-undo-deletion")


def _pins():
    return list(db.session.scalars(
        db.select(ArticlePin.post_id).order_by(ArticlePin.position).with_for_update()
    ))


def delete_with_receipt(post, now):
    pins = _pins()
    source_id = None
    if post.status == PostStatus.DRAFT.value:
        source_id = db.session.scalar(
            db.select(PostContinuation.source_post_id).where(PostContinuation.post_id == post.id)
        )
        discard_draft_link(post.id)
    post.deleted_at = now
    db.session.flush()
    return _signer().dumps({
        "id": post.id, "author": post.author_id, "version": post.edit_version,
        "source": source_id, "pin": pins.index(post.id) if post.id in pins else None,
    })


def undo_deletion(post_id, actor_id, token):
    try:
        # 界面展示 8 秒，给请求往返和排队留少量余量。
        receipt = _signer().loads(token, max_age=12)
    except BadData:
        raise DomainError("UNDO_EXPIRED", "撤销凭据无效或已过期。", 409) from None
    if receipt["id"] != post_id or receipt["author"] != actor_id:
        raise DomainError("RESOURCE_NOT_FOUND", "找不到这篇稿件。", 404)
    source_id = receipt["source"]
    ids = chain_post_ids(post_id)
    if source_id:
        ids.update(chain_post_ids(source_id))
    posts = lock_posts(ids)
    post = posts.get(post_id)
    if not post or post.author_id != actor_id or not post.deleted_at or post.edit_version != receipt["version"]:
        raise DomainError("UNDO_CONFLICT", "稿件已恢复或发生变化，请刷新列表。", 409)

    warnings = []
    post.deleted_at = None
    if source_id:
        source = posts.get(source_id)
        if source and can_continue(source, actor_id) and source.author_id == actor_id:
            db.session.add(PostContinuation(post_id=post.id, source_post_id=source_id, author_id=actor_id))
        else:
            warnings.append("前篇已不可用，草稿已单独恢复。")
    # 删除期间若系列改为私密，不因恢复旧文重新公开。
    if post.was_published and post.visibility == PostVisibility.PUBLIC.value and any(
        other.was_published and not other.deleted_at and other.visibility == PostVisibility.PRIVATE.value
        for other in posts.values()
    ):
        post.visibility = PostVisibility.PRIVATE.value
        warnings.append("系列已改为仅自己，本篇也已设为仅自己。")
    db.session.flush()
    if receipt["pin"] is not None and can_read_post(None, post):
        pins = _pins()
        if len(pins) >= ARTICLE_PIN_LIMIT:
            warnings.append("置顶已满，稿件已恢复但未置顶。")
        else:
            pins.insert(receipt["pin"], post_id)
            db.session.execute(db.delete(ArticlePin))
            db.session.add_all(ArticlePin(position=i, post_id=pid) for i, pid in enumerate(pins, 1))
    return post, warnings
