# 功能地图

映墨在 2026-11-19 转向个人博客（D-030）。本文件告诉你：每个功能留还是删、新版怎么做、现在仓库里有哪些代码、旧项目里对应哪些文件和接口。

D-139 恢复公开阅读。下文的「公开」对应数据库里的 `public`，已发布的公开内容可直接浏览。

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
| 阅读接口 | B0 / D-139 | 最新文章、按 slug 阅读、相册照片与公开派生图可匿名访问，按 D-032 筛选内容与地点字段 | `api:common/auth.py`、`access.py`、`posts/routes.py`、`uploads/routes.py`；`models/post.py` 使用 `public` / `private` 与 `show_location` | `be:posts/routes.py` 的 `GET /posts`、`/posts/slug/<slug>`；`be:uploads/routes.py` 的 `/uploads/images/<public_id>`、`/thumbnail` |
| 照片隐私 | B0 / D-139 | 访客可取公开照片的展示图、中间图与缩略图（长边 2560 / 1280 / 640，D-185），派生图会移除 EXIF / GPS。前端按比例占位，接近视口才加载，并按图框和屏幕密度挑够用的最小一档 | `api:media_memory.py` 的 `encode_image_derivatives`；作者下载用 `/uploads/manage/images/<public_id>/original`。`web:media/PublicImage.jsx`、`data/useImage.js` | — |
| 作者登录 | B0 / B4 / D-081 / D-093 | **已完成并升级为留白对开认证页**。用 `flask create-admin` 创建作者，用邮件或 `flask reset-password` 重置密码。`/studio` 只接受作者账号，作者登录复用 D-093 留白对开布局。作者登录后可从「索引」进入写作后台 | `api:auth/routes.py`、`common/auth.py`、`models/session.py`、`commands.py`。`web:api/client.js`、`app/Shell.jsx`、`app/auth/AuthProvider.jsx`、`RouteGuards.jsx`、`AuthLayout.jsx`、`pages/LoginPage.jsx`、`ui/AuthArt.jsx`、`ui/authArt/`、`styles/auth.css`、`pages/studio/StudioLayout.jsx` | `fe:contexts/AuthContext.jsx`、`lib/api.js`、`authInvalidation.js` |
| 续火花账号 | B4 / D-093 / D-139 | 登录、注册、验证、找回密码与重设密码位于 `/tools/spark/` 下，沿用留白对开布局。旧链接由前端跳转并保留邮件令牌。原有账号可用用户名或邮箱登录，完成后回续火花。退出位于工具的账号抽屉。桌面左栏无框落三组暖墨线稿，右栏为发丝底线表单、纯墨直角主按钮、暗朱红报错与纸签回执；手机端线稿轻缩置左上方 | `api:auth/account.py`、`models/account.py`、`mail.py`；`web:pages/LoginPage.jsx`、`EmailRequestPage.jsx`、`AccountLinkPage.jsx`、`app/auth/AuthLayout.jsx`、`ui/AuthArt.jsx`、`ui/authArt/`、`ui/CapsuleField.jsx`、`ui/PasswordField.jsx`、`styles/auth.css`、`api/account.js`、`app/auth/RouteGuards.jsx` | [D-093 验收截图](../qa-output/d093-auth-monograph/) |
| 公开外壳与深色模式 | B0 / U2 / D-057 / D-074 / D-076 / D-078 / D-084 / D-149 / D-153 | **第三代单行书眉**。索引与排版互斥，焦点移出就收起，Esc 回焦原按钮。工具按钮与索引各行至少高 44px（D-153）。页面脚本失败时保留可用的导航，支持手动重新加载和返回。入口脚本失败或超时由入口 HTML 提供恢复入口（D-149）。共用「停一笔」站标、宋体字标、阅读导航、搜索、三态主题与索引纸签。默认 `paper` 为纸面，归档 `split` 为对开。首页与文章页 `cinema` 以反白字压在全出血封面上（非首页品牌回 `/`），滚入内页后换为浅纸或夜纸。访客可使用阅读导航、搜索和「索引」。索引里可进入续火花，作者登录后还可进入写作后台。共用页脚支持回顶部，墨浪闲置时停止绘制 | `web/index.html`、`web:app/PageBoundary.jsx`、`api/pageAssets.js`、`app/Shell.jsx`、`styles/layout.css`、`styles/tokens.css`、`ui/SiteFooter.jsx`、`ui/InkWaveCanvas.jsx`、`motion/usePaperMotion.js`、`web/public/mark.svg` | `fe:contexts/ThemeContext.jsx`、`components/ThemeControl.jsx` |
| PWA 安装 | D-106 | **已恢复**手机和桌面安装。沿用原清单地址和站点应用标识，安装后以独立窗口打开首页，图标采用「指间映水」 | `web/index.html`、`web/public/app.webmanifest`、`web/public/assets/pwa/`、`api:share_preview.py` | `reference/legacy/frontend/vite.config.js` 的 PWA 配置 |
| 首页 | B1 / B4 / D-076 / D-087 / D-109 / D-111 / D-145 / D-146 / D-150 / D-151 / D-155 | **已改为暗房扉页**。首屏放实拍、站名和右侧的笔迹箭头，点它到「最近写的」，封面不放按钮（D-145）。箭头入场只画一次，手机上放在图名与编号一行的右端（D-146）。封面固定为「水边」「水面上的帆」（宽取景）和「云隙下的草地」，与相册顺序无关。内页展示「最近写的」一篇和相册最近三张照片，最新一张原比例主图配页边日期、图名与出处，另两张缩成印样接在「相册 →」前（D-111）。切图先保留旧图，等新图盖满再撤，慢网时目标编号下方出现细线（D-150）。浏览器后退还原当前条目的封面选图（D-151）。相册与派生图沿用 D-071 和 D-139。旧锚点 `/#latest` 跳转 `/posts`，`/#inner` 跳到纸面内页 | `web:pages/WelcomePage.jsx`、`ui/HomeCover.jsx`、`ui/PenArrow.jsx`、`data/useHomeShowcase.js`、`styles/home.css`、`assets/home/` | [D-076 验收](../qa-output/d076-home/) |
| 文章列表（Blog） | B1 / D-072 / D-078 / D-102 / D-105 / D-129 / D-138 | **已改版为第三代「全出血暗房刊头 × 零框散页画册」并接入四色品牌无封面兜底** `/posts`（D-078、D-105）。首屏 `77.5svh` 全出血刊头 + `cinema` 书眉（三枚文章切换刻度）：有实拍文章 100% 优先呈现暗房全出血实拍与护字遮罩；无实拍或封面加载失败时按篇稳定轮换四套 Anthropic × 映墨短腕品牌融合插画（远海灰蓝「指间映水」、橄榄绿「映水生枝」、暖陶土「掌上星络」、燕麦纸「开卷连点」，同屏三刻度自动错开不撞色，燕麦纸态自动切深墨书眉），呈现当前篇目的大字锁排、摘要、`读这一篇 →` 与 `更多文章 ↓`；底端自然露出暖白书纸与「文章」单行刊头及无框分类底线页签（同步 URL `?category=`）。下方零方框零横线按时间倒序自适应编排：无框连载成册（`/0N` + 点线目录）、悬挂 `01/` 聚光灯编目带 × 行间直角伴图、7:5 摄影跨页、4:5 × 3:2 错落双联画册、扉页题词短文及纯排印空/错版权页与书末安静版记。保留游标加载、键盘焦点与文章后退定位恢复（D-036、D-072、D-078、D-105）。手机换片时固定刻度与操作的位置，分类及网址等新结果到齐后一起交接，仍在大屏候选内的篇目保持选中（D-129）。分类慢请求在 180 毫秒后显示提示，选中墨线与共有篇目连续移动，并保留原条目的焦点（D-138） | `web:pages/PostsPage.jsx`、`motion/usePostsCategoryTransition.js`、`styles/posts.css`、`api/posts.js`、`data/useLatest.js`、`data/postsStream.js`、`data/feedFormat.js`、`ui/PostEntry.jsx`、`ui/PostsCoverArt.jsx`、`ui/postsCoverArt/brandPaths.js`；`api:posts/routes.py`、`posts/browsing.py`、`posts/continuations.py`、`media_memory.py`、`share_preview.py` | [D-078 验收](../qa-output/d078-posts-monograph/)；[D-105 验收](../qa-output/posts-brand-cover-live/) |
| 内容渲染 | B1 / D-089 / D-098 / D-101 / D-103 / D-154 / D-186 | **已移植**：后端安全 HTML → React。正文图片用同篇响应里的公开媒体，卷首承接正文里独立成段的封面。连续照片按原比例两张等高排一行，组内独占一行的末张限高 `70vh`，680px 及以下一列。公式和代码高亮按需加载，代码可复制，站内文章链接交给路由。公式文本组保留下划线转义，排版失败时保留原文，作者校样另有就地提示（D-154）。`mermaid` 代码块在预览和正文中按需渲染为图表。流程图按图内注释复现布局，智能排线才加载本地 ELK。流程图、时序、类、状态、ER、甘特、饼图、旅程、时间线、Git、象限与 XY 图统一按映墨单色墨纸、墨阶数据系列与节点层次排版，作者配色转为实墨强调，多组 `classDef` 转为四种分组墨法，支持切换浅深色、横向滚动、展开源码和出错回退。文章页的公式滑近先排、其余空闲时分批排，图表读到附近才下载引擎（`content/typesetQueue.js`，D-186） | `api:common/markdown.py`（`render_safe_markdown`）、`share_preview.py`；`web:content/`、`styles/content.css`、`styles/mermaid.css`、`public/assets/mermaid/` | `fe:components/ProtectedMarkdown.jsx`、`ProtectedMath.jsx`、`ProtectedCodeBlock.jsx`；`lib/markdownRender.js`、`contentLinks.js`、`postMedia.js`、`mathRender.js`、`codeHighlight.js`、`headingAnchors.js`、`internalMedia.js`、`codeFont.js`。P2：`RichMarkdownBlock.jsx`、`lib/textDiagram*.js`、`lib/flowDiagram*.js` |
| 文章阅读 | B1 / D-079 / D-129 / D-134 / D-135 / D-136 / D-141 / D-144 / D-147 / D-203 / D-204 | **已落地** `/posts/:slug` 的纸面卷首。灯箱优先取当前预览，正文随图片恢复和图框放大更新图源（D-204）。五分钟以上的长文在本机记住上次读到的段落，再打开时卷首写「上次读到 小节 · 接着读」（D-144）。同一标签页前进或后退时，回到离开时的段落和屏内位置，图片和公式排版时继续对齐（D-147）。手机上的宽表格按单元格长短排列宽并整表横滑（D-141）。桌面页边刻度与手机底部目录同步当前章节、图版和进度。手机目录展开时把当前章节带进面板并标出「正在读」，目录独立滚动，收起后回到原段（D-135）。桌面和手机的篇末先给出同系列续篇、下一篇和返回文章列表，从列表出发的续读保留原条目（D-136）。沿用字号与字体偏好、锚点和旧网址、列表回跳、连载、标签、上下篇、代码复制、三线表、公式、图注和灯箱。正文实拍按原比例落版，无图与异常状态采用纯排印。列表提供有界的卷首预览，首段与正文共用排版规则，实拍条目与同一张正文封面可短暂衔接，返回恢复条目和焦点（D-129）。段落和章节标题按当前字号收住行宽，图版、图注和章节间距采用新版（D-134）。匿名阅读与地点规则沿用 D-032、D-139 | `web:pages/PostPage.jsx`、`data/usePost.js`、`data/useReadingSettings.js`、`ui/ArticleTools.jsx`、`content/MarkdownContent.jsx`、`media/MediaLightbox.jsx`、`motion/articlePhotoFlight.js`、`styles/article.css`；`api:posts/body.py`、`posts/browsing.py`、`models/media.py`、`uploads/routes.py` | `fe:pages/PostDetailPage.jsx`（type=article）；`components/ArticleReadingLayout.jsx`、`HeadingNavigation.jsx`；`hooks/useReadingPanels.js`、`useNarrowScreen.js`；`lib/articleReading.js`。丢弃 `ArticleInkEnding`、`lib/articleBrowseTransition.js`、`hooks/useArticlePageTurn.js` |
| 照片灯箱 | B1–B2 / D-048 / D-077 | 卷首、正文、随记与相册共用灯箱。桌面缩略图检片轨支持点击及方向键换图。页脚放图注、日期、可见地点、尺寸与原文入口，灯箱支持双指缩放、下拉关闭和关闭后还焦点。相册入口使用单色暗房样式，关闭后回到相纸的「全屏细看」入口 | `web:media/PhotoGallery.jsx`、`MediaLightbox.jsx`、`lightboxGestures.js`、`motion/photoFlight.js`、`styles/photo-gallery.css`、`styles/album.css` | `fe:contexts/MediaLightboxContext.jsx`、`components/MediaLightbox.jsx`、`lib/mediaGallery.js`、`lightboxGesture.js`、`photoContinuity.js` |
| 分享预览 | B1–B2 / B4 / D-076 / D-155 | **已接入**首页品牌卡片，以 `waterside.webp` 生成横版和中央方裁，微信优先方图。文章和相册的 HTML 返回通用标题，站点地图只列首页，公开文章封面和相册的派生分享图可直接读取。详情接口会把旧 slug 指向当前网址 | `api:share_preview.py`、`templates/share_head.html`、`posts/service.py`、`web/index.html` | 旧版没有 |
| 相册 | B2 / D-071 / D-077 / D-151 / D-152 / D-196 / D-203 | **已改版为三张浅弧相纸**。单行书眉、细宋体刊头与「翻看 / 全览」底线页签。翻看保留相片原比例、相纸边和拖动、横划、方向键。翻动途中按下即可接手，横拖按手指实际位移移动，只在不能继续翻的边界减速（D-152）。照片取齐且至少五张时首尾相接。点开先看正片，点照片翻到背面读图注与原文（D-196）；全览为按月排列的等高窄缝画墙。分页与原文返回恢复照片位置及焦点。从书眉等入口离开再返回也保留照片和视图（D-151）。服务端按公开内容范围收录实拍，筛掉插画与 Notebook 图表 | `web:pages/AlbumPage.jsx`、`ui/AlbumArcStage.jsx`、`ui/AlbumFocusCard.jsx`、`ui/AlbumCleanWall.jsx`、`motion/albumWheel.js`、`motion/photoTurn.js`、`data/useAlbum.js`、`data/albumLayout.js`、`styles/album.css`；`api:uploads/routes.py`、`media_memory.py` | [D-077 验收截图](../qa-output/d077-album/) |
| 写作 | B3 / U9–U10 / D-082 / D-083 / D-101 / D-157 / D-158 / D-159 / D-160 / D-161 / D-162 / D-165 / D-193 / D-194 / D-195 / D-197 / D-198 / D-199 / D-202 / D-203 / D-204 / D-205 / D-206 / D-207 / D-208 / D-209 | **写作后台「页边」**。发布回执中断时先只读核对，已有稿件离线时可从原分组打开本机副本，重连后核对版本（D-204）；文章草稿切后台即刻补存、会话与列表回前台自动恢复、输入法失焦与非组字兜底、长文着墨增量缓存与行标样式隔离（D-205）。打开时标题和编号先到位，一支光标一行行写出细线，内容到了在原位显出来（`StudioWaiting`，D-197）。文章、随记、主题和资料页共用单行书眉、纸色和宋体。`/studio` 列表支持状态分组计数、`q=` 关键词防抖检索、最后修改日期与一键导入 `.ipynb`。文章和随记的草稿列表可直接恢复首次保存前的本机稿。未同步的本机改动参与搜索，列表显示本机摘要、时间与核对状态。返回时还原分页、位置和稿件焦点（D-165）。大屏置顶名单独立显示题图缩略图。置顶、续写、串联、删除和手机查看公开页从「更多」进入。`/studio/new` 与 `/studio/:id` 左侧大纲可切换章节或全部标题，正文居中，右侧放题图、字数、阅读时长、修订、稿件图片和导入。页边和发布设置均可拖入或粘贴单张题图，上传失败保留原图（D-199）。本机记住上一处输入位置，版本变化时可按唯一匹配的小节继续写。大纲区分阅读和光标位置，⌘K 可搜索标题。窄屏从篇名上方打开大纲与题图，滚动后书眉可直达分章大纲。单行选区可标记行内代码和公式，多行可插入代码块与独立公式。底栏加号和指令面板也能调用。行标与加号跟随光标，专注时保留正文宽度、存稿状态和退出入口。保留同源阅读预览（小、中、大字号）。预览从光标上方最近的标题开始，宽屏切换章节时跟随，划选文字可定位并聚焦正文。输入时避开工具栏，预览返回恢复选区和焦点，分栏输入复用上次校样。顶栏可直接存稿、查看错误和重试，修订与冲突分别进入对应对话框。发布设置提醒篇首两个标题、空导语和缺少替代文字的配图，可直接补写。列表删除后可在本页撤销，公开稿可改为仅自己。Mermaid 流程图可逐图试排连线、方向、间距，对比后应用或恢复默认。保留自动保存、断网本机续写（D-012）、版本冲突对照、`.ipynb` 导入与 `⌘K` 指令面板、发布设置抽屉、系列接续及修订历史。格式与插图经浏览器编辑命令写入，⌘Z 可逐步撤回（D-121）；发布设置可写选填导语（D-122）；插图后另起一段（D-123），列表与引用回车续写（D-124），粘贴网页格式转 Markdown、选中文字粘网址成链接（D-125）；列表标出本机未保存的改动、离开时草稿立即补存（D-126），新稿打开即聚焦（D-127），保存失败说明改动去向、草稿退避重试（D-128）；列表三个分组都标篇数（D-130），续篇按钮改名「写续篇」「串前后篇」（D-131），公开稿件可从列表行直接查看（D-133）；文章首次发布或保存修改成功后，小书封面沿书脊弯起，直接露出结果。浅色主题用白鹭纸船「过水」，深色主题用猫追句号「截稿」（D-207、D-209）。保存修改翻得更快，写「已更新」和本次保存时间（D-206）。公开文章可复制链接、去看文章或继续修改，仅自己可见的文章可看成稿（D-193、D-202）；已发布稿改成公开时再翻一次，收回、传图、附件、导入与置顶的结果用底部提示条（D-194）；恢复版本、写续篇、串前后篇和处理冲突也用它，资料页未保存时离开先问（D-195）。导入 `.ipynb` 时每个单元格自成一体，没传上去的图写明原因并可重试（D-198） | `web:pages/studio/`、`content/textareaUndo.js`、`content/htmlToMarkdown.js`、`api/studio.js`、`data/useStudioArticle.js`、`data/useStudioPost.js`、`data/useStudioPosts.js`、`data/useNotebookImport.js`、`data/notebookImport.js`、`data/notebookCell.js`、`ui/StudioEditorMark.jsx`、`ui/StudioEntryMore.jsx`、`ui/StudioDiagram.jsx`、`content/mermaidLayout.js`、`content/studioDiagramBlocks.js`、`ui/StudioEmptyState.jsx`、`ui/StudioCoverTarget.jsx`、`data/useStudioUpload.js`、`ui/StudioPublishSettings.jsx`、`ui/StudioPublishChecks.jsx`、`ui/StudioPublished.jsx`、`ui/PublishedCoverArt.jsx`、`motion/bookOpening.js`、`data/studioPublished.js`、`data/usePublishedOrdinal.js`、`ui/StudioNotice.jsx`、`data/useStudioFiles.js`、`ui/usePreviewPosition.js`、`ui/StudioSource.jsx`、`ui/StudioSelectionBubble.jsx`、`content/markdownEditing.js`、`content/markdownSpans.js`、`ui/writingCaret.js`、`ui/StudioOutline.jsx`、`ui/useOutlineLocation.js`、`ui/useWritingPosition.js`、`data/writingPosition.js`、`ui/StudioSaveStatus.jsx`、`data/studioSaveStatus.js`、`ui/StudioCommandPalette.jsx`、`styles/studio-letterpress.css`、`styles/studio-article.css`、`styles/studio-manage.css`、`styles/studio-published.css`。`api:posts/routes.py`、`posts/pins.py`、`posts/service.py`、`uploads/routes.py`、`models/post.py` | [D-159 改前改后对照](../qa-output/d159-studio/index.html) |
| 接着写（系列串联） | B3 / D-072 / D-104 / D-136 | **已移植并升级正文下方原帖预览卡**（D-037、D-072、D-104）。`/studio` 列表与编辑页支持对已发布文章点「接着写」一键新建续写草稿，或通过「接续」弹窗将已有文章与草稿串成同一系列（防成环、防重复来源）；同系列的可见范围与文章编辑在发布设置里一起提交，网址冲突、版本冲突和等待确认期间保留原可见范围。扩大到公开时列出受影响文章，需二次确认。文章阅读页 `/posts/:slug` 撤除标题上方单行引语，改在正文紧下方在篇末续读区之后以直角单色纸签卡片预览所接着写的原帖（含时间间隔、原帖标题、3 行正文摘录、启用分类、北京时间日次、阅读时长及可选实拍图版，整卡点击直达原帖；写作预览同步呈静态卡），篇末首列同系列续篇，其余续篇可展开（D-136），左侧保留连载目录；`/posts` 列表将 ≥ 2 篇可读公开连载装订为一册；游客与读者视角绝不泄露草稿、仅自己或已删除文章的标题、分类、图片与网址 | `api:models/continuation.py`、`posts/continuations.py`、`posts/routes.py`、`posts/service.py`。`web:data/continuations.js`、`data/useContinuations.js`、`data/postsStream.js`、`ui/ContinuationViews.jsx`、`ui/ContinuationLinkDialog.jsx`、`ui/StudioPreview.jsx`、`styles/continuation.css`、`pages/PostPage.jsx`、`ui/PostEntry.jsx`、`pages/studio/`、`ui/StudioPublishSettings.jsx` | `be:posts/continuations.py`、`models/continuation.py`；`fe:components/ContinuationViews.jsx`、`ContinuationLinkDialog.jsx`、`lib/continuations.js`。保留双可见范围适配，去掉合集逻辑并按第三代暗房画册重写界面 |
| 文章置顶 | D-102 / D-159 | 作者可以从已发布文章的「更多」里设置或取消置顶，也可在置顶名单中直接取消，最多置顶三篇。文章页大屏按置顶先后展示，空位由当前分类或全站最新可读文章补齐。撤回公开、归档或删除自动取消置顶 | `api:models/post.py`、`posts/pins.py`、`posts/routes.py`；`web:pages/studio/StudioPage.jsx`、`data/useArticlePins.js`、`ui/PostEntry.jsx` | — |

### 阅读接口（前缀 `/api/v1`）

下列阅读接口可匿名访问。草稿、仅自己及不在公开范围内的图片返回 404。

| 路径 | 响应 |
|---|---|
| `GET /posts/latest` | `data` 为文章列表，按 `published_at`、文章 ID 倒序，支持可选 `category=<slug>` 按启用分类筛选（游标域按分类隔离）。默认每页 20 篇（文章页首屏取 10 篇），`meta` 附 `next_cursor`、`total`、`all_total`（传 `include_featured=1` 时另附 `featured_articles` 与 `cover_plates`——至多 3 张横幅优先、按内容哈希与篇目去重的全站实拍图版，遵守 `show_location`，D-078、D-174）。`content_excerpt` 是纯文本（优先作者写的导语，否则取正文可见文字，跳过页内目录，文章段落接缝补句读，最长 500 字，D-122）；附 `is_short`（一句话短文标记）、`continues`（前篇预览）、`series`（所属可读公开接续链，少于两篇为 `null`）与 `photo`（复用 `public_album_images()` 排除插画与 Notebook 图表的首张实拍图，保留 `cover_media` 兼容，D-072、D-078） |
| `GET /posts/slug/<slug>` | `data` 为文章详情，含安全渲染的 Markdown、目录、`bound_media`（只有封面和正文里显示的图，D-032 变更）、`attachments`（正文里显示的附件：文件名、类型、大小、`opens_inline`、打开路径及页数/标题/摘录/首页缩略图等预览信息，D-179、D-181）与 `link_previews`（正文里单独成段的链接：外站为缓存的标题、简介与小图，站内文章为标题、导语与实拍封面，抓不到的不列，D-180）。`previous` / `next` 按 `published_at`、文章 ID 查找相邻的公开已发布文章，各含标题、slug 和页面网址，缺少相邻文章时为 `null`。公开文章的旧 slug 返回 301，`Location` 指向当前 API 地址，`canonical` 给出页面网址 |
| `GET /posts/notes` | 默认每页 12 条随记，按记录时间（未填写时用发布时间）、帖子 ID 倒序。附纯文本摘录、第一张图与图片数 |
| `GET /posts/notes/<id>` | 公开已发布的随记详情。包括安全渲染的 Markdown 或纯文本、正文内图片及配图库、`link_previews`（同文章详情，D-180），地点和心情遵守 `show_location` |
| `GET /archive`、`GET /archive/<year>`、`GET /archive/<year>/<month>` | `data.items` 混排文章与随记，按条目时间、帖子 ID 倒序。每条附原文 `url`、类型 `post_type`、标题、纯文本摘录 `content_excerpt`、UTC 时间 `published_at` 与 `semantic_time`、北京时间 `year` 与 `month`，以及启用分类 `category` 和实拍图 `photo`（复用 `public_album_images()` 排除插画与 Notebook 图表，D-074）。`data.month_facets` 给出全部可读年月的条目数，`data.year_plates` 返回各可读年份最多 2 张不同篇目的实拍图版（含 `entry_id`、`url`、`month`、`day`、遵守 `show_location` 的可选 `location` 与 `photo`） |
| `GET /categories`、`GET /tags` | 返回有可读内容的启用分类或标签，附各自的 `visible_post_count`。分类的 `recent_posts` 含每类最近 3 篇可读文章的 `id`、`title`、`url`、`published_at`。整份分类响应最多一篇另附实拍派生图 `photo`（D-070、D-090） |
| `GET /categories/slug/<slug>` 或 `GET /categories/<slug>` | `data.category` 带分类资料，`data.posts` 带可读文章，`visible_post_count` 与索引一致，`data.plate` 可选返回该分类最新一篇带实拍文章的单张实拍图版（复用 `public_album_images()` 排除插画与 Notebook 图表，无实拍为 `null`，D-097）。任意 slug 可用显式的 `/slug/` 路径读取 |
| `GET /tags/<slug>` | `data.tag` 带标签资料，`data.posts` 带可读文章与随记，`data.plate` 可选返回该标签最新一条带实拍内容的单张实拍图版（沿用 `public_album_images()` 且跨类型筛选保持稳定，无实拍为 `null`，D-097）。可用 `post_type=article` 或 `post_type=note` 筛选。分页总数随筛选改变，`visible_post_count` 为该标签的全部可读条目数 |
| `GET /search?q=<term>` | 按字面匹配可读文章和随记的标题、摘要、正文。`data.posts` 返回分页条目及原文链接，`category_facets` 与 `tag_facets` 按本次查询的全部命中内容统计启用主题，各最多 20 项 |
| `GET /search/suggestions?q=<term>` | `data.post_titles` 返回最多 10 个字面匹配的可读标题，按标题排序并去重 |
| `GET /users/author` | 返回作者的 `nickname`、纯文本 `bio` 与 `avatar_media`。简介与头像可为 `null`。头像对象沿用图片的展示图与缩略图字段。作者资料不可用时返回 404 |
| `GET /uploads/album` | `data` 为实拍照片列表，服务端统一排除标记为插画的媒体与 Notebook 导入器附件（D-071），按 `created_at`、媒体 ID 倒序。默认每页 24 张（相册页一次取 48 张），照片的 `post` 字段含所属文章或随记的标题与网址 |
| `GET /uploads/images/<public_id>` 与 `/medium`、`/thumbnail` | WebP 展示图、中间图和缩略图。原图长边不超过 1280 时没有中间图，图片对象的 `medium_path` 为 `null`，`/medium` 退回展示图（D-185）。访客可以读取已公开发布的文章封面、正文图与随记配图，以及作者当前头像；只绑定、没写进文章正文的非封面图对读者返回 404。匿名公开读取附 `ETag` 与 `Cache-Control: private, no-cache`，带 `If-None-Match` 且通过权限核验时返回 `304`（撤回公开即刻 `404`），并豁免通用频率限制（D-174）。文件边读边发，核对权限不读正文（D-188） |
| `GET /uploads/files/<public_id>` 与 `/thumbnail` | 文章附件及其首页预览缩略图（D-179、D-181）。公开已发布文章正文里显示出来的附件与缩略图对访客开放，其余返回 404。PDF 以 `inline` 打开，其余以 `application/octet-stream` 加 `attachment` 下载并带 `sandbox` 内容安全策略；`/thumbnail` 返回 PDF 首页去元数据 WebP。匿名读取均附 `ETag` 与 `Cache-Control: private, no-cache`，文件边读边发（D-188）。作者在写作后台另通过 `GET /uploads/manage/files/<public_id>/thumbnail` 读取草稿缩略图 |
| `GET /uploads/link-previews/<public_id>` | 链接预览的小图（D-180）：对方网页配图重新编码的 WebP，去掉元数据，按随机地址直接给，附 `ETag` |
| `GET /share/album/<public_id>/wide.jpg` 与 `/square.jpg` | 相册照片的横版和方形 JPEG。每次读取按相册的可见范围核对，超出范围时返回 404 |
| `GET /fonts/serif/v1/<分片>.<哈希>/<位图>.woff2` | 宋体子集（D-182、D-189）。首屏等骨架退出或超时再切字，按当前页完整分片字集编码，整片所需字形都已覆盖时跳过。后端复用解包后的源分片，子集存进磁盘缓存，可用 `flask --app run.py warm-serif-subsets` 预热公开页面（[部署说明](DEPLOY.md)）。响应 `public, max-age=31536000, immutable`。分片不存在或位图写法不对时返回 404，切不出来或切字排队超时时返回 503，前端改用整片。同一冷子集跨线程与跨 worker 合并生成；现切的请求单独限流并限制单 worker 并发，命中缓存不计。认证表单不采集输入值，写作后台 `/studio*` 与续火花 `/tools/spark` 直接使用静态整片 |

`GET /posts/latest?include_featured=1` 在 `meta.featured_articles` 返回大屏篇目（最多三篇，附 `is_pinned`），并在 `meta.cover_plates` 返回大屏兜底实拍图版（D-174）。`data` 仍按发布时间和 ID 倒序分页。

文章、随记和相册列表可传 `page_size`（1–100）。下一页带回 `meta.next_cursor` 的值作为 `cursor`，该值为 `null` 时到达末页。接口时间戳为 UTC。条目仅在 `show_location` 为 `true` 时返回 `location` 和 `mood`。作者通过 `GET /posts/me/<id>` 读取保存的完整字段。

归档使用 `page`（默认 1）与 `page_size`（默认 30，范围 1–100），当前年月范围的总条目数和翻页信息见 `meta.pagination`。文章的条目时间取发布时间，随记取记录时间，留空时取发布时间。有效的年月范围没有条目时返回空列表。

分类与标签详情用 `page` 与 `page_size` 翻页，默认每页 20 条，范围 1–100。条目按发布时间、帖子 ID 倒序，附原文网址和纯文本摘录。停用的主题或无可读条目的主题返回 404。

搜索的 `q` 去除首尾空白后须为 1–100 字。每条结果带 `search_hit`：正文里读者看得到的第一处命中（跳过公式、Mermaid 源码和页内目录链接）的前后文 `text` 与所在小节 `section`，只命中标题或摘要时为 `null`。结果使用 `page` 与 `page_size`，默认每页 20 条，范围 1–50。按文章发布时间或随记记录时间、帖子 ID 倒序，随记留空时按发布时间。

### 账号接口（前缀 `/api/v1/auth`）

| 路径 | 用途 |
|---|---|
| `POST /register` | 提交邮箱，发送 24 小时有效的注册链接。重发使用同一接口 |
| `POST /email-verification/confirm` | 使用邮件链接中的令牌设置用户名和密码并创建读者账号；带 `sign_in: true` 时同时签发会话，注册完直接登录（D-172） |
| `POST /login`、`POST /refresh`、`POST /logout` | 用用户名或邮箱登录、续期与退出。Refresh Token 由 HttpOnly Cookie 管理，续期与退出校验 CSRF |
| `POST /password-reset/request`、`POST /password-reset/confirm` | 发送 30 分钟有效的重置链接，设置新密码并使该账号的既有会话失效 |

本地 `MAIL_BACKEND=console` 时在 Flask 终端读取邮件链接。SMTP 配置项见 `api/.env.example`，邮件链接指向 `SITE_URL`。

### 作者写作接口（前缀 `/api/v1`）

| 路径 | 用途 |
|---|---|
| `GET /posts/me?post_type=article&group=<group>`、`GET /posts/me/<id>` | 按 `draft`、`published`、`private` 分组，分页读取作者文章列表与详情。可带 `q` 筛选，没写标题的文章带 `content_excerpt`。文章和随记的列表可带 `local_ids`，按顺序优先返回最多 100 个本机匹配编号，仍按作者、类型和分组筛选。仅作者草稿列表带已有的 `client_draft_key` 用于首存核对 |
| `GET /posts/me/article-pins`、`PUT /posts/me/article-pins/<id>`、`DELETE /posts/me/article-pins/<id>` | 读取、加入或撤下置顶文章，响应按置顶顺序给出文章 ID 与标题。有效题图另带 `cover_media` 的宽、高和作者缩略图路径，独立于文章检索和分页。已满三篇时加入另一篇返回 409 `ARTICLE_PIN_LIMIT` |
| `POST /posts`、`PATCH /posts/<id>/autosave`、`PATCH /posts/<id>` | 首次保存传 `client_draft_key`，后续写入用 `expected_version` 核对版本。可随正文提交新图的 `attach_image_ids`，文章可随题图提交 `cover_is_illustration`（D-156），通过 `image_alt_texts` 按图片 ID 保存本篇替代文字。删除确认框改整串可见范围时另传 `expected_chain_ids` 核对其他成员（D-157） |
| `GET /posts/me?post_type=note&group=<group>`、`POST /posts`（`post_type=note`） | 读取与创建随记草稿，沿用共同的保存和发布端点。列表里没设题图的随记带 `thumbnail_media`（第一张配图），`visual_count` 为照片总数。随记可用 `detach_image_ids` 随修改撤下照片 |
| `GET /categories/options`、`GET /tags/options/search` | 作者读取启用分类和搜索写作标签。保存草稿、保存修改或首次发布时，文章可提交 `category_id` 与 `tag_names`，随记可提交 `tag_names` |
| `POST /posts/<id>/publish` | 发布时一并写入正文与设置，并核对版本 |
| `DELETE /posts/<id>`、`POST /posts/<id>/undo-delete` | 后台删除时提交 `expected_version`。文章、分享图和配图随即失效，返回 `data.undo_token`。8 秒内可提交该凭据撤销，返回新版本与提示（D-157，`posts/deletion.py`） |
| `POST /posts/preview`、`POST /uploads/images`、`GET /uploads/manage/images/<public_id>/display` | 安全 Markdown 渲染、上传原图、读取需要作者权限的 WebP 展示图 |
| `POST /posts/link-previews` | 提交正文 `body`，返回其中单独成段的链接预览；没抓过或已过期的外站网址现在抓（每次至多 6 个，只连公网地址），写进 `link_previews` 缓存（D-180） |
| `POST /uploads/files` | 上传文章附件，单个默认不超过 50 MB（`FILE_MAX_BYTES`），照片返回 422 请改用插图。上传时同步提取 PDF 首页 WebP 缩略图与页数/标题/摘录，以及 ZIP/CSV/纯文本的轻量摘要；正文写进 `[[ym-file:ID]]` 并保存后附件归到这一篇；`GET /posts/me/<id>` 的 `attachments` 列出正文里提到的全部附件，草稿校样与公开阅读页均支持站内暗房 PDF 翻页（D-179、D-181） |
| `GET /posts/me/<id>/revisions` | 分页读取修订摘要，按记录时间和修订 ID 倒序。默认每页 20 条，最多 50 条 |
| `GET /posts/me/<id>/revisions/<rid>` | 读取所选版本的 `snapshot`。有 `draft_body: true` 的快照只恢复正文和格式，其余版本包含编辑设置和可用配图。Markdown 带安全渲染的 `rendered_html`，纯文本通过 `body` 提供 |
| `POST /posts/me/<id>/revisions/<rid>/restore` | 提交当前 `expected_version`，备份当前稿并恢复所选版本，返回 `data.post` 和 `data.warnings` |

修订只供作者在写作后台使用。过期的编辑版本返回 409 `EDIT_CONFLICT`，响应附当前版本。恢复与当前稿完全一致的内容返回 409 `REVISION_NO_CHANGES`。系列可见范围冲突返回 409 `CONTINUATION_CHAIN_VISIBILITY`。

---

## 2. 第二阶段

| 功能 | 新版做法 | 现有代码 | 旧代码与接口（参考） |
|---|---|---|---|
| 随记 | **已按暗房画册改版**（D-042、D-065、D-072、D-073、D-080）。已有编号的本机副本沿用写作后台的离线找回与版本核对（D-204）。后台支持离线草稿、添加与撤下照片、拖动或 ← → 调整照片顺序（D-132）、可见范围、记录时间、标签、地点与修订恢复。补充字段回车不发布，书眉固定可见范围和发布入口，存稿失败可重试，发布结果未确认时先核对。正文随输入增高，桌面选图后回到原选区。随记详情保留段内换行（D-163），后退时恢复当前照片（D-203）。照片按选择顺序留位，逐张存入草稿，失败可重试或取消。列表首图随排序更新，移除后可短时撤销。冲突时标出正文差异，对照顺序和有变化的设置（D-164）。手机列表显示首图、张数与修改时间。重开相同版本的随记恢复光标（D-165）。中文选词确认后存稿，转入后台时尝试同步草稿。选图中断网可在当前页续传，超限照片能原位换图。小屏随可见高度给光标和照片操作让位（D-166）。发布前按阅读效果核对正文和照片，确认公开范围与地点，发布后可查看、修改或另写一条（D-167）。`/notes` 按北京时间分天，页边印日期，图文错位排开，无图短记按时刻右齐。键盘翻页定位首条新记录，从详情返回恢复焦点和位置。详情多图用主图、侧图和编号逐张看，单图独立入版，灯箱关闭后同步当前图并还焦点 | `api:posts/routes.py`、`posts/browsing.py`、`media_memory.py`；`web:pages/NotesPage.jsx`、`ui/NoteEntries.jsx`、`styles/notes.css`、`pages/NotePage.jsx`、`media/NotePhotoSequence.jsx`、`pages/studio/StudioNotePage.jsx`、`app/leaveGuard.js`、`data/useNoteUploads.js`、`data/notePhotos.js`、`ui/StudioNotePhotos.jsx`、`ui/StudioNoteReview.jsx`、`ui/NotePhotoPreview.jsx`、`ui/noteViewport.js`、`data/noteAutosave.js`、`data/noteComparison.js`、`ui/StudioConflict.jsx`、`data/feedFormat.js`、`data/useStudioPost.js`、`data/studioSaveStatus.js`、`ui/StudioSaveStatus.jsx`、`ui/writingCaret.js`、`api:common/markdown.py` | `fe:components/QuickNoteComposer.jsx`、`NoteDetail.jsx`、`lib/quickNote.js`（参考写法） |
| 归档 | **已改版为第三代「对开画册 · 书页目录」** `/archive`（D-029、D-050、D-063、D-074）。左半屏全出血实拍摄影封面（通过 `useImage` / `preloadImage` 加载公开派生图，支持双槽暗房柔焦切图、滚动跨卷与悬停/聚焦条目联动；无实拍退为炭黑排印书封）+ 右半屏光学书脊折痕与零横线暖纸目录（极细宋体 `Noto Serif SC 200/300`、`年月 / 分类 / 标签` 基线页签、`Instrument Serif` 年份标尺与 12 月等宽检字尺、中文日次眉行、34% 柔化斜杠编号、行间可交互实拍方图、打字机随记短注块及书末安静版记分页）。保留 URL 筛选、键盘翻页与原文后退定位；Flask 为 `/archive` 提供通用 HTML | `api:archive/routes.py`、`media_memory.py`、`common/time.py`、`share_preview.py`；`web:api/archive.js`、`data/useArchive.js`、`data/useImage.js`、`media/imageCache.js`、`pages/ArchivePage.jsx`、`ui/BrowseEntry.jsx`、`ui/BrowseIndexTabs.jsx`、`styles/archive.css`、`styles/browse.css` | 原型 `qa-output/archive-prototype/v3.html`；参考 `@KoiGeorgi` 与 `@tinycompco` |
| 关于 | **已接入素纸头像、双语宣言与「墨韵水光」疏雨余息涟漪**（D-088、D-092 变更）。Flask 为 `/about` 返回通用 HTML，访客看到作者保存的 WebP 派生头像或默认头像，以及中英文宣言。头像与双语宣言依次轻息落纸，约 `0.48s` 话音将落时底部静音晕开淡墨微澜并舒展四圈主涟漪，随后每隔 `3.4–6.0s`（偶发远近轻呼应）于不同位置随机泛起远近错落的余澜，无活跃波纹时停帧休眠（0% CPU）；页面零多余按钮，切后台、离屏或减弱动态下暂停归静。作者在 `/studio/profile` 使用 `PATCH /users/me` 管理资料 | `api:share_preview.py`、`users/routes.py`、`media_memory.py`；`web:api/users.js`、`data/useAuthorProfile.js`、`pages/AboutPage.jsx`、`ui/AboutWater.jsx`、`pages/studio/StudioProfilePage.jsx`、`styles/about.css` | [关于页 B2 验收截图](../qa-output/d092-about-water-b2/) |
| 分类与标签 | **全链路已按暗房画册升级**（D-052、D-063、D-066、D-067、D-070、D-090、D-091、D-097）。访客按分类（显式走 `/categories/slug/<slug>`）或标签（支持无框底线「全部 / 文章 / 随记」筛选）浏览可读内容。分类索引按章节排分类名、篇数和最近三篇，整页最多一张相关实拍；标签索引按拼音首字母分组，桌面带页边检字和相册实拍。分类详情与标签详情采用「页边定题」双栏画册（左粘性主题栏配可选单张实拍，右零横线 `01/` 悬挂聚光灯条目流、Monograph 无框等宽翻页器与纯排印 404/空/错版权页；无实拍自动纯排印）。浏览器后退、文章/随记返回与点击标签详情「全部标签」均恢复原条目的位置与焦点。作者在文章设置抽屉、随记编辑页与 `/studio/taxonomy` 管理分类与标签（含自定义可搜索合并目标下拉）。主题页默认收起新建分类表单，收起时保留本页未提交的内容（D-158） | `api:categories/routes.py`、`tags/routes.py`、`posts/browsing.py`、`posts/service.py`、`share_preview.py`；`web:api/taxonomy.js`、`data/taxonomy.js`、`data/useTaxonomy.js`、`pages/TaxonomyIndexPage.jsx`、`pages/TagsPage.jsx`、`pages/TaxonomyDetailPage.jsx`、`pages/studio/StudioTaxonomyPage.jsx`、`ui/StudioTagPicker.jsx`、`ui/BrowseIndexTabs.jsx`、`styles/categories.css`、`styles/taxonomy.css`、`styles/tags.css`、`styles/browse.css` | [D-097 详情验收](../qa-output/d097-taxonomy-detail/)；`fe:pages/TaxonomyIndexPage.jsx`、`TaxonomyPage.jsx` |
| 搜索 | **已按暗房画册 × 极简暖墨线稿改版为「素纸边栏」**（D-053、D-064、D-094）。访客在 `/search` 按字面检索公开文章与随记，支持 `/` 快捷聚焦、中文组字、100 字上限、防抖标题建议纸签（`↑/↓/Enter/Esc`，长篇名按含命中词的片段查询，D-203）与原文返回定位。按搜索词和页码在本次会话复用结果，先恢复刚点的条目和焦点，再后台更新。更新失败保留原结果并可原位重试（D-148）。有结果时呈现 `01/` 零横线聚光灯结果表、纯单色石墨浅擦字面高亮；命中在正文里时，结果改显命中的那一句和所在小节，点进文章或随记停在命中处并标出（D-143）；右页边粘性分类/标签分面（手机收为单行横滑）与 Monograph 等宽翻页；刚打开、没找到与加载失败三态零底框落纸三幅定制暖墨极简线稿 | `api:search/routes.py`、`search/hits.py`、`posts/browsing.py`、`share_preview.py`；`web:api/search.js`、`data/useSearch.js`、`data/readerCache.js`、`pages/SearchPage.jsx`、`content/searchHitLanding.js`、`ui/SearchArt.jsx`、`ui/searchArt/`、`styles/search.css` | [D-094 验收截图](../qa-output/d094-search-monograph/) |
| 修订历史 | **已接入**。作者从已保存的文章或随记的存稿状态、文章设置抽屉或随记历史按钮打开 `StudioRevisionsDialog`，展示当前稿标题与版本、历史快照（含 Markdown/纯文本与随记配图），快照读取失败可原位重试，支持乐观锁恢复与警告提示。草稿大段删减前保留正文快照，每篇最多 10 份（D-054、D-065、D-157） | `api:posts/revisions.py`、`posts/routes.py`、`models/revision.py`；`web:api/studio.js`、`data/revisions.js`、`data/useStudioPost.js`、`ui/StudioRevisionsDialog.jsx`、`styles/studio-manage.css` | `fe:pages/PostRevisionsPage.jsx` 与 `lib/revisions.js` |
| 相关阅读 | 文章篇末推荐，届时再评估要不要 | `api:posts/related.py`（**休眠**） | — |
| 数据备份 | **本地已验证**。`flask backup-create`、`backup-verify`、`backup-restore` 打包、校验和恢复应用表及关联媒体（D-055） | `api:backup.py`、`commands.py` | — |
| 数据导出 | 作者数据导出待评估 | `api:data/routes.py`（**休眠**） | `fe:pages/DataExportPage.jsx` |

### 写作后台与续火花共用的选择器（D-191、D-192）

- `web:ui/Picker.jsx` 提供选择面板与单选列表。文章校样的流程图连线、方向、间距和续火花每周采集日都在这里选。
- `web:ui/TimePicker.jsx` 与 `web:data/pickerDate.js` 处理随记记录时间和续火花每日发送时间。随记按北京时间提交，选「改用发布时间」时提交空值。续火花保存计划时提交 `HH:MM`。
- `web:motion/timeWheel.js` 处理小时和分钟各自的拖动、惯性、停靠和鼠标滚轮。点相邻数字微调，点中间的数字直接输入。

---

## 3. 删除清单（D-031、D-033、D-037，在 B0 完成）

此节记录 B0 的历史删减。D-040 恢复了邮箱注册和密码找回，D-139 将账号入口移到续火花并开放博客阅读。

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

## 7. 续火花（D-068）

后端已接入。浏览器继续使用映墨 Access Token，Flask 从会话取得资源所属账号。访客返回 401，其他账号的会话、好友、任务或回执 ID 返回 404。旧版六张业务表及续火花私有通知表通过迁移 `e9cec1acff0a` 创建。主要代码在 `api/app/spark/`，旧版来源在 `reference/legacy/backend/app/spark/`。

D-085 生产切换保留旧账号、会话、加密登录态、好友、排期和投递历史。迁移 `0e7d9c4f3a21` 支持无任务编号的旧版回执，`d7415b83a920` 允许导入的未验证账号继续用原密码登录。[生产部署记录](DEPLOY.md)

| 方法与路径（前缀 `/api/v1/spark`） | 用途 |
|---|---|
| `GET /api/v1/spark` | 工作台状态，含 `bound`、`session_status`、`plan_state`、`plan_resume_after_check`、`login_session`、`config`、`contacts`、`validation_ready`、`jobs`、`queue` 与 `worker`。任务最多显示最近 30 条 |
| `GET /summary` | 今日摘要。未绑定返回 `{"bound":false}`，已绑定返回 `local_day`、`selected`、`delivered_today` 与 `longest_streak` |
| `PUT /config`、`PUT /contacts` | 保存发送计划和好友选择，返回工作台状态。计划接收配置的部分字段，好友提交 `entries`，每项含布尔 `selected` 及 `id` 或 `display_name` |
| `POST /credentials`、`DELETE /credentials`、`GET /login-helper` | 上传 `multipart/form-data` 的 `file` 字段、解绑、下载本机备用登录脚本。手动上传之后可排队同步好友 |
| `POST /login-sessions` | 提交 `{}` 或 `{"force_new":true}`，返回 202 和当前连接会话 |
| `GET /login-sessions/<id>/qr`、`GET /login-sessions/<id>/verification` | 需要 Bearer Token 的 PNG。前端通过鉴权请求读取 Blob。验证画面的 `X-Spark-Revision`、`X-Spark-Input-Sequence` 与 `X-Spark-Input-Pending` 标识当前画面和输入 |
| `POST /login-sessions/<id>/interaction`、`/confirm`、`/cancel` | 提交 `revision`、`sequence` 与 `action`，或确认绑定、取消连接。确认成功后返回工作台状态并排队同步好友 |
| `POST /jobs`、`POST /jobs/<id>/cancel` | `kind` 为 `sync`、`harvest`、`dry_run` 或 `send`，`request_id` 为客户端生成的 UUID。提交和重试返回 202 及同一任务，取消返回任务现状 |
| `GET /notifications`、`GET /notifications/unread-count` | 本人发送回执，使用 `page` 和 `page_size` 分页，每页最多 50 条。未读响应带 `unread_count` |
| `POST /notifications/<id>/read`、`POST /notifications/read-all` | 返回更新后的回执或 `updated_count` |

任务、绑定或验证状态冲突返回 409，例如 `SPARK_BUSY`、`SPARK_CHECK_REQUIRED` 或 `SPARK_PREVIEW_STALE`。模拟检查只验证指定好友会话。收到平台限制或登录失效时暂停计划，发送结果待核对时保留当日投递占位。通知按任务去重，与终态一并提交。

Flask 为 `/tools/spark` 及其账号页返回对应 HTML，注册、验证、找回密码和登录都接回续火花（D-139）。前端已按 `api/ → data/ → ui/ → pages/` 分层落地（`web:api/spark.js`、`data/spark.js`、`data/useSpark.js`、`data/useSparkLoginMedia.js`、`data/useSparkNotifications.js`、`ui/sparkArt/*`、`ui/SparkArt.jsx`、`ui/SparkIcons.jsx`、`ui/SparkChrome.jsx`、`ui/SparkCast.jsx`、`ui/SparkMascot.jsx`、`ui/SparkGiant.jsx`、`data/sparkCast.js`、`ui/useSparkLandings.js`、`ui/useSparkCheers.js`、`motion/sparkCastCore.js`、`motion/sparkMascot.js`、`motion/sparkGiant.js`、`assets/spark/*`、`ui/SparkTaskProgress.jsx`、`ui/SparkWorkbench.jsx`、`ui/SparkBindDialog.jsx`、`ui/SparkDrawers.jsx`、`pages/SparkPage.jsx`、`styles/spark.css`），并使用 `SparkAccess` 登录守卫与 `spark-account.js` 回跳校验。首屏扉页与小怪物见 D-134，奶蛙和灭建国轮班见 D-140。首次连接先由当班角色打招呼，扫码、核对账号和进入工作台沿用同一位，临时顶班不改本机偏好（D-173）。好友按会话 ID 和对方 sec_uid（哈希）认人，抖音号采集按同一 sec_uid 对上好友，发送前先按身份跟上改名，任务进度按阶段与逐位结果写入 `jobs[].result.progress`（D-137，`api:spark/names.py`、`spark/executor.py`）。本地模拟驱动联调已通过，真实抖音扫码和投递待受授权的测试账号实测验收。

---

## 附录：旧接口索引（前缀 `/api/v1`，续火花见第 7 节；其余转向后以第 3 节为准）

**auth**：`POST /register` · `POST /email-verification/request|resend|confirm` · `POST /password-reset/request|confirm` · `POST /login` · `POST /refresh` · `POST /logout` · `GET /me` · `GET /sessions` · `DELETE /sessions/<id>` · `POST /logout-all`

**home**：`GET /home` · `GET /home/feed` · `GET /home/on-this-day` · `GET /home/year-in-review`

**posts**：`POST /preview` · `GET /` · `GET /link-options` · `GET /filter-options` · `GET /<id>` · `GET /<id>/memory-thread` · `POST /<id>/memory-contributions` · `POST /<id>/memory-link/detach` · `GET /link-preview` · `POST /<id>/continuations` · `POST /<id>/continuation-chain/visibility` · `GET /<id>/continuation-candidates` · `POST /<id>/continuation-links` · `DELETE /<id>/continuation-link` · `GET /slug/<slug>` · `POST /<id>/read` · `GET /<id>/reading-stats` · `POST /` · `PATCH /<id>` · `PATCH /<id>/autosave` · `POST /<id>/publish` · `POST /<id>/archive` · `POST /<id>/move-collection` · `POST /<id>/remove-from-collection` · `DELETE /<id>` · `GET /me` · `GET /me/<id>` · `GET /me/<id>/revisions` · `GET /me/<id>/revisions/<rid>` · `POST /me/<id>/revisions/<rid>/restore`

**collections**：`GET /` · `GET /<slug>` · `GET /<slug>/timeline` · `GET /<slug>/media` · `POST /` · `PATCH /<id>` · `GET|PUT /<id>/members` · `POST /<id>/members/<user_id>` · `GET|PUT /<id>/notification-preference` · `POST /<id>/transfer-creator` · `GET /member-options` · `POST /<id>/remove-post` · `POST /<id>/reorder` · `GET|POST /<id>/folders` · `POST /<id>/folders/reorder` · `PATCH|DELETE /<id>/folders/<fid>` · `PUT /<id>/posts/<pid>/folder` · `PUT /<id>/posts/folder` · `PUT /<id>/highlights` · `DELETE /<id>`

**users**：`GET /<username>` · `PATCH /me` · `GET /me/settings` · `GET /me/overview` · `GET /me/collections` · `GET /me/comments`

**comments**：`GET /` · `GET /mentionable` · `GET /<id>/context` · `POST /` · `DELETE /<id>`

**interactions**：`POST /posts/<id>/like` · `POST /posts/<id>/favorite` · `GET /posts/<id>` · `GET /posts/<id>/reactions` · `PUT /posts/<id>/reaction` · `GET /comments/<id>/reactions` · `PUT /comments/<id>/reaction` · `GET /favorites`

**notifications**：`GET /` · `GET /unread-count` · `POST /<id>/read` · `POST /read-all`

**uploads**：`POST /images` · `POST /live-photos` · `POST|DELETE /<media_id>/bind` · `GET /live-photos/<pair_id>` · `GET /images/<public_id>` · `GET /images/<public_id>/medium` · `GET /images/<public_id>/thumbnail` · `GET /gallery/<public_id>` · `GET /manage/images/<public_id>` · `GET /manage/images/<public_id>/thumbnail` · `GET /manage/images/<public_id>/original` · `GET /manage/media` · `GET /manage/gallery` · `PATCH /manage/media/<id>` · `POST /manage/media/batch` · `GET /manage/media/duplicates`

**categories**：`GET /` · `GET /options` · `POST /` · `PATCH /<id>` · `GET /<slug>`

**tags**：`GET /options/search` · `GET /` · `GET /<slug>` · `PATCH /<id>` · `POST /<source_id>/merge`

**search**：`GET /` · `GET /suggestions` ‖ **archive**：`GET /` · `GET /<year>` · `GET /<year>/<month>` ‖ **explore**：`GET /` ‖ **data**：`GET /export`

**admin**：`GET /dashboard` · `GET /users` · `GET /posts` · `PUT /posts/<id>/home-pin` · `GET /posts/<id>` · `POST /posts/<id>/hide|restore` · `DELETE /posts/<id>` · `GET /collections` · `POST /collections/<id>/hide|restore` · `DELETE /collections/<id>` · `GET /comments` · `POST /comments/<id>/hide|restore` · `GET /categories` · `GET /tags` · `GET /media` · `GET /media/<id>/content` · `POST /media/<id>/hide|restore` · `DELETE /media/<id>` · `GET /featured` · `GET /featured/candidates` · `POST /featured` · `PATCH|DELETE /featured/<id>` · `POST /featured/<id>/move` · `GET|PUT /settings` · `POST /notifications` · `GET /logs`

**其他**：`GET /api/v1/health`
