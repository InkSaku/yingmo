"""搜索命中片段（D-143）：在读者看得到的正文里找到第一处命中，带回那一句和所在小节。"""

import re
from html.parser import HTMLParser

from app.common.markdown import MEDIA_PLACEHOLDER_RE, render_safe_markdown_document

SNIPPET_BEFORE = 26
SNIPPET_AFTER = 64
SECTION_LIMIT = 80


class _HitReader(HTMLParser):
    """把安全 HTML 切成读者看到的文字段，每段记下所在的小节标题。"""

    BLOCKS = {
        "p", "li", "blockquote", "div", "ul", "ol", "br", "hr", "tr", "td", "th",
        "dd", "dt", "pre", "figcaption", "h1", "h2", "h3", "h4", "h5", "h6",
    }
    SECTIONS = {"h2", "h3", "h4"}
    VOID = {"img", "br", "hr", "input", "wbr"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.segments = []
        self._buffer = []
        self._section = None
        self._heading = None
        # (tag, 跳过文字) 栈：公式源码和页内目录链接不算读者读到的正文。
        self._open = []

    def _skipping(self):
        return bool(self._open) and self._open[-1][1]

    def _flush(self):
        text = " ".join("".join(self._buffer).split())
        self._buffer = []
        if text:
            self.segments.append((text, self._section))

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag in self.BLOCKS:
            self._flush()
        if tag in self.SECTIONS:
            self._heading = []
        if tag not in self.VOID:
            skip = self._skipping() or "data-math" in attrs or (
                tag == "a" and (attrs.get("href") or "").startswith("#")
            ) or (
                # Mermaid 源码在页面上画成图，读者读不到这段文字。
                tag == "code" and "language-mermaid" in (attrs.get("class") or "")
            )
            self._open.append((tag, skip))

    def handle_endtag(self, tag):
        if tag in self.SECTIONS and self._heading is not None:
            label = " ".join("".join(self._heading).split())
            self._section = label[:SECTION_LIMIT] or self._section
            self._heading = None
        if tag in self.BLOCKS:
            self._flush()
        for index in range(len(self._open) - 1, -1, -1):
            if self._open[index][0] == tag:
                del self._open[index:]
                break

    def handle_data(self, data):
        if self._skipping():
            return
        self._buffer.append(data)
        if self._heading is not None:
            self._heading.append(data)

    def close(self):
        super().close()
        self._flush()


def _segments(post, rendered_html=None):
    if not post.body:
        return []
    if post.content_format != "markdown":
        lines = MEDIA_PLACEHOLDER_RE.sub("", post.body).splitlines()
        return [(" ".join(line.split()), None) for line in lines if line.strip()]
    if rendered_html is None:
        rendered_html = render_safe_markdown_document(post.body)["html"]
    reader = _HitReader()
    reader.feed(rendered_html)
    reader.close()
    return reader.segments


def search_hit(post, query, *, rendered_html=None):
    """第一处命中的前后文与小节；只命中标题、摘要或 Markdown 语法时返回 None。"""
    needle = " ".join((query or "").split())
    if not needle:
        return None
    pattern = re.compile(re.escape(needle), re.IGNORECASE)
    for text, section in _segments(post, rendered_html):
        match = pattern.search(text)
        if not match:
            continue
        start = max(0, match.start() - SNIPPET_BEFORE)
        end = min(len(text), match.end() + SNIPPET_AFTER)
        snippet = text[start:end].strip()
        return {
            "text": f"{'…' if start else ''}{snippet}{'…' if end < len(text) else ''}",
            "section": section,
        }
    return None
