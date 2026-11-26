from datetime import datetime, timezone
import hashlib

from sqlalchemy.exc import IntegrityError

from app.access import readable_post_predicate
from app.common.validation import SLUG_RE, normalize_name, slugify
from app.extensions import db
from app.models import (
    ArticleSlug, Category, Media, Post, PostStatus, PostType, Tag,
)


class DomainError(Exception):
    def __init__(self, code, message, status=400, details=None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status
        self.details = details


def utcnow():
    return datetime.now(timezone.utc)


def begin_post_write():
    connection = db.session.connection()
    if connection.dialect.name == "sqlite" and not connection.connection.driver_connection.in_transaction:
        connection.exec_driver_sql("BEGIN IMMEDIATE")


def current_article_slug(post_id):
    row = db.session.scalar(
        db.select(ArticleSlug).where(
            ArticleSlug.current_post_id == post_id,
        )
    )
    return row.slug if row else None


def resolve_public_article(slug):
    post = db.session.scalar(
        db.select(Post).join(ArticleSlug, ArticleSlug.post_id == Post.id).where(
            ArticleSlug.slug == slug, Post.post_type == PostType.ARTICLE.value, readable_post_predicate(None),
        )
    )
    return post, current_article_slug(post.id) if post else None


def current_article_slugs(post_ids):
    if not post_ids:
        return {}
    return dict(db.session.execute(
        db.select(ArticleSlug.current_post_id, ArticleSlug.slug).where(
            ArticleSlug.current_post_id.in_(post_ids),
        )
    ).tuples().all())


def apply_tags(post, tag_names):
    if tag_names is None:
        return
    if not isinstance(tag_names, list) or len(tag_names) > 20:
        raise DomainError("VALIDATION_ERROR", "tag_names 必须是最多 20 项的数组。", 422)
    tags = []
    seen = set()
    for raw in tag_names:
        if not isinstance(raw, str) or not raw.strip():
            raise DomainError("VALIDATION_ERROR", "Tag 名称不能为空。", 422)
        name = " ".join(raw.strip().split())
        if len(name) > 80:
            raise DomainError("VALIDATION_ERROR", "标签名称最多 80 字。", 422)
        normalized = normalize_name(name)
        if normalized in seen:
            continue
        seen.add(normalized)
        tag = db.session.scalar(db.select(Tag).where(Tag.name_normalized == normalized))
        if tag is None:
            # Keep the savepoint in the post's transaction on SQLite.
            begin_post_write()
            base_slug = slugify(name) or f"tag-{hashlib.sha256(normalized.encode('utf-8')).hexdigest()[:10]}"
            counter = 1
            while tag is None:
                candidate = base_slug if counter == 1 else f"{base_slug}-{counter}"
                if db.session.scalar(db.select(Tag.id).where(Tag.slug == candidate)):
                    counter += 1
                    continue
                try:
                    with db.session.begin_nested():
                        candidate_tag = Tag(name=name, name_normalized=normalized, slug=candidate)
                        db.session.add(candidate_tag)
                        db.session.flush()
                    tag = candidate_tag
                except IntegrityError:
                    tag = db.session.scalar(db.select(Tag).where(Tag.name_normalized == normalized))
                    counter += 1
        if not tag.is_active:
            raise DomainError("VALIDATION_ERROR", f"Tag “{name}” 已停用。", 422)
        tags.append(tag)
    post.tags = tags


def apply_category(post, category_id):
    if category_id is None:
        post.category = None
        return
    if post.post_type != PostType.ARTICLE.value:
        raise DomainError("VALIDATION_ERROR", "Note 不支持 Category。", 422)
    if type(category_id) is not int or not 1 <= category_id <= (1 << 63) - 1:
        raise DomainError("VALIDATION_ERROR", "category_id 必须是有效的分类编号。", 422)
    category = db.session.get(Category, category_id)
    if category is None or not category.is_active:
        raise DomainError("VALIDATION_ERROR", "Category 不存在或已停用。", 422)
    post.category = category


def mark_taxonomy_used(post):
    used_at = utcnow()
    for item in [post.category, *post.tags]:
        if item is not None and item.first_used_at is None:
            item.first_used_at = used_at


def lock_post(post_id):
    return db.session.scalar(
        db.select(Post).where(Post.id == post_id).with_for_update().execution_options(populate_existing=True)
    )


def lock_posts(post_ids):
    ids = sorted({int(post_id) for post_id in post_ids if isinstance(post_id, int) and not isinstance(post_id, bool)})
    if not ids:
        return {}
    rows = db.session.scalars(
        db.select(Post).where(Post.id.in_(ids)).order_by(Post.id.asc())
        .with_for_update().execution_options(populate_existing=True)
    ).all()
    return {post.id: post for post in rows}


def validate_publish(post, requested_slug=None):
    if post.post_type == PostType.ARTICLE.value:
        if not isinstance(post.title, str) or not post.title.strip():
            raise DomainError("VALIDATION_ERROR", "Article 发布时标题必填。", 422)
        if not isinstance(post.body, str) or not post.body.strip():
            raise DomainError("VALIDATION_ERROR", "Article 发布时正文不能为空。", 422)
        return normalize_article_slug(
            requested_slug or post.slug_candidate or current_article_slug(post.id), required=True,
        )
    if post.post_type == PostType.NOTE.value:
        has_body = bool(isinstance(post.body, str) and post.body.strip())
        has_cover = post.cover_media_id is not None
        has_bound_media = db.session.scalar(db.select(Media.id).where(
            Media.bound_type == "post", Media.bound_id == post.id,
            Media.status == "active", Media.deleted_at.is_(None),
        ).limit(1)) is not None
        has_external = bool(post.external_video_url)
        if not (has_body or has_cover or has_bound_media or has_external):
            raise DomainError("VALIDATION_ERROR", "Note 至少需要文字、图片/Live Photo 或外部视频之一。", 422)
        return None
    raise DomainError("VALIDATION_ERROR", "post_type 不合法。", 422)


def reserve_article_slug(post, slug):
    current = db.session.scalar(
        db.select(ArticleSlug).where(
            ArticleSlug.current_post_id == post.id,
        )
    )
    if current and current.slug == slug:
        return
    occupied = db.session.scalar(db.select(ArticleSlug).where(ArticleSlug.slug == slug))
    if occupied and occupied.post_id != post.id:
        raise DomainError("DUPLICATE_RESOURCE", "该 Article Slug 已被占用。", 409)
    now = utcnow()
    if current:
        current.is_current = False
        current.current_post_id = None
        current.retired_at = now
        # Free the database-enforced one-current-slug slot before reactivating
        # an older row for the same Article.
        db.session.flush()
    if occupied and occupied.post_id == post.id:
        occupied.is_current = True
        occupied.current_post_id = post.id
        occupied.retired_at = None
    else:
        db.session.add(ArticleSlug(post_id=post.id, current_post_id=post.id, slug=slug, is_current=True))


def publish_post(post, actor_id, slug=None):
    if post.author_id != actor_id:
        raise DomainError("RESOURCE_NOT_FOUND", "Post 不存在。", 404)
    actual_slug = validate_publish(post, slug)
    if post.post_type == PostType.ARTICLE.value:
        reserve_article_slug(post, actual_slug)
        post.slug_candidate = actual_slug

    if post.published_at is None:
        post.published_at = utcnow()
    post.status = PostStatus.PUBLISHED.value
    mark_taxonomy_used(post)
    return actual_slug


def update_article_slug(post, actor_id, slug):
    if post.author_id != actor_id or post.post_type != PostType.ARTICLE.value:
        raise DomainError("RESOURCE_NOT_FOUND", "Article 不存在。", 404)
    if not post.was_published:
        return
    reserve_article_slug(post, normalize_article_slug(slug, required=True))


def normalize_article_slug(value, *, required=False):
    slug = value.strip().lower() if isinstance(value, str) else ""
    if (value is not None and not isinstance(value, str)) or (
        (required or slug) and (len(slug) > 180 or not SLUG_RE.fullmatch(slug))
    ):
        raise DomainError("VALIDATION_ERROR", "文章网址需使用小写字母、数字和连字符，最多 180 个字符。", 422)
    return slug or None
