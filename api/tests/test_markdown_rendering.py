"""正文渲染里与 Jupyter 笔记有关的规则（D-198）。只测渲染函数，不经过接口。"""
import re

import pytest

from app.common.markdown import media_ids_in_html, render_safe_markdown, render_safe_markdown_document


def formulas(markdown):
    return re.findall(r'data-math="([^"]*)"', render_safe_markdown(markdown))


@pytest.mark.parametrize(("source", "expected"), [
    # 变量名里的下划线是作者写的，照样显示。
    (r"state=(enc\_outputs,\ hidden\_state)", r"state=(enc\_outputs,\ hidden\_state)"),
    (r"K=key\_values\cdot W_K", r"K=key\_values\cdot W_K"),
    (r"\mathrm{enc\_valid\_lens}", r"\mathrm{enc\_valid\_lens}"),
    (r"d\_model", r"d\_model"),
    (r"a=1 \\enc\_len", r"a=1 \\enc\_len"),
    (r"\textbf{a\_b}+\text{k\_v}", r"\textbf{a\_b}+\text{k\_v}"),
    # Pandoc 转来的旧稿：短符号和命令后面的仍是下标。
    (r"x\_i+W\_K", "x_i+W_K"),
    (r"a\_ia\_j", "a_ia_j"),
    (r"\alpha\_i+\theta\_{old}", r"\alpha_i+\theta_{old}"),
    (r"x\_{valid}", "x_{valid}"),
])
def test_math_underscores_follow_what_the_author_wrote(source, expected):
    assert formulas(f"${source}$") == [expected]
    assert formulas(f"$$\n{source}\n$$") == [expected]


@pytest.mark.parametrize("closing", ["```", " ```", "   ```", "`````"])
def test_text_after_an_indented_closing_fence_stays_text(closing):
    html = render_safe_markdown(f"```text\n第一块\n{closing}\n\n这句是**正文**。\n\n```text\n第二块\n```\n\n结尾")
    assert html.count("<pre>") == 2
    assert "<p>这句是<strong>正文</strong>。</p>" in html
    assert "```" not in html


def test_indented_fences_drop_only_their_own_indent():
    assert render_safe_markdown("  ```python\n  if x:\n      y\n  ```\n正文") == (
        '<pre><code class="language-python">if x:\n    y\n</code></pre>\n<p>正文</p>'
    )
    nested = render_safe_markdown("- 项\n\n  ```python\n  a\n  ```\n- 二\n\n```text\nx\n ```\n正文")
    assert nested.count("<pre>") == 2 and nested.count("<li>") == 2 and nested.endswith("<p>正文</p>")
    # 没有收尾、或者语言写得不像语言的围栏照旧当文字，不吞后文。
    stray = render_safe_markdown("```[cite: 1]\n\n正文\n\n```text\nx\n```\n\n结尾")
    assert "<p>正文</p>" in stray and stray.count("<pre>") == 1


def test_a_table_may_follow_a_line_of_text():
    table = "| a | b |\n|---|---|\n| 1 | 2 |"
    assert render_safe_markdown(f"下面是对比：\n{table}").startswith("<p>下面是对比：</p>\n<table>")
    assert render_safe_markdown("> 引用\n" + "\n".join(f"> {row}" for row in table.split("\n"))).count("<table>") == 1
    listed = render_safe_markdown("- 项\n" + "\n".join(f"  {row}" for row in table.split("\n")) + "\n- 二")
    assert listed.count("<table>") == 1 and listed.count("<li>") == 2 and listed.count("<ul>") == 1


def test_lines_that_only_look_like_tables_are_left_alone():
    table = "| a | b |\n|---|---|\n| 1 | 2 |"
    assert f"文字\n{table}\n" in render_safe_markdown(f"```\n文字\n{table}\n```")
    assert f"文字\n{table}\n" in render_safe_markdown("- 项\n  ```\n  文字\n" + "\n".join(f"  {row}" for row in table.split("\n")) + "\n  ```")
    assert render_safe_markdown("文字 a|b\n---\n后文").startswith("<h2")
    # 表格里再出现分隔行，仍是同一张表。
    assert render_safe_markdown(f"{table}\n| c | d |\n|---|---|").count("<table>") == 1


def test_angle_brackets_that_are_not_html_stay_visible():
    html = render_safe_markdown("词元 <bos>、<pad> 与 </think>，比较 a<b 且 c>d，`<eos>`。")
    assert html == "<p>词元 &lt;bos&gt;、&lt;pad&gt; 与 &lt;/think&gt;，比较 a&lt;b 且 c&gt;d，<code>&lt;eos&gt;</code>。</p>"
    assert render_safe_markdown("<instruction>\n内容\n</instruction>") == "<p>&lt;instruction&gt;\n内容\n&lt;/instruction&gt;</p>"


def test_real_html_and_links_keep_working_and_stay_safe():
    assert render_safe_markdown('甲<br>乙 x<sup>2</sup> <span style="color:red">红</span><!-- 注 -->') == (
        "<p>甲<br>乙 x<sup>2</sup> <span>红</span></p>"
    )
    assert '<a id="s01"></a>' in render_safe_markdown('<a id="s01"></a>\n\n## 一')
    assert render_safe_markdown("<https://a.example/x_y?q=1>") == (
        '<p><a href="https://a.example/x_y?q=1">https://a.example/x_y?q=1</a></p>'
    )
    for hostile in ('<bos onclick="x()">', "<img src=x onerror=alert(1)>", "<b onmouseover=x>y</b>", "<javascript:alert(1)>"):
        html = render_safe_markdown(hostile)
        assert not re.search(r"<[^>]*\son\w+\s*=", html) and "href" not in html


def test_images_inside_raw_html_blocks_are_shown():
    html = render_safe_markdown(
        '<div align="center">\n[[ym-media:3]]\n</div>\n\n'
        "<table><tr><td>[[ym-media:4]]</td><td><code>[[ym-media:5]]</code></td></tr></table>\n\n"
        "```html\n<center>[[ym-media:6]]</center>\n```"
    )
    assert media_ids_in_html(html) == {3, 4}
    assert "[[ym-media:5]]" in html and "[[ym-media:6]]" in html


def test_images_stay_inside_table_cells_and_links():
    html = render_safe_markdown("| 图 | 说明 |\n|---|---|\n| [[ym-media:3]] | 甲 |\n\n[[[ym-media:4]]](https://a.example/)")
    assert re.search(r'<td><img [^>]*data-media-id="3"[^>]*></td>\s*<td>甲</td>', html)
    assert re.search(r'<a href="https://a.example/"><img [^>]*data-media-id="4"[^>]*></a>', html)


def test_top_level_headings_are_in_the_outline():
    outline = render_safe_markdown_document("# 上篇\n\n## 一\n\n# 下篇\n\n##### 很小的标题")["outline"]
    assert [(item["level"], item["label"]) for item in outline] == [(1, "上篇"), (2, "一"), (1, "下篇")]
