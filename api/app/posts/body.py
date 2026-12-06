"""正文派生出的公开信息：读者看得见哪些图，摘要读起来是什么。"""

from sqlalchemy import event, inspect, select
from sqlalchemy.orm import Session

from app.common.markdown import (
    MEDIA_PLACEHOLDER_RE,
    media_ids_in_html,
    media_ids_in_markdown,
    plain_text_from_html,
    render_safe_markdown_document,
)
from app.models import Media, Post


def shown_media_ids(body, content_format):
    if not body:
        return set()
    if content_format == "markdown":
        return media_ids_in_html(render_safe_markdown_document(body)["html"])
    return media_ids_in_markdown(body)


SHORT_ESSAY_MAX_RAW = 80
SHORT_ESSAY_MAX_PLAIN = 45


def plain_body_text(post, limit=None, *, rendered_html=None):
    """取正文里读者看得到的文字（不含代码、公式块、标题、表格、图片占位），不回退摘要。"""
    if not post.body:
        return ""
    if post.content_format == "markdown":
        if rendered_html is None:
            rendered_html = render_safe_markdown_document(post.body)["html"]
        text = plain_text_from_html(rendered_html)
    else:
        lines = (" ".join(line.split()) for line in MEDIA_PLACEHOLDER_RE.sub("", post.body).splitlines())
        text = "\n".join(line for line in lines if line)
    return text if limit is None else text[:limit]


def plain_excerpt(post, limit, *, rendered_html=None):
    """作者写了摘要就用摘要，否则取正文里读者看得到的文字（不含代码、公式块、标题、表格、图片占位）。"""
    if post.summary and post.summary.strip():
        return post.summary.strip()[:limit]
    return plain_body_text(post, limit, rendered_html=rendered_html)


def is_short_essay(post, cover=None, *, rendered_html=None):
    """一句话换气短文：无封面、无正文插图、单段短文本（D-072）。"""
    if cover is not None or post.cover_media_id is not None:
        return False
    raw = (post.body or "").strip()
    if not raw or len(raw) > SHORT_ESSAY_MAX_RAW or "\n" in raw:
        return False
    if MEDIA_PLACEHOLDER_RE.search(raw):
        return False
    if raw.startswith(("#", ">", "```", "~~~", "$$", "- ", "* ", "+ ")):
        return False
    plain = plain_body_text(post, rendered_html=rendered_html)
    if not plain or "\n" in plain or len(plain) > SHORT_ESSAY_MAX_PLAIN:
        return False
    if post.summary and len(post.summary.strip()) > SHORT_ESSAY_MAX_PLAIN:
        return False
    return True


def _changed(instance, *names):
    state = inspect(instance)
    return any(state.attrs[name].history.has_changes() for name in names)


@event.listens_for(Session, "before_flush")
def sync_shown_in_body(session, _flush_context, _instances):
    """照片绑在文章上不等于公开：只有正文里真的显示出来，才算读者看得见（D-034）。

    正文或绑定一变就重算，任何写入路径（编辑、自动保存、恢复修订、绑定、解绑、演示数据）都不会漏。
    """
    posts = {}
    candidates = []
    for instance in (*session.new, *session.dirty):
        if isinstance(instance, Post) and instance.id is not None and _changed(instance, "body", "content_format"):
            posts[instance.id] = instance
        elif isinstance(instance, Media) and _changed(instance, "bound_type", "bound_id"):
            candidates.append(instance)
    if posts:
        candidates += session.scalars(
            select(Media).where(Media.bound_type == "post", Media.bound_id.in_(list(posts)))
        ).all()

    shown_by_post = {}
    for media in candidates:
        if media.bound_type != "post" or media.bound_id is None or media.id is None:
            media.shown_in_body = False
            continue
        if media.bound_id not in shown_by_post:
            post = posts.get(media.bound_id) or session.get(Post, media.bound_id)
            shown_by_post[media.bound_id] = shown_media_ids(post.body, post.content_format) if post else set()
        media.shown_in_body = media.id in shown_by_post[media.bound_id]

