# 映墨全站 UI 工艺统一与精修开发计划（U1–U10）

> **交接文档**：供后续接手会话直接按切片逐一执行。**铁律：每次只做 1 个切片，跑通检查并完成 2× 截图自审，等维护者确认后再开下一切片，严禁打包赶工。**

---

## 0. 交接背景与当前工作区状态

### 本轮已完成并已验证（未提交，请保留不要回退）
- `/posts` 与公共页头/页脚的 16 项版面与 `ink-cut-ui` 修复（手机 375px 导航防重叠、`40px` 字标与链接热区、页头深色木刻搜索钮、刊头防孤字、>60 字长标题四行截断、无图卡去重复日期、标题宋体/摘录无衬线统一、7/5 栏同行对齐、深色插画底卡收敛、Bahdanau `object-position: top`、手机页脚 5+4 换行、墨滴贴纸锁标题旁、头条与翻页换装木刻按钮）。
- 三处重点工艺返工（已过 `npm run check` 与 `qa-output/posts-inkcut-craft/` 9 组 2× 截图核验）：
  1. `web/src/ui/StudioInkMarks.jsx`：新绘 4 枚 `44×44` 粗墨木刻标 `film`、`archive`、`tag`、`calendar`。
  2. 首页首屏操作条（`WelcomePage.jsx`、`home.css`）：主钮换 `.wood-cta`，`00:15 短片` 换 `.wood-tool-btn` + `film` 标；同步收口游客顶栏与中段「最近写作」操作钮及 `HeroPen` 紧凑笔架圆角。
  3. `/posts` 分类条与站内索引（`PostsPage.jsx`、`posts.css`）：撤下圆角灰药丸换 `.wood-seg`，撤下裸文字 `全部分类 · 按标签 · 按年月 →` 换 3 枚 `.wood-bookmark-link` + `archive/tag/calendar` 木刻牌。
- 工作区另有未提交的既有改动（含 `web/src/ui/InkWaveCanvas.jsx`、`api/app/posts/continuations.py` 及部分 `web/src/` 文件），**切勿擅自 `git checkout` 或丢弃未提交工作，也不要擅自推送**。
- 动手前仍须遵循 `AGENTS.md`：按顺序读 `docs/ROADMAP.md`、`docs/DECISIONS.md`、`docs/FEATURE-MAP.md`，以及 `.agents/skills/ink-cut-ui/SKILL.md`（先看 `assets/` 视觉锚点图）和 `paper-story-ui` skill。

### 维护者已确认的开工口径（2026-11-26）

1. 依次推进 U1–U10，每次完成一个切片并交付 2× 截图，自审后等维护者确认。
2. 一级栏目页沿用 `/posts` 的宋体中文、淡墨斜体英文和发丝线副栏。条目数量放在副栏，标题旁撤下上标计数。
3. 二级详情页采用木刻返回书签、淡墨眉标和宋体大标。刊头贴纸保留首页笔尖、文章墨滴、相册相机，随记、归档、分类、标签、搜索、关于和后台管理页撤下刊头墨滴（D-056）。

---

## 1. 全站自查发现的 5 个总病根（供接手者快速建立全局观）

1. **四套按钮与控件语言在全站互相打架**
   - `web/src/styles/ink-cut.css` 的暖纸硬墨木刻（`.wood-*`）
   - `web/src/styles/components.css:121-260` 遗留的「V2 轻纸精雕」软灰药丸体系（`.soft-pill-back` / `.soft-pill-cta` / `.soft-pill-ghost` / `.soft-seg`，目前仍在 `/posts/:slug`、`/notes/:id`、`/album`、所有认证页运行）
   - `web/src/styles/home.css:676-983` 暗房与检片台的 `0px` 直角 1px 细灰线框
   - `web/src/ui/ExtraControls.jsx` 及后台管理页里的裸原生 `<select>`、原生 `<input type="checkbox">`、1px 细线框
2. **深色模式存在多处硬伤**
   - `WelcomePage.jsx:113` 仍挂 `.story`，被 `ink-cut.css:26-29, 217-227` 强锁浅色 → 首页深色 `.wood-cta` 变黑贴黑、`.wood-tool-btn` 丢白廓（同时 `paper.css:452` 的 `.story { word-break: keep-all }` 泄漏到首页卡片）。
   - `.soft-seg` 深色激活态背景 `#1f1f1e`（`--ps-ink-raised`）比轨道 `#232220`（`--ps-pill-bg`）还暗，`/album` 与文章页阅读设置选中态隐身。
   - 写死 `#141414` 描边的 `StudioInkMark` 被放进深灰 `#232220` 胶囊（`ArticleTools.jsx:194` 手机目录钮、`AlbumFilmstripDock.jsx:250` 取景钮），深色下图标消失。
   - `ink-cut.css:111-114, 351-356, 377-418` 与 `photo-gallery.css:30-31, 360` 在 `:hover / :active / [aria-expanded="true"] / [data-state="ok"]` 覆写 `box-shadow` 时抹掉深色柔白模切外廓；`browse.css:303-308` 对 `PageNavigator` 的 `.page-nav-num.is-current` 零深色规则，深色下当前页码隐身。
   - `tokens.css:44` 深色 `--error: #f39486` 配 `#faf8f0` 奶白字/底（`.wood-cta--danger` / `.wood-tool-btn--danger:hover`），对比度仅 ~2.1:1。
   - `taxonomy.css:346-356` 深色选择器 `(0,3,0)` 覆盖了 `.tag-specimen[data-weight="quiet"]` `(0,2,0)`；`posts.css:551-565` 深色插画规则 `(0,4,0)` 覆盖了手机 `<=680px` 撑满规则 `(0,3,0)`。
3. **电光蓝 `#0085FC` 失控且存在 4 种冲突蓝**
   - 规范只许出现在三处（图标一处巧思、唯一主按钮偏影、细指针悬停反馈），但首页有 20+ 处染蓝、`/archive` 选定年月同屏 6–7 处蓝、正文链接/引用/代码高亮大片染蓝、`/album` 每条地点挂蓝点、`/tags` 与详情页 `#` 染蓝、`/about` 静态 `作者` 印签与材质 tab 下划线染蓝、`ContinuationLinkDialog` 单弹窗 5 处蓝影、`/search` 错误/越界态双 `.wood-cta` 蓝影。
   - 色值混用 `#0085fc`、`#3b9eff`、`#2968d8`（`HeroPen`/`NibSticker`）、`#6bc0ff`；深色插画底卡白底混用 `#fbf9f7`、`#faf8f2`、`#f5f3eb`、`#faf8f0` 四种且 `mix-blend-mode: normal` 显矩形纸缝。
4. **刊头、标题字体、空态与图标分裂**
   - 刊头三套并存；`TaxonomyIndexPage` 与 `TaxonomyDetailPage` 漏引 `@fontsource/instrument-serif/latin-400-italic.css` 渲染假斜体；`BrowseEntry`（分类/标签详情）把文章排黑体、无题随记排宋体（与 `/posts`/`/archive`/`/search` 相反）；正文 `h2-h6` 与 `/album` 头条标题仍为黑体。
   - `EmptySpread` 已建好，但核心阅读页和 `/studio` 列表仍在用裸 `1px` `.state` 框，且 `/posts` `/notes` `/album` 首次加载失败同时渲染 `<State kind="error">` 和 `<PaginationButton>` 两个报错条。
   - 全站多处按钮/圆钮/关闭印塞裸 Unicode（`▸ × ✓ ↑ ← → + − ↵`），`InkArrow` 缺 `up` 方向。
5. **手机端（375 / 390px）与触控热区大量走过场**
   - 十余处热区 `<40px`（`20px` 删标签叉、`22px` 黑盒针、`24–26px` 代码复制与文章字号钮、`28px` 密码显隐、`30–34px` 各类筛选/返回/分页钮）。
   - 窄屏硬伤：`/album` 相机气泡右溢且对触屏写“按 Esc 退出”；`/search` 375px 输入框被挤剩 `141px`；`PageNavigator` 375/390px 折两行；`StudioEditorPage` 顶栏在 `641–1200px` 和 `375px` 列宽碰撞/溢出；`/archive` 与 `/search` 手机端唯一可见元数据带 `aria-hidden="true"`；`/about` `330×310` `touch-action: none` 截断竖滑。

---

## 2. 每个切片的防敷衍铁律与验收入口

1. **一次只做 1 个切片**：改完当前切片后立刻验收并交卷，不越界修改下一切片页面。
2. **浅深双套必成对**：所有 `:root[data-theme="dark"]` 规则必须同步写 `@media (prefers-color-scheme: dark) { :root:not([data-theme]) ... }`。
3. **强制检查命令**：
   - 前端构建与预算：`cd web && npm run check`（必须 0 warning、包体过线）
   - 若涉及后端或回归总验：`cd api && .venv/bin/pytest`
   - 2× 无头 Chrome 截图核验：基于 `web/scripts/qa/shoot.mjs`，起隔离临时副本数据库（**绝不修改 `api/instance/yingmo_dev.db`**）+ Flask 托管 `web/dist`，抓取当前切片所有页面的 `1440×900` & `375×844`（必要时加 `768`/`1024`）× 浅/深色 + 交互展开态，逐张用 `read_file` 目检后再向维护者汇报。

---

## 3. 分切片开发计划（U1–U10）

### U1 · 地基统一：共享基元、色板收敛、暗色外廓与图标补全
- **涉及文件**：`web/src/styles/tokens.css`、`web/src/styles/ink-cut.css`、`web/src/ui/InkArrow.jsx`、`web/src/ui/StudioInkMarks.jsx`、`web/src/ui/EmptySpread.jsx`、`web/src/styles/empty-spread.css`、`web/src/ui/PaginationButton.jsx`
- **开工三问**
  - 唯一任务是让共享控件在暖纸和夜纸上保持一致、清晰、可操作。
  - 组件验收首屏放木刻控件状态、20px 与 30px 图标、暖纸插画展垫。
  - 翻页失败与重试从实际列表验证。刊头按各页面切片落地。
- **待办**：
  - [x] 统一全站电光蓝基准为 `#0085FC`（修正 `tokens.css:142,163` 深色 `--ps-blue` 漂移），修正 `--ps-radius-md: 12px` < `--ps-radius-sm: 14px`（`tokens.css:120-121`）。
  - [x] 统一深色插画底卡 `--ps-illustration-matte`、圆角及 `mix-blend-mode: multiply`（消除 `normal` 导致的浅色矩形接缝）。
  - [x] 修复深色危险按钮对比度：为 `.wood-cta--danger` 与 `.wood-tool-btn--danger:hover`（`ink-cut.css:229-251, 391-395`）提供高对比深朱红令牌，解决 `#f39486` 配奶白 2.1:1 不可读问题。
  - [x] 拆解 `ink-cut.css:26-29, 217-227, 325-327` 对 `.story` 的浅色硬锁。
  - [x] 深色硬墨控件与危险主钮的交互态保留柔白模切外廓。普通主钮以暖纸与蓝偏影收边。触屏按下压低控件并收短偏影。
  - [x] 修复纯文字 `.wood-cta` 右侧 `6px` 不对称 padding（`ink-cut.css:148`），使无圆箭的确认钮居中对称；修复 `.wood-cta:disabled` 撤回中性投影不再留惨淡蓝影。
  - [x] 粗指针下分段项最小高度为 `36px`，分段外框约 `46px`。小方印最小高度为 `40px`，控件宽度随内容。
  - [x] `InkArrow.jsx` 新增 `direction="up"`。
  - [x] `StudioInkMarks.jsx` 加粗偏细笔触（`italic:111`、`image:73`、`archive:322-323`、`film:308-313`），并按 `svg-icon-spec.md` 新绘粗墨标：`close`、`zoom-in`、`zoom-out`、`copy`、`check`。
  - [x] 修复 `PaginationButton.jsx:29` 在 `count === 0` 且首次加载失败时重复渲染报错条；修复 `EmptySpread.jsx:39` 硬编码 `lang="en"` 与 `empty-spread.css:59` 常驻蓝色下划线。
- **验收**：`npm run check` + 浅/深色所有 `.wood-*` 静息/悬停/按下/禁用/危险态与新图标 `20px/30px` 2× 截图检查。

- **维护者已验收**。控件状态、20px / 30px 图标、首次加载失败与实际页面的 2× 截图见 [U1 截图](../qa-output/u1/)。

---

### U2 · 全站公共外壳：页头、页脚与跨页一致性
- **涉及文件**：`web/src/app/Shell.jsx`、`web/src/ui/SiteFooter.jsx`、`web/src/ui/InkWaveCanvas.jsx`、`web/src/styles/layout.css`
- **开工三问**
  - 唯一任务是让访客和读者在首页与内页辨认站点、找到入口并控制会话。
  - 页头放映墨字标、当前会话可用的导航或登录入口、主题与会话操作。
  - 完整站点索引与回顶部在页脚，退出确认和会话提示留在页头附近。
- **待办**：
  - [x] 统一 `.ps-logo` 在首页 `/` 与 `.paper` 内页的形态与顶栏高度，消除跨页切换时字标从三行塌成一行的跳动（`paper.css:148-157` vs `layout.css:26-53`）。
  - [x] 重做 `ThemeToggle`（固定宽度/节奏，点击不再导致右工具栏左右跳动）与 `SignOutButton`（退出二次确认态匹配木刻气质，不再突变红色 `999px` 圆药丸挤偏导航）。
  - [x] 给 `.site-session-error`（`Shell.jsx:113`、`layout.css:71`）补齐暖纸硬墨实底浮条，杜绝透明文字叠压正文。
  - [x] 修正 `/search` 当前页时页头 `.site-search-link[aria-current="page"]`（`layout.css:98-108`）常亮蓝影抢焦点的问题；补齐 `641–820px` 搜索钮 `≥40px` 热区。
  - [x] 升级 `SiteFooter`：回顶方印直接复用 `.wood-mini-btn` + `<InkArrow direction="up" />`（含 `:active` 下沉）；撤掉 `.site-footer-links a:hover` 蓝色下划线（`layout.css:201-206`）；手机页脚网格改健壮布局兼容游客态与自定义长链接。
  - [x] 优化 `InkWaveCanvas.jsx`：静止时停止 `requestAnimationFrame` 60fps 空转（仅指针交互或过渡时绘制）；`prefers-reduced-motion` 下移除中央常驻蓝斑（`lines 89, 121`），深色蓝统一 `#0085FC`。
- **验收**：首页 + `/posts` + `/search` + 游客态 × `1440 / 768 / 375` × 浅/深色 + 退出确认与主题切换的 2× 截图。
- **待维护者复审**。矩阵及页脚、会话失败补图见 [U2 截图](../qa-output/u2/index.html)。

---

### U3 · 首页 `/` 精修：暗房检片台、钢笔架、蓝克制与游客态
- **涉及文件**：`web/src/pages/WelcomePage.jsx`、`web/src/ui/HomeDarkroomStage.jsx`、`web/src/ui/EditorialFilm.jsx`、`web/src/ui/HeroPen.jsx`、`web/src/ui/Primitives.jsx`、`web/src/styles/home.css`、`web/scripts/qa/shoot.mjs`
- **开工三问**
  - 唯一任务：让访客与已登录读者在浅深双主题、桌面与手机下，都能清楚读懂映墨的定位、顺畅体验暗房黑盒与钢笔批注，并直达阅读与相册入口。
  - 首屏三样：「拆开看，再写清楚。」宋体大标与真斜体英文副题、双色墨度简介与唯一主按钮 / 短片 / 去壳版画笔尖操作条、右栏书墙木刻主视觉插画。
  - 其余去处：炭黑暗房黑盒透视与四幕短片检片台、读/算/写三联版画卡、最近写作、暗房印样（严格遵守 D-040 访客零请求与锁定态）以及含完整站内索引与回顶方印的 Colophon 尾页。
- **待办**：
  - [x] 剥离 `WelcomePage.jsx` 的 `.story` 遗留耦合（修复 `word-break: keep-all` 泄漏与深色模式破损，同步更新 `shoot.mjs` 就绪选择器与引入 `Instrument Serif italic` 真斜体），补齐深色下 `.home-night` / `.home-footer` 与页面的发丝线分隔及首屏插画暖纸展垫圆角。
  - [x] 暗房与短片检片台换装 `ink-cut-ui`：
    - `.home-night-seg` 撤 `0px` 细线框换 `.wood-seg`，补全 `aria-controls` / `role="tabpanel"` / `←/→/Home/End` 键盘切换，黑盒舞台通过独立无嵌套切换按钮支持键盘操作；
    - `.home-reel-trigger` 撤 `0px` 细线框与裸 `▸`，统一为 `.wood-tool-btn` + `<StudioInkMark name="film" />`；
    - `.reel--embedded .reel-btn` 换 `.wood-mini-btn` 统一圆角、关闭钮换 `<StudioInkMark name="close" />`、触屏热区 `≥40px` 并修复 375px 网格 `min-width: 0` 溢出；`.home-xray-pin` 改暖纸硬墨标牌（撤整块纯蓝填充与 `#6bc0ff`），手机端热区 `≥40px` 且减弱动态下保持居中定位。
  - [x] 解放 `HeroPen` 的 `NibSticker`：去虚线盒与 `filter: none`，还原四层版画贴纸落纸呼吸感；去掉文案里生硬的 `(Esc)`；修正钢笔 SVG 深色暖纸外廓、`useId()` 隔离 `#ps-stipple` 与滤镜、标准蓝 `#0085FC` 笔环（同步统一 `NibSticker` 默认蓝点并移除页面内死 `<svg>` 定义）；修 `.hero-pen-hint` 暖纸硬墨底防深色黑贴黑与 375px 窄屏防溢出。
  - [x] 全面收敛 `home.css` 20+ 处泛滥电光蓝（顶栏进度条、蓝点、导语常驻蓝底块、暗房蓝标/蓝编号/短片蓝章标、三联卡蓝横线、最近写作 `/02` 与卡片蓝底/左蓝条/蓝箭、访客面板蓝标/蓝号、各类链接蓝下划线）。
  - [x] 修游客态与版面缺陷：消除「最近写作」游客态左右并排两个 `/login` 按钮重复；重做 5 张未曝光暗房底片占位（暗房点阵纸 + 35mm 齿孔轨 + 5 种原比例画幅内框）；桌面 2 栏边框收敛到 `min-width: 681px` 修复手机端第 3 张卡缺底线 bug；修游客手机首屏顶距压页头并齐平游客顶栏按钮高度；修 `.home-dotted-pop` 深色暖纸黑影与左对齐、修 `.home-plate-frame.is-contain` 深色随纸面卡片令牌变暗；补全尾页 `INDEX` 双栏站内目录并用 `.wood-mini-btn` + `<InkArrow direction="up" />` 重做回顶钮；实测 `hero-study-1360.webp` 确为 `1080×486`（保留准确 `1080w` 并将默认 `src` 换高清图）、撤除写死的 `1600×720` 图注、清理开发注释并复用 `--ps-font-reading-serif` 消除 `--home-zh-serif` 重复定义。
- **验收**：登录态 & 游客态 × `1440 / 375` × 浅/深色 + 暗房展开 + 短片播放 + 提笔态 + 微浮窗 + 减弱动态共 45 张 2× 截图。
- **待维护者复审**。矩阵及交互、键盘、减弱动态核验见 [U3 截图](../qa-output/u3/index.html)与[浏览器检查记录](../qa-output/u3/浏览器检查.txt)。

---

### U4 · 文章列表 `/posts` 收口与文章阅读页 `/posts/:slug` 全面脱灰
- **开工三问**：
  - `/posts`：唯一任务是让读者按时间脉络浏览最新一篇与往期专刊，并按分类或站内索引直达目标文章；首屏放专刊刊头（含分类硬墨分段与书签索引）、最新一篇头条卡与近期随记引语条；往期长列表折进按月 7/5 非对称网格并分页，全量分类/标签/年月收纳到二级页。
  - `/posts/:slug`：唯一任务是提供安静耐读、无视觉噪声的沉浸式长文阅读体验；首屏放木刻返航书签与元信息、宋体卷首标题、内联硬墨字形/字号开关与题图正文（宽屏左挂无框导览轨）；手机端连载与目录折进暖纸硬墨抽屉钮，文末收敛为纸面活字标签条、精简后的系列后续与硬墨方印上下篇卡。
- **涉及文件**：`web/src/pages/PostsPage.jsx`、`web/src/ui/PostEntry.jsx`、`web/src/styles/posts.css`、`web/src/pages/PostPage.jsx`、`web/src/ui/ArticleTools.jsx`、`web/src/ui/ContinuationViews.jsx`、`web/src/content/CodeBlock.jsx`、`web/src/ui/TaxonomyStrip.jsx`、`web/src/styles/article.css`、`web/src/styles/content.css`、`web/src/styles/browse.css`
- **待办**：
  - [x] **`/posts` 收口**：显式引入 Instrument Serif 斜体；将深色插画缩宽收束进 `min-width: 681px` 修复深色手机端插画卡被锁 `84%` 宽的优先级 bug（实测满宽 100%）；撤往期卡 hover 蓝下划线/蓝箭/蓝大号日期；撤刊头重复日期 `LATEST ISSUE` 与无图头条冗余 `FEATURED ESSAY`；调整 7/5 栏等高画幅与 `object-position: center`（竖照 `38%`）兼顾架构图不切字与横照不腰斩；剥离 `.ps-feature-card` 消除悬停阴影泄漏；删除 `posts.css` 冲突顶距规则消除 `641–680px` 跳变并收紧 375px 多分类分段框排布；空/报错态接入 `EmptySpread` 并置于随记之前首屏直达。
  - [x] **`/posts/:slug` 彻底撤下 `.soft-*`**：
    - 返回钮换 `.wood-bookmark-link` + `back` 标牌（`PostPage.jsx` 正文顶条与报错页）；
    - 内联阅读设置（`ArticleTools.jsx`）升级为 `.wood-seg` / `.wood-seg-btn`（深色暖纸外廓清晰不隐身，移动端与触屏 `≥40px`）；
    - 手机 `连载`/`目录` 抽屉开关统一换 `.wood-tool-btn`（`≥40px`、配 `20px` `continue`/`list` 粗墨标落暖纸底、展开翻亮蓝偏影与 `<InkArrow direction="chevron-down" />` 旋转）；
    - `TaxonomyStrip`（`browse.css`）撤 32px 灰圆药丸与 hover 变蓝，改纸面活字标签条（`≥40px` 触控）；上下篇卡片统一宋体与 `26×26` 硬墨方印；报错态接入 `EmptySpread`、`.wood-cta`、`.wood-bookmark-link` 与 `<SiteFooter />`。
  - [x] **正文渲染与阅读秩序**：
    - `CodeBlock.jsx` 复制钮正式换 `.wood-mini-btn` + `copy`/`check` 粗墨标（淘汰 24–26px 灰药丸与裸 `✓`，触屏 `≥40px`）；
    - `content.css` 收敛正文链接、引用左线和 `.hljs-*` 代码高亮里的电光蓝洪流（重墨关键字配克制藏青/赭墨/松绿/朱砂双主题配色）；宋体阅读模式下正文 `h1–h6` 与 `ContinuationLater` 统一宋体并随「宋/黑」切换联动；以自绘 CSS 方框与反色对勾替换任务列表裸 `☐/☑`；新增 `cleanOutlineLabel` 清洗目录原生 LaTeX（`\sqrt{d}` → `√d`）；左栏补 `padding-inline: 6px` 修复当前连载圆点裁切并撤除蓝发光与刻度蓝尖；系列文末去重 `ContinuationSource`，撤掉 `OUTLINE` 装饰英文字、连载导语蓝竖条与顶部蓝进度条。
- **验收**：`/posts` + `/posts/:slug`（无图头条/实拍/插画/多分类/空态与报错 `ink-wit-poster` 海报跨页/连载/代码复制/公式目录/字体切换/手机抽屉/任务列表/后续篇/减弱动态）× `1440 / 375` × 浅/深色共 30 张 2× 截图。
- **待维护者复审**。矩阵及交互、触控、键盘、减弱动态与权限核验见 [U4 截图](../qa-output/u4/index.html)与[浏览器检查记录](../qa-output/u4/浏览器检查.txt)。

---

### U5 · 随记 `/notes` 与 `/notes/:id` 精修
- **开工三问**：
  - `/notes`：唯一任务是让读者沿北京时间日次脉络翻阅零碎想法与光影切片并直达详情；首屏放对齐 `/posts` 的宋体专刊刊头（无墨滴，含诚实计数副栏）与最新一天的日次时间线及随记卡；更早随记续页加载，大图、标签与视频收进详情页。
  - `/notes/:id`：唯一任务是像展开便携纸笺一样干净呈现单条随记的文字、原比例照片、附带视频与标签；首屏放木刻返航书签与元信息顶条、宋体标题（无题时仅显示唯一日期标题不重复）与正文/照片；点击照片进共用灯箱，外链视频用暖纸硬墨工具钮承接，文末接纸面活字标签条与共用页脚。
- **涉及文件**：`web/src/pages/NotesPage.jsx`、`web/src/pages/NotePage.jsx`、`web/src/ui/NoteEntries.jsx`、`web/src/styles/notes.css`、`web/src/ui/EmptySpread.jsx`、`web/src/styles/empty-spread.css`、`web/src/assets/illustration/{load-error,notes-empty}.webp`（同步接入 `/posts` 与 `/posts/:slug` 状态页）
- **待办**：
  - [x] 列表页刊头按 D-056 对齐 `/posts`（显式引入 Instrument Serif 斜体与 `notes.css`），撤下「随记」标题旁的墨滴；清理空洞副栏填充语改落诚实计数（`已展开 N 条 · M 天`）；撤时间线首条发光蓝点与 hover 蓝下划线/蓝箭（`notes.css`）；去灰胶囊 `.note-loc-chip` / `.note-count-chip` 改发丝竖隔排印 `.note-meta-item`；所有随记卡（含无题卡与紧凑卡）补全 `aria-labelledby`。
  - [x] 修 `/notes/:id` 两大硬伤：① 无题随记顶条改为淡墨「随记手札」+ 可选地点，纸笺内 `<h1>` 作为唯一日期时间主标题，彻底消除 40px 内重复打印两遍相同 `日期 · 时间`；② 单图随记向 `<GalleryPhoto>` 传入自然宽高比 `--note-photo-ratio`，将 `.photo-trigger` 宽度按 `min(100%, calc(66svh * var(--note-photo-ratio)))` 严格收紧贴合图片自然尺寸（实测 `313×592` 贴合 `311×590` 竖图，仅差 `2px` 边框），彻底消除空白阴影拖尾与右下角取景标飘在白纸上。
  - [x] 撤下 `.soft-pill-back` / `.soft-pill-ghost` / `.soft-pill-cta`，统一换 `.wood-bookmark-link` + `back` 标（返回随记）与 `.wood-tool-btn` + `film` 标（查看附带视频，触控 `≥40px`）；`RecentNotes` 行内报错态改接无画紧凑 `EmptySpread`（彻底消除 `NoteEntries.jsx` 红线框套木刻钮拼贴感）。
  - [x] 按 `ink-wit-poster` 与 404 跨页标准重做全屏空态与报错态：生成 `load-error.webp`（拔出的蓝底印字插头电线绕成打盹的猫）与 `notes-empty.webp`（空白螺旋线圈本末尾线圈绕成栖鸟），将 `EmptySpread` 升级为对齐 404 的 `3.2fr / 5fr` 非对称海报跨页（支持 `headingLevel`、`hint`、`.wood-cta` 主钮、深色暖纸圆角展垫，带画时撤掉生硬红竖条），接入 `/notes`、`/notes/:id`（补 `<SiteFooter />` 与 `1140px` 宽版幅）并同步推广至 `/posts`、`/posts/:slug`。
- **验收**：`/notes` + `/notes/:id`（无题 / 单竖图 + 附带视频 / 多图 + 地点 + 标签 / 灯箱归位 / `ink-wit-poster` 空态与报错海报跨页 / `RecentNotes` 报错态 / 减弱动态）× `1440 / 375` × 浅/深色共 22 张 2× 截图（并同步复跑 U4 30 张 2× 截图）。
- **待维护者复审**。矩阵及交互、触控、灯箱、减弱动态与权限核验见 [U5 截图](../qa-output/u5/index.html)与[浏览器检查记录](../qa-output/u5/浏览器检查.txt)。

---

### U6 · 相册 `/album` 暗房印样台与全站灯箱 `MediaLightbox` 精修
- **开工三问**：
  - 唯一任务：让读者按月份翻阅文章与随记里的照片及图表，按原比例检视画面并回到原文。
  - 首屏放哪三样：① 对齐全站宋体专刊的刊头（「相册 *Darkroom*」+ 去壳 `CameraSticker` 沉浸取景开关 + `.wood-seg` 三态视图切换 + 诚实统计副栏）；②「最近定格」冲印大样（按自然比例防横切 + 唯一蓝影圆箭 `.wood-cta` + 木刻书签 `读原文`）；③ 按北京时间月份分章的首组照片卷。
  - 其余去处：长卷快跳与沉浸取景收进桌面底部暖纸硬墨「暗房胶卷悬浮坞」（窄屏自动隐藏），大图原幅检视、缩放、检片轨与规格收进共用全屏灯箱 `MediaLightbox`，更多历史照片在末尾用木刻翻页印条续载。
- **涉及文件**：`web/src/pages/AlbumPage.jsx`、`web/src/ui/AlbumFilmstripDock.jsx`、`web/src/media/MediaLightbox.jsx`、`web/src/media/PhotoGallery.jsx`、`web/src/media/PublicImage.jsx`、`web/src/styles/album.css`、`web/src/styles/photo-gallery.css`、`web/src/styles/components.css`、`web/src/assets/illustration/album-empty.webp`
- **待办**：
  - [x] 相册刊头按 D-056 对齐全站宋体专刊并显式引入 Instrument Serif 斜体，全面撤除多余英文大写标（`STACKS · FRAMES` / `CONTACT SHEET` / `FRAMES · ROLLS` 改安静中文排印 `N 张 · M 卷` / `印样 · N 张`）；三态视图从 `.soft-seg` 切回 `.wood-seg`；「最近定格」头条主钮换唯一带蓝影圆箭的 `.wood-cta`，`最近定格` 撤发光蓝点换纯黑墨硬影 `.wood-stamp-tag`（零重复蓝影），`读原文` / `回到这一篇` 全面淘汰 `.soft-pill-ghost` 换 `.wood-bookmark-link` + `article` 标，标题与月份标统一宋体；地点与张数去灰药丸和蓝点改发丝竖隔排印 `.album-loc-stamp` / `.album-meta-item`。
  - [x] 重做 `AlbumFilmstripDock`：从毛玻璃圆胶囊改为 `2.2px` 硬墨暖纸悬浮坞（`#faf8f0` 固定暖纸底 + 深色柔白模切外廓 `--wood-outline` + 固定墨色读数，上方悬停片号签同步硬墨暖纸）；彻底修复取景钮深色隐身与浅色选中黑圆心（未激活暖纸硬墨方印、激活态黑底暖白角 + 暖白边亮蓝心 + `2px` 蓝偏影）；胶片轨加足内边距（`padding: 7px 8px`，实测激活帧上下左留距 `8px`），高亮蓝环绝不裁切。
  - [x] 修实拍与手机硬伤：`AlbumLeadCard` / `AlbumSoloSpread` / 手机 `AlbumRollTile` 通过非循环具体轨道宽与 `--album-max-h * --album-ratio` 补齐竖图宽限（500×950 原图在桌面头条约 `274×520`、单竖幅约 `284×540`，两处完整显示）；叠卡 `AlbumStackCard` 补齐粗墨 `viewfinder` 取景标与深色主题悬停影深 `--album-stack-shadow-hover`；手机相机气泡在刊头内右对齐，`320px` 宽也完整显示，触屏文案按 `pointer: coarse` 切换为「沉浸取景中 · 点此退出」（不再写按 `Esc`）；新绘 `ink-wit-poster` 相册空境插画 `album-empty.webp`（35mm 胶卷暗盒拉出带齿孔胶片围成空白画框），与 `load-error.webp` 一并接入对齐 404 的 `EmptySpread` 海报跨页。
  - [x] 升级 `MediaLightbox`、`PhotoGallery` 与 `PublicImage`：`关闭` 换 `close` 标，`放大/还原` 配 `zoom-in`/`zoom-out` 标并补激活蓝影，`阅读原文` 配 `article` 标；底部规格去两枚灰圆胶囊改安静等宽排印（`2.4:1 · 1000 × 410`）；删除 `.lightbox-frame[data-illustration]` 死 padding，改为 `img` 内 `box-sizing: border-box; padding: clamp(12px, 2.2vw, 28px)` 真实留白与深色展垫柔影；修复 `.photo-trigger-mark` 悬停/聚焦/按下丢失深色柔白外廓；修复图注与原文标题重复打印、左侧检片轨三角指针裁切（轨宽 `76px`、`padding-left: 16px`）、手机端底栏 `234px` 挤压（独立全宽底栏 `335px` + 下排左右翻页方键）与无内容时 `data-mobile-empty="true"` 隐藏空底栏；`PhotoGallery` 兜底保留 `style`，`PublicImage` 失败态展示可见暖纸虚框占位「◇ 图片暂无法显示」。
- **验收**：`/album` 三视图（含竖图头条与单竖幅）+ 暖纸硬墨胶卷坞 + 沉浸取景（桌面/手机）+ 空境/报错 `ink-wit-poster` 海报 + `PublicImage` 坏图占位 + `MediaLightbox`（多图实拍/缩放/插画深色展垫/手机全宽底栏/键盘归位）+ 减弱动态 × `1440 / 375` × 浅/深色共 29 张 2× 截图。
- [x] **复审修复（D-061）**。头条、单幅和卷内竖图按原比例显示。整卷入口、叠卡后退及分页回焦、首次报错重试、退避胶卷坞、320px 取景提示、坏图读屏提示与相册收录文案通过复验。26 张 2× 矩阵截图和专项交互记录见 [U6 修复复验](../qa-output/u6-fixes/index.html)。

---

### U7 · 发现与编目三页统一：归档 `/archive`、分类 `/categories`、标签 `/tags`
- **开工三问**：
  - `/archive`：唯一任务是让读者按北京时间年月快速检索全部公开文章与随记；首屏放对齐 D-056 的宋体专刊刊头（无墨滴无上标，含 `.wood-seg` 三向编目切换与目录/详览密度切换）、粘性左侧编年目录（年份比例条 + 唯一 6×2 月度印记矩阵，无重复展开月份列表）与当月首章条目；手机默认收拢为单层横滑年份条，选定年份再展开单层月份条，更多历史条目收进底部 `PageNavigator`。
  - `/categories` 与 `/tags`：唯一任务是让读者从主题切面发现长期书写脉络；首屏放对齐 D-056 的宋体专刊刊头（真实 Instrument Serif 斜体，无墨滴无上标，含 `.wood-seg` 三向编目切换与标签排序开关）以及两栏单底线分类目录或三档权重纸面活字标本墙；主题条目收进各自详情页。
  - `/categories/:slug` 与 `/tags/:slug`：唯一任务是集中阅读单一主题下的全部公开文章或随记；首屏放木刻返航书签与发丝竖隔跨页捷径、宋体主题大标（去重复计数，加载期以骨架条占位绝不闪现原始哈希 slug）、标签内容类型分段筛选与统一宋体编目条 `BrowseEntry`；其余翻页收进 `PageNavigator`。
- **涉及文件**：`web/src/data/feedFormat.js`、`web/src/ui/PostEntry.jsx`、`web/src/ui/BrowseIndexTabs.jsx`、`web/src/ui/PageNavigator.jsx`、`web/src/ui/BrowseEntry.jsx`、`web/src/pages/ArchivePage.jsx`、`web/src/pages/TaxonomyIndexPage.jsx`、`web/src/pages/TaxonomyDetailPage.jsx`、`web/src/styles/browse.css`、`web/src/styles/archive.css`、`web/src/styles/taxonomy.css`
- **待办**：
  - [x] 统一「按年月 / 按分类 / 按标签」导航形态（`BrowseIndexTabs` 升级为 `.wood-seg.browse-index-seg` + `.wood-seg-btn`，告别蓝下划线与详情顶栏带 `·` 裸文字，手机端触控热区实测 `40×40px`）；分类/标签索引与详情页显式引入 `@fontsource/instrument-serif/latin-400-italic.css` 终结假斜体；按 D-056 统一三页刊头并撤下刊头墨滴与重复 `<sup>(N)</sup>` 计数。
  - [x] 重修 `PageNavigator`：补深色当前页反白（`#faf8f0` 底 + `#141414` 字 + 蓝偏影）与安静次页深色柔白悬停廓；桌面收敛非当前页码视觉重量并补齐总条数读数（`共 35 条`）；手机 `375px` 改为三列单行网格（`1 / 2 页 · 35 条` + `40px` 上/下一页木刻钮）零折行；移除语义串台的 `.wood-save-btn`。
  - [x] 修 `BrowseEntry`：抽离共享 `cleanPlainExcerpt`（`feedFormat.js`）同步清洗文章/归档详览/分类/标签摘录中的 Markdown 链接与裸 URL；文章及回退随记标题统一宋体；删除死 prop `compactDate` 并新增 `showKind`（分类详情隐藏冗余 `文章` 徽标，标签混排保留）；补 `prefers-reduced-motion` 悬停位移归零。
  - [x] **`/archive` 减法与去蓝**：删除侧栏重复展开的 `ul.archive-rail-months`，每个年份只保留年份比例条与底部唯一 `6×2` 月度印记矩阵（12 格）；脱去 Linear 灰条蓝线味（侧栏左刻度、月章大号数字、悬停左线与手机年份下划线均归沉稳墨色，电光蓝严格收敛回 6×2 选中印格偏影、分页当前页与唯一主 CTA）；修复手机端 `.archive-row-mobile-meta` 误挂 `aria-hidden="true"` 的无障碍缺陷；收拢手机默认全部态至单层横滑年份条（选中年份再展单层月份条）并为横滑轨补右缘 `mask-image` 渐隐；空/报错/加载骨架态隐藏无意义的「目录 / 详览」切换；新增 `<ArchiveSkeleton />`，删除死 CSS `.archive-status-actions` 及与 `layout.css` 冲突的 `<=680px` 顶距覆盖，报错与空态接入 `load-error.webp` / `notes-empty.webp` 海报跨页。
  - [x] **`/categories` & `/tags` 精修**：修复深色 `.tag-specimen[data-weight="quiet"]` 优先级 bug（实测深色 `quiet` 透明底 `rgba(0, 0, 0, 0)` vs `prominent` `rgb(31, 31, 30)`，三档权重层次分明）；全面撤除全墙蓝 `#`、详情蓝 `#` 与分类卡悬停蓝线；删除 `.category-meter::before` 并使刻度条贴合分类卡单底线消除双平行线；详情页去重上标计数、加载态以 `.taxonomy-skeleton-title-bar` + 通用眉标占位绝不闪现原始哈希 slug（`tag-436438bc26`）、分类详情行关闭冗余 `文章` 框；以形状匹配的脉冲骨架替换 3 条静态细棍；删除冲突 `<=680px` 顶距对齐双行页头（实测留距 `≥34px`），报错与空态接入 `load-error.webp` / `notes-empty.webp` 海报跨页。
- **验收**：`/archive`（全部/年月/详览/手机单层收拢/手机分页/空年/骨架/503 海报/减弱动态）、`/categories`、`/categories/:slug`、`/tags`、`/tags/:slug`（混排/手机随记筛选/加载零哈希闪现/空筛选/503 海报）× `1440 / 375` × 浅/深色共 26 张 2× 截图。
- [x] **U7 复验通过**。筛选、分页与返回状态、读屏与窄屏问题共 9 项已复验。见 [复验与截图](../qa-output/u7-u8-regression/index.html)。初版验收见 [U7 截图](../qa-output/u7/index.html)与[浏览器检查记录](../qa-output/u7/浏览器检查.txt)。

---

### U8 · 搜索 `/search`、关于 `/about`、登录认证页与 404 精修
- **开工三问**：
  - `/search`：唯一任务是让读者凭字面关键词快速定位公开文章或随记，或在尚未输入时从常用线索切入站内索引；首屏放对齐 D-056 的宋体专刊刊头（无墨滴、含物理 `.wood-keycap` 快捷键提示）、一体式暖纸硬墨检字栏（含唯一蓝影「搜索」主钮与双主题联想面板）以及初始线索或检索结果；其余主题浏览与翻页分流到二级编目页与底部 `PageNavigator`。
  - `/about`：唯一任务是介绍「映墨」与作者，并给出顺手的阅读入口；首屏放 D-056 宋体刊头、左列可掀角藏书票贴纸台（2 组同源控件 + 极简无重复头像的作者款识）与右列站点版记、规格表及唯一主钮 + 2 枚木刻书签；其余站点索引收进共用页脚。
  - 登录与邮件认证五页（`/login`、`/studio` 游客态、`/register`、`/forgot-password`、`/verify-email`、`/reset-password`）：唯一任务是以安静克制的纸笺表单完成身份验证或账号设置；首屏放点阵暖纸背景上的硬墨信笺卡、插画、宋体标题、实体纸层输入框（配 `.wood-mini-btn` 密码显隐）与唯一 `.wood-cta` 提交钮；次级跳转与校验回执收在卡内底栏，已登录访问时保留完整顶栏导航。
  - 404 与 `RouteGuards`：唯一任务是温和解释页面缺失、连接中断或权限边界并给回正途；首屏放 3:5 宋体 404 纸人海报跨页（配唯一主钮与木刻书签次入口），路由守卫在加载期呈现克制呼吸墨滴印记、断连期切换对齐 404 的 `load-error.webp` 海报跨页。
- **涉及文件**：`web/src/pages/SearchPage.jsx`、`web/src/styles/search.css`、`web/src/pages/AboutPage.jsx`、`web/src/ui/PeelStickerStage.jsx`、`web/src/ui/peelStickerEngine.js`、`web/src/styles/about.css`、`web/src/app/auth/AuthLayout.jsx`、`web/src/pages/LoginPage.jsx`、`web/src/pages/EmailRequestPage.jsx`、`web/src/pages/AccountLinkPage.jsx`、`web/src/ui/CapsuleField.jsx`、`web/src/ui/PasswordField.jsx`、`web/src/pages/NotFoundPage.jsx`、`web/src/app/auth/RouteGuards.jsx`、`web/src/styles/not-found.css`、`web/src/styles/components.css`、`web/src/styles/layout.css`
- **待办**：
  - [x] **`/search` 重建检字栏**：按 D-056 对齐刊头（撤墨滴与测试口吻 `"支持 _ 与 % 原文匹配"`），快捷键换真 `.wood-keycap`；彻底脱离 `.capsule-field` 重建一体式暖纸硬墨 `.search-bar`（无套框、深色带柔白模切外廓且栏内「搜索」主钮保持黑底暖纸字防白叠白，深色联想面板改暗纸硬边 `rgb(31, 31, 30)` 告别刺眼大白板）；联想列表以单层 `role="option"` 与组合框的 `aria-activedescendant` 管理选择，`Tab` / 离焦自动收起；统一初始线索、命中分面与零结果线索为 `.search-topic-tag`，删重复「清除条件」；所有异常/零结果/越界态次级按钮用 `.wood-tool-btn`（删 `.wood-save-btn`），确保全屏严格只有顶部唯一 `.wood-cta` 蓝影，503 报错态接入 `load-error.webp` 海报跨页；375px 隐去左饰标并收紧凑清空图标钮，输入框实测可用宽 `184px`、清空热区 `40px`、顶栏留距 `34px`；修手机 `.search-row-mobile-meta` 误挂 `aria-hidden="true"` 漏洞并去除结果行蓝竖条与蓝箭。
  - [x] **`/about` 统一贴纸台与隐私修正**：按 D-056 对齐「关于 *About*」刊头并移除冲突 `<=680px` 顶距；将 3 套割裂控件合并为 2 组同源控件（`.wood-seg` + `.wood-mini-btn`「掀开一角/合回贴纸」激活态反白无冗余蓝影 + 去蓝下划线的纸面活字质感条，手机热区 `40/40px`）；撤除作者签重复的 56×56 小头像与「作者」印签冗余 `.is-accent` 蓝影；重写独立纸底彩蛋文案（`纸页记下慢下来的时刻，光影留给后来的自己。` / `EX LIBRIS · NO. 01 · UTC+8`）并彻底删除硬编码 `HANGZHOU`；补齐贴纸 Canvas 2D 降级态沿折线反折露底；右下角改语义化 `<nav>` 配唯一 `.wood-cta` 与 2 枚木刻书签（`进暗房相册`、`按年月归档`）；触屏下将贴纸台约束为 `touch-action: pan-y` 且缩小触控拖拽冗余半径不截断竖滑，触屏提示自动切为无「双击」文案。
  - [x] **认证五页彻底告别通用 SaaS 弹窗**：全业务代码清零 `.soft-pill-cta`（`AuthSubmit` 与 `AccountLinkPage` 两处全部换 `.wood-cta`），密码显隐由 28px 灰胶囊升级为 `.wood-mini-btn.password-toggle-btn`（手机 `40px`）；`.auth-sheet` 升级为暖纸硬墨信笺（浅/深双色明确硬边），`.capsule-field` 撤除模糊蓝光晕并修复深色聚焦融平（实测聚焦态 `rgb(13, 13, 12)` vs 信笺 `rgb(28, 27, 25)`）；`AuthReceipt` 淘汰 1.5px 细线绿勾框换硬墨纸签与 `<StudioInkMark name="check" />` 标牌，`AccountLinkPage` 密码校验提示去裸 `✓` 改 CSS 实心指示点；清理 `EmailRequestPage`/`AccountLinkPage` 死 prop `first`/`last` 与 `.auth-error:empty` `-11px` 负边距 hack（空报错不渲染）；`AuthLayout` 改为 `<Header navigation />` 并纳入双行顶栏留距规则，已登录访问认证页完整保留导航栏（375px 实测留距 `48px`）。
  - [x] **404 与 `RouteGuards`**：`NotFoundPage` 统一宋体大标、斜体眉标 `Page Not Found`、已登录态次入口换 `.wood-bookmark-link` + `article` 标并对齐 `EmptySpread` 深色插画展垫配方；`RouteGuards` 加载态重做为居中呼吸墨滴与字标细进度条 `.session-loading`，连接中断态升级为 `load-error.webp` 海报跨页，读者拦截页统一宋体大标与木刻书签次入口。
- **验收**：`/login`（浅/深/手机/报错）、`/register`（回执/已登录手机保导航）、`/forgot-password`、`/reset-password`、`/verify-email`、`/404`（游客浅深/已登录）、`RouteGuards`（加载态/503 海报/读者后台拦截）、`/search`（空/联想浅深+Tab 离焦/结果浅深与手机/零结果海报/503 海报）、`/about`（静息/掀角露底/手机 `pan-y`/减弱动态）× `1440 / 375` × 浅/深色共 27 张 2× 截图。
- [x] **U8 复验通过**。搜索、关于和认证的 15 项问题已复验，真实本地验邮与密码重置均回到原阅读地址。见 [复验与截图](../qa-output/u7-u8-regression/index.html)。初版验收见 [U8 截图](../qa-output/u8/index.html)与[浏览器检查记录](../qa-output/u8/浏览器检查.txt)。
- [x] **U7–U8 工艺与移动端二轮验收精修（D-066）**：完成深色禁用态轮廓化、手机端海报插画置顶与展垫收敛、空年/空筛选/读者进后台粗墨海报跨页、归档手机单行筛选与动态渐隐横滑轨、标签高频暖纸硬墨印牌三档层次、搜索触屏联想防误关与单行主题横滑、关于页 2D 暖银水印背面与触屏不抢竖滑、认证信笺去套娃与手机全宽主钮等精修；30 张 2× 桌面/手机实屏验收见 [U7–U8 复验画廊](../qa-output/u7-u8-fixes/index.html)与[复验记录](../qa-output/u7-u8-fixes/浏览器检查.txt)。

---

### U9 · 写作后台核心精修：编辑器裂缝、抽屉、弹窗与写随记页
- **开工三问**：
  - 文章编辑器（`/studio/new`、`/studio/:id`）：唯一任务是让作者在纸面画布上专注写作与实时校样；首屏放粘性三段工具栏（左返航方印、中去壳墨滴保存状态、右视图/设置/草稿/发布动作）、纯净宋体标题与题图区、以及 Markdown 编辑与阅读校样画布；插入工具、目录大纲、发布设置、指令面板、接续串联与历史修订分别收纳在底栏悬浮坞、抽屉与硬墨弹窗层。
  - 随记编辑页（`/studio/notes/new`、`/studio/notes/:id`）：唯一任务是让作者无阻记录短文字与配图并即时发布或修订；首屏放同款单行粘性工具栏（去双重顶栏，含返回随记方印、墨滴字数/配图款识、可见范围分段与唯一主钮）、无蓝影干扰的纯文字写字区与配图印样格；记录时间、地点、心情、标签与公开地点开关收纳进底部折叠「补充设置」，历史修订在弹窗中查看与恢复。
- **涉及文件**：`web/src/pages/studio/StudioEditorPage.jsx`、`web/src/pages/studio/StudioLayout.jsx`、`web/src/pages/studio/StudioNotePage.jsx`、`web/src/ui/StudioSource.jsx`、`web/src/ui/StudioPreview.jsx`、`web/src/ui/StudioPublishSettings.jsx`、`web/src/ui/StudioTagPicker.jsx`、`web/src/ui/StudioCommandPalette.jsx`、`web/src/ui/ContinuationLinkDialog.jsx`、`web/src/ui/StudioRevisionsDialog.jsx`、`web/src/ui/StudioConflict.jsx`、`web/src/data/useStudioPost.js`、`web/src/styles/studio.css`、`web/src/styles/studio-manage.css`
- **待办**：
  - [x] **修 `StudioEditorPage` 自身裂缝**：重写 `.canvas-bar-inner` 响应式网格（`≥1261px` 对称三列、`741–1260px` 非对称 `auto minmax(0, 1fr) auto` 彻底解决平板脏草稿碰撞、`≤740px` 两行、`≤420px` 精确收紧使 `375px` 脏草稿四钮总宽 `335px ≤ 335px` 零溢出且动作钮高 `≥40px`）；删 `StudioSource.jsx` 内部术语 `粗墨木刻 · ` 并将插入弹层改暖纸硬墨材质（深色柔白外廓 + 高对比墨字）；修 `.canvas-bubble::after` 尖角与 `.studio-dock` `data-tip` 深色柔白外廓；统一手机端校样标题为阅读宋体（实测 `29px`）并适配手机空校样提示，统一「题图」文案并去重题图与接续眉区重复状态标；保住暗色悬停/按下外廓不丢。
  - [x] **修 `StudioTagPicker` 与 `StudioPublishSettings`**：排除 `.studio-tag-input` 修复 CSS 优先级双层套框输入（实测内输入 `border=0px`）；删标签钮与抽屉关闭印换 `<StudioInkMark name="close" />` 并扩充热区（手机实测 `38×38px` + 扩展热区 `≥40px`）、选项勾改纯 CSS；放宽 `.studio-switch-input` 作用域跨页复用并修复未选中 1.09:1 隐身；恢复 `.studio-setting-field` 与标签输入行键盘 `:focus-visible` 及深色聚焦层次；大纲主题切换升级为三态 `.wood-seg.studio-theme-seg`（跟随系统/浅色/深色），「回到博客」换 `.wood-bookmark-link`；撤字形卡重复电光蓝影；「查看历史版本」收入 `.studio-continuation-btns` 配 `archive` 标对齐行宽；抽屉底栏改可折行防 375px 长发布文案溢出。
  - [x] **升级三大弹窗与版本冲突页**：`⌘K` 换暖纸硬墨壳体、补全 20 项 `StudioInkMark` 图标列（活字方印仅留 `宋`/`黑`/`码`）、隐 WebKit 原生蓝 `×` 并接木刻清空钮；`ContinuationLinkDialog` 全弹窗电光蓝严格收敛至唯一 `.wood-cta`、清除硬编码泥灰、区分暗色 `前篇`/`本篇` 印签、清空钮升级 `32px`/`40px` 粗墨 `close` 印、勾选改纯 CSS、翻页换 `.wood-mini-btn` + `<InkArrow />` 并补 `←/→` 键盘切换；`StudioRevisionsDialog` 补页头 `archive` 印章与侧栏内边距防裁阴影/焦点环、预览标题改宋体、翻页换 `.wood-mini-btn`、手机 `≤720px` 改为横滑版本轨 + 弹窗单层纵滚彻底消除三层嵌套滚动，并固定元数据 `dt` 不折行；`useStudioPost` 留存 live 409 服务器稿件与本地草稿时间，`StudioConflict` 补齐双栏本机/远端时间、版本号、字数、配图数与标题对照。
  - [x] **重做 `StudioNotePage` 拉齐编辑器档次**：`StudioLayout` 纳入 `/studio/notes/(new|:id)` 彻底消除双重顶栏（`.studio-header=0`）；重构单行粘性 `.canvas-bar` 与去壳 `<InkDropSticker>` 字数/配图款识、`.wood-seg` 可见范围切换及洁净已发布态直达原文的 `查看 ↗` 主链；撤除 `51rem` 正文聚焦蓝影；配图右上移除钮改压图深色毛玻璃胶囊（`移除`）；「补充设置」升级旋转 `<InkArrow direction="chevron-down" />`、实时摘要读数、双列元数据网格与统一 `datetime-local` / 单框标签输入 / 共享高对比开关。
- **验收**：编辑器（`1440 / 1024 / 768 / 375` × 浅/深色 × 脏草稿 / 插入弹层 / 划词气泡 / 悬停 `data-tip` / 手机校样 / 设置与大纲抽屉 / `⌘K` / 接续未绑与已绑 / 修订历史 / 版本冲突对照）+ 写随记页（洁净已发布与修订/展开补充设置/手机端）+ 减弱动态共 29 张 2× 截图。
- **复验通过**。修复独立验收的 12 项问题，涵盖整串可见范围与文章同事务保存、320px 脏草稿排版、抽屉和插入菜单焦点、中文输入法组字、慢请求过期结果，以及历史快照、冲突对照与校样的失败重试。另修正浅色发布说明对比度。逐项证据见 [U9 修复复验](../qa-output/u9-fixes/REPORT.md)。

---

### U10 · 后台管理页精修、废代码清扫与全站回归总验
- **开工三问**：
  - 后台管理壳与文章/随记列表（`StudioLayout`、`/studio`、`/studio/notes`）：唯一任务是让作者清晰分流并管理全部草稿、已发布与私密条目，随时一键进入写作或导入；首屏放精简后的 4 项平级顶栏（`文章 / 随记 / 主题 / 资料` + 统一木刻工具组）、D-056 无墨滴宋体刊头与唯一主操作钮、以及三态分组分段与条目列表（空/报错态接入 `EmptySpread` 海报跨页）；系列接续、删除二次确认与导入报错收在弹窗与行内动作层。
  - 主题管理（`/studio/taxonomy`）与作者资料（`/studio/profile`）：唯一任务分别是以低干扰纸面工作台维护分类/标签树（含合并与停用）和作者公开名片（头像、昵称、简介）；首屏放 D-056 无墨滴宋体刊头、顶栏木刻捷径、核心创建/搜索或资料表单卡；重命名、合并目标检索、停用与头像预览收在自定义木刻弹窗与卡内操作区。
- **涉及文件**：`web/src/pages/studio/StudioLayout.jsx`、`web/src/pages/studio/StudioPage.jsx`、`web/src/pages/studio/StudioTaxonomyPage.jsx`、`web/src/pages/studio/StudioProfilePage.jsx`、`web/src/ui/ContinuationLinkDialog.jsx`、`web/src/ui/ExtraControls.jsx`、`web/src/styles/studio.css`、`web/src/styles/studio-manage.css`、`web/src/styles/extra-controls.css`、`web/src/styles/components.css`、`web/src/styles/paper.css`、`web/src/styles/layout.css`、`web/src/styles/tokens.css`、`web/src/app/auth/RouteGuards.jsx`、`web/src/pages/{AboutPage,NotePage,SearchPage,TaxonomyIndexPage,TaxonomyDetailPage}.jsx`、`docs/{ROADMAP,DECISIONS,UI-UPGRADE-PLAN,FEATURE-MAP}.md`（并删除 5 个零引用废文件）
- **待办**：
  - [x] **`StudioLayout` & `StudioPage`**：顶栏显式引入斜体字体并撤掉与列表主钮重复的「写新文章」，精简为 4 项平级导航（`文章 / 随记 / 主题 / 资料`），工具区统一木刻 `.wood-tool-btn`（`回到博客 ↗` 窄屏缩为 `博客 ↗`、固定宽 `ThemeToggle` 与二次确认 `SignOutButton` + 内置暖纸错条），375px 双行顶栏触控全部 `≥40px` 零拥挤；列表刊头按 D-056 撤墨滴、`串联` 去蓝影改沉墨印签、标题升宋体、行内粗墨标（含 `ContinuationLinkDialog`）从 `16px` 升回 `20px`（`30×30` 标牌）、空/报错态接入 `EmptySpread` 海报跨页（单屏唯一 `.wood-cta` 蓝影）、加载态换编辑骨架、手机分组分段升级全宽三等分（`335px`）。
  - [x] **`StudioTaxonomyPage` & `StudioProfilePage`**：主题管理接入 `archive`/`tag`/`search`/`settings`/`continue`/`trash` 木刻标与三座弹窗页头方印、行内动作改为无灰框 `.studio-row-btn` 木刻书签；独立维护全站启用标签快照 `allActiveTags` 彻底修好搜单标签后合并钮消失 bug，并将合并目标选择从原生 `<select>` 升级为带实时搜索与键盘导览（`ArrowUp/Down/Home/End`）的自定义木刻 `listbox`；优化新建分类卡深色两级对比与窄屏排版，补全 `studio-manage.css` 全套 `hover: hover` / `pointer: coarse` / `prefers-reduced-motion` 规则；作者资料解放空头像 `InkDropSticker` 出 `overflow: hidden` 框、统一昵称输入与简介文本域材质与圆角、纠正桌面左「还原修改」右「保存资料 →」及手机主钮全宽置顶（`335px`），报错态接 `EmptySpread`。
  - [x] **彻底清扫废代码与修复 `ExtraControls`**：删除 5 个零引用死文件（`BlackboxInspector.jsx`、`BeliefSparks.jsx`、`story.css` 52KB、`story-motion.js` 47KB、`useStory.js`，计 ~115 KB）；清扫 ~590 行淘汰样式（`components.css` 里的 `.soft-pill-*`/`.soft-seg*`/`.wood-hero-cta*`、`paper.css` 死叙事/旧卡规则、`studio.css` 死 `.ps-*`/`.studio-danger-pill`、`layout.css` 死 `.story .ps-float` 与 `tokens.css` 过期注释）；移除 6 处确认空挂的 `useSettle`/`useReveal`；修复 `ExtraControls.jsx` `Dialog`/`Toast` 裸 `×`（换粗墨 `close` 标）、补硬墨表面与 `1px` 页头底边分隔及手机贴底抽屉与 `40px` 粗指针关闭热区。
  - [x] **全站回归总验**：隔离演示库下后端 `pytest` 45 项全绿、前端 `npm run check` 0 警告且全部包体预算通过（首屏 CSS 降至 `50.29 kB` / `10.16 kB` gzip）；覆盖全部 16 个路由（1440 / 375 × 浅深色，含后台管理、自定义合并弹窗、空态海报、权限 401/403、减弱动态与公开/认证/编辑全站回归）的 34 张 2× 实屏终验零报错零横向溢出，收口决定记入 `docs/DECISIONS.md`（D-067）。
- **验收**：34 张 2× 实屏截图与 10 项交互/权限/无障碍/回归核验记录见 [U10 截图](../qa-output/u10/index.html)与[浏览器检查记录](../qa-output/u10/浏览器检查.txt)，待维护者终审。
- **独立复验**。四项验收问题已修复。列表首载与续载失败、标签显式合并、键盘与慢请求、读者头像同步均已复验。见 [U10 修复复验](../qa-output/u10-fixes/index.html)。
