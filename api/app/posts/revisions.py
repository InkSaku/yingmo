from datetime import timedelta

from sqlalchemy import and_, or_

from app.common.markdown import media_ids_in_html, remove_media_placeholders, render_safe_markdown_document
from app.common.time import isoformat_utc, to_community_time
from app.common.validation import parse_iso_datetime
from app.extensions import db
from app.models import Category, Media, MediaKind, PostRevision, PostType, PostVisibility, Tag
from app.models.media import gallery_order
from app.posts.body import shown_media_ids
from app.posts.continuations import guard_continuation_patch
from app.posts.service import DomainError, current_article_slug, mark_taxonomy_used, update_article_slug, utcnow


SNAPSHOT_FIELDS = (
    "title", "summary", "body", "content_format", "cover_media_id", "category_id",
    "tag_ids", "visibility", "occurred_at", "location", "mood", "show_location",
    "external_video_url", "slug", "note_media_ids", "image_alt_texts",
)


def _bound_to_post(post_id):
    return and_(Media.bound_type == "post", Media.bound_id == post_id)


def _available_post_media(post_id, author_id):
    return db.select(Media).where(
        Media.owner_id == author_id,
        Media.status == "active",
        Media.deleted_at.is_(None),
        or_(_bound_to_post(post_id), Media.bound_type.is_(None)),
    )


def snapshot_post(post):
    with db.session.no_autoflush:
        slug = current_article_slug(post.id) if post.post_type == PostType.ARTICLE.value else None
        tags = sorted(post.tags, key=lambda tag: tag.id)
        category = post.category
        note_media_ids = (
            db.session.scalars(
                _available_post_media(post.id, post.author_id)
                .where(_bound_to_post(post.id))
                .with_only_columns(Media.id)
                .order_by(*gallery_order())
            ).all()
            if post.post_type == PostType.NOTE.value else None
        )
    snapshot = {
        "post_type": post.post_type,
        "title": post.title,
        "summary": post.summary,
        "body": post.body,
        "content_format": post.content_format,
        "cover_media_id": post.cover_media_id,
        "category_id": post.category_id,
        "category": (
            {"id": category.id, "name": category.name, "slug": category.slug}
            if category else None
        ),
        "tag_ids": [tag.id for tag in tags],
        "tags": [
            {"id": tag.id, "name": tag.name, "slug": tag.slug}
            for tag in tags
        ],
        "visibility": post.visibility,
        "occurred_at": isoformat_utc(post.occurred_at),
        "location": post.location,
        "mood": post.mood,
        "show_location": post.show_location,
        "external_video_url": post.external_video_url,
        "slug": slug,
    }
    if note_media_ids is not None:
        snapshot["note_media_ids"] = note_media_ids
    elif post.was_published:
        snapshot["image_alt_texts"] = {
            str(image.id): image.alt_text for image in db.session.scalars(
                _available_post_media(post.id, post.author_id).where(_bound_to_post(post.id))
            )
        }
    return snapshot


def changed_snapshot_fields(before, after):
    changed = [field for field in SNAPSHOT_FIELDS if field != "image_alt_texts" and before.get(field) != after.get(field)]
    old = before.get("image_alt_texts", {})
    new = after.get("image_alt_texts", {})
    if any(old.get(key) != new.get(key) for key in old.keys() | new.keys()):
        changed.append("image_alt_texts")
    return changed


def create_revision(post, snapshot, changed_fields, *, reason="manual_edit", source_edit_version=None):
    if not changed_fields:
        return None
    revision = PostRevision(
        post_id=post.id,
        author_id=post.author_id,
        source_edit_version=source_edit_version or post.edit_version,
        reason=reason,
        snapshot=snapshot,
        changed_fields=changed_fields,
    )
    db.session.add(revision)
    return revision


DRAFT_HISTORY_LIMIT = 10
DRAFT_FIELDS = ("post_type", "title", "body", "content_format")


def snapshot_before_cut(post, payload):
    """成段删减才留档。短稿按比例判断，长稿删去一千字就保护。"""
    if post.was_published or "body" not in payload or not post.body:
        return
    body = payload["body"]
    if body is not None and not isinstance(body, str):
        return  # 交给正常字段校验
    size = len(post.body)
    removed = size - len(body or "")
    if not (removed >= 1000 or (removed >= 200 and removed * 5 >= size) or (removed >= 50 and removed * 2 >= size)):
        return
    latest = db.session.scalar(
        db.select(PostRevision).where(PostRevision.post_id == post.id)
        .order_by(PostRevision.id.desc()).limit(1)
    )
    if (latest and latest.snapshot.get("draft_body") and latest.reason != "restore"
            and latest.snapshot.get("last_cut_version", latest.source_edit_version) + 1 == post.edit_version
            and to_community_time(utcnow()) - to_community_time(latest.created_at) < timedelta(minutes=2)):
        latest.snapshot = {**latest.snapshot, "last_cut_version": post.edit_version}
        return
    before = {key: getattr(post, key) for key in DRAFT_FIELDS}
    save_draft_body(post, before, post.edit_version, "manual_edit")


def save_draft_body(post, before, version, reason):
    # 复用修订表；草稿快照只恢复正文，不能让旧的可见范围、地点和网址覆盖发布设置。
    snapshot = {key: before[key] for key in DRAFT_FIELDS}
    create_revision(post, {**snapshot, "draft_body": True}, ["body"],
                    reason=reason, source_edit_version=version)
    db.session.flush()
    old_ids = list(db.session.scalars(
        db.select(PostRevision.id).where(PostRevision.post_id == post.id,
                                         PostRevision.snapshot["draft_body"].as_boolean().is_(True))
        .order_by(PostRevision.id.desc()).offset(DRAFT_HISTORY_LIMIT)
    ))
    if old_ids:
        db.session.execute(db.delete(PostRevision).where(PostRevision.id.in_(old_ids)))


def _snapshot_media_ids(snapshot, *, rendered_html=None):
    if snapshot.get("post_type") == PostType.NOTE.value and "note_media_ids" in snapshot:
        return set(snapshot["note_media_ids"])
    ids = (
        media_ids_in_html(rendered_html) if rendered_html is not None
        else shown_media_ids(snapshot.get("body"), snapshot.get("content_format") or "markdown")
    )
    if snapshot.get("cover_media_id") is not None:
        ids.add(snapshot["cover_media_id"])
    return ids


def revision_detail(revision):
    data = revision.summary_dict()
    snapshot = dict(revision.snapshot or {})
    snapshot.pop("collection_id", None)
    snapshot.pop("last_cut_version", None)
    rendered_html = (
        None if snapshot.get("content_format") == "plain"
        else render_safe_markdown_document(snapshot.get("body"))["html"]
    )
    snapshot["rendered_html"] = rendered_html
    original_ids = _snapshot_media_ids(snapshot, rendered_html=rendered_html)
    stmt = _available_post_media(revision.post_id, revision.author_id)
    is_note = snapshot.get("post_type") == PostType.NOTE.value
    has_gallery = is_note and "note_media_ids" in snapshot
    if not has_gallery:
        stmt = stmt.where(_bound_to_post(revision.post_id))
    if has_gallery or not is_note or snapshot.get("draft_body"):
        stmt = stmt.where(Media.id.in_(original_ids))
    media = list(db.session.scalars(stmt.order_by(Media.created_at, Media.id)))
    if has_gallery:
        rank = {media_id: index for index, media_id in enumerate(snapshot["note_media_ids"])}
        media.sort(key=lambda item: rank.get(item.id, len(rank)))
    snapshot["bound_media"] = [item.to_dict(include_manage_paths=True) for item in media]
    for image in snapshot["bound_media"]:
        if str(image["id"]) in snapshot.get("image_alt_texts", {}):
            image["alt_text"] = snapshot["image_alt_texts"][str(image["id"])]
    data["snapshot"] = snapshot
    return data


def _restore_media(post, snapshot):
    desired_ids = _snapshot_media_ids(snapshot)
    replace_gallery = post.post_type == PostType.NOTE.value and "note_media_ids" in snapshot
    if not desired_ids and not replace_gallery:
        return set()

    stmt = _available_post_media(post.id, post.author_id)
    if not replace_gallery:
        bound_ids = db.session.scalars(
            stmt.where(_bound_to_post(post.id), Media.id.in_(desired_ids)).with_only_columns(Media.id)
        )
        return desired_ids - set(bound_ids)

    stmt = stmt.where(or_(_bound_to_post(post.id), Media.id.in_(desired_ids)))
    media = db.session.scalars(stmt.order_by(Media.id).with_for_update()).all()
    image_pairs = {
        item.live_photo_pair_id for item in media
        if item.id in desired_ids and item.kind == MediaKind.LIVE_PHOTO_IMAGE and item.live_photo_pair_id
    }
    video_pairs = {
        item.live_photo_pair_id for item in media
        if item.id in desired_ids and item.kind == MediaKind.LIVE_PHOTO_VIDEO and item.live_photo_pair_id
    }
    complete_pairs = image_pairs & video_pairs
    # 快照按当时的先后记下照片，恢复时连顺序一起恢复。
    positions = {media_id: index for index, media_id in enumerate(snapshot["note_media_ids"])}
    restored_ids = set()
    for item in media:
        bound_here = item.bound_type == "post" and item.bound_id == post.id
        can_restore = bound_here or item.kind == MediaKind.IMAGE or item.live_photo_pair_id in complete_pairs
        if item.id in desired_ids and can_restore:
            item.bound_type = "post"
            item.bound_id = post.id
            item.gallery_position = positions[item.id]
            restored_ids.add(item.id)
        elif bound_here:
            item.bound_type = None
            item.bound_id = None
            item.gallery_position = None
    return desired_ids - restored_ids


def restore_revision_snapshot(post, revision, actor):
    snapshot = revision.snapshot or {}
    if snapshot.get("post_type") != post.post_type:
        raise DomainError("REVISION_INVALID", "历史版本类型与当前内容不一致。", 409)

    if snapshot.get("draft_body"):
        missing = _restore_media(post, snapshot)
        post.content_format = snapshot.get("content_format") or "markdown"
        post.body = snapshot.get("body")
        if missing:
            post.body = remove_media_placeholders(post.body, missing)
            return ["部分历史配图已不可用，恢复时已跳过。"]
        return []

    visibility = snapshot.get("visibility")
    if snapshot.get("collection_id") or visibility not in (PostVisibility.PUBLIC.value, PostVisibility.PRIVATE.value):
        visibility = PostVisibility.PRIVATE.value
    visibility_patch = {"visibility": visibility}
    guard_continuation_patch(post, visibility_patch)

    warnings = []
    for field in ("title", "summary", "body", "location", "mood", "external_video_url"):
        setattr(post, field, snapshot.get(field))
    post.content_format = snapshot.get("content_format") or "markdown"
    post.show_location = snapshot.get("show_location") is True
    occurred_at = snapshot.get("occurred_at")
    post.occurred_at = parse_iso_datetime(occurred_at) if occurred_at else None

    category_id = snapshot.get("category_id")
    category = db.session.get(Category, category_id) if category_id else None
    if category_id and (category is None or not category.is_active):
        warnings.append("原 Category 已不可用，恢复时已清除。")
        category = None
    post.category = category

    tag_ids = [item for item in snapshot.get("tag_ids", []) if isinstance(item, int)]
    tags = db.session.scalars(
        db.select(Tag).where(Tag.id.in_(tag_ids), Tag.is_active.is_(True))
    ).all() if tag_ids else []
    tags_by_id = {tag.id: tag for tag in tags}
    post.tags = [tags_by_id[tag_id] for tag_id in tag_ids if tag_id in tags_by_id]
    if len(post.tags) != len(tag_ids):
        warnings.append("部分原 Tag 已不可用，恢复时已跳过。")

    post.visibility = visibility_patch["visibility"]
    missing_media = _restore_media(post, snapshot)
    cover_media_id = snapshot.get("cover_media_id")
    if missing_media:
        post.body = remove_media_placeholders(post.body, missing_media)
        if missing_media - {cover_media_id}:
            warnings.append("部分历史配图已不可用，恢复时已跳过。")
    cover = db.session.get(Media, cover_media_id) if cover_media_id else None
    if cover_media_id and (
        cover is None or cover.owner_id != actor.id or cover.kind != "image"
        or cover.status != "active" or cover.deleted_at is not None
        or cover.bound_type != "post" or cover.bound_id != post.id
    ):
        warnings.append("原封面已不可用，恢复时已清除。")
        cover = None
    post.cover_media = cover
    if "image_alt_texts" in snapshot:
        for image in db.session.scalars(_available_post_media(post.id, actor.id).where(_bound_to_post(post.id))):
            if str(image.id) in snapshot["image_alt_texts"]:
                image.alt_text = snapshot["image_alt_texts"][str(image.id)]
    if post.was_published:
        mark_taxonomy_used(post)

    if post.post_type == PostType.ARTICLE.value and snapshot.get("slug"):
        update_article_slug(post, actor.id, snapshot["slug"])
    return warnings
