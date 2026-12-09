from flask import Blueprint
from sqlalchemy import case, extract, func
from sqlalchemy.orm import joinedload

from app.access import semantic_time_expression
from app.common.auth import reader_required
from app.common.pagination import pagination_meta, parse_pagination
from app.common.responses import error_response, success_response
from app.common.time import community_time
from app.extensions import db
from app.media_memory import public_album_images
from app.models import Media, Post, PostType
from app.models.media import gallery_order
from app.posts.browsing import public_category, public_post_entries, serialize_public_post_entry

bp = Blueprint("archive", __name__)


def _serialize_year_plate(media, post, slug, bucket_month, bucket_day):
    url = f"/posts/{slug}" if post.post_type == PostType.ARTICLE.value else f"/notes/{post.id}"
    plate = {
        "entry_id": post.id,
        "post_type": post.post_type,
        "title": post.title,
        "url": url,
        "month": int(bucket_month),
        "day": int(bucket_day),
        "photo": media.public_image_dict(),
    }
    if post.show_location and post.location:
        plate["location"] = post.location
    return plate


def _query_post_real_photos(post_ids):
    if not post_ids:
        return {}
    stmt = (
        public_album_images()
        .where(Post.id.in_(post_ids))
        .order_by(
            Post.id.asc(),
            case((Media.id == Post.cover_media_id, 0), else_=1),
            *gallery_order(),
        )
    )
    photos_by_post = {}
    for media, post, _ in db.session.execute(stmt):
        if post.id not in photos_by_post:
            photos_by_post[post.id] = media.public_image_dict()
    return photos_by_post


def _query_year_plates():
    time_expr = semantic_time_expression()
    calendar_time = community_time(time_expr)
    year_expr = extract("year", calendar_time)
    month_expr = extract("month", calendar_time)
    day_expr = extract("day", calendar_time)
    stmt = (
        public_album_images()
        .add_columns(year_expr, month_expr, day_expr)
        .order_by(
            year_expr.desc(),
            time_expr.desc(),
            Post.id.desc(),
            case((Media.id == Post.cover_media_id, 0), else_=1),
            *gallery_order(),
        )
    )
    plates = {}
    seen_posts = {}
    fallbacks = {}
    for media, post, slug, bucket_year, bucket_month, bucket_day in db.session.execute(stmt):
        if bucket_year is None or bucket_month is None or bucket_day is None:
            continue
        key = str(int(bucket_year))
        year_list = plates.setdefault(key, [])
        if len(year_list) >= 2:
            continue
        used_posts = seen_posts.setdefault(key, set())
        plate = _serialize_year_plate(media, post, slug, bucket_month, bucket_day)
        if post.id not in used_posts:
            used_posts.add(post.id)
            year_list.append(plate)
        elif key not in fallbacks:
            fallbacks[key] = plate

    for key, fallback in fallbacks.items():
        if len(plates.get(key, [])) == 1:
            plates[key].append(fallback)
    return plates


@bp.get("")
@bp.get("/<int:year>")
@bp.get("/<int:year>/<int:month>")
@reader_required
def archive(year=None, month=None):
    args = parse_pagination(default_size=30)
    if not args:
        return error_response("VALIDATION_ERROR", "分页参数不合法。", 422)
    if year is not None and not 1 <= year <= 9999:
        return error_response("VALIDATION_ERROR", "year 不合法。", 422)
    if month is not None and not 1 <= month <= 12:
        return error_response("VALIDATION_ERROR", "month 不合法。", 422)
    page, size = args
    time_expr = semantic_time_expression()
    calendar_time = community_time(time_expr)
    year_expr = extract("year", calendar_time)
    month_expr = extract("month", calendar_time)
    base = public_post_entries().add_columns(year_expr, month_expr)
    stmt = base
    if year is not None:
        stmt = stmt.where(year_expr == year)
    if month is not None:
        stmt = stmt.where(month_expr == month)
    total = db.session.scalar(stmt.with_only_columns(func.count(Post.id)))
    offset = (page - 1) * size
    rows = []
    if offset < total:
        rows = db.session.execute(
            stmt.options(joinedload(Post.category))
            .order_by(time_expr.desc(), Post.id.desc())
            .offset(offset)
            .limit(size)
        ).all()

    facet_stmt = (
        base.with_only_columns(year_expr, month_expr, func.count(Post.id))
        .group_by(year_expr, month_expr)
        .order_by(year_expr.desc(), month_expr.desc())
    )
    facets = [
        {"year": bucket_year, "month": bucket_month, "count": count}
        for bucket_year, bucket_month, count in db.session.execute(facet_stmt)
        if bucket_year is not None and bucket_month is not None
    ]
    photos_by_post = _query_post_real_photos([post.id for post, *_ in rows])
    items = [
        {
            **serialize_public_post_entry(post, slug),
            "year": bucket_year,
            "month": bucket_month,
            "category": public_category(post),
            "photo": photos_by_post.get(post.id),
        }
        for post, slug, bucket_year, bucket_month in rows
    ]
    return success_response(
        {"items": items, "month_facets": facets, "year_plates": _query_year_plates()},
        meta=pagination_meta(page, size, total),
    )
