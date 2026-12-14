from flask import Blueprint
from sqlalchemy import case, extract, func
from sqlalchemy.orm import joinedload

from app.access import semantic_time_expression
from app.common.pagination import pagination_meta, parse_pagination
from app.common.responses import error_response, success_response
from app.common.time import community_time
from app.extensions import db
from app.media_memory import public_album_images
from app.models import ArticleSlug, Media, Post, PostType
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
    cover_first = case((Media.id == Post.cover_media_id, 0), else_=1)
    # 窗口函数在库内直接收敛为每年最多两张实拍（优先不同篇目，同篇仅作兜底），避免全表拉入 Python（D-176）。
    per_post_rank = func.row_number().over(
        partition_by=(year_expr, Post.id),
        order_by=(cover_first, *gallery_order()),
    )
    ranked_posts = (
        public_album_images()
        .with_only_columns(
            Media.id.label("media_id"),
            Post.id.label("post_id"),
            ArticleSlug.slug.label("slug"),
            year_expr.label("bucket_year"),
            month_expr.label("bucket_month"),
            day_expr.label("bucket_day"),
            time_expr.label("entry_time"),
            per_post_rank.label("post_rank"),
        )
        .where(year_expr.is_not(None), month_expr.is_not(None), day_expr.is_not(None))
        .subquery()
    )
    per_year_rank = func.row_number().over(
        partition_by=ranked_posts.c.bucket_year,
        order_by=(ranked_posts.c.post_rank.asc(), ranked_posts.c.entry_time.desc(), ranked_posts.c.post_id.desc()),
    )
    ranked_years = (
        db.select(ranked_posts, per_year_rank.label("year_rank"))
        .where(ranked_posts.c.post_rank <= 2)
        .subquery()
    )
    selected = db.session.execute(
        db.select(
            ranked_years.c.media_id,
            ranked_years.c.post_id,
            ranked_years.c.slug,
            ranked_years.c.bucket_year,
            ranked_years.c.bucket_month,
            ranked_years.c.bucket_day,
        )
        .where(ranked_years.c.year_rank <= 2)
        .order_by(ranked_years.c.bucket_year.desc(), ranked_years.c.year_rank.asc())
    ).all()
    if not selected:
        return {}

    media_by_id = {
        media.id: media
        for media in db.session.scalars(
            db.select(Media).where(Media.id.in_({row.media_id for row in selected}))
        )
    }
    posts_by_id = {
        post.id: post
        for post in db.session.scalars(
            db.select(Post).where(Post.id.in_({row.post_id for row in selected}))
        )
    }
    plates = {}
    for row in selected:
        media = media_by_id.get(row.media_id)
        post = posts_by_id.get(row.post_id)
        if media is None or post is None:
            continue
        key = str(int(row.bucket_year))
        plates.setdefault(key, []).append(
            _serialize_year_plate(media, post, row.slug, row.bucket_month, row.bucket_day)
        )
    return plates


@bp.get("")
@bp.get("/<int:year>")
@bp.get("/<int:year>/<int:month>")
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
