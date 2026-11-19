from sqlalchemy import extract, func
from sqlalchemy.orm import joinedload, selectinload

from app.access import readable_post_predicate, semantic_time_expression
from app.common.time import community_time, community_today, to_community_time
from app.extensions import db
from app.models import Post
from app.posts.browsing import serialize_browse_posts


def on_this_day_data(actor_id, *, page=1, size=20, today=None, include_facets=True):
    # 「今天」与「哪一天写的」都按北京时间算（D-029），否则北京清晨写的记录会落到 UTC 的前一天。
    today = today or community_today()
    time_expr = semantic_time_expression()
    local_expr = community_time(time_expr)
    year_expr = extract("year", local_expr)
    filters = (
        readable_post_predicate(actor_id, include_archived=True),
        extract("month", local_expr) == today.month,
        extract("day", local_expr) == today.day,
        year_expr < today.year,
    )
    stmt = db.select(Post).options(
        joinedload(Post.author),
        joinedload(Post.category),
        joinedload(Post.collection),
        joinedload(Post.cover_media),
        selectinload(Post.tags),
    ).where(*filters)
    total = db.session.scalar(
        db.select(func.count()).select_from(stmt.order_by(None).subquery())
    ) or 0
    rows = db.session.scalars(
        stmt.order_by(year_expr.desc(), time_expr.desc(), Post.id.desc())
        .offset((page - 1) * size).limit(size)
    ).all()
    items = serialize_browse_posts(rows, actor_id=actor_id)
    for post, item in zip(rows, items, strict=True):
        memory_year = to_community_time(post.semantic_time).year
        item["memory_year"] = memory_year
        item["years_ago"] = today.year - memory_year

    year_facets = []
    if include_facets:
        facet_stmt = db.select(
            year_expr.label("year"),
            func.count(Post.id).label("count"),
        ).where(*filters).group_by(year_expr).order_by(year_expr.desc())
        year_facets = [
            {
                "year": int(row.year),
                "years_ago": today.year - int(row.year),
                "count": row.count,
            }
            for row in db.session.execute(facet_stmt)
            if row.year is not None
        ]
    return {
        "date": today.isoformat(),
        "month": today.month,
        "day": today.day,
        "items": items,
        "year_facets": year_facets,
    }, total
