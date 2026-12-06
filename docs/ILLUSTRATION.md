# 墨线插画：文章题图、分享卡片与 404（D-039）

映墨的插画用作者自己的 `ink-wit-poster` 画风：粗黑墨线、暖白留白、一处亮蓝、一个物件双关。skill 在 `~/Documents/skills/ink-wit-poster/`，画风、构思方法和挑图检查都以它的 `SKILL.md` 为准。本文件只写映墨要改的地方。

## 用在哪

| 用途 | 比例 | 尺寸 | 从哪来 | 页面上 |
|---|---|---|---|---|
| 早期首页叙事（D-041） | 16:9 / 4:3 / 1:1 / 3:3.8 / 5:4 | 详见 `docs/HOME.md` | `web/src/assets/story/ink/*.webp` | D-041 版画与分镜存档。D-076 首页与分享图用实拍封面 |
| 文章题图 | 16:9 | 长边至少 1536px，能放大到 2400px 更好 | 上传并标记为插画，设为这一篇的封面 | 文章页卷首；`/posts` 文章列表条目 |
| 分享卡片 | 横版 + 1:1 | 后端从题图生成，不另外出图 | 自动 | 横版给 `og:image`；方图给微信对话里的小缩略图；输出 JPEG |
| 404 插画 | 16:9 | 同题图 | `web/src/assets/illustration/not-found.jpg` | 404 页，也用于文章不存在 |
| 搜索未命中插画 | 16:9 | 1280 × 714 WebP | `web/src/assets/illustration/search-empty.webp` | `/search` 零结果空境（放大镜滤字网）；浅色叠纸，深色装裱暖纸展垫（D-039） |
| 写作后台空校样 | 4:3 | 960 × 720 透明 WebP | `web/src/assets/illustration/studio-proof-empty.webp` | `/studio/new` 与草稿空校样；浅色直接落纸，深色置入纸色圆角卡片（D-039） |
| 加载中断插画 | 16:9 | 1600 × 900 WebP | `web/src/assets/illustration/load-error.webp` | 文章/随记列表与详情加载失败页（拔出的插头电线绕成打盹的猫）；对齐 404 非对称海报跨页（D-039、D-060） |
| 随记与文章空态插画 | 16:9 | 1600 × 900 WebP | `web/src/assets/illustration/notes-empty.webp` | `/notes` 与 `/posts` 尚无内容空境（螺旋线圈便签本末尾线圈绕成栖鸟）；对齐 404 非对称海报跨页（D-039、D-060） |
| 相册空态插画 | 16:9 | 1600 × 900 WebP | `web/src/assets/illustration/album-empty.webp` | `/album` 尚无照片空境（35mm 胶卷暗盒拉出的齿孔胶片围成等待第一帧的空白画框）；对齐 404 非对称海报跨页（D-039、D-061） |

**不用在**：`/album` 摄影相册（按 `is_illustration` 标记自动排除）与界面元素（按钮、徽标、边框等）。亮蓝 `#0085FC` 只在图里，不进颜色 token。

- **首页与文章切勿撞图**：已有文章（例如测试库中的 `#31` 多头台灯、`#33` 书页齿轮、`#35` 眼镜钥匙）的题图不长期复用到首页固定槽位，首页各栏按 `docs/HOME.md` 独立构思生成。
- **skill 与参考图位置**：`~/Documents/skills/ink-wit-poster/`（包含 `SKILL.md`、`style-anchor.png`、`reference-function.png`、`reference-material.png`）。

作者可通过 `PATCH /api/v1/uploads/manage/media/<媒体 ID>` 设置 `{"is_illustration": true}`。写作后台在 B3 接入这个设置。B2 相册按该标记排除插画。全屏灯箱（`MediaLightbox`）遇到 `is_illustration` 时同样采用 `--ps-illustration-matte` 纸卡衬底，防止深色模式下黑墨线直接浮在暗底上。

## 怎么生成

照 skill 的流程，按这个顺序拼进一次请求：

1. 附上 `style-anchor.png`，标注为 **PRIMARY STYLE REFERENCE**；需要时再附一张最相关的辅助图，标注为 **AUXILIARY CONCEPT EXAMPLE**。
2. 贴上 skill 里「出图提示词的固定风格块」整段。
3. 贴上下面的**映墨覆盖段**（它让风格块里关于标题、字体和 4:5 的要求失效）。
4. 贴上这一张的内容说明。

### 映墨覆盖段

```text
Overrides for the Yingmo blog (these take precedence over the style block above):
- Illustration only. No headline, no title, no labels, no footer, no numbering, and no letters or digits anywhere except inside the small blue printed-texture region. Ignore the typography and headline placement instructions.
- Canvas 16:9 landscape. Place the whole object and its transformation inside the central square of the frame, so a centered 1:1 crop still shows all of it. Leave quiet empty paper on the left and right.
- The background is flat warm off-white #FBF9F7 from edge to edge: no vignette, no border, no paper edge, no drop shadow under the drawing.
```

### 文章题图的内容说明

每篇重新构思，按 skill 的三个关系写：熟悉的物件 → 它的哪一个部件变成了什么 → 这和文章讲的事有什么关系。蓝色落在转化的关键处。先想清楚这篇文章的核心动作（调试、重构、上线、等待、删除……），再找一个本来就在做类似动作的日常物件。

可以直接参照 skill 里的辅助 B 示例写法；skill 目录里放大镜里走迷宫的那张，就是一张现成的「调试 / 搜索」题图。

### 404 插画

意思是「这一页出去走走了」。

```text
Content: one flat 16:9 illustration for a blog's "page not found" screen. The idea: the page went for a walk.
Draw a thick hardcover book lying open, seen at a slight angle. One page has been torn out near the spine; the ragged strip left in the book continues as a single connected piece of paper that stands up and becomes a small paper figure walking off to the right, the SAME torn paper forming its body, with a tiny knapsack. Keep the connection between the torn edge in the book and the figure's feet unbroken and legible. The figure walks seriously and unhurried, not waving, no cartoon face.
Only the empty gap in the book where the page used to be is bright blue, filled with fine black letters and digits and a few white glyphs. Everything else is warm off-white paper and black ink.
Input reference: style-anchor.png is PRIMARY STYLE REFERENCE ONLY; reference-material.png is an AUXILIARY CONCEPT EXAMPLE of a material transformation. Do not copy the cassette, faces, snail or any wording.
```

原图放进 `web/src/assets/story/incoming/404.png`，页面使用导出的 1600 × 900 JPEG `web/src/assets/illustration/not-found.jpg`。404 和缺失文章共用这张插画。

## 页面上怎么放

- **浅色模式**：`img { mix-blend-mode: multiply }`，暖白底叠在纸上会变成纸色，墨线像直接印在页面上。容器本身要铺纸色（同黏土像，见 `paper-story-ui` 的 `references/pitfalls.md`）。
- **深色模式**：图片装进共享暖纸展垫（`--ps-illustration-matte`），沿用 24px 圆角并在纸面上用 `multiply` 叠印。内边距留出空纸。
- **alt**：写物件和双关，例如「一本摊开的书，撕掉的那一页变成一个纸人走开了」。
- 题图不放视差、不做剧场；只用 22px reveal（D-020）。

## 挑图

skill 的检查表之外，映墨再看三条：

- 画面里除了蓝色区域的字母纹理，没有任何文字。
- 把画面中间裁成正方形，物件和它的转化仍然完整。
- 底色是平的暖白，四边没有暗角、纸边或投影。
