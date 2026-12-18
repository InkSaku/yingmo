from collections import defaultdict
from datetime import datetime, timezone
from uuid import UUID

from flask import Blueprint, request, url_for
from flask_jwt_extended import jwt_required
from sqlalchemy import and_, case, func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import joinedload
from sqlalchemy.orm.exc import StaleDataError

from app.access import can_read_post, readable_post_predicate, semantic_time_expression
from app.attachments import bind_body_attachments, owner_body_attachments, public_post_attachments
from app.link_previews import link_previews_for_html, link_previews_for_markdown
from app.common.auth import current_account, current_user, is_author
from app.common.markdown import remove_media_placeholders, render_safe_markdown_document
from app.common.pagination import descending_cursor_page, pagination_meta, parse_pagination
from app.common.responses import error_response, success_response
from app.common.time import isoformat_utc
from app.common.validation import parse_iso_datetime, validate_external_url
from app.extensions import db
from app.media_memory import public_album_images, public_post_images
from app.models import (
    ArticleSlug, Category,
    Media, MediaKind, Post, PostRevision, PostStatus, PostType, PostVisibility, Tag, User, post_tags,
)
from app.models.media import gallery_order
from app.posts.body import plain_excerpt
from app.posts.service import (
    DomainError, apply_category, apply_tags, begin_post_write,
    current_article_slug, lock_post, lock_posts, mark_taxonomy_used, normalize_article_slug, publish_post,
    resolve_public_article,
    update_article_slug, validate_publish,
)
from app.posts.browsing import (
    estimate_reading_minutes, first_display_media, note_visual_counts, serialize_browse_posts, serialize_public_article,
    serialize_public_note,
)
from app.posts.continuations import (
    CANDIDATE_DIRECTIONS, can_manage_continuations, chain_post_ids, continuation_chains, continuation_detail,
    continuation_management, continuation_previews, create_continuation_draft,
    guard_continuation_patch, link_candidates, link_existing, posts_in_chains,
    prepare_continuation_publish, set_chain_visibility, unlink_source,
)
from app.posts.deletion import delete_with_receipt, undo_deletion
from app.posts.revisions import (
    changed_snapshot_fields, create_revision, restore_revision_snapshot,
    revision_detail, save_draft_body, snapshot_before_cut, snapshot_post,
)
from app.posts.related import related_articles
from app.posts.note_experience import note_experience
from app.posts.pins import article_pins, featured_article_rows, pin_article, unpin_article


bp = Blueprint("posts", __name__)

# MySQL MEDIUMTEXT counts UTF-8 bytes, rather than Python characters.
MAX_POST_BODY_BYTES = (1 << 24) - 1
MAX_ARTICLE_IMAGE_EDITS = 1000


def utcnow():
    return datetime.now(timezone.utc)


def _serialize(post, include_body=True, *, management=False):
    data = post.to_dict(include_body=include_body, include_inactive_taxonomy=management)
    if post.post_type == PostType.ARTICLE.value:
        data["slug"] = current_article_slug(post.id) or post.slug_candidate
    if include_body:
        media = db.session.scalars(
            db.select(Media).where(
                Media.bound_type == "post",
                Media.bound_id == post.id,
                Media.status == "active",
                Media.deleted_at.is_(None),
            ).order_by(*gallery_order())
        ).all()
        data["bound_media"] = [
            item.to_dict(include_manage_paths=management) for item in media
        ]
        if management:
            data["attachments"] = [
                item.to_dict(management=True) for item in owner_body_attachments(post.author, post.body)
            ]
        if data.get("cover_media") and management:
            data["cover_media"] = post.cover_media.to_dict(include_manage_paths=True)
        data["reading_minutes"] = (
            estimate_reading_minutes(post.body)
            if post.post_type == PostType.ARTICLE.value else None
        )
    if management:
        data["continuation"] = continuation_management(post)
    return data


def _handle_domain(error):
    return error_response(error.code, error.message, error.status, details=error.details)


def _edit_conflict(post, expected_version=None):
    details = {
        "expected_version": expected_version,
        "current_version": post.edit_version,
        "updated_at": post.to_dict(include_body=False)["updated_at"],
    }
    return error_response(
        "EDIT_CONFLICT",
        "内容已在其他窗口更新，本地修改仍保留。请重新载入服务器版本后再继续编辑。",
        409,
        details=details,
    )


def _extract_expected_version(data, *, required=False):
    payload = dict(data)
    expected_version = payload.pop("expected_version", None)
    if expected_version is None and required:
        raise DomainError("VALIDATION_ERROR", "必须提供 expected_version。", 422)
    if expected_version is not None and (
        isinstance(expected_version, bool)
        or not isinstance(expected_version, int)
        or expected_version < 1
    ):
        raise DomainError("VALIDATION_ERROR", "expected_version 必须是正整数。", 422)
    return payload, expected_version


def _apply_versioned_patch(post, actor, data, *, require_version=False):
    payload, expected_version = _extract_expected_version(data, required=require_version)
    sync_chain = payload.pop("sync_chain_visibility", False)
    if not isinstance(sync_chain, bool):
        raise DomainError("VALIDATION_ERROR", "sync_chain_visibility 必须是布尔值。", 422)
    if sync_chain and (require_version or expected_version is None or "visibility" not in payload):
        raise DomainError("VALIDATION_ERROR", "整串保存需提供 visibility 和 expected_version。", 422)
    confirm_widen = payload.pop("confirm_widen_chain", False) if sync_chain else False
    if not isinstance(confirm_widen, bool):
        raise DomainError("VALIDATION_ERROR", "confirm_widen_chain 必须是布尔值。", 422)

    post_id = post.id
    if sync_chain:
        planned_ids = chain_post_ids(post_id)
        members = lock_posts(planned_ids)
        post = members.get(post_id)
        if post is None or post.author_id != actor.id or post.deleted_at is not None:
            return error_response("RESOURCE_NOT_FOUND", "Post 不存在。", 404)
        if post.post_type != PostType.ARTICLE.value or not post.was_published:
            raise DomainError("VALIDATION_ERROR", "整串保存仅适用于已发布过的文章。", 422)
        if chain_post_ids(post_id) != planned_ids:
            return _edit_conflict(post, expected_version)
        if "expected_chain_ids" in payload:
            expected = payload.pop("expected_chain_ids")
            actual = sorted(p.id for p in members.values() if p.id != post_id and p.was_published and not p.deleted_at)
            if expected != actual:
                raise DomainError("CHAIN_CHANGED", "系列成员已改变，请重新打开确认框。", 409)

    if expected_version is not None and expected_version != post.edit_version:
        return _edit_conflict(post, expected_version)
    source_edit_version = post.edit_version
    before = snapshot_post(post) if post.was_published else None
    chain_visibility = payload.pop("visibility") if sync_chain else None
    try:
        snapshot_before_cut(post, payload)
        _apply_patch(post, actor, payload)
        if sync_chain:
            set_chain_visibility(
                post, actor.id, chain_visibility, include_current=False, confirm_widen=confirm_widen,
            )
            post.visibility = chain_visibility
        # A relationship-only edit (for example Tags) must still advance the version.
        post.updated_at = utcnow()
        if before is not None:
            db.session.flush()
            if post.post_type == PostType.NOTE.value:
                validate_publish(post)
            changed_fields = changed_snapshot_fields(before, snapshot_post(post))
            create_revision(
                post, before, changed_fields, reason="manual_edit",
                source_edit_version=source_edit_version,
            )
        db.session.commit()
    except StaleDataError:
        db.session.rollback()
        current = db.session.get(Post, post_id)
        if current is None or current.deleted_at is not None:
            return error_response("RESOURCE_NOT_FOUND", "Post 不存在。", 404)
        return _edit_conflict(current, expected_version)
    return success_response(_serialize(post, management=True))


def _detail(post,actor):
    data=_serialize(post)
    data["canonical"]=(f"/articles/{current_article_slug(post.id)}" if post.post_type=="article" else f"/notes/{post.id}")
    data["previous"]=None; data["next"]=None; data["related"]=[]; data["experience"]=None
    if post.post_type==PostType.ARTICLE.value and post.published_at is not None:
        base=(
            db.select(Post).where(
                readable_post_predicate(actor.id,include_archived=True),
                Post.post_type==PostType.ARTICLE.value,
                Post.author_id==post.author_id,
                Post.id!=post.id,
            )
        )
        previous=db.session.scalar(base.where(
            or_(Post.published_at<post.published_at,and_(Post.published_at==post.published_at,Post.id<post.id))
        ).order_by(Post.published_at.desc(),Post.id.desc()).limit(1))
        following=db.session.scalar(base.where(
            or_(Post.published_at>post.published_at,and_(Post.published_at==post.published_at,Post.id>post.id))
        ).order_by(Post.published_at.asc(),Post.id.asc()).limit(1))
        def nav(item):
            return {"id":item.id,"title":item.title,"slug":current_article_slug(item.id)} if item else None
        data["previous"]=nav(previous); data["next"]=nav(following)
        data["related"] = related_articles(post, actor.id)
    elif post.post_type == PostType.NOTE.value:
        data["experience"] = note_experience(post, actor.id)
    return data


def _apply_patch(post, actor, data):
    allowed = {
        "post_type", "title", "summary", "body", "content_format", "cover_media_id", "cover_is_illustration",
        "category_id", "tag_names", "visibility", "occurred_at",
        "location", "mood", "show_location", "external_video_url", "slug", "attach_image_ids", "detach_image_ids",
        "image_order", "image_alt_texts",
    }
    unknown = sorted(set(data) - allowed)
    if unknown:
        raise DomainError("VALIDATION_ERROR", "包含不支持的字段。", 422, [{"fields": unknown}])

    guard_continuation_patch(post, data)

    if "post_type" in data:
        value = data["post_type"]
        if value not in {PostType.ARTICLE.value, PostType.NOTE.value}:
            raise DomainError("VALIDATION_ERROR", "post_type 必须是 article 或 note。", 422)
        if post.was_published and value != post.post_type:
            raise DomainError("VALIDATION_ERROR", "Post 第一次发布后不能改变类型。", 422)
        post.post_type = value
        if value == PostType.NOTE.value:
            post.category = None
        else:
            post.occurred_at = None

    for key, max_len in (("title", 240), ("summary", 500), ("location", 255), ("mood", 100)):
        if key in data:
            value = data[key]
            if value is not None and (not isinstance(value, str) or len(value) > max_len):
                raise DomainError("VALIDATION_ERROR", f"{key} 字段不合法。", 422)
            setattr(post, key, value.strip() if isinstance(value, str) else None)

    if "show_location" in data:
        if not isinstance(data["show_location"], bool):
            raise DomainError("VALIDATION_ERROR", "show_location 必须是布尔值。", 422)
        post.show_location = data["show_location"]

    if "body" in data:
        if data["body"] is not None and not isinstance(data["body"], str):
            raise DomainError("VALIDATION_ERROR", "body 必须是字符串或 null。", 422)
        if isinstance(data["body"], str) and len(data["body"].encode("utf-8")) > MAX_POST_BODY_BYTES:
            raise DomainError("VALIDATION_ERROR", "正文超过 16 MB，请拆分为多篇后保存。", 422)
        post.body = data["body"]

    if "content_format" in data:
        if data["content_format"] not in {"markdown", "plain"}:
            raise DomainError("VALIDATION_ERROR", "content_format 不合法。", 422)
        post.content_format = data["content_format"]

    if "body" in data or "post_type" in data:
        bind_body_attachments(post, actor)

    if "occurred_at" in data:
        if post.post_type != PostType.NOTE.value:
            raise DomainError("VALIDATION_ERROR", "occurred_at 仅 Note 支持。", 422)
        try:
            post.occurred_at = parse_iso_datetime(data["occurred_at"])
        except ValueError:
            raise DomainError("VALIDATION_ERROR", "occurred_at 不是合法 ISO 8601 时间。", 422)

    if "external_video_url" in data:
        try:
            post.external_video_url = validate_external_url(data["external_video_url"])
        except ValueError:
            raise DomainError("VALIDATION_ERROR", "external_video_url 不合法。", 422)

    if "visibility" in data:
        visibility = data["visibility"]
        if visibility not in (PostVisibility.PUBLIC.value, PostVisibility.PRIVATE.value):
            raise DomainError("VALIDATION_ERROR", "visibility 仅支持 public/private。", 422)
        post.visibility = visibility

    if "category_id" in data:
        apply_category(post, data["category_id"])

    if "tag_names" in data:
        apply_tags(post, data["tag_names"])

    if post.was_published and ("category_id" in data or "tag_names" in data):
        mark_taxonomy_used(post)

    # 导入的 Notebook 可能带上百张图，文章一次能绑的比随记多（D-198）。
    limit = MAX_ARTICLE_IMAGE_EDITS if post.post_type == PostType.ARTICLE.value else 100
    attach_ids = _image_ids(data, "attach_image_ids", limit)
    detach_ids = _image_ids(data, "detach_image_ids")
    if attach_ids & detach_ids:
        raise DomainError("VALIDATION_ERROR", "同一张图片不能同时添加和移除。", 422)
    if detach_ids:
        if post.post_type != PostType.NOTE.value:
            raise DomainError("VALIDATION_ERROR", "只有随记可以通过编辑接口移除配图。", 422)
        _detach_note_images(post, detach_ids)
    for media_id in sorted(attach_ids):
        _attach_image(post, actor, media_id)
    if "image_order" in data:
        if post.post_type != PostType.NOTE.value:
            raise DomainError("VALIDATION_ERROR", "只有随记可以调整照片顺序。", 422)
        _order_note_images(post, data["image_order"])

    if "cover_media_id" in data:
        cover_id = data["cover_media_id"]
        if cover_id is not None and (isinstance(cover_id, bool) or not isinstance(cover_id, int)):
            raise DomainError("VALIDATION_ERROR", "cover_media_id 不合法。", 422)
        if cover_id is not None:
            _attach_image(post, actor, cover_id)
        post.cover_media_id = cover_id

    if "cover_is_illustration" in data:
        _mark_cover_illustration(post, actor, data["cover_is_illustration"])

    if "image_alt_texts" in data:
        _update_image_alt_texts(post, actor, data["image_alt_texts"])

    if "slug" in data and post.was_published:
        update_article_slug(post, actor.id, data["slug"])
    elif "slug" in data:
        post.slug_candidate = normalize_article_slug(data["slug"])


def _update_image_alt_texts(post, actor, edits):
    if post.post_type != PostType.ARTICLE.value or not isinstance(edits, dict) or len(edits) > MAX_ARTICLE_IMAGE_EDITS:
        raise DomainError("VALIDATION_ERROR", "图片替代文字格式不正确。", 422)
    for key, text in edits.items():
        if (not key.isascii() or not key.isdigit() or key.startswith("0") or len(key) > 19 or not 0 < int(key) < 1 << 63
                or not isinstance(text, str) or len(text) > 300):
            raise DomainError("VALIDATION_ERROR", "请检查图片编号和替代文字（限 300 字）。", 422)
    images = db.session.scalars(db.select(Media).where(
        Media.id.in_([int(key) for key in edits]), Media.kind == MediaKind.IMAGE,
        Media.owner_id == actor.id, Media.bound_type == "post", Media.bound_id == post.id,
        Media.status == "active", Media.deleted_at.is_(None),
    ).order_by(Media.id).with_for_update()).all()
    if len(images) != len(edits):
        raise DomainError("RESOURCE_NOT_FOUND", "只能修改本篇已绑定图片的替代文字。", 404)
    for image in images:
        image.alt_text = edits[str(image.id)].strip() or None


def _mark_cover_illustration(post, actor, marked):
    """插画题图标记跟着文章一起保存，已发布的文章不会先于「保存修改」变样（D-156）。"""
    if not isinstance(marked, bool):
        raise DomainError("VALIDATION_ERROR", "cover_is_illustration 必须是布尔值。", 422)
    cover = db.session.get(Media, post.cover_media_id) if post.cover_media_id is not None else None
    if (
        post.post_type != PostType.ARTICLE.value or cover is None or cover.owner_id != actor.id
        or cover.status != "active" or cover.deleted_at is not None
    ):
        raise DomainError("VALIDATION_ERROR", "只有设了题图的文章能标记插画题图。", 422)
    cover.is_illustration = marked


def _image_ids(data, field, limit=100):
    ids = data.get(field, [])
    if not isinstance(ids, list) or len(ids) > limit or any(
        type(item) is not int or not 1 <= item <= (1 << 63) - 1 for item in ids
    ):
        raise DomainError("VALIDATION_ERROR", "图片编号不合法。", 422)
    return set(ids)


def _detach_note_images(post, ids):
    bound = db.select(Media).where(
        Media.bound_type == "post", Media.bound_id == post.id, Media.owner_id == post.author_id,
    ).order_by(Media.id).with_for_update()
    with db.session.no_autoflush:
        images = db.session.scalars(bound.where(
            Media.id.in_(ids), Media.kind.in_((MediaKind.IMAGE, MediaKind.LIVE_PHOTO_IMAGE)),
        )).all()
        if len(images) != len(ids):
            raise DomainError("RESOURCE_NOT_FOUND", "随记中的图片不存在。", 404)
        pairs = {image.live_photo_pair_id for image in images if image.live_photo_pair_id}
        videos = db.session.scalars(bound.where(
            Media.live_photo_pair_id.in_(pairs), Media.kind == MediaKind.LIVE_PHOTO_VIDEO,
        )).all() if pairs else []
    post.body = remove_media_placeholders(post.body, ids)
    if post.cover_media_id in ids:
        post.cover_media_id = None
    for media in (*images, *videos):
        media.bound_type = None
        media.bound_id = None
        media.gallery_position = None


def _order_note_images(post, value):
    """按作者排好的顺序记下随记照片的位置；没列出的照片接在后面。"""
    if not isinstance(value, list) or len(value) > 100 or len(set(value)) != len(value) or any(
        type(item) is not int or not 1 <= item <= (1 << 63) - 1 for item in value
    ):
        raise DomainError("VALIDATION_ERROR", "照片顺序不合法。", 422)
    images = db.session.scalars(db.select(Media).where(
        Media.bound_type == "post", Media.bound_id == post.id,
        Media.kind.in_((MediaKind.IMAGE, MediaKind.LIVE_PHOTO_IMAGE)),
        Media.status == "active", Media.deleted_at.is_(None),
    )).all()
    positions = {media_id: index for index, media_id in enumerate(value)}
    if not set(positions) <= {image.id for image in images}:
        raise DomainError("RESOURCE_NOT_FOUND", "随记中的图片不存在。", 404)
    for image in images:
        image.gallery_position = positions.get(image.id)


def _attach_image(post, actor, media_id):
    with db.session.no_autoflush:
        media = db.session.scalar(db.select(Media).where(Media.id == media_id).with_for_update())
    if media is None or media.owner_id != actor.id or media.kind != "image" or (
        media.status != "active" or media.deleted_at is not None
        or (media.bound_type is not None and (media.bound_type != "post" or media.bound_id != post.id))
    ):
        raise DomainError("RESOURCE_NOT_FOUND", "图片不存在或已用于另一篇文章。", 404)
    media.bound_type = "post"
    media.bound_id = post.id


@bp.post("/preview")
@jwt_required(locations=["headers"])
def preview_markdown():
    actor = current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error_response("VALIDATION_ERROR", "请求体必须是 JSON 对象。", 422)
    body = data.get("body", "")
    if body is None:
        body = ""
    if not isinstance(body, str):
        return error_response("VALIDATION_ERROR", "body 必须是字符串或 null。", 422)
    if len(body.encode("utf-8")) > MAX_POST_BODY_BYTES:
        return error_response("VALIDATION_ERROR", "正文超过 16 MB，请拆分为多篇后保存。", 422)
    markdown_document = render_safe_markdown_document(
        body, preserve_line_breaks=data.get("post_type") == "note",
    )
    return success_response({
        "rendered_html": markdown_document["html"],
        "outline": markdown_document["outline"],
    })


@bp.get("")
@jwt_required(locations=["headers"])
def list_posts():
    actor = current_user()
    args = parse_pagination()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    if not args:
        return error_response("VALIDATION_ERROR", "分页参数不合法。", 422)
    page, size = args

    stmt = db.select(Post).where(readable_post_predicate(actor.id, include_archived=True))
    post_type = request.args.get("post_type")
    if post_type:
        if post_type not in {PostType.ARTICLE.value, PostType.NOTE.value}:
            return error_response("VALIDATION_ERROR", "post_type 不合法。", 422)
        stmt = stmt.where(Post.post_type == post_type)
    author = request.args.get("author")
    if author:
        if author.isdigit():
            stmt = stmt.where(Post.author_id == int(author))
        else:
            stmt = stmt.join(User, User.id == Post.author_id).where(User.username_normalized == author.lower())
    category = request.args.get("category")
    if category:
        if category.isdigit():
            stmt = stmt.where(Post.category_id == int(category))
        else:
            stmt = stmt.join(Category, Category.id == Post.category_id).where(Category.slug == category)
    tag = request.args.get("tag")
    if tag:
        stmt = stmt.join(post_tags, post_tags.c.post_id == Post.id).join(Tag, Tag.id == post_tags.c.tag_id)
        stmt = stmt.where(Tag.id == int(tag)) if tag.isdigit() else stmt.where(Tag.slug == tag)

    sort = request.args.get("sort", "newest")
    time_expr = semantic_time_expression()
    if sort == "oldest":
        order = (time_expr.asc(), Post.id.asc())
    elif sort == "updated":
        order = (Post.updated_at.desc(), Post.id.desc())
    elif sort == "newest":
        order = (time_expr.desc(), Post.id.desc())
    else:
        return error_response("VALIDATION_ERROR", "sort 不合法。", 422)

    total = db.session.scalar(db.select(func.count()).select_from(stmt.order_by(None).subquery())) or 0
    rows = db.session.scalars(
        stmt.order_by(*order)
        .offset((page - 1) * size).limit(size)
    ).all()
    return success_response(
        serialize_browse_posts(rows),
        meta=pagination_meta(page, size, total),
    )


@bp.get("/filter-options")
@jwt_required(locations=["headers"])
def filter_options():
    actor = current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    post_type = request.args.get("post_type")
    if post_type is not None and post_type not in {PostType.ARTICLE.value, PostType.NOTE.value}:
        return error_response("VALIDATION_ERROR", "post_type 不合法。", 422)

    scope_filters = [readable_post_predicate(actor.id, include_archived=True)]
    if post_type is not None:
        scope_filters.append(Post.post_type == post_type)
    scope = db.select(Post.id).where(*scope_filters).subquery()
    authors = db.session.scalars(
        db.select(User).join(Post, Post.author_id == User.id).join(scope, scope.c.id == Post.id)
        .distinct().order_by(User.nickname.asc(), User.id.asc())
    ).all()
    tags = db.session.scalars(
        db.select(Tag).join(post_tags, post_tags.c.tag_id == Tag.id)
        .join(scope, scope.c.id == post_tags.c.post_id)
        .where(Tag.is_active.is_(True)).distinct().order_by(Tag.name.asc(), Tag.id.asc())
    ).all()
    categories = []
    if post_type != PostType.NOTE.value:
        categories = db.session.scalars(
            db.select(Category).join(Post, Post.category_id == Category.id).join(scope, scope.c.id == Post.id)
            .where(Category.is_active.is_(True)).distinct()
            .order_by(Category.sort_order.asc(), Category.name.asc(), Category.id.asc())
        ).all()
    return success_response({
        "authors": [user.public_dict() for user in authors],
        "categories": [category.to_dict() for category in categories],
        "tags": [tag.to_dict() for tag in tags],
    })


@bp.get("/<int:post_id>")
@jwt_required(locations=["headers"])
def get_post(post_id):
    actor = current_user()
    post = db.session.get(Post, post_id)
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    if not can_read_post(actor.id, post, include_archived=True):
        return error_response("RESOURCE_NOT_FOUND", "Post 不存在。", 404)
    return success_response(_detail(post,actor))


def _latest_article_real_photos(post_ids):
    if not post_ids:
        return {}
    stmt = (
        public_album_images()
        .where(Post.id.in_(post_ids))
        .order_by(
            Post.id.asc(),
            case((Media.id == Post.cover_media_id, 0), else_=1),
            Media.id.asc(),
        )
    )
    photos = {}
    for media, post, _ in db.session.execute(stmt):
        if post.id not in photos:
            photos[post.id] = media.public_image_dict()
    return photos


def _latest_cover_plates(limit=3):
    time_expr = semantic_time_expression()
    landscape_first = case(
        (and_(Media.width.is_not(None), Media.height.is_not(None), Media.width >= Media.height), 0),
        else_=1,
    )
    stmt = (
        public_album_images()
        .order_by(
            landscape_first,
            time_expr.desc(),
            Post.id.desc(),
            case((Media.id == Post.cover_media_id, 0), else_=1),
            Media.id.asc(),
        )
        .limit(48)
    )
    plates = []
    fallback = []
    seen_sha = set()
    seen_posts = set()
    for media, post, slug in db.session.execute(stmt):
        dedupe_key = media.content_sha256 or f"id:{media.id}"
        if dedupe_key in seen_sha:
            continue
        seen_sha.add(dedupe_key)
        plate = {
            "id": media.id,
            "post_id": post.id,
            "post_type": post.post_type,
            "title": post.title,
            "url": f"/posts/{slug}" if post.post_type == PostType.ARTICLE.value else f"/notes/{post.id}",
            "published_at": isoformat_utc(post.semantic_time),
            "photo": media.public_image_dict(),
        }
        if post.show_location and post.location:
            plate["location"] = post.location
        if post.id not in seen_posts:
            seen_posts.add(post.id)
            plates.append(plate)
            if len(plates) >= limit:
                break
        elif len(fallback) < limit:
            fallback.append(plate)
    if len(plates) < limit:
        plates.extend(fallback[: limit - len(plates)])
    return plates


@bp.get("/latest")
def latest_articles():
    base_statement = (
        db.select(Post, ArticleSlug.slug)
        .options(joinedload(Post.category))
        .join(ArticleSlug, ArticleSlug.current_post_id == Post.id)
        .where(Post.post_type == PostType.ARTICLE.value, readable_post_predicate(None))
    )
    category_slug = (request.args.get("category") or "").strip().lower()
    statement = base_statement
    scope = "latest-articles"
    if category_slug:
        statement = statement.where(
            Post.category.has(and_(Category.slug == category_slug, Category.is_active.is_(True)))
        )
        scope = f"latest-articles:{category_slug}"
    page = descending_cursor_page(
        statement, Post.published_at, Post.id,
        lambda row: (row.Post.published_at, row.Post.id), scope=scope,
    )
    if page is None:
        return error_response("VALIDATION_ERROR", "游标或分页参数不合法。", 422)
    rows, meta = page
    all_total = db.session.scalar(base_statement.with_only_columns(func.count(Post.id)).order_by(None)) or 0
    total = (
        db.session.scalar(statement.with_only_columns(func.count(Post.id)).order_by(None)) or 0
        if category_slug
        else all_total
    )
    include_featured = request.args.get("include_featured") == "1"
    meta = {
        **meta,
        "total": total,
        "all_total": all_total,
    }
    if include_featured:
        meta["cover_plates"] = _latest_cover_plates()
    featured_rows = featured_article_rows(statement) if include_featured else []
    articles = {post.id: (post, slug) for post, slug in rows}
    articles.update({post.id: (post, slug) for post, slug, _ in featured_rows})
    posts = [post for post, _ in articles.values()]
    cover_ids = {post.cover_media_id for post in posts if post.cover_media_id is not None}
    covers = {}
    if cover_ids:
        covers = {
            photo.id: photo for photo in db.session.scalars(public_post_images().where(Media.id.in_(cover_ids)))
        }
    real_photos = _latest_article_real_photos([post.id for post in posts])
    continuations = continuation_previews(posts, actor_id=None)
    chains = continuation_chains(posts, actor_id=None)
    serialized = {
        post.id: {
            **serialize_public_article(post, slug, covers.get(post.cover_media_id)),
            "photo": real_photos.get(post.id),
            "continues": continuations.get(post.id),
            "series": chains.get(post.id),
        }
        for post, slug in articles.values()
    }
    if include_featured:
        meta["featured_articles"] = [
            {**serialized[post.id], "is_pinned": position is not None}
            for post, _, position in featured_rows
        ]
    return success_response([serialized[post.id] for post, _ in rows], meta=meta)


def _public_article_neighbors(post):
    base = (
        db.select(Post.title, ArticleSlug.slug)
        .join(ArticleSlug, ArticleSlug.current_post_id == Post.id)
        .where(Post.post_type == PostType.ARTICLE.value, readable_post_predicate(None))
    )
    previous = db.session.execute(base.where(or_(
        Post.published_at < post.published_at,
        and_(Post.published_at == post.published_at, Post.id < post.id),
    )).order_by(Post.published_at.desc(), Post.id.desc()).limit(1)).one_or_none()
    following = db.session.execute(base.where(or_(
        Post.published_at > post.published_at,
        and_(Post.published_at == post.published_at, Post.id > post.id),
    )).order_by(Post.published_at.asc(), Post.id.asc()).limit(1)).one_or_none()

    def reference(row):
        if row is None:
            return None
        title, slug = row
        return {"title": title, "slug": slug, "url": f"/posts/{slug}"}

    return {"previous": reference(previous), "next": reference(following)}


@bp.get("/slug/<slug>")
def get_by_slug(slug):
    post, current = resolve_public_article(slug)
    if current is None:
        return error_response("RESOURCE_NOT_FOUND", "Article 不存在。", 404)
    if current != slug:
        response, status = success_response({
            "redirect": True,
            "canonical": f"/posts/{current}",
            "post_id": post.id,
        }, 301)
        response.headers["Location"] = url_for("posts.get_by_slug", slug=current)
        return response, status
    photos = db.session.scalars(
        public_post_images().where(Post.id == post.id).order_by(Media.created_at, Media.id)
    ).all()
    cover = next((photo for photo in photos if photo.id == post.cover_media_id), None)
    detail = serialize_public_article(post, current, cover, photos=photos)
    detail["attachments"] = [item.to_dict() for item in public_post_attachments(post)]
    detail["link_previews"] = link_previews_for_html(detail.get("rendered_html"))
    detail.update(_public_article_neighbors(post))
    detail["continuation"] = continuation_detail(post, actor_id=None)
    return success_response(detail)


def _public_notes():
    return db.select(Post).where(Post.post_type == PostType.NOTE.value, readable_post_predicate(None))


def _public_note_images(note_ids):
    by_note = defaultdict(list)
    if note_ids:
        photos = db.session.scalars(public_post_images().where(Post.id.in_(note_ids))
                                    .order_by(*gallery_order()))
        for photo in photos:
            by_note[photo.bound_id].append(photo)
    return by_note


@bp.get("/notes")
def list_notes():
    page = descending_cursor_page(
        _public_notes(), semantic_time_expression(), Post.id,
        lambda row: (row.Post.semantic_time, row.Post.id), scope="public-notes", default_size=12,
    )
    if page is None:
        return error_response("VALIDATION_ERROR", "游标或分页参数不合法。", 422)
    rows, meta = page
    photos = _public_note_images([row.Post.id for row in rows])
    return success_response([serialize_public_note(post, photos[post.id]) for (post,) in rows], meta=meta)


@bp.get("/notes/<int:note_id>")
def get_note(note_id):
    note = db.session.scalar(_public_notes().where(Post.id == note_id)) if 0 < note_id < 1 << 63 else None
    if note is None:
        return error_response("RESOURCE_NOT_FOUND", "随记不存在。", 404)
    photos = _public_note_images([note.id])
    data = serialize_public_note(note, photos[note.id], detail=True)
    data["link_previews"] = link_previews_for_html(data.get("rendered_html"))
    return success_response(data)


@bp.post("/link-previews")
@jwt_required(locations=["headers"])
def refresh_link_previews():
    """写作后台：正文里单独成段的链接，没抓过的现在抓（D-180）。读者那边只读这里存下的结果。"""
    if current_user() is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    data = request.get_json(silent=True)
    body = data.get("body") if isinstance(data, dict) else None
    if not isinstance(body, str):
        return error_response("VALIDATION_ERROR", "body 必须是字符串。", 422)
    return success_response(link_previews_for_markdown(body, fetch=True))


@bp.post("")
@jwt_required(locations=["headers"])
def create_post():
    actor = current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    data = request.get_json(silent=True)
    if data is None:
        data = {}
    if not isinstance(data, dict):
        return error_response("VALIDATION_ERROR", "请求体必须是 JSON 对象。", 422)
    post_type = data.get("post_type", PostType.ARTICLE.value)
    if post_type not in (PostType.ARTICLE.value, PostType.NOTE.value):
        return error_response("VALIDATION_ERROR", "post_type 必须是 article 或 note。", 422)
    key = data.pop("client_draft_key", None)
    if key is not None:
        try:
            key = str(UUID(key))
        except (AttributeError, TypeError, ValueError):
            return error_response("VALIDATION_ERROR", "草稿编号不合法。", 422)
        existing = _find_client_draft(actor.id, key)
        if existing is not None:
            return _replayed_draft(existing)

    author_id = actor.id
    post = Post(author_id=author_id, post_type=post_type, client_draft_key=key)
    try:
        db.session.add(post)
        db.session.flush()
        _apply_patch(post, actor, data)
        db.session.commit()
    except DomainError as error:
        db.session.rollback()
        return _handle_domain(error)
    except IntegrityError:
        db.session.rollback()
        existing = _find_client_draft(author_id, key) if key else None
        if existing is not None:
            return _replayed_draft(existing)
        return error_response("DUPLICATE_RESOURCE", "资源与现有数据冲突。", 409)
    return success_response(_serialize(post, management=True), 201)


def _find_client_draft(author_id, key):
    return db.session.scalar(db.select(Post).where(Post.author_id == author_id, Post.client_draft_key == key))


def _replayed_draft(post):
    if post.deleted_at is not None:
        return error_response("DRAFT_DELETED", "这篇草稿已删除。", 404)
    return success_response(_serialize(post, management=True), meta={"replayed": True})


@bp.patch("/<int:post_id>")
@jwt_required(locations=["headers"])
def update_post(post_id):
    actor = current_user()
    data = request.get_json(silent=True)
    begin_post_write()
    post = db.session.get(Post, post_id)
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    if post is None or post.author_id != actor.id or post.deleted_at is not None:
        return error_response("RESOURCE_NOT_FOUND", "Post 不存在。", 404)
    if not isinstance(data, dict):
        return error_response("VALIDATION_ERROR", "请求体必须是 JSON 对象。", 422)
    try:
        return _apply_versioned_patch(post, actor, data)
    except (DomainError, IntegrityError) as error:
        db.session.rollback()
        if isinstance(error, IntegrityError):
            return error_response("DUPLICATE_RESOURCE", "资源与现有数据冲突。", 409)
        return _handle_domain(error)


@bp.patch("/<int:post_id>/autosave")
@jwt_required(locations=["headers"])
def autosave_post(post_id):
    actor = current_user()
    data = request.get_json(silent=True)
    begin_post_write()
    post = db.session.get(Post, post_id)
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    if post is None or post.author_id != actor.id or post.deleted_at is not None:
        return error_response("RESOURCE_NOT_FOUND", "Post 不存在。", 404)
    if post.status != PostStatus.DRAFT.value:
        return error_response("AUTOSAVE_NOT_ALLOWED", "自动保存仅适用于草稿；已发布内容请手动保存。", 409)
    if not isinstance(data, dict):
        return error_response("VALIDATION_ERROR", "请求体必须是 JSON 对象。", 422)
    try:
        return _apply_versioned_patch(post, actor, data, require_version=True)
    except (DomainError, IntegrityError) as error:
        db.session.rollback()
        if isinstance(error, IntegrityError):
            return error_response("DUPLICATE_RESOURCE", "资源与现有数据冲突。", 409)
        return _handle_domain(error)


@bp.post("/<int:post_id>/publish")
@jwt_required(locations=["headers"])
def publish(post_id):
    actor = current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    begin_post_write()
    planned_ids = chain_post_ids(post_id)
    posts_by_id = lock_posts(planned_ids)
    post = posts_by_id.get(post_id)
    if post is None or post.author_id != actor.id or post.deleted_at is not None:
        return error_response("RESOURCE_NOT_FOUND", "Post 不存在。", 404)
    data = request.get_json(silent=True)
    if data is None:
        data = {}
    if not isinstance(data, dict):
        return error_response("VALIDATION_ERROR", "请求体必须是 JSON 对象。", 422)
    if chain_post_ids(post_id) - planned_ids:
        return _edit_conflict(post, data.get("expected_version"))
    expected_version = None
    try:
        payload, expected_version = _extract_expected_version(data)
        confirm_widen = payload.pop("confirm_widen_chain", False)
        if not isinstance(confirm_widen, bool):
            raise DomainError("VALIDATION_ERROR", "confirm_widen_chain 必须是布尔值。", 422)
        if expected_version is not None and expected_version != post.edit_version:
            return _edit_conflict(post, expected_version)
        slug = payload.pop("slug", None)
        if slug is not None:
            slug = normalize_article_slug(slug)
        if payload:
            if post.status != PostStatus.DRAFT.value:
                raise DomainError("VALIDATION_ERROR", "已发布的文章请使用保存修改。", 422)
            snapshot_before_cut(post, payload)
            _apply_patch(post, actor, payload)
        prepare_continuation_publish(post, confirm_widen=confirm_widen)
        publish_post(post, actor.id, slug)
        db.session.commit()
    except (DomainError, IntegrityError, StaleDataError) as error:
        db.session.rollback()
        if isinstance(error, StaleDataError):
            current = db.session.get(Post, post_id)
            if current is None or current.deleted_at is not None:
                return error_response("RESOURCE_NOT_FOUND", "Post 不存在。", 404)
            if expected_version is None and current.status in {
                PostStatus.PUBLISHED.value, PostStatus.ARCHIVED.value,
            }:
                return success_response(_serialize(current, management=True))
            return _edit_conflict(current, expected_version)
        if isinstance(error, IntegrityError):
            return error_response("DUPLICATE_RESOURCE", "该 Article Slug 已被占用。", 409)
        return _handle_domain(error)
    return success_response(_serialize(post, management=True))


@bp.post("/<int:post_id>/archive")
@jwt_required(locations=["headers"])
def archive(post_id):
    actor = current_user()
    post = db.session.get(Post, post_id)
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    if post is None or post.author_id != actor.id or post.deleted_at is not None:
        return error_response("RESOURCE_NOT_FOUND", "Post 不存在。", 404)
    if post.status != PostStatus.PUBLISHED.value:
        return error_response("VALIDATION_ERROR", "只有 published Post 可以归档。", 422)
    post.status = PostStatus.ARCHIVED.value
    db.session.commit()
    return success_response(_serialize(post, management=True))


@bp.delete("/<int:post_id>")
@jwt_required(locations=["headers"])
def delete_post(post_id):
    begin_post_write()
    actor = current_account(for_update=True)
    if not is_author(actor):
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    post = lock_post(post_id)
    if post is None or post.author_id != actor.id or post.deleted_at is not None:
        return error_response("RESOURCE_NOT_FOUND", "稿件不存在。", 404)
    try:
        data = request.get_json(silent=True)
        if request.data and not isinstance(data, dict):
            return error_response("VALIDATION_ERROR", "请求体必须是 JSON 对象。", 422)
        _, expected = _extract_expected_version(data or {})
        if expected is not None and expected != post.edit_version:
            return _edit_conflict(post, expected)
        token = delete_with_receipt(post, utcnow())
        db.session.commit()
        return success_response({"undo_token": token})
    except DomainError as error:
        db.session.rollback()
        return _handle_domain(error)
    except StaleDataError:
        db.session.rollback()
        return error_response("EDIT_CONFLICT", "稿件已变更，请刷新列表。", 409)


@bp.post("/<int:post_id>/undo-delete")
@jwt_required(locations=["headers"])
def undo_delete_post(post_id):
    begin_post_write()
    actor = current_account(for_update=True)
    if not is_author(actor):
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not isinstance(data.get("undo_token"), str):
        return error_response("VALIDATION_ERROR", "缺少撤销凭据。", 422)
    try:
        post, warnings = undo_deletion(post_id, actor.id, data["undo_token"])
        result = {"edit_version": post.edit_version, "warnings": warnings}
        db.session.commit()
        return success_response(result)
    except DomainError as error:
        db.session.rollback()
        return _handle_domain(error)
    except (StaleDataError, IntegrityError):
        db.session.rollback()
        return error_response("UNDO_CONFLICT", "稿件状态已变更，请刷新列表。", 409)


@bp.get("/me/article-pins")
@jwt_required(locations=["headers"])
def get_article_pins():
    actor = current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    return success_response(article_pins(actor.id))


@bp.route("/me/article-pins/<int:post_id>", methods=["PUT", "DELETE"])
@jwt_required(locations=["headers"])
def update_article_pin(post_id):
    # SQLite 先取写锁，MySQL 锁定唯一的作者账号，串行处理置顶位的分配。
    begin_post_write()
    actor = current_account(for_update=True)
    if not is_author(actor):
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    author_id = actor.id
    post = lock_post(post_id) if 0 < post_id < 1 << 63 else None
    if post is None or post.author_id != author_id or post.deleted_at is not None:
        return error_response("RESOURCE_NOT_FOUND", "文章不存在。", 404)
    try:
        if request.method == "PUT":
            if post.post_type != PostType.ARTICLE.value or not can_read_post(None, post) or not current_article_slug(post.id):
                raise DomainError("VALIDATION_ERROR", "只有已公开发布的文章可以置顶。", 422)
            pin_article(post.id)
        else:
            unpin_article(post.id)
        db.session.commit()
    except DomainError as error:
        db.session.rollback()
        return _handle_domain(error)
    return success_response(article_pins(author_id))


_STUDIO_GROUPS = ("draft", "published", "private")


def _studio_group_expression():
    """写作后台的分组：草稿、公开发布、仅自己（含归档）。"""
    return case(
        (Post.status == PostStatus.DRAFT.value, "draft"),
        (and_(Post.status == PostStatus.PUBLISHED.value, Post.visibility == PostVisibility.PUBLIC.value), "published"),
        else_="private",
    )


@bp.get("/me")
@jwt_required(locations=["headers"])
def my_posts():
    actor = current_user()
    args = parse_pagination()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    if not args:
        return error_response("VALIDATION_ERROR", "分页参数不合法。", 422)
    page, size = args
    stmt = db.select(Post).where(Post.author_id == actor.id, Post.deleted_at.is_(None))
    status = request.args.get("status")
    if status:
        if status not in {PostStatus.DRAFT.value,PostStatus.PUBLISHED.value,PostStatus.ARCHIVED.value}:
            return error_response("VALIDATION_ERROR","status 不合法。",422)
        stmt = stmt.where(Post.status == status)
    post_type=request.args.get("post_type")
    if post_type:
        if post_type not in {PostType.ARTICLE.value,PostType.NOTE.value}:
            return error_response("VALIDATION_ERROR","post_type 不合法。",422)
        stmt=stmt.where(Post.post_type==post_type)
    # 本机稿可能尚未同步标题或正文。只接收匹配的编号，沿用作者、类型和分组限制。
    local_param = request.args.get("local_ids")
    local_ids = local_param.split(",") if local_param else []
    if len(local_ids) > 100 or any(
        not value.isascii() or not value.isdecimal() or len(value) > 18 or int(value) < 1 for value in local_ids
    ):
        return error_response("VALIDATION_ERROR", "稿件编号不合法。", 422)
    local_ids = [int(value) for value in local_ids]
    q = (request.args.get("q") or "").strip()
    if q:
        if len(q) > 100:
            return error_response("VALIDATION_ERROR", "q 长度不得超过 100。", 422)
        like = f"%{q}%"
        terms = [Post.title.ilike(like), Post.summary.ilike(like), Post.body.ilike(like)]
        if local_ids:
            terms.append(Post.id.in_(local_ids))
        stmt = stmt.where(or_(*terms))
    group = request.args.get("group")
    if group is not None and group not in _STUDIO_GROUPS:
        return error_response("VALIDATION_ERROR", "文章分组不合法。", 422)
    # 后台列表的三个分组都标篇数，所以按同样的筛选一次数齐。
    group_totals = dict.fromkeys(_STUDIO_GROUPS, 0)
    for key, count in db.session.execute(
        stmt.order_by(None).with_only_columns(_studio_group_expression(), func.count()).group_by(_studio_group_expression())
    ):
        group_totals[key] = count
    if group is not None:
        stmt = stmt.where(_studio_group_expression() == group)
    total = db.session.scalar(db.select(func.count()).select_from(stmt.order_by(None).subquery())) or 0
    if local_ids:
        # 让很早创建、刚在本机修改的稿件也能出现在第一页。客户端再按本机时间合排。
        stmt = stmt.order_by(case({key: index for index, key in enumerate(local_ids)}, value=Post.id, else_=len(local_ids)))
    rows = db.session.scalars(
        stmt.order_by(Post.updated_at.desc(), Post.id.desc()).offset((page - 1) * size).limit(size)
    ).all()
    previews = continuation_previews(rows, actor.id)
    chained = posts_in_chains([p.id for p in rows])
    # 没设题图的随记在列表里用第一张配图当缩略图。
    note_photos = first_display_media(rows)
    counts = note_visual_counts(rows)
    result = []
    for p in rows:
        item = p.to_dict(include_body=False, include_inactive_taxonomy=True)
        # 仅作者的草稿列表使用，首存回执中断时可将本机副本与服务器记录对上。
        if p.status == PostStatus.DRAFT.value and p.client_draft_key:
            item["client_draft_key"] = p.client_draft_key
        item["slug"] = current_article_slug(p.id) if p.post_type == PostType.ARTICLE.value else None
        # 随记和没写标题的文章用正文开头认出来。
        if p.post_type == PostType.NOTE.value or not (p.title or "").strip():
            item["content_excerpt"] = plain_excerpt(p, 120)
        if item.get("cover_media"):
            item["cover_media"] = p.cover_media.to_dict(include_manage_paths=True)
        photo = note_photos.get(p.id)
        item["thumbnail_media"] = photo.to_dict(include_manage_paths=True) if photo else None
        if p.post_type == PostType.NOTE.value:
            item["visual_count"] = counts.get(p.id, 0)
        item["continues"] = previews.get(p.id)
        item["in_continuation_chain"] = p.id in chained
        result.append(item)
    return success_response(result, meta={**pagination_meta(page, size, total), "group_totals": group_totals})


@bp.post("/<int:post_id>/continuations")
@jwt_required(locations=["headers"])
def create_continuation(post_id):
    actor = current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    source = lock_post(post_id)
    try:
        draft, created = create_continuation_draft(source, actor)
        db.session.commit()
    except (DomainError, IntegrityError) as error:
        db.session.rollback()
        if isinstance(error, IntegrityError):
            return error_response("DUPLICATE_RESOURCE", "无法创建接着写的草稿。", 409)
        return _handle_domain(error)
    return success_response(_serialize(draft, management=True), 201 if created else 200)


@bp.post("/<int:post_id>/continuation-chain/visibility")
@jwt_required(locations=["headers"])
def update_continuation_chain_visibility(post_id):
    actor = current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or set(data) != {"visibility"}:
        return error_response("VALIDATION_ERROR", "请求仅接受 visibility。", 422)
    begin_post_write()
    planned = chain_post_ids(post_id)
    posts_by_id = lock_posts(planned)
    post = posts_by_id.get(post_id)
    if post is None or post.author_id != actor.id or post.deleted_at is not None:
        db.session.rollback()
        return error_response("RESOURCE_NOT_FOUND", "Post 不存在。", 404)
    if chain_post_ids(post_id) - planned:
        db.session.rollback()
        return _edit_conflict(post)
    try:
        set_chain_visibility(post, actor.id, data["visibility"])
        post.updated_at = utcnow()
        db.session.commit()
    except (DomainError, StaleDataError) as error:
        db.session.rollback()
        if isinstance(error, StaleDataError):
            current = db.session.get(Post, post_id)
            return _edit_conflict(current) if current else error_response("RESOURCE_NOT_FOUND", "Post 不存在。", 404)
        return _handle_domain(error)
    return success_response(_serialize(post, management=True))


@bp.get("/<int:post_id>/continuation-candidates")
@jwt_required(locations=["headers"])
def list_continuation_candidates(post_id):
    actor = current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    args = parse_pagination(default_size=8, max_size=20)
    direction = request.args.get("direction") or "earlier"
    query = (request.args.get("q") or "").strip()
    if not args or direction not in CANDIDATE_DIRECTIONS or len(query) > 100:
        return error_response("VALIDATION_ERROR", "查询或分页参数不合法。", 422)
    post = db.session.get(Post, post_id)
    if not can_manage_continuations(post, actor.id):
        return error_response("RESOURCE_NOT_FOUND", "Post 不存在。", 404)
    page, size = args
    items, total = link_candidates(post, actor.id, direction, query, page, size)
    return success_response(items, meta=pagination_meta(page, size, total))


@bp.post("/<int:post_id>/continuation-links")
@jwt_required(locations=["headers"])
def link_existing_continuation(post_id):
    actor = current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    data = request.get_json(silent=True)
    target_id = data.get("target_post_id") if isinstance(data, dict) else None
    if (
        not isinstance(data, dict)
        or not set(data) <= {"target_post_id", "confirm_widen_chain"}
        or not isinstance(target_id, int) or isinstance(target_id, bool)
        or not 1 <= target_id <= 9223372036854775807
        or not isinstance(data.get("confirm_widen_chain", False), bool)
    ):
        return error_response("VALIDATION_ERROR", "请求仅接受 target_post_id 和 confirm_widen_chain。", 422)
    planned = chain_post_ids(post_id) | chain_post_ids(target_id)
    locked = lock_posts(planned)
    post = locked.get(post_id)
    target = locked.get(target_id)
    if not can_manage_continuations(post, actor.id):
        db.session.rollback()
        return error_response("RESOURCE_NOT_FOUND", "Post 不存在。", 404)
    if (chain_post_ids(post_id) | chain_post_ids(target_id)) - planned:
        db.session.rollback()
        return _edit_conflict(post)
    try:
        link_existing(
            post, target, actor.id,
            confirm_widen=data.get("confirm_widen_chain", False),
        )
        post.updated_at = utcnow()
        db.session.commit()
    except (DomainError, IntegrityError, StaleDataError) as error:
        db.session.rollback()
        if isinstance(error, (IntegrityError, StaleDataError)):
            return error_response("DUPLICATE_RESOURCE", "这篇刚刚接上了别的文章，请刷新后再试。", 409)
        return _handle_domain(error)
    return success_response(_serialize(post, management=True))


@bp.delete("/<int:post_id>/continuation-link")
@jwt_required(locations=["headers"])
def unlink_continuation(post_id):
    actor = current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    post = lock_post(post_id)
    if not can_manage_continuations(post, actor.id):
        db.session.rollback()
        return error_response("RESOURCE_NOT_FOUND", "Post 不存在。", 404)
    try:
        unlink_source(post, actor.id)
        post.updated_at = utcnow()
        db.session.commit()
    except (DomainError, StaleDataError) as error:
        db.session.rollback()
        if isinstance(error, StaleDataError):
            current = db.session.get(Post, post_id)
            return _edit_conflict(current) if current else error_response("RESOURCE_NOT_FOUND", "Post 不存在。", 404)
        return _handle_domain(error)
    return success_response(_serialize(post, management=True))


@bp.get("/me/<int:post_id>")
@jwt_required(locations=["headers"])
def my_post_detail(post_id):
    actor=current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED","当前账号无法继续使用。",403)
    post=db.session.get(Post,post_id)
    if post is None or post.author_id!=actor.id or post.deleted_at is not None:
        return error_response("RESOURCE_NOT_FOUND","Post 不存在。",404)
    return success_response(_serialize(post, management=True))


def _revision_post(post_id, actor_id, *, for_update=False):
    if not 0 < post_id < 1 << 63:
        return None
    post = lock_post(post_id) if for_update else db.session.get(Post, post_id)
    if post is None or post.author_id != actor_id or post.deleted_at is not None:
        return None
    return post


def _post_revision(post_id, revision_id):
    if not 0 < revision_id < 1 << 63:
        return None
    return db.session.scalar(db.select(PostRevision).where(
        PostRevision.id == revision_id, PostRevision.post_id == post_id,
    ))


@bp.get("/me/<int:post_id>/revisions")
@jwt_required(locations=["headers"])
def my_post_revisions(post_id):
    actor = current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    post = _revision_post(post_id, actor.id)
    if post is None:
        return error_response("RESOURCE_NOT_FOUND", "Post 不存在。", 404)
    args = parse_pagination(default_size=20, max_size=50)
    if not args:
        return error_response("VALIDATION_ERROR", "分页参数不合法。", 422)
    page, size = args
    stmt = db.select(PostRevision).where(PostRevision.post_id == post.id)
    total = db.session.scalar(stmt.with_only_columns(func.count(PostRevision.id)))
    offset = (page - 1) * size
    rows = []
    if offset < total:
        rows = db.session.scalars(
            stmt.order_by(PostRevision.created_at.desc(), PostRevision.id.desc()).offset(offset).limit(size)
        ).all()
    return success_response(
        [revision.summary_dict() for revision in rows],
        meta=pagination_meta(page, size, total),
    )


@bp.get("/me/<int:post_id>/revisions/<int:revision_id>")
@jwt_required(locations=["headers"])
def my_post_revision_detail(post_id, revision_id):
    actor = current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    post = _revision_post(post_id, actor.id)
    if post is None:
        return error_response("RESOURCE_NOT_FOUND", "Post 不存在。", 404)
    revision = _post_revision(post.id, revision_id)
    if revision is None:
        return error_response("RESOURCE_NOT_FOUND", "历史版本不存在。", 404)
    return success_response(revision_detail(revision))


@bp.post("/me/<int:post_id>/revisions/<int:revision_id>/restore")
@jwt_required(locations=["headers"])
def restore_post_revision(post_id, revision_id):
    actor = current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    begin_post_write()
    post = _revision_post(post_id, actor.id, for_update=True)
    if post is None:
        return error_response("RESOURCE_NOT_FOUND", "Post 不存在。", 404)
    revision = _post_revision(post.id, revision_id)
    if revision is None:
        return error_response("RESOURCE_NOT_FOUND", "历史版本不存在。", 404)
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error_response("VALIDATION_ERROR", "请求体必须是 JSON 对象。", 422)
    try:
        payload, expected_version = _extract_expected_version(data, required=True)
        if payload:
            raise DomainError("VALIDATION_ERROR", "恢复操作仅接受 expected_version。", 422)
        if expected_version != post.edit_version:
            return _edit_conflict(post, expected_version)
        source_edit_version = post.edit_version
        before = snapshot_post(post)
        warnings = restore_revision_snapshot(post, revision, actor)
        post.updated_at = utcnow()
        db.session.flush()
        if post.was_published and (post.post_type == PostType.NOTE.value or revision.snapshot.get("draft_body")):
            validate_publish(post)
        changed_fields = changed_snapshot_fields(before, snapshot_post(post))
        if not changed_fields:
            db.session.rollback()
            return error_response("REVISION_NO_CHANGES", "当前内容已经与该历史版本一致。", 409)
        if post.was_published:
            create_revision(post, before, changed_fields, reason="restore", source_edit_version=source_edit_version)
        else:
            save_draft_body(post, before, source_edit_version, "restore")
        db.session.commit()
    except (DomainError, IntegrityError, StaleDataError) as error:
        db.session.rollback()
        if isinstance(error, (IntegrityError, StaleDataError)):
            current = _revision_post(post_id, actor.id)
            if current is None:
                return error_response("RESOURCE_NOT_FOUND", "Post 不存在。", 404)
            return _edit_conflict(current, expected_version)
        return _handle_domain(error)
    return success_response({
        "post": _serialize(post, management=True),
        "warnings": warnings,
    })
