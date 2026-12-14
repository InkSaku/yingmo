from collections import Counter

from flask import Blueprint, request
from sqlalchemy import func, or_

from app.access import semantic_time_expression
from app.common.pagination import pagination_meta, parse_pagination
from app.common.responses import error_response, success_response
from app.extensions import db
from app.models import Category, Post, PostType, Tag, post_tags
from app.posts.browsing import public_post_entries, serialize_public_post_entry
from app.search.hits import search_hit

bp = Blueprint("search", __name__)
_IN_CHUNK_SIZE = 500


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


def _category_facets(matched_rows):
    counts = Counter(
        category_id
        for _, category_id, post_type in matched_rows
        if post_type == PostType.ARTICLE.value and category_id is not None
    )
    if not counts:
        return []
    categories = []
    ids = list(counts)
    for start in range(0, len(ids), _IN_CHUNK_SIZE):
        categories.extend(
            db.session.scalars(
                db.select(Category).where(
                    Category.id.in_(ids[start:start + _IN_CHUNK_SIZE]),
                    Category.is_active.is_(True),
                )
            ).all()
        )
    categories.sort(key=lambda item: (-counts[item.id], item.id))
    return [
        {"id": item.id, "name": item.name, "slug": item.slug, "count": counts[item.id]}
        for item in categories[:20]
    ]


def _tag_facets(post_ids):
    if not post_ids:
        return []
    if len(post_ids) <= _IN_CHUNK_SIZE:
        count = func.count(post_tags.c.post_id).label("count")
        rows = db.session.execute(
            db.select(Tag.id, Tag.name, Tag.slug, count)
            .join(post_tags, post_tags.c.tag_id == Tag.id)
            .where(Tag.is_active.is_(True), post_tags.c.post_id.in_(post_ids))
            .group_by(Tag.id, Tag.name, Tag.slug)
            .order_by(count.desc(), Tag.id)
            .limit(20)
        ).mappings()
        return [dict(row) for row in rows]

    counts = Counter()
    tags = {}
    for start in range(0, len(post_ids), _IN_CHUNK_SIZE):
        chunk = post_ids[start:start + _IN_CHUNK_SIZE]
        rows = db.session.execute(
            db.select(Tag.id, Tag.name, Tag.slug, func.count(post_tags.c.post_id))
            .join(post_tags, post_tags.c.tag_id == Tag.id)
            .where(Tag.is_active.is_(True), post_tags.c.post_id.in_(chunk))
            .group_by(Tag.id, Tag.name, Tag.slug)
        )
        for tag_id, name, slug, chunk_count in rows:
            counts[tag_id] += chunk_count
            tags[tag_id] = (name, slug)
    ordered = sorted(counts.items(), key=lambda pair: (-pair[1], pair[0]))[:20]
    return [
        {"id": tag_id, "name": tags[tag_id][0], "slug": tags[tag_id][1], "count": total_count}
        for tag_id, total_count in ordered
    ]


@bp.get("")
def search():
    q = _query_text()
    args = parse_pagination(default_size=20, max_size=50)
    if q is None:
        return error_response("VALIDATION_ERROR", "q 长度需为 1–100。", 422)
    if not args:
        return error_response("VALIDATION_ERROR", "分页参数不合法。", 422)
    page, size = args
    # 一次全文匹配同时产出排序后的命中清单，避免对 MEDIUMTEXT 正文重复执行四次 LIKE 扫描（D-176）。
    matched_rows = db.session.execute(
        _post_search(q)
        .with_only_columns(Post.id, Post.category_id, Post.post_type)
        .order_by(semantic_time_expression().desc(), Post.id.desc())
    ).all()
    total = len(matched_rows)
    data = {"posts": [], "category_facets": [], "tag_facets": []}
    if total:
        offset = (page - 1) * size
        page_ids = [post_id for post_id, _, _ in matched_rows[offset:offset + size]]
        if page_ids:
            by_id = {
                post.id: (post, slug)
                for post, slug in db.session.execute(
                    public_post_entries().where(Post.id.in_(page_ids))
                )
            }
            hit = lambda post, rendered_html: search_hit(post, q, rendered_html=rendered_html)
            data["posts"] = [
                serialize_public_post_entry(*by_id[post_id], hit=hit)
                for post_id in page_ids
                if post_id in by_id
            ]
        data["category_facets"] = _category_facets(matched_rows)
        data["tag_facets"] = _tag_facets([post_id for post_id, _, _ in matched_rows])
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
