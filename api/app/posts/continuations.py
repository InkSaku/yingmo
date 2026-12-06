"""接着写：把系列文章按先后接成一串，同一串统一公开或仅自己可见。"""
from collections import defaultdict
from datetime import timezone

from sqlalchemy import and_, case, or_
from sqlalchemy.orm import joinedload

from app.access import can_read_post, readable_post_predicate
from app.common.time import isoformat_utc
from app.extensions import db
from app.models import ArticleSlug, Media, Post, PostContinuation, PostStatus, PostType, PostVisibility
from app.posts.body import plain_excerpt
from app.posts.browsing import estimate_reading_minutes, public_category
from app.posts.service import DomainError, current_article_slug, current_article_slugs

READABLE_STATES = (PostStatus.PUBLISHED.value, PostStatus.ARCHIVED.value)
EXCERPT_LIMIT = 240
CANDIDATE_DIRECTIONS = ("earlier", "later")


def _active_link(post_id):
    return db.session.scalar(
        db.select(PostContinuation)
        .options(joinedload(PostContinuation.source_post).joinedload(Post.category))
        .where(PostContinuation.post_id == post_id)
    )


def chain_post_ids(post_id):
    """沿接续关系向前后走完，返回同一串的全部 Post ID（至少包含自己）。"""
    seen = {post_id}
    frontier = {post_id}
    while frontier:
        rows = db.session.execute(
            db.select(PostContinuation.post_id, PostContinuation.source_post_id).where(
                or_(
                    PostContinuation.post_id.in_(frontier),
                    PostContinuation.source_post_id.in_(frontier),
                ),
            )
        ).all()
        frontier = {post for row in rows for post in row} - seen
        seen |= frontier
    return seen


def _published_chain_members(post):
    """这一串里除自己外未删除且已发布/归档的文章。"""
    others = chain_post_ids(post.id) - {post.id}
    if not others:
        return []
    return db.session.scalars(
        db.select(Post).where(
            Post.id.in_(others),
            Post.deleted_at.is_(None),
            Post.status.in_(READABLE_STATES),
        ).order_by(Post.id.asc())
    ).all()


def _open_to_all(posts):
    return any(item.visibility == PostVisibility.PUBLIC.value for item in posts)


def _post_url(post, *, slug=None):
    if post.post_type == PostType.ARTICLE.value:
        resolved = slug if slug is not None else (current_article_slug(post.id) or post.slug_candidate)
        return resolved, f"/posts/{resolved}" if resolved else None
    return None, None


def post_reference(post, *, slug=None):
    resolved_slug, url = _post_url(post, slug=slug)
    return {
        "id": post.id,
        "post_type": post.post_type,
        "title": post.title,
        "slug": resolved_slug,
        "url": url,
        "content_excerpt": plain_excerpt(post, EXCERPT_LIMIT),
        "published_at": isoformat_utc(post.published_at),
    }


def post_preview(source, actor_id, *, slug=None):
    """游客仅能看到公开且已发布文章；草稿/私密/已删除一律不泄露标题、摘录或网址。"""
    include_archived = actor_id is not None
    if source is None or not can_read_post(actor_id, source, include_archived=include_archived):
        return {"state": "unavailable"}
    return {
        "state": "available",
        **post_reference(source, slug=slug),
    }


def continuation_previews(posts, actor_id):
    """列表行用：批量读取来源预览，避免 N+1 查询。"""
    ids = [post.id for post in posts]
    if not ids:
        return {}
    links = db.session.scalars(
        db.select(PostContinuation)
        .options(joinedload(PostContinuation.source_post))
        .where(PostContinuation.post_id.in_(ids))
    ).all()
    if not links:
        return {}
    slugs = current_article_slugs([
        link.source_post_id for link in links
        if link.source_post and link.source_post.post_type == PostType.ARTICLE.value
    ])
    return {
        link.post_id: post_preview(link.source_post, actor_id, slug=slugs.get(link.source_post_id))
        for link in links
    }


def continuation_chains(posts, actor_id=None):
    """列表页装订连载用（D-072）：批量展开每篇所属的可读公开文章接续链（少于两篇不返回）。"""
    seed_ids = [post.id for post in posts]
    if not seed_ids:
        return {}
    initial_edges = db.session.execute(
        db.select(PostContinuation.post_id, PostContinuation.source_post_id).where(
            or_(
                PostContinuation.post_id.in_(seed_ids),
                PostContinuation.source_post_id.in_(seed_ids),
            ),
        )
    ).all()
    if not initial_edges:
        return {}

    adj = defaultdict(set)
    seen = set()
    for post_id, source_id in initial_edges:
        adj[post_id].add(source_id)
        adj[source_id].add(post_id)
        seen.add(post_id)
        seen.add(source_id)

    frontier = set(seen)
    while frontier:
        rows = db.session.execute(
            db.select(PostContinuation.post_id, PostContinuation.source_post_id).where(
                or_(
                    PostContinuation.post_id.in_(frontier),
                    PostContinuation.source_post_id.in_(frontier),
                ),
            )
        ).all()
        next_frontier = set()
        for post_id, source_id in rows:
            adj[post_id].add(source_id)
            adj[source_id].add(post_id)
            if post_id not in seen:
                seen.add(post_id)
                next_frontier.add(post_id)
            if source_id not in seen:
                seen.add(source_id)
                next_frontier.add(source_id)
        frontier = next_frontier

    readable_rows = db.session.execute(
        db.select(Post, ArticleSlug.slug)
        .options(joinedload(Post.category))
        .join(ArticleSlug, ArticleSlug.current_post_id == Post.id)
        .where(
            Post.id.in_(seen),
            Post.post_type == PostType.ARTICLE.value,
            readable_post_predicate(actor_id, include_archived=(actor_id is not None)),
        )
        .order_by(Post.published_at.asc(), Post.id.asc())
    ).all()
    readable_by_id = {post.id: (post, slug) for post, slug in readable_rows}
    if len(readable_by_id) < 2:
        return {}

    cover_ids = {post.cover_media_id for post, _ in readable_rows if post.cover_media_id is not None}
    covers = {}
    if cover_ids:
        from app.media_memory import public_post_images
        covers = {
            photo.id: photo
            for photo in db.session.scalars(public_post_images().where(Media.id.in_(cover_ids)))
        }

    seed_set = set(seed_ids)
    visited = set()
    result = {}
    for start_id in seed_ids:
        if start_id not in adj or start_id in visited:
            continue
        stack = [start_id]
        component = set()
        while stack:
            node = stack.pop()
            if node in visited:
                continue
            visited.add(node)
            component.add(node)
            stack.extend(adj[node] - visited)

        members = [
            readable_by_id[post.id]
            for post, _ in readable_rows
            if post.id in component
        ]
        if len(members) < 2:
            continue
        serialized = [
            {
                "id": item.id,
                "title": item.title,
                "slug": item_slug,
                "url": f"/posts/{item_slug}",
                "published_at": isoformat_utc(item.published_at),
                "reading_minutes": estimate_reading_minutes(item.body),
                "category": public_category(item),
                "cover_media": (
                    covers[item.cover_media_id].public_image_dict()
                    if item.cover_media_id in covers and covers[item.cover_media_id].bound_id == item.id
                    else None
                ),
            }
            for item, item_slug in members
        ]
        series_payload = {
            "id": members[0][0].id,
            "members": serialized,
        }
        for item, _ in members:
            if item.id in seed_set:
                result[item.id] = series_payload
    return result


def _later_posts(post, actor_id):
    seen = {post.id}
    frontier = {post.id}
    later = set()
    while frontier:
        found = set(db.session.scalars(
            db.select(PostContinuation.post_id).where(PostContinuation.source_post_id.in_(frontier))
        ).all())
        frontier = found - seen
        seen |= frontier
        later |= frontier
    if not later:
        return []
    return db.session.scalars(
        db.select(Post).where(
            Post.id.in_(later),
            readable_post_predicate(actor_id, include_archived=(actor_id is not None)),
        ).order_by(Post.published_at.asc(), Post.id.asc())
    ).all()


def can_continue(post, actor_id):
    """是否可以以这篇文章为来源新开一篇「接着写」。"""
    return bool(
        post is not None
        and actor_id is not None
        and post.deleted_at is None
        and post.author_id == actor_id
        and post.status in READABLE_STATES
        and post.published_at is not None
    )


def can_manage_continuations(post, actor_id):
    """草稿与已发布文章都能配置或解除「接着写」来源。"""
    return bool(
        post is not None
        and actor_id is not None
        and post.deleted_at is None
        and post.author_id == actor_id
    )


def _chain_posts(post, actor_id):
    """按发布先后返回同一接续链里当前用户可读的全部文章（少于两篇返回空列表）。"""
    ids = chain_post_ids(post.id)
    if len(ids) < 2:
        return []
    posts = db.session.scalars(
        db.select(Post).where(
            Post.id.in_(ids),
            readable_post_predicate(actor_id, include_archived=(actor_id is not None)),
        ).order_by(Post.published_at.asc(), Post.id.asc())
    ).all()
    return posts if len(posts) >= 2 else []


def _source_real_photo(source):
    """取原帖首张可读实拍（封面优先，沿用相册口径，排除插画、Notebook 图表与未公开媒体）。"""
    from app.media_memory import public_album_images

    stmt = (
        public_album_images()
        .where(Post.id == source.id)
        .order_by(
            case((Media.id == Post.cover_media_id, 0), else_=1),
            Media.id.asc(),
        )
        .limit(1)
    )
    row = db.session.execute(stmt).first()
    return row[0].public_image_dict() if row else None


def source_card_preview(source, actor_id, *, slug=None):
    """正文下方原帖预览卡数据：在基础预览上补充启用分类、阅读时长与可读实拍图。"""
    preview = post_preview(source, actor_id, slug=slug)
    if preview["state"] != "available":
        return preview
    return {
        **preview,
        "category": public_category(source),
        "reading_minutes": estimate_reading_minutes(source.body),
        "photo": _source_real_photo(source),
    }


def continuation_detail(post, actor_id):
    link = _active_link(post.id)
    later = _later_posts(post, actor_id)
    chain = _chain_posts(post, actor_id)
    slugs = current_article_slugs([
        item.id for item in (*later, *chain) if item.post_type == PostType.ARTICLE.value
    ])
    return {
        "source": source_card_preview(link.source_post, actor_id) if link else None,
        "later": [post_reference(item, slug=slugs.get(item.id)) for item in later],
        "chain": [post_reference(item, slug=slugs.get(item.id)) for item in chain],
        "can_continue": can_continue(post, actor_id),
    }


def continuation_management(post):
    """写作后台用：来源、后续文章、是否可继续、这一串的已发布成员和当前读者范围。"""
    link = _active_link(post.id)
    members = _published_chain_members(post)
    later = _later_posts(post, post.author_id)
    article_ids = [
        item.id for item in (*members, *later)
        if item.post_type == PostType.ARTICLE.value
    ]
    slugs = current_article_slugs(article_ids)
    scope_posts = [post, *members] if post.status in READABLE_STATES else members
    return {
        "is_continuation": link is not None,
        "can_continue": can_continue(post, post.author_id),
        "source": source_card_preview(link.source_post, post.author_id) if link else None,
        "later": [post_reference(item, slug=slugs.get(item.id)) for item in later],
        "chain_visibility": (
            PostVisibility.PUBLIC.value
            if _open_to_all(scope_posts)
            else PostVisibility.PRIVATE.value
        ),
        "chain_posts": [
            {**post_reference(item, slug=slugs.get(item.id)), "visibility": item.visibility}
            for item in members
        ],
    }


def posts_in_chains(post_ids):
    ids = list(post_ids)
    if not ids:
        return set()
    rows = db.session.execute(
        db.select(PostContinuation.post_id, PostContinuation.source_post_id).where(
            or_(PostContinuation.post_id.in_(ids), PostContinuation.source_post_id.in_(ids)),
        )
    ).all()
    return {post for row in rows for post in row} & set(ids)


def create_continuation_draft(source, actor):
    """调用方已持有原帖行锁；同一篇已有未删除续写草稿时幂等返回。"""
    if source is None or source.deleted_at is not None or not can_read_post(actor.id, source, include_archived=True):
        raise DomainError("RESOURCE_NOT_FOUND", "Post 不存在。", 404)
    if source.author_id != actor.id or not can_continue(source, actor.id):
        raise DomainError("PERMISSION_DENIED", "只能接着自己已发布的文章继续写。", 403)

    existing = db.session.scalar(
        db.select(Post)
        .join(PostContinuation, PostContinuation.post_id == Post.id)
        .where(
            PostContinuation.source_post_id == source.id,
            PostContinuation.author_id == actor.id,
            Post.status == PostStatus.DRAFT.value,
            Post.deleted_at.is_(None),
        )
        .order_by(Post.id.desc())
        .limit(1)
    )
    if existing is not None:
        return existing, False

    visibility = (
        PostVisibility.PUBLIC.value
        if _open_to_all([source, *_published_chain_members(source)])
        else PostVisibility.PRIVATE.value
    )
    draft = Post(
        author_id=actor.id,
        post_type=source.post_type,
        status=PostStatus.DRAFT.value,
        visibility=visibility,
    )
    db.session.add(draft)
    db.session.flush()
    db.session.add(PostContinuation(post_id=draft.id, source_post_id=source.id, author_id=actor.id))
    return draft, True


def guard_continuation_patch(post, data):
    """保存时校验：系列中已发布文章统一改可见范围；公开串的草稿保持公开。"""
    if post.was_published:
        if (
            "visibility" in data
            and data["visibility"] != post.visibility
            and _published_chain_members(post)
        ):
            raise DomainError(
                "CONTINUATION_CHAIN_VISIBILITY",
                "同一串文章的可见范围需一起修改，请在发布设置里操作。",
                409,
            )
        return
    if _active_link(post.id) is None:
        return
    if data.get("visibility") == PostVisibility.PRIVATE.value and _open_to_all(_published_chain_members(post)):
        data["visibility"] = PostVisibility.PUBLIC.value


def _set_visibility(post, visibility):
    if post.visibility == visibility:
        return False
    from app.posts.revisions import create_revision, snapshot_post

    before = snapshot_post(post) if post.was_published else None
    source_edit_version = post.edit_version
    post.visibility = visibility
    if before is not None:
        create_revision(post, before, ["visibility"], source_edit_version=source_edit_version)
    return True


def _chain_label(post, *, slug=None):
    resolved_slug, url = _post_url(post, slug=slug)
    return {
        "id": post.id,
        "post_type": post.post_type,
        "title": post.title,
        "slug": resolved_slug,
        "url": url,
        "content_excerpt": plain_excerpt(post, EXCERPT_LIMIT),
    }


def prepare_continuation_publish(post, *, confirm_widen=False):
    """首次发布接着写的草稿时取可见范围并集；同串私密文章一并公开前需确认。"""
    if post.was_published or _active_link(post.id) is None:
        return
    members = _published_chain_members(post)
    if _open_to_all(members):
        post.visibility = PostVisibility.PUBLIC.value
        return
    if post.visibility != PostVisibility.PUBLIC.value or not members:
        return
    if confirm_widen is not True:
        slugs = current_article_slugs([item.id for item in members if item.post_type == PostType.ARTICLE.value])
        raise DomainError(
            "CONTINUATION_WIDEN_CONFIRM",
            "公开这篇后，同一串里仅自己可见的文章也会一并公开，请确认后再发布。",
            409,
            details={"posts": [_chain_label(item, slug=slugs.get(item.id)) for item in members]},
        )
    for item in members:
        _set_visibility(item, PostVisibility.PUBLIC.value)


def set_chain_visibility(post, actor_id, visibility, *, include_current=True, confirm_widen=True):
    """整串一起改可见范围；调用方已按 ID 升序锁住整串。"""
    if visibility not in (PostVisibility.PUBLIC.value, PostVisibility.PRIVATE.value):
        raise DomainError("VALIDATION_ERROR", "visibility 仅支持 public/private。", 422)
    ids = chain_post_ids(post.id)
    if len(ids) < 2:
        raise DomainError("VALIDATION_ERROR", "这篇文章不在系列串联里。", 422)
    members = db.session.scalars(
        db.select(Post).where(Post.id.in_(ids), Post.deleted_at.is_(None)).order_by(Post.id.asc())
    ).all()
    if any(item.author_id != actor_id for item in members):
        raise DomainError("PERMISSION_DENIED", "无法修改不属于自己的文章。", 403)
    if visibility == PostVisibility.PUBLIC.value and not confirm_widen:
        private = [item for item in members if item.status in READABLE_STATES and item.visibility == PostVisibility.PRIVATE.value]
        if private:
            slugs = current_article_slugs([item.id for item in private])
            raise DomainError(
                "CONTINUATION_WIDEN_CONFIRM",
                "保存后，以下文章会一起改为公开。请在发布设置确认。",
                409,
                details={"posts": [_chain_label(item, slug=slugs.get(item.id)) for item in private]},
            )
    return sum(
        1 for item in members if (include_current or item.id != post.id) and _set_visibility(item, visibility)
    )


def discard_draft_link(post_id):
    db.session.execute(db.delete(PostContinuation).where(PostContinuation.post_id == post_id))


def _moment(post):
    """发布时间统一为无时区 UTC 比较，同毫秒按 ID 分先后，保证严格全序、杜绝成环。"""
    value = post.published_at
    if value is not None and value.tzinfo is not None:
        value = value.astimezone(timezone.utc).replace(tzinfo=None)
    return value, post.id


def _published_posts(ids):
    if not ids:
        return []
    return db.session.scalars(
        db.select(Post).where(
            Post.id.in_(ids),
            Post.deleted_at.is_(None),
            Post.status.in_(READABLE_STATES),
        ).order_by(Post.id.asc())
    ).all()


def link_candidates(post, actor_id, direction, query, page, size):
    """返回作者尚未加入本串的已发布/归档文章，供弹窗选择串联。"""
    if post.status == PostStatus.DRAFT.value and direction == "later":
        return [], 0

    stmt = db.select(Post).where(
        Post.author_id == actor_id,
        Post.post_type == post.post_type,
        readable_post_predicate(actor_id, include_archived=True),
        Post.published_at.is_not(None),
        Post.id.not_in(chain_post_ids(post.id)),
    )
    if post.status != PostStatus.DRAFT.value:
        before = or_(
            Post.published_at < post.published_at,
            and_(Post.published_at == post.published_at, Post.id < post.id),
        )
        stmt = stmt.where(before if direction == "earlier" else ~before)

    if query:
        stmt = stmt.where(or_(
            Post.title.contains(query, autoescape=True),
            Post.body.contains(query, autoescape=True),
        ))
    total = db.session.scalar(db.select(db.func.count()).select_from(stmt.order_by(None).subquery())) or 0
    order = (
        (Post.published_at.desc(), Post.id.desc()) if direction == "earlier"
        else (Post.published_at.asc(), Post.id.asc())
    )
    rows = db.session.scalars(stmt.order_by(*order).offset((page - 1) * size).limit(size)).all()

    taken = {}
    if direction == "later" and rows:
        links = db.session.scalars(
            db.select(PostContinuation)
            .options(joinedload(PostContinuation.source_post))
            .where(PostContinuation.post_id.in_([row.id for row in rows]))
        ).all()
        source_slugs = current_article_slugs([
            link.source_post_id for link in links
            if link.source_post and link.source_post.post_type == PostType.ARTICLE.value
        ])
        taken = {
            link.post_id: post_preview(link.source_post, actor_id, slug=source_slugs.get(link.source_post_id))
            for link in links
        }

    row_slugs = current_article_slugs([row.id for row in rows if row.post_type == PostType.ARTICLE.value])
    items = [{
        **post_reference(row, slug=row_slugs.get(row.id)),
        "visibility": row.visibility,
        "continues": taken.get(row.id),
    } for row in rows]
    return items, total


def link_existing(post, target, actor_id, *, confirm_widen=False):
    """接上已有文章：已发布文章按发布时间判前后；草稿始终作为后篇，不提前放大前篇可见性。"""
    if not can_manage_continuations(post, actor_id):
        raise DomainError("RESOURCE_NOT_FOUND", "Post 不存在。", 404)
    if (
        target is not None
        and target.id != post.id
        and target.author_id == actor_id
        and target.deleted_at is None
        and target.status == PostStatus.DRAFT.value
    ):
        raise DomainError("VALIDATION_ERROR", "只能接上已经发布过的文章。", 422)
    if target is None or target.id == post.id or not can_continue(target, actor_id):
        raise DomainError("RESOURCE_NOT_FOUND", "要接上的文章不存在。", 404)
    if target.post_type != post.post_type:
        raise DomainError("VALIDATION_ERROR", "只能接上同一类型的文章。", 422)

    chain = chain_post_ids(post.id)
    if target.id in chain:
        raise DomainError("CONTINUATION_ALREADY_CHAINED", "这两篇已经在同一串里。", 409)

    if post.status == PostStatus.DRAFT.value:
        later, earlier = post, target
    else:
        later, earlier = (post, target) if _moment(target) < _moment(post) else (target, post)

    if _active_link(later.id) is not None:
        message = (
            "这篇已经接着别的文章写。要换一篇，先取消接续。" if later is post
            else "那篇已经接着别的文章写，每篇只能接一篇。"
        )
        raise DomainError("CONTINUATION_SOURCE_TAKEN", message, 409)

    combined_ids = chain | chain_post_ids(target.id)
    members = _published_posts(combined_ids)
    if post.status == PostStatus.DRAFT.value:
        # 草稿接上来源时先跟随来源串：公开串同步草稿为公开，私密串保持草稿私密，待发布时再确认放大。
        post.visibility = (
            PostVisibility.PUBLIC.value if _open_to_all(members)
            else PostVisibility.PRIVATE.value
        )
    elif _open_to_all(members):
        narrow = [item for item in members if item.visibility != PostVisibility.PUBLIC.value]
        if narrow and confirm_widen is not True:
            slugs = current_article_slugs([item.id for item in narrow if item.post_type == PostType.ARTICLE.value])
            raise DomainError(
                "CONTINUATION_WIDEN_CONFIRM",
                "接上后，下面这些仅自己可见的文章也会一并公开，请确认后再接上。",
                409,
                details={"posts": [_chain_label(item, slug=slugs.get(item.id)) for item in narrow]},
            )
        for item in narrow:
            _set_visibility(item, PostVisibility.PUBLIC.value)
        # 同步这一串上尚未发布的草稿。
        for item in db.session.scalars(
            db.select(Post).where(
                Post.id.in_(combined_ids),
                Post.status == PostStatus.DRAFT.value,
                Post.deleted_at.is_(None),
            )
        ).all():
            item.visibility = PostVisibility.PUBLIC.value

    db.session.add(PostContinuation(post_id=later.id, source_post_id=earlier.id, author_id=actor_id))
    db.session.flush()
    return later, earlier


def unlink_source(post, actor_id):
    """取消接续：断开当前文章与上一篇的关系；已公开文章不自动改回私密。"""
    if not can_manage_continuations(post, actor_id):
        raise DomainError("RESOURCE_NOT_FOUND", "Post 不存在。", 404)
    link = _active_link(post.id)
    if link is None:
        raise DomainError("CONTINUATION_NOT_LINKED", "这篇没有接着别的文章写。", 409)
    db.session.delete(link)
    db.session.flush()
