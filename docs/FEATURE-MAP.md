# 功能地图

映墨在 2026-11-19 转向个人博客（D-030）。本文件告诉你：每个功能留还是删、新版怎么做、现在仓库里有哪些代码、旧项目里对应哪些文件和接口。

D-040 将阅读范围改为登录读者。下文的「公开」对应数据库里的 `public`，表示向已登录读者发布。

旧项目快照在 `reference/legacy/`（Ying-Mo V3.2，提交 `a0e1c88`，2026-11-19）。

**路径简写**

- `fe:` = `reference/legacy/frontend/src/`（旧前端）
- `be:` = `reference/legacy/backend/app/`（旧后端）
- `api:` = 本仓库 `api/app/`，`web:` = 本仓库 `web/src/`
- 接口统一前缀 `/api/v1`

**处理方式**：保留 = 现有代码继续用 · 改造 = 现有代码要改 · 移植 = 照抄旧逻辑、重写界面 · 重做 = 只参考行为，从零实现 · 休眠 = 后端代码先不删，前端不接 · 删除 = B0 删掉

“三问”（唯一任务 / 首屏三样 / 其余去处）在开工时写进 `docs/ROADMAP.md` 对应项下。

---

## 1. 第一阶段（B0–B3）

| 功能 | 切片 | 新版做法 | 现有代码 | 旧代码与接口（参考） |
|---|---|---|---|---|
| 阅读接口 | B0 / B4 | **后端已完成**。最新文章、按 slug 阅读、相册照片与派生图均要求有效会话，按 D-032 筛选内容与地点字段 | `api:common/auth.py`、`access.py`、`posts/routes.py`、`uploads/routes.py`；`models/post.py` 使用 `public` / `private` 与 `show_location` | `be:posts/routes.py` 的 `GET /posts`、`/posts/slug/<slug>`；`be:uploads/routes.py` 的 `/uploads/images/<public_id>`、`/thumbnail` |
| 照片隐私 | B0 / B4 | **已完成**。读者可取展示图与缩略图，派生图会移除 EXIF / GPS。前端按比例占位，接近视口才带凭证加载图片 | `api:media_memory.py` 的 `encode_image_derivatives`；作者下载用 `/uploads/manage/images/<public_id>/original`。`web:media/PublicImage.jsx`、`data/useImage.js` | — |
| 作者登录 | B0 / B4 | **已完成**。用 `flask create-admin` 创建作者，用邮件或 `flask reset-password` 重置密码。`/studio` 只接受作者账号，登录页沿用「进入 / 映墨」 | `api:auth/routes.py`、`common/auth.py`、`models/session.py`、`commands.py`。`web:api/client.js`、`app/auth/AuthProvider.jsx`、`RouteGuards.jsx`、`AuthLayout.jsx`、`pages/LoginPage.jsx`、`pages/studio/StudioLayout.jsx` | `fe:contexts/AuthContext.jsx`、`lib/api.js`、`authInvalidation.js` |
| 读者账号 | B4 | 通过邮箱注册，验证后设置用户名和密码。支持重发链接、用用户名或邮箱登录、密码找回和退出。退出和密码重置撤销相应会话。首次从文章或相册打开登录页时保留原目标 | `api:auth/account.py`、`models/account.py`、`mail.py`；`web:pages/LoginPage.jsx`、`EmailRequestPage.jsx`、`AccountLinkPage.jsx`、`api/account.js`、`app/auth/RouteGuards.jsx` | `be:auth/service.py`、`mail.py` |
| 公开外壳与深色模式 | B0 / D-049 | **已完成**。公开页头提供三行衬线字标、主题切换（跟随系统 / 浅色 / 深色）与已登录阅读导航；首页 `/` 随 D-049 全面适配浅深双主题并恢复炭黑暗房夜章与页头 `.on-ink` 自动反色 | `web:app/Shell.jsx`、`motion/usePaperMotion.js`、`motion/useHomeMotion.js`、`pages/NotFoundPage.jsx` | `fe:contexts/ThemeContext.jsx`、`components/ThemeControl.jsx` |
| 首页 | B1 / B4 / D-049 | **已重构为独立专刊融合版（D-049）**。1px 发丝网格首屏（宋体大标 + 双色墨度简介 + `HeroPen` 提笔批注 + `hero-study.webp` 书墙题画）+ 炭黑暗房夜章（原地 X 光黑盒透视 + 4 幕 `EditorialFilm` 检片台 + `读 / 算 / 写` 版画三联卡）+ 非对称发丝网格「最近写作」与 5 列 `0px` 直角「暗房印样」（严格遵守 D-040：未登录零请求并展示锁定预览，登录后直出真实文章与底片）+ 全宽炭黑巨幅 `映墨 / Yingmo.` Colophon 尾页；旧锚点 `/#latest` 仍跳转 `/posts` | `web:pages/WelcomePage.jsx`、`styles/home.css`、`motion/useHomeMotion.js`、`data/useHomeShowcase.js`、`ui/HeroPen.jsx`、`ui/HomeDarkroomStage.jsx`、`ui/EditorialFilm.jsx`、`assets/story/ink/` | `fe:pages/LandingPage.jsx`（只参考文案） |
| 文章列表（Blog） | B1 | **已完成** `/posts`。对标 `paper-story-ui` demo 的独立杂志式博客页：瑞士两行锁排大标题 + 倾斜墨滴贴纸 + 发丝线简介栏 + 首篇 7:5 纸面大头条卡 + 往期文章编排 + 共用单行页脚。公开文章按游标加载，键盘翻页聚焦首条新文章，从文章后退自动恢复篇数与原位置（D-036 变更） | `web:pages/PostsPage.jsx`、`styles/posts.css`、`api/posts.js`、`data/useLatest.js`、`ui/PostEntry.jsx`、`ui/SiteFooter.jsx`；`api:share_preview.py` | `paper-story-ui/demo/` Blog 视图 |
| 内容渲染 | B1 | **已移植**：后端安全 HTML → React。正文图片用同篇响应里的公开媒体，卷首承接正文里独立成段的封面。连续照片按原比例两张等高排一行，组内独占一行的末张限高 `70vh`，680px 及以下一列。公式和代码高亮按需加载，代码可复制，站内文章链接交给路由 | `api:common/markdown.py`（`render_safe_markdown`）；`web:content/`、`styles/content.css` | `fe:components/ProtectedMarkdown.jsx`、`ProtectedMath.jsx`、`ProtectedCodeBlock.jsx`；`lib/markdownRender.js`、`contentLinks.js`、`postMedia.js`、`mathRender.js`、`codeHighlight.js`、`headingAnchors.js`、`internalMedia.js`、`codeFont.js`。P2：`RichMarkdownBlock.jsx`、`lib/textDiagram*.js`、`lib/flowDiagram*.js` |
| 文章阅读 | B1 | **已精修** `/posts/:slug`：卷首安静的「← 返回文章」入口、日期/阅读时长/地点在标题上方、中文大标题字距与行高微调、显式摘要以编辑导语样式呈现在正文前、开篇影像加纸面质感阴影与微缓放大悬停（插画模式保持哑光无阴影）、桌面端粘性目录随滚动实时高亮当前章节（左缘 2px 墨线）、页顶极细 2px 阅读进度线、阅读设置（字号、宋体 / 黑体）、篇末相邻文章箭头滑移与共用单行页脚。旧网址由路由替换为当前网址，未找到时显示带墨线插画的 `NotFoundPage`（D-021、D-039） | `web:pages/PostPage.jsx`、`pages/NotFoundPage.jsx`、`data/usePost.js`、`data/useReadingSettings.js`、`ui/ArticleTools.jsx`、`ui/SiteFooter.jsx`、`styles/article.css`；`api:models/media.py`、`uploads/routes.py` | `fe:pages/PostDetailPage.jsx`（type=article）；`components/ArticleReadingLayout.jsx`、`HeadingNavigation.jsx`；`hooks/useReadingPanels.js`、`useNarrowScreen.js`；`lib/articleReading.js`。丢弃 `ArticleInkEnding`、`lib/articleBrowseTransition.js`、`hooks/useArticlePageTurn.js` |
| 照片灯箱 | B1–B2 / D-048 | **已升级**卷首、正文、随记与相册共用灯箱。桌面左侧提供竖排缩略图检片轨（当前帧硬墨亮蓝偏影 + 指针，支持点击与 `↑/↓` 跳帧），底部双栏展示图注/日期/地点、真实比例与像素尺寸规格条及原文入口；保留拿起放回、左右翻、下拉关闭、双指缩放与关闭还焦点 | `web:media/PhotoGallery.jsx`、`MediaLightbox.jsx`、`lightboxGestures.js`、`motion/photoFlight.js`、`styles/photo-gallery.css` | `fe:contexts/MediaLightboxContext.jsx`、`components/MediaLightbox.jsx`；`lib/mediaGallery.js`、`lightboxGesture.js`、`photoContinuity.js` |
| 分享预览 | B1–B2 / B4 / B4.5 | **已接入**首页品牌卡片，以 `hero-study.jpg` 生成横版和中央方裁，微信优先方图。文章和相册的 HTML 返回通用标题，站点地图只列首页，读者登录后可取范围内的文章和相册派生分享图。详情接口会把旧 slug 指向当前网址 | `api:share_preview.py`、`templates/share_head.html`、`posts/service.py`、`web/index.html` | 旧版没有 |
| 相册 | B2 / D-048 | **已升级为「暗房印样台」** `/album`。7:5「最近定格」冲印大样卡 + 按北京时间月份分章与同篇自动成「卷」（12 栏原比例网格，单张 7:5 编辑跨页）+「画册成卷 / 叠卡成摞 / 胶片印样」三态硬墨视图（叠卡配回形针/亮蓝胶带与悬停扇开，点阵暗房桌底，地名锯齿邮戳）+ 桌面底部暖纸微型胶卷悬浮坞 + `CameraSticker` 沉浸取景 + 粗墨木刻取景角标；照片墙和灯箱均可跳转原文，后退恢复视图与浏览位置；服务端排除标记为插画的媒体（D-034、D-039、D-048） | `web:pages/AlbumPage.jsx`、`ui/AlbumFilmstripDock.jsx`、`data/useAlbum.js`、`data/albumLayout.js`、`media/PhotoGallery.jsx`、`media/PublicImage.jsx`、`ui/StudioInkMarks.jsx`、`ui/SiteFooter.jsx`、`styles/album.css`；`api:uploads/routes.py`、`media_memory.py` | `be:uploads/routes.py` 的 `/uploads/manage/gallery`（作者自己的照片墙，可参考查询）；`be:collections/routes.py` 的 `/collections/<slug>/media`（汇总照片的写法） |
| 写作 | B3 | **已完成**。`/studio` 按草稿、已发布、仅自己筛选并管理文章，历史归档也可在「仅自己」打开，页内可直接选 `.ipynb` 一键新建文章。`/studio/new` 新建，`/studio/<id>` 接着写。Markdown 实时预览复用阅读页渲染（含 Notebook 运行结果 ` ```output `），图片支持选择文件、粘贴与拖拽排队上传，支持按钮与拖拽导入 `.ipynb`（nbformat 4 转 Markdown、统一数学公式、HTML 表格、上传内嵌图与 SVG）。草稿自动保存并在断网时保留本机修改（D-012），已发布文章支持按钮与 `Ctrl/⌘ + S` 手动保存。发布设置管理标题、网址、封面（含「设为墨线题图」开关）、可见范围和地点（D-032、D-039） | `web:pages/studio/`、`api/studio.js`、`data/useStudioArticle.js`、`data/useNotebookImport.js`、`data/notebookImport.js`、`data/notebookMath.js`、`content/MarkdownContent.jsx`、`content/CodeBlock.jsx`。`api:posts/routes.py`、`posts/service.py`、`uploads/routes.py`、`models/post.py` | `fe:pages/WritePage.jsx`、`pages/MyPostsPage.jsx`；`components/PublishDialog.jsx`、`PostMediaManager.jsx`、`ProtectedCodeBlock.jsx`；`lib/draftAutosave.js`、`offlineDraft.js`、`imageUpload.js`、`articleSlug.js`、`markdownToolbar.js`、`notebookImport.js`、`notebookMath.js`。丢弃 `WritingSketches`、`lib/paperCrumple.js`、`paperBallArt.js` |
| 接着写（系列串联） | B3 | **已移植**（D-037 变更）。`/studio` 列表与编辑页支持对已发布文章点「接着写」一键新建续写草稿，或通过「接续」弹窗将已有文章与草稿串成同一系列（防成环、防重复来源）；同系列在发布设置里统一切换公开 / 仅自己，从仅自己扩大到公开时需二次确认。文章阅读页 `/posts/:slug` 卷首显示引语链接、篇末显示「接着写的是」引文块与「后来接着写的」有序清单；`/posts` 列表卡片显示来源小字；游客视角绝不泄露草稿、仅自己或已删除文章的标题与网址 | `api:models/continuation.py`、`posts/continuations.py`、`posts/routes.py`、`posts/service.py`。`web:data/continuations.js`、`data/useContinuations.js`、`ui/ContinuationViews.jsx`、`ui/ContinuationLinkDialog.jsx`、`pages/PostPage.jsx`、`ui/PostEntry.jsx`、`pages/studio/`、`ui/StudioPublishSettings.jsx` | `be:posts/continuations.py`、`models/continuation.py`；`fe:components/ContinuationViews.jsx`、`ContinuationLinkDialog.jsx`、`lib/continuations.js`。保留双可见范围适配，去掉合集逻辑并按 Paper Story 重写界面 |

### 阅读接口（前缀 `/api/v1`）

请求使用登录后取得的 Access Token。访客请求返回 401。

| 路径 | 响应 |
|---|---|
| `GET /posts/latest` | `data` 为文章列表，按 `published_at`、文章 ID 倒序。默认每页 20 篇。`content_excerpt` 是纯文本：作者写了摘要就用摘要，否则取正文里读者看得到的文字（去掉代码、公式块、标题、表格、脚注与图片占位），段落之间用换行分隔，最长 500 字 |
| `GET /posts/slug/<slug>` | `data` 为文章详情，含安全渲染的 Markdown、目录和 `bound_media`（只有封面和正文里显示的图，D-032 变更）。`previous` / `next` 按 `published_at`、文章 ID 查找相邻的公开已发布文章，各含标题、slug 和页面网址，缺少相邻文章时为 `null`。公开文章的旧 slug 返回 301，`Location` 指向当前 API 地址，`canonical` 给出页面网址 |
| `GET /posts/notes` | 默认每页 12 条随记，按记录时间（未填写时用发布时间）、帖子 ID 倒序。附纯文本摘录、第一张图与图片数 |
| `GET /posts/notes/<id>` | 公开已发布的随记详情。包括安全渲染的 Markdown 或纯文本、正文内图片及配图库，地点和心情遵守 `show_location` |
| `GET /archive`、`GET /archive/<year>`、`GET /archive/<year>/<month>` | `data.items` 混排文章与随记，按条目时间、帖子 ID 倒序。每条附原文 `url`、类型 `post_type`、标题、纯文本摘录 `content_excerpt`、UTC 时间 `published_at` 与 `semantic_time`、北京时间 `year` 与 `month`。`data.month_facets` 给出全部可读年月的条目数，供切换年月 |
| `GET /categories`、`GET /tags` | 返回有可读内容的启用分类或标签，附各自的 `visible_post_count` |
| `GET /categories/slug/<slug>` 或 `GET /categories/<slug>` | `data.category` 带分类资料，`data.posts` 带可读文章，`visible_post_count` 与索引一致。任意 slug 可用显式的 `/slug/` 路径读取 |
| `GET /tags/<slug>` | `data.tag` 带标签资料，`data.posts` 带可读文章与随记。可用 `post_type=article` 或 `post_type=note` 筛选。分页总数随筛选改变，`visible_post_count` 为该标签的全部可读条目数 |
| `GET /search?q=<term>` | 按字面匹配可读文章和随记的标题、摘要、正文。`data.posts` 返回分页条目及原文链接，`category_facets` 与 `tag_facets` 按本次查询的全部命中内容统计启用主题，各最多 20 项 |
| `GET /search/suggestions?q=<term>` | `data.post_titles` 返回最多 10 个字面匹配的可读标题，按标题排序并去重 |
| `GET /users/author` | 返回作者的 `nickname`、纯文本 `bio` 与 `avatar_media`。简介与头像可为 `null`。头像对象沿用图片的展示图与缩略图字段。作者资料不可用时返回 404 |
| `GET /uploads/album` | `data` 为照片列表，排除标记为插画的媒体，按 `created_at`、媒体 ID 倒序。默认每页 24 张，照片的 `post` 字段含所属文章或随记的标题与网址 |
| `GET /uploads/images/<public_id>` 与 `/thumbnail` | WebP 展示图和缩略图。读者可以读取已公开发布的文章封面、正文图与随记配图，以及作者当前头像。只绑定、没写进文章正文的非封面图对读者返回 404 |
| `GET /share/album/<public_id>/wide.jpg` 与 `/square.jpg` | 相册照片的横版和方形 JPEG。每次读取按相册的可见范围核对，超出范围时返回 404 |

文章、随记和相册列表可传 `page_size`（1–100）。下一页带回 `meta.next_cursor` 的值作为 `cursor`，该值为 `null` 时到达末页。接口时间戳为 UTC。条目仅在 `show_location` 为 `true` 时返回 `location` 和 `mood`。作者通过 `GET /posts/me/<id>` 读取保存的完整字段。

归档使用 `page`（默认 1）与 `page_size`（默认 30，范围 1–100），当前年月范围的总条目数和翻页信息见 `meta.pagination`。文章的条目时间取发布时间，随记取记录时间，留空时取发布时间。有效的年月范围没有条目时返回空列表。

分类与标签详情用 `page` 与 `page_size` 翻页，默认每页 20 条，范围 1–100。条目按发布时间、帖子 ID 倒序，附原文网址和纯文本摘录。停用的主题或无可读条目的主题返回 404。

搜索的 `q` 去除首尾空白后须为 1–100 字。结果使用 `page` 与 `page_size`，默认每页 20 条，范围 1–50。按文章发布时间或随记记录时间、帖子 ID 倒序，随记留空时按发布时间。

### 账号接口（前缀 `/api/v1/auth`）

| 路径 | 用途 |
|---|---|
| `POST /register` | 提交邮箱，发送 24 小时有效的注册链接。重发使用同一接口 |
| `POST /email-verification/confirm` | 使用邮件链接中的令牌设置用户名和密码并创建读者账号 |
| `POST /login`、`POST /refresh`、`POST /logout` | 用用户名或邮箱登录、续期与退出。Refresh Token 由 HttpOnly Cookie 管理，续期与退出校验 CSRF |
| `POST /password-reset/request`、`POST /password-reset/confirm` | 发送 30 分钟有效的重置链接，设置新密码并使该账号的既有会话失效 |

本地 `MAIL_BACKEND=console` 时在 Flask 终端读取邮件链接。SMTP 配置项见 `api/.env.example`，邮件链接指向 `SITE_URL`。

### 作者写作接口（前缀 `/api/v1`）

| 路径 | 用途 |
|---|---|
| `GET /posts/me?post_type=article&group=<group>`、`GET /posts/me/<id>` | 按 `draft`、`published`、`private` 分组，分页读取作者文章列表与详情 |
| `POST /posts`、`PATCH /posts/<id>/autosave`、`PATCH /posts/<id>` | 首次保存传 `client_draft_key`，后续写入用 `expected_version` 核对版本。可随正文提交新图的 `attach_image_ids` |
| `GET /posts/me?post_type=note&group=<group>`、`POST /posts`（`post_type=note`） | 读取与创建随记草稿，沿用共同的保存和发布端点。随记可用 `detach_image_ids` 随修改撤下照片 |
| `GET /categories/options`、`GET /tags/options/search` | 作者读取启用分类和搜索写作标签。保存草稿、保存修改或首次发布时，文章可提交 `category_id` 与 `tag_names`，随记可提交 `tag_names` |
| `POST /posts/<id>/publish`、`DELETE /posts/<id>` | 发布时一并写入正文与设置，并核对版本。删除后公开文章、分享图和配图随即失效 |
| `POST /posts/preview`、`POST /uploads/images`、`GET /uploads/manage/images/<public_id>/display` | 安全 Markdown 渲染、上传原图、读取需要作者权限的 WebP 展示图 |
| `GET /posts/me/<id>/revisions` | 分页读取修订摘要，按记录时间和修订 ID 倒序。默认每页 20 条，最多 50 条 |
| `GET /posts/me/<id>/revisions/<rid>` | 读取所选版本的 `snapshot`，包括正文、编辑设置和可用配图。Markdown 带安全渲染的 `rendered_html`，纯文本通过 `body` 提供 |
| `POST /posts/me/<id>/revisions/<rid>/restore` | 提交当前 `expected_version`，备份当前稿并恢复所选版本，返回 `data.post` 和 `data.warnings` |

修订只供作者在写作后台使用。过期的编辑版本返回 409 `EDIT_CONFLICT`，响应附当前版本。恢复与当前稿完全一致的内容返回 409 `REVISION_NO_CHANGES`。系列可见范围冲突返回 409 `CONTINUATION_CHAIN_VISIBILITY`。

---

## 2. 第二阶段

| 功能 | 新版做法 | 现有代码 | 旧代码与接口（参考） |
|---|---|---|---|
| 随记 | **已接入**。后台支持离线草稿、添加与撤下照片、可见范围、记录时间与地点。`/posts` 头条后显示最近三条，`/notes` 按北京时间分天，详情和相册共用灯箱，照片可回到所属随记（D-042） | `api:posts/routes.py`、`posts/browsing.py`、`media_memory.py`；`web:pages/NotesPage.jsx`、`pages/NotePage.jsx`、`pages/studio/StudioNotePage.jsx`、`data/feedFormat.js`、`data/useStudioPost.js` | `fe:components/QuickNoteComposer.jsx`、`NoteDetail.jsx`、`lib/quickNote.js`（参考写法） |
| 归档 | **已接入**。登录后按北京时间的年月翻看公开发布的文章与随记（D-029、D-050），含年月索引标尺、URL 筛选、页码分页与返回定位；Flask 为 `/archive` 提供通用 HTML | `api:archive/routes.py`、`common/time.py`、`share_preview.py`；`web:api/archive.js`、`data/useArchive.js`、`pages/ArchivePage.jsx`、`ui/BrowseEntry.jsx`、`ui/PageNavigator.jsx`、`styles/archive.css`、`styles/browse.css` | `fe:pages/ArchivePage.jsx`、`components/ArchiveTimeRuler.jsx`；丢弃 `ArchiveSketch`、`ArchiveCatDrawing` |
| 关于 | **已接入**。Flask 为 `/about` 返回通用 HTML，登录读者读取作者简介和 WebP 派生头像（D-051）；作者在 `/studio/profile` 使用 `PATCH /users/me` 管理昵称、简介与头像 | `api:share_preview.py`、`users/routes.py`、`media_memory.py`；`web:api/users.js`、`data/useAuthorProfile.js`、`pages/AboutPage.jsx`、`pages/studio/StudioProfilePage.jsx`、`styles/about.css`、`styles/studio-manage.css` | `fe:pages/AboutPage.jsx` |
| 分类与标签 | **已接入**。登录读者按分类（显式走 `/categories/slug/<slug>`）或标签（支持文章/随记筛选）浏览可读内容；作者在文章设置抽屉、随记编辑页与 `/studio/taxonomy` 管理分类与标签（D-052） | `api:categories/routes.py`、`tags/routes.py`、`posts/browsing.py`、`posts/service.py`、`share_preview.py`；`web:api/taxonomy.js`、`data/taxonomy.js`、`data/useTaxonomy.js`、`pages/TaxonomyIndexPage.jsx`、`pages/TaxonomyDetailPage.jsx`、`pages/studio/StudioTaxonomyPage.jsx`、`ui/StudioTagPicker.jsx`、`styles/taxonomy.css` | `fe:pages/TaxonomyIndexPage.jsx`、`TaxonomyPage.jsx`；`components/TagPicker.jsx`；`lib/tagSelection.js`、`taxonomy.js` |
| 搜索 | **已接入**。登录读者在 `/search` 按字面检索公开文章与随记，支持防抖标题建议（键盘 `↑/↓/Enter/Esc`）、命中主题分面直达与页码分页（D-053）；登录后页头提供木刻搜索入口 | `api:search/routes.py`、`posts/browsing.py`、`share_preview.py`；`web:api/search.js`、`data/useSearch.js`、`pages/SearchPage.jsx`、`styles/search.css` | `fe:pages/SearchPage.jsx` |
| 修订历史 | **已接入**。仅作者在写作后台文章设置抽屉与已发布随记编辑页打开 `StudioRevisionsDialog`，展示当前稿标题与版本、历史快照（含 Markdown/纯文本与随记配图），支持乐观锁恢复与警告提示（D-054） | `api:posts/revisions.py`、`posts/routes.py`、`models/revision.py`；`web:api/studio.js`、`data/revisions.js`、`data/useStudioPost.js`、`ui/StudioRevisionsDialog.jsx`、`styles/studio-manage.css` | `fe:pages/PostRevisionsPage.jsx` 与 `lib/revisions.js` |
| 相关阅读 | 文章篇末推荐，届时再评估要不要 | `api:posts/related.py`（**休眠**） | — |
| 数据备份 | **本地已验证**。`flask backup-create`、`backup-verify`、`backup-restore` 打包、校验和恢复应用表及关联媒体（D-055） | `api:backup.py`、`commands.py` | — |
| 数据导出 | 作者数据导出待评估 | `api:data/routes.py`（**休眠**） | `fe:pages/DataExportPage.jsx` |

---

## 3. 删除清单（D-031、D-033、D-037，在 B0 完成）

此节记录 B0 的历史删减。D-040 已恢复邮箱注册、密码找回和授权图片读取。

### 后端 `api/app/`（B0 已完成）

各模块以独立提交删除，每次删除前核对引用方，删除后运行 `pytest`。站内链接索引先于接着写移除，因为链接预览调用了接着写的预览逻辑。

| 功能 | 删除的文件与接口 | 注意 |
|---|---|---|
| 注册、邀请、邮箱验证、找回密码 | `auth/routes.py`、`auth/service.py` 里的 `/register`、`/email-verification/*`、`/password-reset/*`；`models/account.py`（`AccountToken`）；`mail.py`；`config.py` 与 `.env.example` 的 `MAIL_*`、`REGISTRATION_INVITE_CODE` | 保留 `/login`、`/refresh`、`/logout`、`/me` 与 `models/session.py`；登录设备管理（`/sessions`、`/logout-all`）可以一并删 |
| 通知 | `notifications/`、`models/notification.py` | `comments/routes.py`、`posts/service.py`（发文流程）、`data/routes.py` 里有引用，先删调用 |
| 互动（收藏、回应、点赞） | `interactions/`、`models/interaction.py` 的 `PostReaction`、`ContentFavorite`、`CommentReaction` | 序列化里的收藏数、回应数要一并去掉 |
| 评论 | `comments/`、`models/interaction.py` 的 `Comment`、`CommentMention` | `posts/links.py` 会索引评论里的链接 |
| 漫游 | `explore/` | 引用了 `home/on_this_day.py` |
| 首页时间流、往年今日、年度回顾、首页精选 | `home/`（`feed.py`、`on_this_day.py`、`year_review.py`、`featured.py`、`routes.py`） | 首页的最新文章改用新的公开阅读接口。`common/time.py` 的北京时间工具保留（D-029） |
| 阅读统计 | `models/reading.py`；`posts/routes.py` 的 `/<id>/read`、`/<id>/reading-stats` | — |
| 共同回忆 | `posts/memory_contributions.py`、`models/memory.py` | 被 `posts/revisions.py`、`posts/routes.py`、`admin/routes.py`、`collections/` 导入 |
| 合集与目录 | `collections/`（含 `folders.py`）、`models/collection.py`；`access.py` 里的合集裁决；`Post.collection_id` 与相关序列化 | 牵涉最广，放在后面删 |
| 站内链接索引（接着写后单独恢复） | `posts/links.py`、`models/link.py`（`posts/continuations.py` 与 `models/continuation.py` 已在 D-037 变更后独立移植回归） | 站内链接索引随多用户与评论一起保留删除状态 |
| 多用户后台 | `admin/`、`models/admin.py`（`FeaturedContent`、`SiteSetting`、`AdminLog`） | 先确认 `SiteSetting` 没有被别处读取 |
| 成员主页与概览 | `users/routes.py` 的 `GET /<username>`、`/me/overview`、`/me/collections`、`/me/comments` | 保留 `PATCH /me` 与 `/me/settings`（作者的昵称、头像、简介，关于页会用到） |

### 前端 `web/src/`（B0 已完成）

| 删除 | 文件 |
|---|---|
| 注册与账号安全 | `pages/RegisterPage.jsx`、`ForgotPasswordPage.jsx`、`ResetPasswordPage.jsx`、`VerifyEmailPage.jsx`；`api/account.js`；`data/useAccountAction.js`；`app/auth/MailLinkRoute.jsx`；`api/client.js` 里的 `registerAccount`、`confirmPasswordReset`、`syncAccountProfile` |
| 朋友时间流与成员外壳 | `pages/HomePage.jsx`；`data/useHomeFeed.js`、`useHomeCollections.js`；`api/home.js`；`ui/FeedInterludes.jsx`、`WriteCapsule.jsx`；`app/Shell.jsx` 里的 `MemberShell`、`MEMBER_NAV`、`WRITE_EVENT`；`styles/member.css` 里对应的样式 |
| 受保护媒体 | `media/protectedMedia.js`、`useProtectedMedia.js`、`api/client.js` 的 `blob` 方法；`media/ProtectedImage.jsx` 由 `media/PublicImage.jsx` 接替 |
| 关于页 | `pages/AboutPage.jsx` 与 `styles/layout.css` 里的 `about-page*`（第二阶段重做） |

保留 `pages/WelcomePage.jsx`、`LoginPage.jsx`、`DevKit.jsx`（`/dev/kit` 仅在开发环境）；`app/auth/` 其余文件；`motion/`；`ui/CapsuleField.jsx`、`Primitives.jsx`、`PostEntry.jsx`（首页最新文章条目）、`ExtraControls.jsx`；`data/feedFormat.js`；`media/useNearViewport.js`。B1 清理旧时间流遗留的条目组件和 `post-entry.css`。

---

## 4. 移植清单（照抄旧前端逻辑，按新目录调整）

| 新目录 | 来自旧前端 | 切片 |
|---|---|---|
| `web/src/content/` | `components/ProtectedMarkdown.jsx`、`ProtectedMath.jsx`、`ProtectedCodeBlock.jsx`；`lib/markdownRender.js`、`contentLinks.js`、`postMedia.js`、`mathRender.js`、`codeHighlight.js`、`headingAnchors.js`、`internalMedia.js`、`codeFont.js`（受保护读取改为公开图片） | B1 |
| 文章阅读 | `lib/articleReading.js`；`hooks/useReadingPanels.js`、`useNarrowScreen.js`；`components/HeadingNavigation.jsx`（逻辑部分） | B1 |
| `web/src/media/` | `lib/mediaGallery.js`、`lightboxGesture.js`；`components/MediaLightbox.jsx`（逻辑部分）；`contexts/MediaLightboxContext.jsx` | B1 |
| `web/src/app/` | `hooks/usePageMeta.js`、`useMobileViewport.js`；`hooks/useModalDialog.js`（焦点循环与还焦点） | B1 |
| 写作 | `lib/draftAutosave.js`、`offlineDraft.js`、`imageUpload.js`、`articleSlug.js`、`markdownToolbar.js`；`lib/format.js`、`pagination.js` | B3 |

照抄时注意：旧组件里请求与界面混写，抄逻辑时把请求移到 `web/src/api/`、状态移到 `web/src/data/`；不要连同旧的 className 与 JSX 结构一起搬。

## 5. 丢弃清单（旧前端里不迁移的东西）

- **样式**：`fe:styles/` 全部 61 个文件（约 2.5 万行），包括 14721 行的 `index.css`。
- **插画与装饰**：`fe:assets/ink/`、`assets/paper/`、`assets/home/`、`assets/collections/`、`assets/auth/`；`components/InkSketch.jsx`、`InkPageSketch.jsx`、`InkBrandMark.jsx`、`*Sketch*.jsx`、`HomeMarginObjects.jsx`、`HomeFriendshipArt.jsx`、`ArchiveCatDrawing.jsx`、`ArticleInkEnding.jsx`、`LoginCompanion.jsx`、`CollectionPaintedCover.jsx`、`CollectionStampAlbum.jsx`。
- **动效模块**：`fe:lib/inkPassage.js`、`inkScatter.js`、`inkScenes.js`、`inkSketchLibrary.js`、`inkSketchLoader.js`、`loginPageTurn.js`、`pageTear.js`、`pageTurnGeometry.js`、`paperMotion.js`、`paperCrumple.js`、`paperBallArt.js`、`themeInk.js`、`themeInkGeometry.js`、`articleBrowseTransition.js`、`collectionOpening.js`；`hooks/useArticlePageTurn.js`、`usePaperDisclosure.js`、`useFlipList.js`。
- **开发预览页**：`fe:pages/LoginTurnPreview.jsx`、`ThemeInkPreview.jsx`、`InkPassagePreview.jsx`、`PaperMotionPreview.jsx`。
- **旧设计资料**：`docs/frontend/DESIGN.md`、`skills/yingmo-handdrawn-ui/`、`designs/`——只作历史参考，规则不适用。
- **品牌影片**：`frontend/public/brand-film/`（D-024）。

## 6. 后端耦合（删减前必读）

审计结论（2026-11-19，转向前）：

- **`posts/browsing.py` 是全站帖子序列化中心**，被 19 个文件导入（home、search、archive、tags、categories、users、collections、explore、interactions 等）。不要改它的输出形状，除非同步检查所有调用方。
- **接着写（`posts/continuations.py`）** 被 `posts/links.py`、`posts/browsing.py`、`posts/revisions.py`、`posts/routes.py`、`collections/routes.py` 导入——挂在序列化与发文流程上，**不能单独删**。
- **站内链接（`posts/links.py`）** 被 `comments/routes.py`、`posts/revisions.py`、`posts/routes.py` 导入——保存文章与评论时建立“提到这篇”的索引。
- **修订（`posts/revisions.py`）** 被 `posts/routes.py`、`posts/continuations.py` 导入——编辑时自动生成。
- **共同回忆（`posts/memory_contributions.py`）** 被 `posts/revisions.py`、`posts/routes.py`、`admin/routes.py`、`collections/service.py`、`collections/routes.py` 导入。
- **阅读统计（`models/reading.py` 的 `PostReadEvent`）** 只被 `posts/routes.py` 使用——前端不调用就不会产生数据。
- **续火花**在自身目录外只有 6 处引用（蓝图、配置、命令、模型索引、通知类型、依赖），可以干净删除。
- **点赞**（`POST /interactions/posts/<id>/like`）旧前端未使用。
- 转向前使用 `be:storage.py` 的 `LocalPrivateStorage` 与控制台邮件。B0 继续用本地存储，邮件模块已删除。
- Markdown 渲染：`be:common/markdown.py` 的 `render_safe_markdown` 用 bleach 白名单输出安全 HTML，包含数学与媒体占位。

B0 已断开发文、修订、媒体和数据导出对多用户模块的引用。`posts/browsing.py` 继续给作者侧列表和休眠模块提供序列化，公开列表和详情在这里使用明确的公开字段。

---

## 附录：旧接口索引（前缀 `/api/v1`，不含续火花；转向后大部分会删除，以第 3 节为准）

**auth**：`POST /register` · `POST /email-verification/request|resend|confirm` · `POST /password-reset/request|confirm` · `POST /login` · `POST /refresh` · `POST /logout` · `GET /me` · `GET /sessions` · `DELETE /sessions/<id>` · `POST /logout-all`

**home**：`GET /home` · `GET /home/feed` · `GET /home/on-this-day` · `GET /home/year-in-review`

**posts**：`POST /preview` · `GET /` · `GET /link-options` · `GET /filter-options` · `GET /<id>` · `GET /<id>/memory-thread` · `POST /<id>/memory-contributions` · `POST /<id>/memory-link/detach` · `GET /link-preview` · `POST /<id>/continuations` · `POST /<id>/continuation-chain/visibility` · `GET /<id>/continuation-candidates` · `POST /<id>/continuation-links` · `DELETE /<id>/continuation-link` · `GET /slug/<slug>` · `POST /<id>/read` · `GET /<id>/reading-stats` · `POST /` · `PATCH /<id>` · `PATCH /<id>/autosave` · `POST /<id>/publish` · `POST /<id>/archive` · `POST /<id>/move-collection` · `POST /<id>/remove-from-collection` · `DELETE /<id>` · `GET /me` · `GET /me/<id>` · `GET /me/<id>/revisions` · `GET /me/<id>/revisions/<rid>` · `POST /me/<id>/revisions/<rid>/restore`

**collections**：`GET /` · `GET /<slug>` · `GET /<slug>/timeline` · `GET /<slug>/media` · `POST /` · `PATCH /<id>` · `GET|PUT /<id>/members` · `POST /<id>/members/<user_id>` · `GET|PUT /<id>/notification-preference` · `POST /<id>/transfer-creator` · `GET /member-options` · `POST /<id>/remove-post` · `POST /<id>/reorder` · `GET|POST /<id>/folders` · `POST /<id>/folders/reorder` · `PATCH|DELETE /<id>/folders/<fid>` · `PUT /<id>/posts/<pid>/folder` · `PUT /<id>/posts/folder` · `PUT /<id>/highlights` · `DELETE /<id>`

**users**：`GET /<username>` · `PATCH /me` · `GET /me/settings` · `GET /me/overview` · `GET /me/collections` · `GET /me/comments`

**comments**：`GET /` · `GET /mentionable` · `GET /<id>/context` · `POST /` · `DELETE /<id>`

**interactions**：`POST /posts/<id>/like` · `POST /posts/<id>/favorite` · `GET /posts/<id>` · `GET /posts/<id>/reactions` · `PUT /posts/<id>/reaction` · `GET /comments/<id>/reactions` · `PUT /comments/<id>/reaction` · `GET /favorites`

**notifications**：`GET /` · `GET /unread-count` · `POST /<id>/read` · `POST /read-all`

**uploads**：`POST /images` · `POST /live-photos` · `POST|DELETE /<media_id>/bind` · `GET /live-photos/<pair_id>` · `GET /images/<public_id>` · `GET /images/<public_id>/thumbnail` · `GET /gallery/<public_id>` · `GET /manage/images/<public_id>` · `GET /manage/images/<public_id>/thumbnail` · `GET /manage/images/<public_id>/original` · `GET /manage/media` · `GET /manage/gallery` · `PATCH /manage/media/<id>` · `POST /manage/media/batch` · `GET /manage/media/duplicates`

**categories**：`GET /` · `GET /options` · `POST /` · `PATCH /<id>` · `GET /<slug>`

**tags**：`GET /options/search` · `GET /` · `GET /<slug>` · `PATCH /<id>` · `POST /<source_id>/merge`

**search**：`GET /` · `GET /suggestions` ‖ **archive**：`GET /` · `GET /<year>` · `GET /<year>/<month>` ‖ **explore**：`GET /` ‖ **data**：`GET /export`

**admin**：`GET /dashboard` · `GET /users` · `GET /posts` · `PUT /posts/<id>/home-pin` · `GET /posts/<id>` · `POST /posts/<id>/hide|restore` · `DELETE /posts/<id>` · `GET /collections` · `POST /collections/<id>/hide|restore` · `DELETE /collections/<id>` · `GET /comments` · `POST /comments/<id>/hide|restore` · `GET /categories` · `GET /tags` · `GET /media` · `GET /media/<id>/content` · `POST /media/<id>/hide|restore` · `DELETE /media/<id>` · `GET /featured` · `GET /featured/candidates` · `POST /featured` · `PATCH|DELETE /featured/<id>` · `POST /featured/<id>/move` · `GET|PUT /settings` · `POST /notifications` · `GET /logs`

**其他**：`GET /api/v1/health`
