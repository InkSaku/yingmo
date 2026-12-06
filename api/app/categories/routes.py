from flask import Blueprint, request
from flask_jwt_extended import jwt_required
from sqlalchemy import case, func, or_
from sqlalchemy.exc import IntegrityError

from app.common.auth import current_user, reader_required
from app.common.pagination import pagination_meta, parse_pagination
from app.common.responses import error_response, success_response
from app.common.time import isoformat_utc
from app.common.validation import SLUG_RE, normalize_name
from app.extensions import db
from app.media_memory import public_album_images
from app.models import ArticleSlug, Category, Media, Post, PostType
from app.posts.browsing import public_post_entries, serialize_public_post_page

bp = Blueprint("categories", __name__)

# D-070：分类目录页在每类下列出最近几篇，读者不用先点进分类。
RECENT_POSTS_PER_CATEGORY = 3


def _public_category_posts():
    return public_post_entries().where(Post.post_type == PostType.ARTICLE.value)


def _recent_category_photo(post_ids):
    if not post_ids:
        return None, None
    stmt = (
        public_album_images()
        .where(Post.id.in_(post_ids))
        .order_by(
            Post.published_at.desc(),
            Post.id.desc(),
            case((Media.id == Post.cover_media_id, 0), else_=1),
            Media.id.asc(),
        )
        .limit(1)
    )
    row = db.session.execute(stmt).first()
    if row is None:
        return None, None
    media, post, _ = row
    return post.id, media.public_image_dict()


def _recent_category_posts(category_ids):
    if not category_ids:
        return {}
    rank = func.row_number().over(
        partition_by=Post.category_id,
        order_by=(Post.published_at.desc(), Post.id.desc()),
    ).label("rank")
    ranked = (
        _public_category_posts()
        .with_only_columns(Post.id, Post.category_id, Post.title, Post.published_at, ArticleSlug.slug, rank)
        .where(Post.category_id.in_(category_ids))
        .subquery()
    )
    rows = db.session.execute(
        db.select(ranked)
        .where(ranked.c.rank <= RECENT_POSTS_PER_CATEGORY)
        .order_by(ranked.c.category_id, ranked.c.rank)
    ).all()
    photo_post_id, photo = _recent_category_photo([row.id for row in rows])
    recent = {}
    for row in rows:
        item = {
            "id": row.id,
            "title": row.title,
            "url": f"/posts/{row.slug}",
            "published_at": isoformat_utc(row.published_at),
        }
        if row.id == photo_post_id:
            item["photo"] = photo
        recent.setdefault(row.category_id, []).append(item)
    return recent


@bp.get("")
@reader_required
def list_categories():
    counts = (
        _public_category_posts()
        .with_only_columns(Post.category_id, func.count(Post.id).label("visible_post_count"))
        .where(Post.category_id.is_not(None))
        .group_by(Post.category_id)
        .subquery()
    )
    rows = db.session.execute(
        db.select(Category, counts.c.visible_post_count)
        .join(counts, counts.c.category_id == Category.id)
        .where(Category.is_active.is_(True))
        .order_by(Category.sort_order, Category.name, Category.id)
    ).all()
    recent = _recent_category_posts([category.id for category, _ in rows])
    return success_response([
        {**category.public_dict(), "visible_post_count": count, "recent_posts": recent.get(category.id, [])}
        for category, count in rows
    ])


@bp.get("/options")
@jwt_required(locations=["headers"])
def category_options():
    actor=current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED","当前账号无法继续使用。",403)
    categories=db.session.scalars(
        db.select(Category).where(Category.is_active.is_(True)).order_by(
            Category.sort_order,Category.name,Category.id
        )
    ).all()
    return success_response([category.to_dict() for category in categories])


@bp.post("")
@jwt_required(locations=["headers"])
def create_category():
    actor=current_user()
    if actor is None:
        return error_response("PERMISSION_DENIED","仅作者可操作。",403)
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error_response("VALIDATION_ERROR", "请求体必须是 JSON 对象。", 422)
    allowed={"name","slug","description","sort_order","reason"}
    if set(data)-allowed:
        return error_response("VALIDATION_ERROR","包含不支持的字段。",422)
    name=data.get("name"); slug=data.get("slug")
    if not isinstance(name,str) or not name.strip() or len(name.strip())>100 or not isinstance(slug,str) or not SLUG_RE.fullmatch(slug.strip().lower()):
        return error_response("VALIDATION_ERROR","Category 名称或 Slug 不合法。",422)
    if db.session.scalar(db.select(Category.id).where(or_(Category.name_normalized==normalize_name(name),Category.slug==slug.strip().lower()))):
        return error_response("DUPLICATE_RESOURCE","Category 已存在。",409)
    description=data.get("description")
    if description is not None and (not isinstance(description,str) or len(description)>500):
        return error_response("VALIDATION_ERROR","description 不合法。",422)
    sort_order=data.get("sort_order",0)
    if isinstance(sort_order,bool) or not isinstance(sort_order,int):
        return error_response("VALIDATION_ERROR","sort_order 不合法。",422)
    c=Category(
        name=name.strip(),name_normalized=normalize_name(name),slug=slug.strip().lower(),
        description=description.strip() if isinstance(description,str) else None,
        sort_order=sort_order,
    )
    db.session.add(c)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return error_response("DUPLICATE_RESOURCE", "Category 已存在。", 409)
    return success_response(c.to_dict(),201)


@bp.patch("/<int:category_id>")
@jwt_required(locations=["headers"])
def update_category(category_id):
    actor=current_user(); data=request.get_json(silent=True)
    if actor is None:
        return error_response("PERMISSION_DENIED","仅作者可操作。",403)
    if not isinstance(data,dict):
        return error_response("VALIDATION_ERROR","请求体必须是 JSON 对象。",422)
    category=db.session.get(Category,category_id)
    if category is None:
        return error_response("RESOURCE_NOT_FOUND","Category 不存在。",404)
    allowed={"name","slug","description","sort_order","is_active","reason"}
    if set(data)-allowed:
        return error_response("VALIDATION_ERROR","包含不支持的字段。",422)
    if "name" in data:
        value=data["name"]
        if not isinstance(value,str) or not value.strip() or len(value.strip())>100:
            return error_response("VALIDATION_ERROR","name 不合法。",422)
        normalized=normalize_name(value)
        if db.session.scalar(db.select(Category.id).where(Category.name_normalized==normalized,Category.id!=category.id)):
            return error_response("DUPLICATE_RESOURCE","Category 名称已存在。",409)
        category.name=value.strip(); category.name_normalized=normalized
    if "slug" in data:
        published = db.select(Post.id).where(Post.category_id == category.id, Post.published_at.is_not(None))
        if category.first_used_at is not None or db.session.scalar(published.limit(1)) is not None:
            return error_response("VALIDATION_ERROR","已被发布内容使用的 Category 不能修改 Slug。",422)
        value=data["slug"]
        if not isinstance(value,str) or not SLUG_RE.fullmatch(value.strip().lower()):
            return error_response("VALIDATION_ERROR","slug 不合法。",422)
        if db.session.scalar(db.select(Category.id).where(Category.slug==value.strip().lower(),Category.id!=category.id)):
            return error_response("DUPLICATE_RESOURCE","Category Slug 已存在。",409)
        category.slug=value.strip().lower()
    if "description" in data:
        value=data["description"]
        if value is not None and (not isinstance(value,str) or len(value)>500):
            return error_response("VALIDATION_ERROR","description 不合法。",422)
        category.description=value.strip() if isinstance(value,str) else None
    if "sort_order" in data:
        if isinstance(data["sort_order"],bool) or not isinstance(data["sort_order"],int):
            return error_response("VALIDATION_ERROR","sort_order 不合法。",422)
        category.sort_order=data["sort_order"]
    if "is_active" in data:
        if not isinstance(data["is_active"],bool):
            return error_response("VALIDATION_ERROR","is_active 不合法。",422)
        if data["is_active"] != category.is_active and not normalize_name(data.get("reason")):
            return error_response("VALIDATION_ERROR","停用或恢复 Category 必须填写 reason。",422)
        category.is_active=data["is_active"]
    db.session.commit()
    return success_response(category.to_dict())


def _category_detail_plate(category_id):
    stmt = (
        public_album_images()
        .where(
            Post.post_type == PostType.ARTICLE.value,
            Post.category_id == category_id,
        )
        .order_by(
            Post.published_at.desc(),
            Post.id.desc(),
            case((Media.id == Post.cover_media_id, 0), else_=1),
            Media.id.asc(),
        )
        .limit(1)
    )
    row = db.session.execute(stmt).first()
    if row is None:
        return None
    media, post, slug = row
    return {
        "post_id": post.id,
        "post_type": post.post_type,
        "title": post.title,
        "url": f"/posts/{slug}",
        "published_at": isoformat_utc(post.published_at),
        "semantic_time": isoformat_utc(post.published_at),
        "photo": media.public_image_dict(),
    }


@bp.get("/<slug>")
@bp.get("/slug/<slug>")
@reader_required
def category_detail(slug):
    args = parse_pagination()
    if not args:
        return error_response("VALIDATION_ERROR", "分页参数不合法。", 422)
    page, size = args
    category = db.session.scalar(db.select(Category).where(Category.slug == slug, Category.is_active.is_(True)))
    if category is None:
        return error_response("RESOURCE_NOT_FOUND", "Category 不存在。", 404)
    stmt = _public_category_posts().where(Post.category_id == category.id)
    total = db.session.scalar(stmt.with_only_columns(func.count(Post.id)))
    if total == 0:
        return error_response("RESOURCE_NOT_FOUND", "Category 不存在。", 404)
    return success_response({
        "category": category.public_dict(),
        "posts": serialize_public_post_page(stmt, page, size, total),
        "visible_post_count": total,
        "plate": _category_detail_plate(category.id),
    }, meta=pagination_meta(page, size, total))
