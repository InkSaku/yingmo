from flask import Blueprint
from sqlalchemy import extract, func

from app.access import semantic_time_expression
from app.common.auth import reader_required
from app.common.pagination import pagination_meta, parse_pagination
from app.common.responses import error_response, success_response
from app.common.time import community_time
from app.extensions import db
from app.models import Post
from app.posts.browsing import public_post_entries, serialize_public_post_entry

bp = Blueprint("archive", __name__)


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
            stmt.order_by(time_expr.desc(), Post.id.desc()).offset(offset).limit(size)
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
    items = [
        {**serialize_public_post_entry(post, slug), "year": bucket_year, "month": bucket_month}
        for post, slug, bucket_year, bucket_month in rows
    ]
    return success_response({"items": items, "month_facets": facets}, meta=pagination_meta(page, size, total))
