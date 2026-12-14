# 映墨 · 文献精读小样

用浏览器打开 [index.html](index.html) 就能离线试写。可先看 [22 秒操作演示](tutorial.mp4)。小样独立运行，和映墨后台、数据库、发布流程没有连接。

## 试写一篇

1. 打开后先读《残差，到底是谁减谁？》。点「写批注」可以在示例上试写。
2. 换自己的论文时，点「导入 Markdown」，选择 [试写.md](试写.md) 或粘贴原文。建议保留章节标题，段落之间留空行。行内公式用 `$…$`，独立公式用 `$$…$$`。图片仅保留说明。
3. 拖选原文，松开鼠标后点「只划线」或「写批注」。想展开讲时，点段落下面的「写解读」，可写小标题、正文和公式。
4. 点「读成稿」。写过批注、划线或解读的段落会自动入稿。回到「写批注」可以手动选入或移出整段。
5. **刷新或关闭前请先保存。**「保存可续写副本」会下载包含全部原文和批注的 HTML，重新打开副本可以接着写。「下载成稿 .md」只导出入稿内容，批注跟在引文后，可对照 [精读示例.md](精读示例.md)。

## 文件

- [src/](src/) 保存当前 Markdown 版的页面、样式、脚本和浏览器检查。
- [archive/first/](archive/first/index.html) 保存最早的 Transformer 圈点小样及 [演示](archive/first/tutorial.mp4)。
- [archive/pdf-lab/](archive/pdf-lab/index.html) 保存早期 PDF 导入实验及 [演示](archive/pdf-lab/tutorial.mp4)。当前版本直接接收 Markdown。
- 各版本的 `qa-output/` 保存本机检查截图，按项目约定由 Git 忽略。

## 修改后重建

只有修改源码时才需要重建。以下命令在 `docs/paper-reading/` 运行。先安装项目的 `web/` 依赖，并在 Python 环境中安装 `fonttools`。重建会覆盖对应的 `index.html`。

```sh
npm install --prefix . --no-save --no-package-lock --ignore-scripts markdown-it@14.1.0
python3 src/build.py
```

运行交互检查和浅深色截图需要本机 Chrome 和 Node.js 22 或更高版本。

```sh
python3 src/runner.py check
python3 src/runner.py matrix
```

如需重建历史版本，先生成首版，再生成使用首版字体与页头的 PDF 实验版。

```sh
npm install --prefix . --no-save --no-package-lock --ignore-scripts markdown-it@14.1.0 pdfjs-dist@6.5.438
python3 archive/first/src/make.py
python3 archive/pdf-lab/src/build.py
```
