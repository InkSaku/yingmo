import math
import re

from sqlalchemy import func, or_
from sqlalchemy.orm import joinedload, load_only, selectinload

from app.access import readable_post_predicate
from app.common.markdown import MEDIA_PLACEHOLDER_RE, render_safe_markdown_document
from app.common.time import isoformat_utc
from app.extensions import db
from app.models import ArticleSlug, Media, MediaKind, Post, PostType, User
from app.models.media import gallery_order
from app.posts.body import article_opening_html, is_short_essay, plain_excerpt
from app.posts.service import current_article_slug, current_article_slugs


MARKDOWN_TOKEN_RE = re.compile(r"[`*_#>\[\](){}!|~-]+")
CJK_RE = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]")
LATIN_WORD_RE = re.compile(r"[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*")
BROWSE_EXCERPT_SOURCE_LIMIT = 500


def estimate_reading_minutes(body):
    """Estimate mixed Chinese/Latin Article reading time without storing derived data."""
    text = MARKDOWN_TOKEN_RE.sub(" ", body or "")
    cjk_count = len(CJK_RE.findall(text))
    latin_words = len(LATIN_WORD_RE.findall(text))
    if cjk_count == 0 and latin_words == 0:
        return 0
    return max(1, math.ceil(cjk_count / 300 + latin_words / 200))


def public_post_entries():
    return (
        db.select(Post, ArticleSlug.slug)
        .outerjoin(ArticleSlug, ArticleSlug.current_post_id == Post.id)
        .where(
            readable_post_predicate(None),
            or_(Post.post_type == PostType.NOTE.value, ArticleSlug.current_post_id.is_not(None)),
        )
    )


def public_article_reference(post, slug):
    data = {
        "id": post.id,
        "title": post.title,
        "slug": slug,
        "url": f"/posts/{slug}",
        "published_at": isoformat_utc(post.published_at),
        "show_location": post.show_location,
    }
    if post.show_location:
        data.update(location=post.location, mood=post.mood)
    return data


def public_category(post):
    category = post.category
    if category is None or not category.is_active:
        return None
    return {"id": category.id, "name": category.name, "slug": category.slug}


_public_category = public_category


def _public_tags(post):
    return [
        {"id": tag.id, "name": tag.name, "slug": tag.slug}
        for tag in sorted(post.tags, key=lambda item: (item.name.lower(), item.id))
        if tag.is_active
    ]


def serialize_public_article(post, slug, cover=None, *, photos=None):
    data = public_article_reference(post, slug)
    rendered = None
    has_summary = bool(post.summary and post.summary.strip())
    if post.content_format == "markdown" and (photos is not None or not has_summary):
        rendered = render_safe_markdown_document(post.body)
    resolved_cover = cover if cover and cover.bound_id == post.id else None
    rendered_html = rendered["html"] if rendered else None
    data.update(
        summary=post.summary,
        content_excerpt=plain_excerpt(
            post, BROWSE_EXCERPT_SOURCE_LIMIT, rendered_html=rendered_html,
        ),
        cover_media=resolved_cover.public_image_dict() if resolved_cover else None,
        reading_minutes=estimate_reading_minutes(post.body),
        category=_public_category(post),
        is_short=is_short_essay(post, resolved_cover, rendered_html=rendered_html),
    )
    if photos is None:
        data["opening_html"] = (
            article_opening_html(rendered_html, has_cover=resolved_cover is not None)
            if rendered_html else ""
        )
    else:
        if rendered is not None:
            data.update(rendered_html=rendered["html"], outline=rendered["outline"])
        else:
            data["body"] = post.body
        data["content_format"] = post.content_format
        data["bound_media"] = [photo.public_image_dict() for photo in photos]
        data["tags"] = _public_tags(post)
    return data


def public_note_reference(post):
    data = {
        "id": post.id,
        "title": post.title,
        "post_type": PostType.NOTE.value,
        "url": f"/notes/{post.id}",
        "published_at": isoformat_utc(post.published_at),
        "semantic_time": isoformat_utc(post.semantic_time),
        "show_location": post.show_location,
    }
    if post.show_location:
        data.update(location=post.location, mood=post.mood)
    return data


def serialize_public_post_entry(post, slug, *, hit=None):
    """hit(post, rendered_html) 给搜索结果补上命中片段（D-143），与摘要共用同一次渲染。"""
    if post.post_type == PostType.ARTICLE.value:
        reference = public_article_reference(post, slug)
    else:
        reference = public_note_reference(post)
    rendered_html = None
    if hit and post.body and post.content_format == "markdown":
        rendered_html = render_safe_markdown_document(post.body)["html"]
    data = {
        **reference,
        "post_type": post.post_type,
        "semantic_time": reference.get("semantic_time", reference["published_at"]),
        "content_excerpt": plain_excerpt(post, BROWSE_EXCERPT_SOURCE_LIMIT, rendered_html=rendered_html),
    }
    if hit:
        data["search_hit"] = hit(post, rendered_html)
    return data


def serialize_public_post_page(statement, page, size, total, *, timestamp=Post.published_at, hit=None):
    offset = (page - 1) * size
    if offset >= total:
        return []
    rows = db.session.execute(
        statement.order_by(timestamp.desc(), Post.id.desc()).offset(offset).limit(size)
    )
    return [serialize_public_post_entry(post, slug, hit=hit) for post, slug in rows]


def serialize_public_note(post, photos, *, detail=False):
    data = public_note_reference(post)
    if not detail:
        data.update(
            content_excerpt=plain_excerpt(post, BROWSE_EXCERPT_SOURCE_LIMIT),
            display_media=photos[0].public_image_dict() if photos else None,
            visual_count=len(photos),
        )
        return data

    markdown = post.content_format == "markdown"
    inline = [photo for photo in photos if markdown and photo.shown_in_body]
    inline_ids = {photo.id for photo in inline}
    return {
        **data,
        "rendered_html": render_safe_markdown_document(post.body, preserve_line_breaks=True)["html"] if markdown else None,
        "body": None if markdown else MEDIA_PLACEHOLDER_RE.sub("", post.body or ""),
        "bound_media": [photo.public_image_dict() for photo in inline],
        "gallery_media": [photo.public_image_dict() for photo in photos if photo.id not in inline_ids],
        "external_video_url": post.external_video_url,
        "tags": _public_tags(post),
    }


def first_display_media(posts):
    """Return the first active visual bound to each Note, in stable binding order."""
    note_ids = [
        post.id for post in posts
        if post.post_type == PostType.NOTE.value and not _active_media(post.cover_media)
    ]
    if not note_ids:
        return {}
    rows = db.session.scalars(
        db.select(Media).where(
            Media.bound_type == "post",
            Media.bound_id.in_(note_ids),
            Media.kind.in_((MediaKind.IMAGE, MediaKind.LIVE_PHOTO_IMAGE)),
            Media.status == "active",
            Media.deleted_at.is_(None),
        ).order_by(Media.bound_id.asc(), *gallery_order())
    ).all()
    result = {}
    for media in rows:
        result.setdefault(media.bound_id, media)
    return result


def _active_media(media):
    return bool(media and media.status == "active" and media.deleted_at is None)


def _preload_browse_relations(posts):
    """Fill unloaded relationships in place, whatever the caller's query eager-loaded."""
    db.session.execute(
        db.select(Post).options(
            load_only(Post.id),
            joinedload(Post.author),
            joinedload(Post.category),
            joinedload(Post.cover_media),
            selectinload(Post.tags),
        ).where(Post.id.in_([post.id for post in posts]))
    ).unique().scalars().all()
    db.session.scalars(
        db.select(User).options(selectinload(User.avatar_media)).where(
            User.id.in_({post.author_id for post in posts}),
        )
    ).all()


def note_visual_counts(posts):
    """Count each Note's active images and Live Photos (one per pair) for list badges."""
    note_ids = [post.id for post in posts if post.post_type == PostType.NOTE.value]
    if not note_ids:
        return {}
    rows = db.session.execute(
        db.select(Media.bound_id, func.count(Media.id)).where(
            Media.bound_type == "post",
            Media.bound_id.in_(note_ids),
            Media.kind.in_((MediaKind.IMAGE, MediaKind.LIVE_PHOTO_IMAGE)),
            Media.status == "active",
            Media.deleted_at.is_(None),
        ).group_by(Media.bound_id)
    ).all()
    return {bound_id: count for bound_id, count in rows}


def serialize_browse_post(post, *, display_media=None, slugs=None, visual_counts=None):
    data = post.to_dict(include_body=False)
    data["content_excerpt"] = (post.summary or post.body or "")[:BROWSE_EXCERPT_SOURCE_LIMIT]
    if post.post_type == PostType.ARTICLE.value:
        slug = slugs.get(post.id) if slugs is not None else current_article_slug(post.id)
        data["slug"] = slug or post.slug_candidate
        data["reading_minutes"] = estimate_reading_minutes(post.body)
    else:
        data["reading_minutes"] = None

    selected_media = post.cover_media if _active_media(post.cover_media) else (display_media or {}).get(post.id)
    data["display_media"] = selected_media.to_dict() if selected_media else None
    # 列表缩略图只显示第一张；随记另给出图片总数（Live Photo 按一组计），前端据此标出“共几张”。
    if post.post_type == PostType.NOTE.value and visual_counts is not None:
        data["visual_count"] = visual_counts.get(post.id, 0)
    return data


def serialize_browse_posts(posts):
    if not posts:
        return []
    _preload_browse_relations(posts)
    media = first_display_media(posts)
    visual_counts = note_visual_counts(posts)
    slugs = current_article_slugs([post.id for post in posts if post.post_type == PostType.ARTICLE.value])
    return [
        serialize_browse_post(post, display_media=media, slugs=slugs, visual_counts=visual_counts)
        for post in posts
    ]
