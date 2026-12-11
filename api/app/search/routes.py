from flask import Blueprint, request
from sqlalchemy import func, or_

from app.access import semantic_time_expression
from app.common.pagination import pagination_meta, parse_pagination
from app.common.responses import error_response, success_response
from app.extensions import db
from app.models import Category, Post, PostType, Tag, post_tags
from app.posts.browsing import public_post_entries, serialize_public_post_page
from app.search.hits import search_hit

bp = Blueprint("search", __name__)


def _query_text():
    value = (request.args.get("q") or "").strip()
    return value if 1 <= len(value) <= 100 else None


def _post_search(query):
    return public_post_entries().where(
        or_(
            Post.title.icontains(query, autoescape=True),
            Post.summary.icontains(query, autoescape=True),
            Post.body.icontains(query, autoescape=True),
        )
    )


@bp.get("")
def search():
    q = _query_text()
    args = parse_pagination(default_size=20, max_size=50)
    if q is None:
        return error_response("VALIDATION_ERROR", "q 长度需为 1–100。", 422)
    if not args:
        return error_response("VALIDATION_ERROR", "分页参数不合法。", 422)
    page, size = args
    post_stmt = _post_search(q)
    matches = post_stmt.with_only_columns(Post.id, Post.category_id, Post.post_type).subquery()
    total = db.session.scalar(db.select(func.count()).select_from(matches))
    data = {"posts": [], "category_facets": [], "tag_facets": []}
    if total:
        data["posts"] = serialize_public_post_page(
            post_stmt, page, size, total, timestamp=semantic_time_expression(),
            hit=lambda post, rendered_html: search_hit(post, q, rendered_html=rendered_html),
        )
        count = func.count(matches.c.id).label("count")
        category_rows = db.session.execute(
            db.select(Category.id, Category.name, Category.slug, count)
            .join(matches, matches.c.category_id == Category.id)
            .where(Category.is_active.is_(True), matches.c.post_type == PostType.ARTICLE.value)
            .group_by(Category.id, Category.name, Category.slug)
            .order_by(count.desc(), Category.id)
            .limit(20)
        ).mappings()
        data["category_facets"] = [dict(row) for row in category_rows]

        tag_rows = db.session.execute(
            db.select(Tag.id, Tag.name, Tag.slug, count)
            .join(post_tags, post_tags.c.tag_id == Tag.id)
            .join(matches, matches.c.id == post_tags.c.post_id)
            .where(Tag.is_active.is_(True))
            .group_by(Tag.id, Tag.name, Tag.slug)
            .order_by(count.desc(), Tag.id)
            .limit(20)
        ).mappings()
        data["tag_facets"] = [dict(row) for row in tag_rows]
    return success_response(data, meta=pagination_meta(page, size, total))


@bp.get("/suggestions")
def suggestions():
    q = _query_text()
    if q is None:
        return error_response("VALIDATION_ERROR", "q 长度需为 1–100。", 422)
    titles = db.session.scalars(
        public_post_entries()
        .with_only_columns(Post.title)
        .where(Post.title.icontains(q, autoescape=True))
        .distinct()
        .order_by(Post.title)
        .limit(10)
    ).all()
    return success_response({"post_titles": titles})
