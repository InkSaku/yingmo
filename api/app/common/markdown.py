from collections import OrderedDict
import hashlib
import html as html_lib
from html.parser import HTMLParser
import re
import threading
from xml.etree import ElementTree as etree

import bleach
import markdown
from markdown.extensions import Extension
from markdown.extensions.toc import slugify_unicode
from markdown.inlinepatterns import HTML_RE, AutolinkInlineProcessor, HtmlInlineProcessor, InlineProcessor, LinkInlineProcessor
from markdown.preprocessors import Preprocessor
from markdown.treeprocessors import Treeprocessor
from markdown.util import AtomicString


MEDIA_PLACEHOLDER_RE = re.compile(r"\[\[ym-media:(\d+)\]\]")
# 正文里的附件（D-179）。渲染成一个空的 <a data-file-id>，由前端按附件清单排成文件行。
FILE_PLACEHOLDER_RE = re.compile(r"\[\[ym-file:(\d{1,18})\]\]")
HEADING_ANCHOR_RE = re.compile(r"[ \t]+\{#(ym-h-[a-zA-Z0-9-]+)\}[ \t]*$")


class HeadingAnchorProcessor(Treeprocessor):
    def run(self, root):
        for element in root.iter():
            if element.tag not in {"h1", "h2", "h3", "h4", "h5", "h6"}:
                continue
            trailing = element[-1].tail if len(element) else element.text
            match = HEADING_ANCHOR_RE.search(trailing or "")
            if match:
                element.set("data-ym-heading", match.group(1))
                if len(element):
                    element[-1].tail = trailing[:match.start()]
                else:
                    element.text = trailing[:match.start()]


class HeadingAnchorIds(Treeprocessor):
    def run(self, root):
        # Let toc allocate its usual text-based IDs first, then retain those as
        # aliases so adding a fixed reference never breaks an existing #link.
        occupied = {element.get("id") for element in root.iter() if element.get("id")}
        replacements = {}
        for element in root.iter():
            requested = element.attrib.pop("data-ym-heading", None)
            if not requested:
                continue
            original = element.get("id")
            anchor_id = requested
            number = 2
            while anchor_id in occupied and anchor_id != original:
                anchor_id = f"{requested}-{number}"
                number += 1
            occupied.add(anchor_id)
            element.set("id", anchor_id)
            if original and original != anchor_id:
                replacements[original] = anchor_id
                element.insert(0, etree.Element("span", {"id": original, "class": "heading-anchor-alias"}))

        def update(tokens):
            for token in tokens:
                token["id"] = replacements.get(token["id"], token["id"])
                update(token.get("children", []))
        update(self.md.toc_tokens)


TASK_MARKER_RE = re.compile(r"^\[([ xX])\](?:[ \t]+|$)")


class TaskListProcessor(Treeprocessor):
    """Mark ``- [ ]`` / ``- [x]`` items so the reader shows a checkbox, as the editor does."""

    def run(self, root):
        for item in (child for parent in root.iter("ul") for child in parent if child.tag == "li"):
            target = item
            if not (item.text or "").strip() and len(item) and item[0].tag == "p":
                target = item[0]
            match = TASK_MARKER_RE.match(target.text or "")
            if match:
                target.text = target.text[match.end():]
                item.set("class", "task-item task-done" if match.group(1).strip() else "task-item")


class TableCodePipeProcessor(Treeprocessor):
    """In a table, a pipe inside inline code is written ``\\|`` (GFM); show it as a pipe."""

    def run(self, root):
        for cell in (cell for tag in ("td", "th") for cell in root.iter(tag)):
            for code in cell.iter("code"):
                if code.text and "\\|" in code.text:
                    code.text = type(code.text)(code.text.replace("\\|", "|"))


class TaskListExtension(Extension):
    def extendMarkdown(self, md):
        # After inline patterns (20): an escaped ``\[x]`` is a placeholder by then and stays text.
        md.treeprocessors.register(TaskListProcessor(md), "ym_task_list", 3)
        md.treeprocessors.register(TableCodePipeProcessor(md), "ym_table_code_pipe", 2)


class HeadingAnchorExtension(Extension):
    def extendMarkdown(self, md):
        md.treeprocessors.register(HeadingAnchorProcessor(md), "ym_heading_anchor", 6)
        md.treeprocessors.register(HeadingAnchorIds(md), "ym_heading_anchor_ids", 4)


# Same rule as the editor (frontend/src/lib/richMarkdown.js): no space just inside
# the dollars, and the closing dollar is not followed by a digit, so "$5 和 $6"
# stays text while "设$x$为变量" is math even though a CJK character follows.
INLINE_MATH_RE = re.compile(
    r"(?<!\\)(?<!\$)\$(?![\s$])((?:\\.|[^$\n\x02\x03])+?)(?<![\s\\])\$(?![$\d])"
)
PAREN_MATH_RE = re.compile(r"(?<!\\)\\\((.+?)\\\)")
FENCE_OPEN_RE = re.compile(r"^[ ]{0,3}(`{3,}|~{3,})")
CODE_SPAN_RE = re.compile(r"(?<![\\`])(`+)(?!`)[\s\S]*?\1(?!`)")
PANDOC_RAW_TEX_INLINE_RE = re.compile(r"`([^`]+?)`\{=(?:tex|latex)\}", re.DOTALL)
PANDOC_RAW_TEX_FENCE_RE = re.compile(
    r"(?ms)^[ \t]*(?:`{3,}|~{3,})\{=(?:tex|latex)\}[ \t]*\n"
    r"(.*?)\n[ \t]*(?:`{3,}|~{3,})[ \t]*$"
)
MATH_UNDERSCORE_TOKEN_RE = re.compile(
    r"(?P<text>\\(?:text(?:bf|it|md|normal|rm|sf|tt|up)?|mbox|hbox)\s*\{)"
    r"|\\[A-Za-z]+|(?P<name>[A-Za-z0-9]+(?:\\_[A-Za-z0-9]+)+)|\\.|[{}]",
    re.DOTALL,
)
MATH_WORD_RE = re.compile(r"[A-Za-z]{3,}")


def _normalize_math_subscripts(expression):
    # Pandoc escapes subscripts as \_. Two spellings keep the escape because the
    # author means a visible underscore: anything inside \text{...}, and a name
    # with a whole word in it, such as enc\_outputs or d\_model (D-198). Short
    # symbols (x\_i, W\_K) and \alpha\_i are still subscripts. Nested groups are
    # counted, treating \{ and \} as single tokens.
    if r"\_" not in expression:
        return expression
    text_depth = 0

    def normalize_token(match):
        nonlocal text_depth
        token = match.group()
        if match.group("name"):
            return token if text_depth or MATH_WORD_RE.search(token) else token.replace(r"\_", "_")
        if match.group("text") or (text_depth and token == "{"):
            text_depth += 1
        elif text_depth and token == "}":
            text_depth -= 1
        elif not text_depth and token == r"\_":
            return "_"
        return token

    return MATH_UNDERSCORE_TOKEN_RE.sub(normalize_token, expression)


def normalize_math_expression(expression):
    """Remove Markdown/Pandoc wrappers introduced while converting LaTeX."""
    normalized = PANDOC_RAW_TEX_FENCE_RE.sub(lambda match: match.group(1), expression)
    normalized = PANDOC_RAW_TEX_INLINE_RE.sub(lambda match: match.group(1), normalized)
    # Restore Pandoc's escaped subscript and superscript operators.
    normalized = _normalize_math_subscripts(normalized).replace(r"\^", "^")
    # Converted documents sometimes escape literal interval brackets inside
    # an outer display region (for example ``\[ \[-1,1\] \]``).
    normalized = normalized.replace(r"\[", "[").replace(r"\]", "]")
    return normalized.strip()


def _math_placeholder(md, expression):
    normalized = normalize_math_expression(expression)
    escaped_attribute = html_lib.escape(normalized, quote=True)
    escaped_text = html_lib.escape(normalized)
    return md.htmlStash.store(
        f'<div class="math-block" data-math="{escaped_attribute}">{escaped_text}</div>'
    )


def _code_span_context(lines):
    source = "\n".join(lines)
    offsets = []
    cursor = 0
    for line in lines:
        offsets.append(cursor)
        cursor += len(line) + 1
    return source, offsets, [match.span() for match in CODE_SPAN_RE.finditer(source)]


def _delimiter_outside_code_span(value, delimiter, start=0, code_ranges=None):
    """Return a delimiter offset while ignoring Markdown backtick code spans."""
    ranges = code_ranges if code_ranges is not None else [match.span() for match in CODE_SPAN_RE.finditer(value)]
    index = value.find(delimiter, start)
    while index >= 0:
        if (index == 0 or value[index - 1] != "\\") and not any(left <= index < right for left, right in ranges):
            return index
        index = value.find(delimiter, index + len(delimiter))
    return -1


def _display_close(value, depth):
    """Find the outer ``\\]`` while balancing converted nested brackets."""
    index = 0
    while index < len(value) - 1:
        if value[index] == "\\" and (index == 0 or value[index - 1] != "\\"):
            delimiter = value[index:index + 2]
            if delimiter == r"\[":
                depth += 1
                index += 2
                continue
            if delimiter == r"\]":
                depth -= 1
                if depth == 0:
                    return index, depth
                index += 2
                continue
        index += 1
    return -1, depth


class InternalMediaInlineProcessor(InlineProcessor):
    def handleMatch(self, match, data):
        element = etree.Element("img")
        element.set("data-media-id", match.group(1))
        element.set("alt", "")
        return element, match.start(0), match.end(0)


class InternalFileInlineProcessor(InlineProcessor):
    def handleMatch(self, match, data):
        element = etree.Element("a")
        element.set("data-file-id", match.group(1))
        return element, match.start(0), match.end(0)


class InternalMediaExtension(Extension):
    def extendMarkdown(self, md):
        # Right after raw HTML blocks (20) are stashed.
        md.preprocessors.register(HtmlMediaPreprocessor(md), "ym_html_media", 19)
        md.inlinePatterns.register(
            InternalMediaInlineProcessor(MEDIA_PLACEHOLDER_RE.pattern),
            "ym_internal_media",
            175,
        )
        md.inlinePatterns.register(
            InternalFileInlineProcessor(FILE_PLACEHOLDER_RE.pattern),
            "ym_internal_file",
            175,
        )


class MathInlineProcessor(InlineProcessor):
    def handleMatch(self, match, data):
        expression = normalize_math_expression(match.group(1))
        element = etree.Element("span")
        element.set("class", "math-inline")
        element.set("data-math", expression)
        # LaTeX is opaque to Markdown. Reprocessing it can change escapes or
        # pair unmatched currency dollars across already stashed formulas.
        element.text = AtomicString(expression)
        return element, match.start(0), match.end(0)


class HttpLinkInlineProcessor(LinkInlineProcessor):
    def handleMatch(self, match, data):
        link, start, end = super().handleMatch(match, data)
        if link is None or not link.get("href", "").lower().startswith(("http://", "https://")):
            return None, None, None
        return link, start, end


# Names a reader expects to disappear as markup. Anything else in angle brackets,
# such as the tokens <bos> and <pad> or "a<b 且 c>d", is text (D-198).
HTML_TAG_NAMES = frozenset("""
a abbr acronym address area article aside audio b base bdi bdo big blockquote body br button canvas caption center cite
code col colgroup data datalist dd del details dfn dialog dir div dl dt em embed fieldset figcaption figure font footer
form frame frameset h1 h2 h3 h4 h5 h6 head header hgroup hr html i iframe img input ins kbd label legend li link main map
mark marquee menu meta meter nav nobr noframes noscript object ol optgroup option output p param picture pre progress q
rp rt ruby s samp script section select slot small source span strike strong style sub summary sup table tbody td
template textarea tfoot th thead time title tr track tt u ul var video wbr
svg path circle rect ellipse polygon polyline tspan defs clippath lineargradient radialgradient marker
math mrow mi mo mn msup msub msubsup mfrac msqrt mroot mtext mtable mtr mtd mover munder munderover mstyle mspace
semantics annotation
""".split())
HTML_TAG_RE = re.compile(
    r"""</?([A-Za-z][A-Za-z0-9-]*)(?:\s+[A-Za-z_:@][\w.:@-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*\s*/?>""",
    re.ASCII,
)


class KnownHtmlInlineProcessor(HtmlInlineProcessor):
    """Stash real HTML tags and comments; leave other angle brackets as text."""

    def handleMatch(self, match, data):
        source = match.group(1)
        if re.match(r"</?[A-Za-z]", source):
            tag = HTML_TAG_RE.fullmatch(source)
            if not tag or tag.group(1).lower() not in HTML_TAG_NAMES:
                return None, None, None
        return super().handleMatch(match, data)


class HtmlMediaPreprocessor(Preprocessor):
    """Show images and files whose placeholders sit inside a raw HTML block.

    Raw HTML skips the inline patterns, so ``<center>[[ym-media:3]]</center>`` or an
    image in an HTML table reached the reader as text (D-198).
    """

    KEPT_RE = re.compile(r"(<(pre|code|script|style)\b.*?</\2\s*>|<[^>]+>)", re.DOTALL | re.IGNORECASE)

    def run(self, lines):
        blocks = self.md.htmlStash.rawHtmlBlocks
        for index, block in enumerate(blocks):
            if not isinstance(block, str) or "[[ym-" not in block:
                continue
            output = []
            cursor = 0
            for kept in self.KEPT_RE.finditer(block):
                output += [self._show(block[cursor:kept.start()]), kept.group(0)]
                cursor = kept.end()
            blocks[index] = "".join([*output, self._show(block[cursor:])])
        return lines

    @staticmethod
    def _show(text):
        text = MEDIA_PLACEHOLDER_RE.sub(r'<img data-media-id="\1" alt="">', text)
        return FILE_PLACEHOLDER_RE.sub(r'<a data-file-id="\1"></a>', text)


class LiteralUrlInlineProcessor(InlineProcessor):
    def handleMatch(self, match, data):
        # The editor keeps bare URLs as text. In particular, a dollar in a path
        # or query must neither become math nor accumulate Markdown escapes.
        value = re.sub(r"\\([\\`*_~[\]$])", r"\1", match.group(0))
        return AtomicString(value), match.start(0), match.end(0)


QUOTE_PREFIX_RE = re.compile(r"^(?: {0,3}>[ ]?)+")


class MathBlockPreprocessor(Preprocessor):
    """Stash ``$$`` display math, including blocks written inside list items.

    A formula under ``2. step`` is indented to the item's content column. It keeps
    that indentation so the list preprocessor leaves it in the item instead of the
    formula ending the list; deeper nesting (four or more spaces) is math only
    when an open list item explains the indentation, otherwise it is indented code.
    """

    def _placeholder(self, expression):
        return _math_placeholder(self.md, expression)

    def _quoted(self, lines, index, prefix, output):
        """Handle ``> $$…$$`` (one line or ``$$`` on its own quoted lines); return the next index."""
        marker = prefix.rstrip() + " "
        content = lines[index][len(prefix):].strip()
        closing = index
        if content == "$$":
            body = []
            closing = index + 1
            while closing < len(lines):
                inner = QUOTE_PREFIX_RE.match(lines[closing])
                if not inner:
                    return 0
                text = lines[closing][len(inner.group(0)):]
                if text.strip() == "$$":
                    break
                body.append(text)
                closing += 1
            if closing >= len(lines):
                return 0
            expression = "\n".join(body).strip()
        elif content.startswith("$$") and content.endswith("$$") and len(content) > 4:
            expression = content[2:-2].strip()
        else:
            return 0
        if not expression:
            return 0
        output.extend([marker.rstrip(), marker + self._placeholder(expression), marker.rstrip()])
        return closing + 1

    def run(self, lines):
        output = []
        index = 0
        columns = []  # content columns of the open list items, outermost first
        fence = None
        quote_fence = None
        _source, offsets, code_ranges = _code_span_context(lines)

        while index < len(lines):
            line = lines[index]
            stripped = line.strip()
            indent = len(line) - len(line.lstrip(" "))
            if any(left <= offsets[index] + indent < right for left, right in code_ranges):
                output.append(line)
                index += 1
                continue

            quote = QUOTE_PREFIX_RE.match(line)
            if quote:
                quoted = line[len(quote.group(0)):]
                opening = FENCE_OPEN_RE.match(quoted)
                if quote_fence is not None:
                    if opening and opening.group(1)[0] == quote_fence[0] and len(opening.group(1)) >= len(quote_fence) and not quoted[opening.end():].strip():
                        quote_fence = None
                    output.append(line)
                    index += 1
                    continue
                if opening:
                    quote_fence = opening.group(1)
                    output.append(line)
                    index += 1
                    continue
            else:
                quote_fence = None

            # Top-level fences are already stashed; these are fences inside list items.
            if fence is not None:
                output.append(line)
                if stripped and set(stripped) == {fence[0]} and len(stripped) >= len(fence):
                    fence = None
                index += 1
                continue
            if not stripped:
                output.append(line)
                index += 1
                continue

            item = LIST_ITEM_RE.match(line)
            if item and not THEMATIC_BREAK_RE.match(line) and (indent <= 3 or (columns and indent >= columns[0])):
                while columns and columns[-1] > indent:
                    columns.pop()
                spacing = len(item.group(3))
                columns.append(indent + len(item.group(2)) + (spacing if 0 < spacing <= 4 else 1))
                output.append(line)
                index += 1
                continue
            while columns and columns[-1] > indent:
                columns.pop()

            base = columns[-1] if columns else 0
            if indent - base >= 4:
                output.append(line)
                index += 1
                continue
            opening = FENCE_OPEN_RE.match(line[base:]) if columns else None
            if opening:
                fence = opening.group(1)
                output.append(line)
                index += 1
                continue

            if quote:
                handled = self._quoted(lines, index, quote.group(0), output)
                if handled:
                    index = handled
                    continue

            prefix = " " * indent
            if stripped == "$$":
                closing = index + 1
                while closing < len(lines) and lines[closing].strip() != "$$":
                    closing += 1
                if closing < len(lines):
                    expression = "\n".join(lines[index + 1:closing]).strip()
                    if expression:
                        output.extend(["", prefix + self._placeholder(expression), ""])
                        index = closing + 1
                        continue
            elif stripped.startswith("$$") and stripped.endswith("$$") and len(stripped) > 4:
                expression = stripped[2:-2].strip()
                if expression:
                    output.extend(["", prefix + self._placeholder(expression), ""])
                    index += 1
                    continue
            output.append(line)
            index += 1
        return output


class LatexDisplayMathPreprocessor(Preprocessor):
    """Convert LaTeX ``\\[...\\]`` regions before Markdown consumes escapes."""

    def run(self, lines):
        output = []
        index = 0
        fence_marker = None
        fence_depth = 0
        fence_base = 0
        columns_by_depth = {}
        source, offsets, code_ranges = _code_span_context(lines)

        while index < len(lines):
            line = lines[index]
            quote = QUOTE_PREFIX_RE.match(line)
            quote_prefix = quote.group(0) if quote else ""
            quote_depth = quote_prefix.count(">")
            content = line[len(quote_prefix):]
            indent = len(content) - len(content.lstrip(" "))
            columns = columns_by_depth.setdefault(quote_depth, [])

            if fence_marker is not None:
                if quote_depth == fence_depth and not (fence_base and content.strip() and indent < fence_base):
                    output.append(line)
                    closing = content.strip()
                    if indent - fence_base <= 3 and closing and set(closing) == {fence_marker[0]} and len(closing) >= len(fence_marker):
                        fence_marker = None
                    index += 1
                    continue
                fence_marker = None

            item = LIST_ITEM_RE.match(content)
            if content.strip():
                while columns and columns[-1] > indent:
                    columns.pop()
            if item and not THEMATIC_BREAK_RE.match(content) and (indent <= 3 or columns):
                spacing = len(item.group(3))
                columns.append(indent + len(item.group(2)) + (spacing if 0 < spacing <= 4 else 1))
                output.append(line)
                index += 1
                continue
            base = columns[-1] if columns else 0
            fence_match = FENCE_OPEN_RE.match(content[base:])
            if fence_match:
                fence_marker = fence_match.group(1)
                fence_depth = quote_depth
                fence_base = base
                output.append(line)
                index += 1
                continue

            if indent - base >= 4:
                output.append(line)
                index += 1
                continue

            absolute = _delimiter_outside_code_span(source, r"\[", offsets[index] + len(quote_prefix), code_ranges)
            opening = absolute - offsets[index] - len(quote_prefix)
            if absolute < 0 or opening >= len(content):
                output.append(line)
                index += 1
                continue

            expression_lines = []
            first_remainder = content[opening + 2:]
            depth = 1
            closing, depth = _display_close(first_remainder, depth)
            closing_index = index
            if closing >= 0:
                expression_lines.append(first_remainder[:closing])
                suffix = first_remainder[closing + 2:]
            else:
                expression_lines.append(first_remainder)
                closing_index += 1
                suffix = ""
                while closing_index < len(lines):
                    candidate = lines[closing_index]
                    candidate_quote = QUOTE_PREFIX_RE.match(candidate)
                    if quote_depth:
                        if not candidate_quote or candidate_quote.group(0).count(">") != quote_depth:
                            closing = -1
                            break
                        candidate = candidate[len(candidate_quote.group(0)):]
                    if base and candidate.strip() and len(candidate) - len(candidate.lstrip(" ")) < base:
                        closing = -1
                        break
                    closing, depth = _display_close(candidate, depth)
                    if closing >= 0:
                        expression_lines.append(candidate[:closing])
                        suffix = candidate[closing + 2:]
                        break
                    expression_lines.append(candidate)
                    closing_index += 1

            if closing < 0:
                output.append(line)
                index += 1
                continue

            prefix = content[:opening]
            wrapper = quote_prefix + " " * indent
            expression = "\n".join(expression_lines)
            normalized = normalize_math_expression(expression)
            if not normalized:
                output.append(line)
                index += 1
                continue
            if prefix.strip():
                output.append(quote_prefix + prefix.rstrip())
            blank = wrapper.rstrip() if quote else ""
            output.extend([blank, wrapper + _math_placeholder(self.md, normalized), blank])
            if suffix.strip():
                output.append(wrapper + suffix.lstrip())
            index = closing_index + 1

        return output


class StrikethroughInlineProcessor(InlineProcessor):
    def handleMatch(self, match, data):
        element = etree.Element("del")
        element.text = match.group(1)
        return element, match.start(0), match.end(0)


class StrikethroughExtension(Extension):
    """``~~text~~`` as the editor writes it; a single ``~`` (``0.1~0.5``) stays text."""

    def extendMarkdown(self, md):
        if "~" not in md.ESCAPED_CHARS:
            md.ESCAPED_CHARS.append("~")
        md.inlinePatterns.register(
            StrikethroughInlineProcessor(r"(?<!~)~~(?![\s~])(.+?)(?<![\s~])~~(?!~)", md), "ym_strikethrough", 45
        )


class MathExtension(Extension):
    def extendMarkdown(self, md):
        if "$" not in md.ESCAPED_CHARS:
            md.ESCAPED_CHARS.append("$")
        # LaTeX display delimiters must be captured before fenced-code and
        # Markdown escape processing. The preprocessor tracks ordinary fences
        # itself, while accepting Pandoc raw-TeX fences inside a math region.
        md.preprocessors.register(LatexDisplayMathPreprocessor(md), "ym_latex_display_math", 26)
        # Fenced code runs at 25; math blocks run immediately afterwards so
        # dollar delimiters inside code fences are already protected.
        md.preprocessors.register(MathBlockPreprocessor(md), "ym_math_block", 24)
        # Inline math runs after code spans (190) but before Markdown consumes
        # backslash escapes (180): otherwise ``\(`` loses its delimiter and
        # ``$\{x\}$`` or ``$a \\ b$`` reach KaTeX with escape placeholders
        # in place of the LaTeX commands. ``\$`` never opens dollar math.
        md.inlinePatterns.register(
            MathInlineProcessor(PANDOC_RAW_TEX_INLINE_RE.pattern),
            "ym_pandoc_raw_tex_inline",
            195,
        )
        md.inlinePatterns.register(MathInlineProcessor(PAREN_MATH_RE.pattern), "ym_latex_inline_math", 185)
        md.inlinePatterns.register(MathInlineProcessor(INLINE_MATH_RE.pattern), "ym_math_inline", 182)
        # Parse explicit HTTP links before their destinations are treated as
        # raw HTML, bare URLs or inline math.
        md.inlinePatterns.register(HttpLinkInlineProcessor(r"(?<![!\\])\[", md), "ym_http_link", 189.5)
        # Dollars in HTML attributes belong to the tag, rather than a formula.
        md.inlinePatterns.register(KnownHtmlInlineProcessor(HTML_RE, md), "ym_math_safe_html", 189)
        # The stock pattern runs again later and must follow the same rule.
        md.inlinePatterns.register(KnownHtmlInlineProcessor(HTML_RE, md), "html", 90)
        # <https://…> is a link. It must win over the literal URL rule below.
        md.inlinePatterns.register(AutolinkInlineProcessor(r"<(https?://[^\s<>]+)>", md), "ym_autolink", 188.5)
        md.inlinePatterns.register(
            LiteralUrlInlineProcessor(r"(?:https?://|www\.)(?:\\.|[^\s<*`\\\x02\x03])*", md),
            "ym_literal_url", 188,
        )


LIST_ITEM_RE = re.compile(r"^( *)([-*+]|\d{1,9}[.)])( +|$)")
THEMATIC_BREAK_RE = re.compile(r"^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$")
NESTED_FENCE_RE = re.compile(r"^(`{3,}|~{3,})")
NON_LAZY_BLOCK_RE = re.compile(r"^ *(?:#{1,6}(?:[ \t]|$)|>|`{3,}|~{3,}|\|)")
FENCE_LANGUAGE_RE = re.compile(r"[-\w+.]+")


class ListIndentPreprocessor(Preprocessor):
    """Translate CommonMark list structure into Python-Markdown's block model.

    The editor (and Jupyter) indent list content to the parent's content column:
    two spaces under ``- ``, three under ``1. ``. Python-Markdown nests only at
    multiples of four and appends every non-marker line of a block to the
    current item verbatim, so the same source would flatten nested lists, let a
    second paragraph swallow the next item and show fences in items as inline code.

    Lines are re-indented so each level detabs back to its CommonMark-relative
    indent: markers sit at ``4 * depth``; content sharing a block with its item
    at ``4 * depth`` and content after a blank line at ``4 * (depth + 1)``, plus
    the indent relative to the item's content column. A blank line is inserted
    where Python-Markdown could not start the item inside the current block (after
    non-list text, at a shallower level than the block began, or when the list
    type changes), and fenced code inside an item is stashed as a code block. Top-level fences and ``$$`` blocks
    are stashed before this runs and pass through untouched.
    """

    def _stash_fence(self, fence, closed=True):
        base = fence["base"]
        lines = fence["lines"]
        if not closed:
            while lines and not lines[-1].strip():
                lines = lines[:-1]
        code = "\n".join(line[min(len(line) - len(line.lstrip(" ")), base):] for line in lines)
        if lines:
            code += "\n"
        language = f' class="language-{fence["language"]}"' if fence["language"] else ""
        return self.md.htmlStash.store(f"<pre><code{language}>{html_lib.escape(code, quote=False)}</code></pre>")

    def run(self, lines):
        output = []
        stack = []  # open list items, innermost last: (source content column, depth, list type)
        fence = None
        previous_blank = True
        block_depth = None  # depth of the item that started the current block, if any
        paragraph_open = False

        def content_column(owner):
            return 4 * owner[1] + (0 if block_depth is not None else 4)

        def containing_depth(indent):
            depth = len(stack)
            while depth and indent < stack[depth - 1][0]:
                depth -= 1
            return depth

        def closes(stripped, indent):
            base = fence["owner"][0] if fence["owner"] else 0
            marker = fence["marker"]
            return bool(stripped) and indent - base <= 3 and set(stripped) == {marker[0]} and len(stripped) >= len(marker)

        for line in lines:
            stripped = line.strip()
            indent = len(line) - len(line.lstrip(" "))

            if fence is not None:
                if fence["owner"] is None:
                    output.append(line)
                    if closes(stripped, indent):
                        fence = None
                    continue
                ended_with_item = bool(stripped) and indent < fence["owner"][0]
                if ended_with_item or closes(stripped, indent):
                    # Blank lines keep the stashed block out of the neighbouring paragraphs.
                    output.extend([" " * fence["column"] + self._stash_fence(fence, closed=not ended_with_item), ""])
                    fence = None
                    previous_blank = True
                    paragraph_open = False
                    if not ended_with_item:
                        continue
                else:
                    fence["lines"].append(line)
                    continue

            if not stripped:
                output.append(line)
                previous_blank = True
                paragraph_open = False
                continue

            item = LIST_ITEM_RE.match(line)
            if item and not THEMATIC_BREAK_RE.match(line):
                depth = containing_depth(indent)
                marker = item.group(2)
                empty = not item.group(3)
                # A new list may interrupt a paragraph only with a bullet or "1.",
                # and only when the item is not empty (CommonMark).
                restricted = paragraph_open and depth == len(stack) and (
                    empty or (marker[-1] in ".)" and int(marker[:-1]) != 1)
                )
                if (depth or indent <= 3) and not restricted:
                    list_type = "ol" if marker[-1] in ".)" else "ul"
                    continues_block = block_depth is not None and depth >= block_depth and not (
                        depth < len(stack) and stack[depth][2] != list_type
                    )
                    del stack[depth:]
                    if not previous_blank and not continues_block:
                        output.append("")
                        previous_blank = True
                    if previous_blank:
                        block_depth = depth
                    spacing = len(item.group(3))
                    stack.append((indent + len(marker) + (spacing if 0 < spacing <= 4 else 1), depth, list_type))
                    output.append(" " * (4 * depth) + line[indent:])
                    previous_blank = False
                    paragraph_open = not empty
                    continue

            if previous_blank:
                block_depth = None
            if stack and indent < stack[-1][0] and paragraph_open and not NON_LAZY_BLOCK_RE.match(line):
                # Lazy continuation of the innermost open paragraph.
                output.append(" " * content_column(stack[-1]) + line.lstrip(" "))
                previous_blank = False
                continue

            del stack[containing_depth(indent):]
            owner = stack[-1] if stack else None
            relative = indent - (owner[0] if owner else 0)
            column = content_column(owner) + max(relative, 0) if owner else 0
            opening = NESTED_FENCE_RE.match(line.lstrip(" ")) if relative <= 3 else None
            previous_blank = False
            if opening:
                if owner is not None and output and output[-1].strip():
                    # The editor writes a fence right under the item's text. Start a new
                    # block for it, or the code would be stashed inside that paragraph.
                    output.append("")
                    block_depth = None
                    column = content_column(owner) + max(relative, 0)
                info = stripped[len(opening.group(1)):].strip()
                language = info.split()[0] if info else ""
                fence = {
                    "marker": opening.group(1), "owner": owner, "column": column, "base": indent,
                    "language": language if FENCE_LANGUAGE_RE.fullmatch(language) else "", "lines": [],
                }
                paragraph_open = False
                if owner is None:
                    output.append(line)
                continue
            output.append(line if owner is None else " " * column + line.lstrip(" "))
            paragraph_open = not NON_LAZY_BLOCK_RE.match(line)

        if fence is not None and fence["owner"] is not None:
            output.append(" " * fence["column"] + self._stash_fence(fence, closed=False))
        return output


class _ListColumns:
    """Content columns of the open list items, outermost first."""

    def __init__(self):
        self.columns = []

    def enter(self, line):
        """Move to a non-blank line. Return True when the line starts a list item."""
        indent = len(line) - len(line.lstrip(" "))
        while self.columns and self.columns[-1] > indent:
            self.columns.pop()
        item = LIST_ITEM_RE.match(line)
        if not item or THEMATIC_BREAK_RE.match(line) or (indent > 3 and not self.columns):
            return False
        spacing = len(item.group(3))
        self.columns.append(indent + len(item.group(2)) + (spacing if 0 < spacing <= 4 else 1))
        return True

    @property
    def base(self):
        return self.columns[-1] if self.columns else 0


def _closing_fence(lines, start, marker, base=0):
    """Index of the line that closes a fence opened with ``marker``, or -1."""
    closing = re.compile(rf"^ {{{base},{base + 3}}}{re.escape(marker[0])}{{{len(marker)},}} *$")
    for index in range(start, len(lines)):
        if closing.match(lines[index]):
            return index
        if base and lines[index].strip() and len(lines[index]) - len(lines[index].lstrip(" ")) < base:
            return -1
    return -1


class FenceIndentPreprocessor(Preprocessor):
    """Let a top-level fence be indented by up to three spaces (CommonMark).

    Python-Markdown only sees fences that start in the first column and close with
    exactly the same run. A closing fence written as `` ``` `` with a space in front was
    missed, so the paragraph after it and the next code block ended up inside the
    code (D-198). Fences inside list items are handled by ListIndentPreprocessor.
    """

    OPENING_RE = re.compile(r"^( {0,3})(`{3,}|~{3,})( *(?:\{[^\n]*\}|\.?[\w#.+-]* *(?:hl_lines=(?:\"[^\"]*\"|'[^']*') *)?))$")

    def run(self, lines):
        if not any("```" in line or "~~~" in line for line in lines):
            return lines
        output = list(lines)
        columns = _ListColumns()
        index = 0
        while index < len(lines):
            line = lines[index]
            index += 1
            if not line.strip() or columns.enter(line):
                continue
            base = columns.base
            opening = FENCE_OPEN_RE.match(line[base:]) if base else self.OPENING_RE.match(line)
            if not opening:
                continue
            marker = opening.group(1) if base else opening.group(2)
            closing = _closing_fence(lines, index, marker, base)
            if closing < 0:
                continue
            if not base:
                indent = len(opening.group(1))
                output[index - 1] = line[indent:]
                if indent:
                    for inner in range(index, closing):
                        text = lines[inner]
                        output[inner] = text[min(indent, len(text) - len(text.lstrip(" "))):]
                output[closing] = marker
            index = closing + 1
        return output


TABLE_DELIMITER_RE = re.compile(r"^ *\|? *:?-+:? *(?:\| *:?-+:? *)*\|? *$")


def _table_cells(row):
    """Number of cells in a pipe row, ignoring escaped pipes and pipes in code."""
    text = CODE_SPAN_RE.sub("", row).replace("\\|", "").strip()
    return len(text.removeprefix("|").removesuffix("|").split("|")) if "|" in text else 0


class TableAfterTextPreprocessor(Preprocessor):
    """Start a table right below a line of text, as GFM and Jupyter do (D-198).

    Python-Markdown needs a blank line first and otherwise shows the raw pipes.
    """

    def run(self, lines):
        output = []
        columns = _ListColumns()
        fence_end = -1
        previous = ""
        in_table = False
        for index, line in enumerate(lines):
            if index <= fence_end:
                output.append(line)
                continue
            quote = QUOTE_PREFIX_RE.match(line)
            prefix = quote.group(0) if quote else ""
            content = line[len(prefix):]
            if not content.strip():
                previous = ""
                in_table = False
                output.append(line)
                continue
            item = columns.enter(content)
            opening = None if item else FENCE_OPEN_RE.match(content[columns.base:])
            if opening and not prefix:
                fence_end = _closing_fence(lines, index + 1, opening.group(1), columns.base)
            elif not item and not in_table and index + 1 < len(lines):
                below = lines[index + 1]
                if (
                    "|" in content and "|" in below and below.startswith(prefix.rstrip())
                    and len(content) - len(content.lstrip(" ")) - columns.base <= 3
                    and TABLE_DELIMITER_RE.match(below[len(prefix):])
                    and _table_cells(content) == _table_cells(below[len(prefix):])
                ):
                    in_table = True
                    if previous:
                        output.append(prefix.rstrip())
            previous = content
            output.append(line)
        return output


class ListIndentExtension(Extension):
    def extendMarkdown(self, md):
        # Between LaTeX display math (26) and fenced code (25).
        md.preprocessors.register(FenceIndentPreprocessor(md), "ym_fence_indent", 25.5)
        # Top-level code and math are stashed by now; list items still have their own indent.
        md.preprocessors.register(TableAfterTextPreprocessor(md), "ym_table_after_text", 23)
        # After fenced code (25) and math blocks (24, 26) are stashed, before raw
        # HTML blocks (20) and block parsing.
        md.preprocessors.register(ListIndentPreprocessor(md), "ym_list_indent", 22)


ALLOWED_TAGS = {
    "a", "blockquote", "br", "code", "del", "div", "em", "h1", "h2", "h3", "h4", "h5", "h6",
    "hr", "img", "li", "ol", "p", "pre", "span", "strong", "sup", "table", "tbody", "td",
    "th", "thead", "tr", "ul",
}
FOOTNOTE_ID_RE = re.compile(r"^(?:fn|fnref\d*):[-\w.]+$")
FRAGMENT_ID_RE = re.compile(r"[-\w]+")
CODE_CLASS_RE = re.compile(r"^language-[-\w+.]+$")


def allowed_attribute(tag, name, value):
    if tag == "a":
        if name in {"href", "title"}:
            return True
        if name == "data-file-id":
            return re.fullmatch(r"[0-9]{1,18}", value) is not None
        if name == "id":
            return FRAGMENT_ID_RE.fullmatch(value) is not None
        return name == "class" and value in {"footnote-ref", "footnote-backref"}
    if tag == "img":
        return name in {"src", "alt", "title", "data-media-id"}
    if tag == "code":
        return name == "class" and CODE_CLASS_RE.fullmatch(value) is not None
    if tag in {"h1", "h2", "h3", "h4", "h5", "h6"}:
        return name == "id"
    if tag == "div":
        if name == "class":
            return value in {"footnote", "math-block"}
        return name == "data-math"
    if tag == "span":
        if name == "id":
            return FRAGMENT_ID_RE.fullmatch(value) is not None
        if name == "class":
            return value in {"math-inline", "heading-anchor-alias"}
        return name == "data-math"
    if tag == "ol":
        # A list resumed after a formula or code block keeps its number ("4." stays 4).
        return name == "start" and re.fullmatch(r"\d{1,9}", value) is not None
    if tag == "li" and name == "class":
        return value in {"task-item", "task-item task-done"}
    if tag in {"li", "sup"}:
        return name == "id" and FOOTNOTE_ID_RE.fullmatch(value) is not None
    return False


def media_ids_in_markdown(value):
    if not value:
        return set()
    return {int(match.group(1)) for match in MEDIA_PLACEHOLDER_RE.finditer(value)}


def remove_media_placeholders(value, media_ids):
    if not value:
        return value
    ids = {int(media_id) for media_id in media_ids}
    if not ids:
        return value
    return MEDIA_PLACEHOLDER_RE.sub(
        lambda match: "" if int(match.group(1)) in ids else match.group(0),
        value,
    )


def _flatten_outline(tokens):
    outline = []
    for token in tokens or []:
        level = token.get("level")
        heading_id = str(token.get("id") or "").strip()
        label = str(token.get("name") or "").strip()
        if level in {1, 2, 3, 4} and heading_id and label:
            outline.append({"id": heading_id, "level": level, "label": label[:240]})
        outline.extend(_flatten_outline(token.get("children")))
    return outline


_MARKDOWN_CACHE_SIZE = 128
_PLAIN_TEXT_CACHE_SIZE = 256
_MARKDOWN_CACHE = OrderedDict()
_PLAIN_TEXT_CACHE = OrderedDict()
_CACHE_LOCK = threading.Lock()


def clear_markdown_cache():
    with _CACHE_LOCK:
        _MARKDOWN_CACHE.clear()
        _PLAIN_TEXT_CACHE.clear()


def _cache_get(cache, key):
    with _CACHE_LOCK:
        entry = cache.get(key)
        if entry is not None:
            cache.move_to_end(key)
        return entry


def _cache_put(cache, key, value, maxsize):
    with _CACHE_LOCK:
        cache[key] = value
        cache.move_to_end(key)
        while len(cache) > maxsize:
            cache.popitem(last=False)


def render_safe_markdown_document(value, *, preserve_line_breaks=False):
    if not value:
        return {"html": "", "outline": []}
    key = (hashlib.sha256(value.encode("utf-8")).digest(), bool(preserve_line_breaks))
    cached = _cache_get(_MARKDOWN_CACHE, key)
    if cached is not None:
        safe_html, outline = cached
        return {
            "html": safe_html,
            "outline": [{"id": heading_id, "level": level, "label": label} for heading_id, level, label in outline],
        }
    renderer = markdown.Markdown(
        extensions=[
            InternalMediaExtension(), MathExtension(), HeadingAnchorExtension(), ListIndentExtension(), TaskListExtension(), StrikethroughExtension(),
            "fenced_code", "tables", "sane_lists", "footnotes", "toc",
            *(["nl2br"] if preserve_line_breaks else []),
        ],
        extension_configs={
            "footnotes": {"BACKLINK_TITLE": "返回正文中的脚注 {}"},
            "toc": {"permalink": False, "slugify": slugify_unicode},
        },
        output_format="html5",
    )
    rendered = renderer.convert(value)
    safe_html = bleach.clean(
        rendered,
        tags=ALLOWED_TAGS,
        attributes=allowed_attribute,
        protocols={"http", "https"},
        strip=True,
    )
    outline = tuple(
        (item["id"], item["level"], item["label"])
        for item in _flatten_outline(renderer.toc_tokens)
    )
    _cache_put(_MARKDOWN_CACHE, key, (safe_html, outline), _MARKDOWN_CACHE_SIZE)
    return {
        "html": safe_html,
        "outline": [{"id": heading_id, "level": level, "label": label} for heading_id, level, label in outline],
    }


def render_safe_markdown(value):
    return render_safe_markdown_document(value)["html"]


class _SafeHtmlReader(HTMLParser):
    """Read the sanitized HTML the way a visitor sees it."""

    VOID = {"img", "br", "hr", "input", "wbr"}
    BREAKS = {"p", "li", "blockquote", "div", "ul", "ol", "br", "hr", "tr", "dd", "dt"}
    LISTS = {"ul", "ol"}
    # Code, tables, display math, headings and footnotes are not prose.
    SKIPPED = {"pre", "table", "sup", "h1", "h2", "h3", "h4", "h5", "h6"}
    SKIPPED_DIVS = {"math-block", "footnote"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.media_ids = set()
        self.file_ids = set()
        self._parts = []
        self._open = []
        # A list whose words all sit in in-page links (#…) is a hand-written
        # table of contents: navigation, not prose.
        self._anchors = []
        self._list_depth = 0
        self._list_start = 0
        self._list_anchor_text = False
        self._list_prose = False

    def _skipping(self):
        return bool(self._open) and self._open[-1][1]

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        media_id = attrs.get("data-media-id") if tag == "img" else None
        # Placeholders inside code never become <img>, so only real images count.
        if media_id and re.fullmatch(r"[0-9]{1,18}", media_id):
            self.media_ids.add(int(media_id))
        file_id = attrs.get("data-file-id") if tag == "a" else None
        if file_id and re.fullmatch(r"[0-9]{1,18}", file_id):
            self.file_ids.add(int(file_id))
        if tag in self.LISTS:
            if not self._list_depth:
                self._list_start = len(self._parts)
                self._list_anchor_text = self._list_prose = False
            self._list_depth += 1
        if tag == "a":
            self._anchors.append((attrs.get("href") or "").startswith("#"))
        if tag in self.BREAKS:
            self._parts.append("\n")
        if tag not in self.VOID:
            skip = self._skipping() or tag in self.SKIPPED or (
                tag == "div" and attrs.get("class") in self.SKIPPED_DIVS
            )
            self._open.append((tag, skip))

    def handle_endtag(self, tag):
        if tag in self.BREAKS:
            self._parts.append("\n")
        for index in range(len(self._open) - 1, -1, -1):
            if self._open[index][0] == tag:
                del self._open[index:]
                break
        if tag == "a" and self._anchors:
            self._anchors.pop()
        if tag in self.LISTS and self._list_depth:
            self._list_depth -= 1
            if not self._list_depth and self._list_anchor_text and not self._list_prose:
                del self._parts[self._list_start:]
                self._parts.append("\n")

    def handle_data(self, data):
        if self._skipping():
            return
        if self._list_depth and data.strip():
            if self._anchors and self._anchors[-1]:
                self._list_anchor_text = True
            else:
                self._list_prose = True
        self._parts.append(re.sub(r"\s+", " ", data))

    def text(self):
        lines = (" ".join(line.split()) for line in "".join(self._parts).split("\n"))
        return "\n".join(line for line in lines if line)


def _read_safe_html(value):
    reader = _SafeHtmlReader()
    reader.feed(value or "")
    reader.close()
    return reader


def media_ids_in_html(value):
    """IDs of the media placeholders a reader actually sees as images."""
    return _read_safe_html(value).media_ids


def file_ids_in_html(value):
    """IDs of the attachments a reader actually sees in the article (D-179)."""
    return _read_safe_html(value).file_ids


STANDALONE_URL_RE = re.compile(r"https?://[^\s<>\"]+", re.I)
_VOID_TAGS = {"img", "br", "hr", "input", "wbr"}


class _StandaloneLinkReader(HTMLParser):
    """顶层段落里只有一个链接（或一个裸网址）时记下它的地址（D-180）。"""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.depth = 0
        self.paragraph = None
        self.links = []

    def handle_starttag(self, tag, attrs):
        paragraph = self.paragraph
        if paragraph is None:
            if tag == "p" and self.depth == 0:
                self.paragraph = {"href": None, "inside": 0, "done": False, "bad": False, "text": []}
            elif tag not in _VOID_TAGS:
                self.depth += 1
            return
        if paragraph["inside"]:
            if tag == "img" or tag == "a":
                paragraph["bad"] = True
            elif tag not in _VOID_TAGS:
                paragraph["inside"] += 1
            return
        values = dict(attrs)
        if tag != "a" or paragraph["done"] or not values.get("href") or "data-file-id" in values or values.get("class"):
            paragraph["bad"] = True
            return
        paragraph["href"] = values["href"]
        paragraph["inside"] = 1

    def handle_endtag(self, tag):
        paragraph = self.paragraph
        if paragraph is None:
            if tag not in _VOID_TAGS:
                self.depth = max(0, self.depth - 1)
            return
        if tag == "p" and not paragraph["inside"]:
            text = "".join(paragraph["text"]).strip()
            if not paragraph["bad"]:
                if paragraph["href"] and paragraph["done"] and not text:
                    self.links.append(paragraph["href"])
                elif not paragraph["href"] and STANDALONE_URL_RE.fullmatch(text):
                    self.links.append(text)
            self.paragraph = None
            return
        if paragraph["inside"]:
            paragraph["inside"] -= 1
            if paragraph["inside"] == 0:
                paragraph["done"] = True

    def handle_data(self, data):
        if self.paragraph is not None and not self.paragraph["inside"]:
            self.paragraph["text"].append(data)


def standalone_links_in_html(value):
    """安全 HTML 里自成一段的链接地址，按出现顺序（可能重复）。只看顶层段落，列表、引用、脚注里的不算。"""
    if not value:
        return []
    reader = _StandaloneLinkReader()
    reader.feed(value)
    reader.close()
    return reader.links


def file_ids_in_markdown(value):
    if not value:
        return set()
    return {int(match.group(1)) for match in FILE_PLACEHOLDER_RE.finditer(value)}


def plain_text_from_html(value):
    """Visitor-facing prose, one paragraph or list item per line."""
    if not value:
        return ""
    key = hashlib.sha256(value.encode("utf-8")).digest()
    cached = _cache_get(_PLAIN_TEXT_CACHE, key)
    if cached is not None:
        return cached
    text = _read_safe_html(value).text()
    _cache_put(_PLAIN_TEXT_CACHE, key, text, _PLAIN_TEXT_CACHE_SIZE)
    return text
