# 功能地图：新功能 ↔ 旧代码

旧项目快照在 `reference/legacy/`（Ying-Mo V3.2，提交 `a0e1c88`，2026-11-19）。本文件告诉你：每个功能在旧项目的哪些文件里、用哪些接口、新版怎么处理。

**路径简写**

- `fe:` = `reference/legacy/frontend/src/`
- `be:` = `reference/legacy/backend/app/`
- 接口统一前缀 `/api/v1`

**优先级**：P0 = 能用起来的门槛（S0–S3）· P1 = 上线后回归（S4）· P2 = 以后再说（S5）· 删除

**后端处理**：保留 = 照抄，前端接 · 休眠 = 照抄、暂不删除，前端不接 · 删除 = S0 删掉

**前端处理**：移植 = 照抄逻辑、重写界面 · 重做 = 只参考行为，从零实现 · 丢弃 = 不迁移

“三问”（唯一任务 / 首屏三样 / 其余去处）在开工时写进 `docs/ROADMAP.md` 对应项下。

---

## 1. 功能表

### 公开与账号

| 功能 | 级 | 旧前端 | 旧后端与接口 | 新版处理 |
|---|---|---|---|---|
| 游客首页 | P0 | `fe:pages/LandingPage.jsx`、`components/LandingBrandFilm.jsx` | 不请求数据；只读取认证状态 | **已重做**：`web/src/pages/WelcomePage.jsx`，照搬 starter 样板只换中文（D-027）；巨字收尾的胶囊是登录入口，注册入口等认证页。已登录访客直接进 `/home`，不播放翻页。旧品牌影片不用（D-024）。不得出现任何成员内容 |
| 关于 | P0 | `fe:pages/AboutPage.jsx`、`components/PublicHeader.jsx` | 无 | `/about` **已重做**，沿用静态文案并使用 Paper Story 排版。游客从首页页脚进入，页面提供邀请码注册和登录入口，成员可回到近况。 |
| 认证与会话 | P0 | `fe:pages/LoginPage.jsx`、`RegisterPage.jsx`、`ForgotPasswordPage.jsx`、`ResetPasswordPage.jsx`、`VerifyEmailPage.jsx`；`components/AccountSecurityLayout.jsx`、`RouteGuards.jsx`；`contexts/AuthContext.jsx`；`lib/api.js`、`authInvalidation.js`、`mobileSession.js`、`accountSecurity.js` | `be:auth/routes.py`、`auth/service.py`、`common/auth.py`、`models/account.py`、`session.py`、`user.py`；`POST /auth/register`、`/login`、`/refresh`、`/logout`、`GET /auth/me`、`/auth/email-verification/*`、`/auth/password-reset/*` | 逻辑**移植**（令牌只在内存、CSRF、URL 片段令牌）；界面重做。丢弃 `LoginCompanion`、`lib/pageTear.js`、`lib/loginPageTurn.js`。没有单独的修改密码接口。**已接通** `/login`、`/register`、`/forgot-password`、`/reset-password`、`/verify-email`。注册后保持登录并进入验证页，验证页支持登录后重发。重置与验证使用邮件的 `#token=` 链接。 |
| 深色模式 | P0 | `fe:contexts/ThemeContext.jsx`、`components/ThemeControl.jsx` | 无 | 跟随系统 / 浅色 / 深色的逻辑**移植**；丢弃 `lib/themeInk.js`、`themeInkGeometry.js`，换成约 0.3s 淡入（D-022） |

### 首页与阅读

| 功能 | 级 | 旧前端 | 旧后端与接口 | 新版处理 |
|---|---|---|---|---|
| 首页时间流 | P0 | `fe:pages/HomePage.jsx`；`components/HomeFeed.jsx`、`FeedPost.jsx`、`FeedPostFrame.jsx`、`FeedMemoryInterlude.jsx`、`HomeOpeningFeature.jsx`、`HomeClosing.jsx`、`WelcomeLetter.jsx`；`hooks/useNewMemberWelcome.js`；`lib/homeFeed.js`、`homeComposition.js` | `be:home/routes.py`、`home/feed.py`；`GET /home`、`GET /home/feed`、`GET /collections` | 缓存、重新校验、阅读锚点逻辑**移植**；界面重做。**已接通** `GET /home/feed` 的筛选、游标翻页、去重、置顶变化重读与往年今日插页，和 `GET /collections` 提供的共同记录插页。两张插页在「全部」展示，图片通过 `media/` 读取。缓存与阅读锚点等详情页再移植。丢弃 `HomeSparkEntry`、`HomeMarginObjects`、`HomeFriendshipArt`、`lib/paperMotion.js`。左右滑收藏回应 `FeedSwipeActions.jsx` 放 P1 |
| 快速随记 | P0（S2） | `fe:components/QuickNoteComposer.jsx`；`lib/quickNote.js`、`offlineDraft.js`、`imageUpload.js`；`hooks/usePaperDisclosure.js` | `POST /posts`、`POST /posts/<id>/publish`、`POST /uploads/images` | 逻辑**移植**；界面重做为胶囊表单（按钮 → 输入 → 完成）。丢弃 `usePaperDisclosure` 的纸面动画 |
| 内容渲染 | P0 | `fe:components/ProtectedMarkdown.jsx`、`ProtectedImage.jsx`、`LivePhotoFrame.jsx`、`ProtectedMath.jsx`、`ProtectedCodeBlock.jsx`、`MediaOpenButton.jsx`、`PostMediaGallery.jsx`；`lib/markdownRender.js`、`contentLinks.js`、`postMedia.js`、`mathRender.js`、`codeHighlight.js`、`headingAnchors.js`、`internalMedia.js`、`protectedMedia.js`、`codeFont.js`；`hooks/useProtectedMedia.js` | `be:common/markdown.py`（`render_safe_markdown`，bleach 白名单）；媒体经 `/uploads/images/*`、`/uploads/live-photos/*` | **移植**。后端输出安全 HTML，前端把媒体、公式、代码占位替换为组件；KaTeX 与 highlight.js 按需加载。P2：`RichMarkdownBlock.jsx`、`lib/richMarkdown.js`（Tiptap）、`lib/textDiagram*.js`、`lib/flowDiagram*.js`（字符图与流程图） |
| 文章阅读 | P0 | `fe:pages/PostDetailPage.jsx`（type=article）；`components/ArticleReadingLayout.jsx`、`HeadingNavigation.jsx`、`CollectionPathTags.jsx`；`hooks/useReadingPanels.js`、`useNarrowScreen.js`；`lib/articleReading.js` | `GET /posts/slug/<slug>`、`GET /posts/<id>` | 阅读设置（字号、宋体 / 黑体、代码字体）、目录逻辑**移植**；界面重做。丢弃 `ArticleInkEnding`、`ArchiveCatDrawing`、`lib/articleBrowseTransition.js`、`hooks/useArticlePageTurn.js`。相关阅读（`be:posts/related.py`）放 P1 |
| 随记阅读 | P0 | `fe:pages/PostDetailPage.jsx`（type=note）；`components/NoteDetail.jsx`、`NoteExperience.jsx` | `GET /posts/<id>`；`be:posts/note_experience.py` | 界面重做；丢弃 `NoteSketch` |
| 照片灯箱 | P0 | `fe:contexts/MediaLightboxContext.jsx`、`components/MediaLightbox.jsx`；`lib/mediaGallery.js`、`lightboxGesture.js`、`photoContinuity.js` | `GET /uploads/gallery/<public_id>`、`/uploads/images/<public_id>`、`/uploads/live-photos/<pair_id>` | 手势与焦点逻辑**移植**；`photoContinuity.js` 依赖 `paperMotion`，拿起放回动画重写 |

### 写作与我的内容

| 功能 | 级 | 旧前端 | 旧后端与接口 | 新版处理 |
|---|---|---|---|---|
| 写作 | P0（S2） | `fe:pages/WritePage.jsx`（1703 行）；`components/PublishDialog.jsx`、`PostMediaManager.jsx`、`MediaPresentationEditor.jsx`、`TagPicker.jsx`、`UploadProgress.jsx`、`MarkdownEditorDialog.jsx`、`ConfirmDialog.jsx`；`lib/draftAutosave.js`、`offlineDraft.js`、`imageUpload.js`、`articleSlug.js`（依赖 `pinyin-pro`）、`markdownToolbar.js`、`tagSelection.js` | `POST /posts`、`PATCH /posts/<id>`、`PATCH /posts/<id>/autosave`、`POST /posts/<id>/publish`、`POST /posts/preview`、`DELETE /posts/<id>`、`GET /posts/me/<id>`；`POST /uploads/images`、`/uploads/live-photos`、`POST|DELETE /uploads/<id>/bind`；`GET /categories/options`、`GET /tags/options/search` | 自动保存、离线草稿、上传、Slug 逻辑**移植**；页面**重做**为源码编辑 + 预览（D-012）。P2：`VisualMarkdownEditor.jsx`、`lib/visualMarkdown.js`、`internalMediaNode.js`、`editorMediaContext.js`、`lib/notebookImport.js`。丢弃 `WritingSketches`、`ArticleSketches`、`lib/paperCrumple.js`、`paperBallArt.js` |
| 我的概览 | P0（S2） | `fe:pages/MePage.jsx`；`components/PersonalNav.jsx`、`DefaultAvatar.jsx` | `GET /users/me/overview` | 重做；丢弃 `InkSketch` |
| 我的内容 | P0（S2） | `fe:pages/MyPostsPage.jsx` | `GET /posts/me`、`POST /posts/<id>/archive`、`DELETE /posts/<id>` | 重做；删除改为整行收起，丢弃揉纸 |

### 合集

| 功能 | 级 | 旧前端 | 旧后端与接口 | 新版处理 |
|---|---|---|---|---|
| 合集列表与详情 | P0（S3） | `fe:pages/CollectionsPage.jsx`、`CollectionDetailPage.jsx`；`components/CollectionCard.jsx`、`CollectionIntro.jsx`、`CollectionSharePill.jsx`、`MobileSheet.jsx`；`hooks/useBrowseReturn.js`；`lib/collectionMemories.js` | `be:collections/routes.py`、`collections/service.py`；`GET /collections`、`/collections/<slug>`、`/collections/<slug>/timeline`、`/collections/<slug>/media` | 列表、筛选、返回位置逻辑**移植**；界面重做。共同影像改为拼贴照片墙。丢弃 `CollectionStampAlbum`、`CollectionPaintedCover`、`lib/collectionOpening.js`、`hooks/useFlipList.js` 的书架动画 |
| 合集管理 | P0（S3） | `fe:pages/CreateCollectionPage.jsx`、`CollectionManagePage.jsx`；`components/CollectionCoverManager.jsx`、`JoinCollectionActions.jsx`；`lib/collectionMembership.js`、`collectionOwnership.js` | `POST /collections`、`PATCH /collections/<id>`、`GET|PUT /collections/<id>/members`、`POST /collections/<id>/members/<user_id>`、`GET /collections/member-options`、`POST /collections/<id>/remove-post`、`DELETE /collections/<id>` | 成员选择逻辑**移植**（搜索、逐个选、全选，创建者不可取消）；界面重做。P1：转让创建者、通知偏好、排序、精选（`/transfer-creator`、`/notification-preference`、`/reorder`、`/highlights`） |
| 合集目录 | P2 | `fe:components/CollectionFolderView.jsx`、`CollectionFolderDrawer.jsx`；`hooks/useCollectionFolderMoves.js`；`lib/collectionFolders.js` | `be:collections/folders.py`；`/collections/<id>/folders*`、`/collections/<id>/posts/*/folder` | 后端保留（数据结构在 collections 内）；前端 P2 重做，丢弃档案抽屉造型 |
| 共同回忆 | P1 | `fe:components/SharedMemorySection.jsx`、`MemoryContributionComposer.jsx`；`lib/memoryContributions.js` | `be:posts/memory_contributions.py`；`GET /posts/<id>/memory-thread`、`POST /posts/<id>/memory-contributions`、`POST /posts/<id>/memory-link/detach`；配置 `MEMORY_CONTRIBUTIONS_ENABLED` | 后端**休眠**到 P1（与修订、合集服务耦合，不能删） |

### 互动与通知

| 功能 | 级 | 旧前端 | 旧后端与接口 | 新版处理 |
|---|---|---|---|---|
| 收藏、回应 | P0（S3） | `fe:components/InteractionBar.jsx`、`FavoriteControl.jsx`、`ReactionPicker.jsx`、`UndoNotice.jsx`；`lib/reactions.js` | `be:interactions/routes.py`、`interactions/service.py`；`POST /interactions/posts/<id>/favorite`、`GET /interactions/posts/<id>`、`GET /interactions/posts/<id>/reactions`、`PUT /interactions/posts/<id>/reaction`、评论回应 `/interactions/comments/<id>/reaction*` | 乐观更新与撤销逻辑**移植**；收藏星反馈改用 spring。`POST /interactions/posts/<id>/like` 旧前端未使用，**休眠** |
| 评论 | P0（S3） | `fe:components/CommentsPanel.jsx`（590 行）、`PostLinkCard.jsx`；`lib/commentOptimistic.js`、`commentLinks.js` | `be:comments/routes.py`；`GET /comments`、`GET /comments/mentionable`、`GET /comments/<id>/context`、`POST /comments`、`DELETE /comments/<id>` | 逻辑**移植**（回复、提及、会话内草稿）；界面重做。评论里的帖子卡片放 P1 |
| 通知 | P0（S3） | `fe:pages/NotificationsPage.jsx`；`hooks/useUnreadNotifications.js`；`lib/notifications.js`、`notificationCount.js` | `be:notifications/routes.py`、`notifications/service.py`；`GET /notifications`、`/notifications/unread-count`、`POST /notifications/<id>/read`、`/notifications/read-all` | 逻辑**移植**；界面重做。S0 删除续火花时去掉 `spark_send_result` 的处理 |

### 设置

| 功能 | 级 | 旧前端 | 旧后端与接口 | 新版处理 |
|---|---|---|---|---|
| 资料与账号 | P0（S3） | `fe:pages/SettingsPage.jsx`；`components/AvatarManager.jsx` | `be:users/routes.py`；`PATCH /users/me`、`GET /users/me/settings`；邮箱验证见认证 | 重做。`PwaInstallPanel.jsx` 放 P2 |

### 浏览与发现（P1）

| 功能 | 旧前端 | 旧后端与接口 | 备注 |
|---|---|---|---|
| 文章与随记列表 | `fe:pages/PostsPage.jsx`；`components/PostFilters.jsx`、`PostCard.jsx`、`ArticlePostCard.jsx`、`NotePostCard.jsx`、`ArticlePublication.jsx`；`lib/postBrowsing.js` | `GET /posts`、`GET /posts/filter-options` | 丢弃 `ArticleSketches`、`NoteSketch` |
| 搜索 | `fe:pages/SearchPage.jsx` | `be:search/routes.py`；`GET /search`、`/search/suggestions` | 丢弃 `SearchSketch` |
| 归档 | `fe:pages/ArchivePage.jsx`；`components/ArchiveTimeRuler.jsx`；`lib/archive.js` | `be:archive/routes.py`；`GET /archive`、`/archive/<year>`、`/archive/<year>/<month>` | 时间标尺保留功能，重做外观；丢弃 `ArchiveSketch`、`ArchiveCatDrawing` |
| 分类与标签 | `fe:pages/TaxonomyIndexPage.jsx`、`TaxonomyPage.jsx`；`components/TagProse.jsx`、`TaxonomyNav.jsx`；`lib/taxonomy.js` | `be:categories/routes.py`、`tags/routes.py`；`GET /categories`、`/categories/<slug>`、`GET /tags`、`/tags/<slug>` | 标签段落悬停预览保留；丢弃 `TaxonomySketch` |
| 成员主页 | `fe:pages/UserProfilePage.jsx` | `GET /users/<username>` | — |
| 往年今日 | `fe:pages/OnThisDayPage.jsx`；`components/MemoryCard.jsx`；`lib/onThisDay.js` | `be:home/on_this_day.py`；`GET /home/on-this-day` | — |
| 年度回顾 | `fe:pages/YearReviewPage.jsx`（旧版只是统计页） | `be:home/year_review.py`；`GET /home/year-in-review?year=` → `summary`、`months[12]`、`locations`、`collections`、`highlights[≤12]` | **第二个叙事页**：旁白轨 + 翻相册；带图记录少于 2 条时翻相册降级为列表 |
| 漫游 | `fe:pages/ExplorePage.jsx`；`components/MemberCard.jsx`；`lib/explore.js` | `be:explore/service.py`；`GET /explore` | 丢弃 `ExploreSketch` |
| 收藏页 | `fe:pages/FavoritesPage.jsx` | `GET /interactions/favorites` | — |
| 我的评论 | `fe:pages/MyCommentsPage.jsx` | `GET /users/me/comments` | — |
| 我的合集 | `fe:pages/MyCollectionsPage.jsx` | `GET /users/me/collections` | — |
| 我的媒体 | `fe:pages/MyMediaPage.jsx` | `GET /uploads/manage/media`、`/uploads/manage/gallery`、`PATCH /uploads/manage/media/<id>`、`POST /uploads/manage/media/batch`、`GET /uploads/manage/media/duplicates` | — |
| 登录设备 | `fe:pages/SessionsPage.jsx` | `GET /auth/sessions`、`DELETE /auth/sessions/<id>`、`POST /auth/logout-all` | — |
| 数据导出 | `fe:pages/DataExportPage.jsx` | `be:data/routes.py`；`GET /data/export` | — |
| 修订历史 | `fe:pages/PostRevisionsPage.jsx`；`lib/revisions.js` | `be:posts/revisions.py`；`GET /posts/me/<id>/revisions*`、`POST …/restore` | 后端修订在保存时自动生成，**保留** |
| 接着写与站内链接 | `fe:components/ContinuationViews.jsx`、`ContinuationLinkDialog.jsx`、`ContentLinkDialog.jsx`、`InternalLinkPreview.jsx`、`HeadingLinkWarnings.jsx`；`lib/continuations.js`、`contentLinks.js` | `be:posts/continuations.py`、`posts/links.py`；`POST /posts/<id>/continuations`、`/continuation-chain/visibility`、`GET /continuation-candidates`、`POST|DELETE /continuation-link(s)`、`GET /posts/link-options`、`GET /posts/link-preview` | 后端**保留**（挂在序列化与发文流程上）；前端 P1 |
| 首页精选 | `fe:pages/AdminFeaturedPage.jsx` | `be:home/featured.py`；`/admin/featured*`、`PUT /admin/posts/<id>/home-pin` | 依赖后台，P1 只做首页展示 |

### P2 与删除

| 功能 | 级 | 旧前端 | 旧后端与接口 | 新版处理 |
|---|---|---|---|---|
| 管理后台 | P2 | `fe:pages/Admin*.jsx`（12 页）、`components/AdminPanel.jsx`；`lib/admin.js` | `be:admin/routes.py`、`admin/service.py`（32 个接口，见附录） | 后端保留；前端 P2 只做用户、精选、站点设置（D-014） |
| 阅读统计 | P2 | `fe:lib/readingStats.js` | `be:models/reading.py`（`PostReadEvent`）；`POST /posts/<id>/read`、`GET /posts/<id>/reading-stats` | 后端**休眠** |
| PWA | P2 | `fe:components/PwaInstallPanel.jsx`、`PwaUpdatePrompt.jsx`；`hooks/usePwaInstall.js`、`usePwaUpdate.js`；`lib/pwaInstall.js`；`vite.config.js` 的 PWA 配置 | — | 上线前再做 |
| 字符图、流程图、Notebook 导入 | P2 | `fe:lib/textDiagram.js`、`textDiagramNodeView.js`、`flowDiagramLayout.js`、`flowDiagramSyntax.js`、`notebookImport.js`、`notebookMath.js` | `be:common/markdown.py` 原样输出代码块 | 需要时重新评估（D-013） |
| 续火花 | **删除** | `fe:pages/SparkPage.jsx`、`components/Spark*.jsx`、`HomeSparkEntry.jsx`、`RollingNumber.jsx`；`lib/spark.js` | `be:spark/`（约 3000 行）、`models/spark.py`；`/spark/*`（15 个接口） | **已删除**（S0，2026-11-19）：`api/` 中已无 spark 引用；前端不做（D-011） |

---

## 2. 移植清单（照抄逻辑，按新目录调整）

| 新目录 | 来自旧前端 |
|---|---|
| `web/src/api/` | `lib/api.js`、`authInvalidation.js`、`mobileSession.js`，以及各页面里内联的接口调用（整理成按资源的函数） |
| `web/src/app/` | `contexts/AuthContext.jsx`、`ThemeContext.jsx`（去掉墨迹）、`components/RouteGuards.jsx`、`lib/navigation.js`（只保留已上线页面）、`hooks/usePageMeta.js`、`useMobileViewport.js` |
| `web/src/data/` | `hooks/useAsyncData.js`、`useBrowseReturn.js`、`useUnreadNotifications.js`、`useNewMemberWelcome.js`；`lib/homeFeed.js`、`homeComposition.js`、`pagination.js`、`postBrowsing.js` |
| `web/src/content/` | `components/ProtectedMarkdown.jsx`、`ProtectedMath.jsx`、`ProtectedCodeBlock.jsx`；`lib/markdownRender.js`、`contentLinks.js`、`postMedia.js`、`mathRender.js`、`codeHighlight.js`、`headingAnchors.js`、`internalMedia.js`、`codeFont.js` |
| `web/src/media/` | `lib/protectedMedia.js`、`mediaGallery.js`、`lightboxGesture.js`、`imageUpload.js`；`hooks/useProtectedMedia.js`、`useNearViewport.js`；`components/ProtectedImage.jsx`、`LivePhotoFrame.jsx`、`MediaLightbox.jsx`（逻辑部分）；`contexts/MediaLightboxContext.jsx` |
| 写作相关 | `lib/draftAutosave.js`、`offlineDraft.js`、`quickNote.js`、`articleSlug.js`、`markdownToolbar.js`、`tagSelection.js` |
| 其他 | `lib/format.js`、`accountSecurity.js`、`notifications.js`、`notificationCount.js`、`reactions.js`、`commentOptimistic.js`、`commentLinks.js`、`collectionMembership.js`、`collectionOwnership.js`、`collectionMemories.js`；`hooks/useModalDialog.js`（焦点循环与还焦点） |

照抄时注意：旧组件里请求与界面混写，抄逻辑时把请求移到 `web/src/api/`、状态移到 `web/src/data/`；不要连同旧的 className 与 JSX 结构一起搬。

## 3. 丢弃清单（不迁移）

- **样式**：`fe:styles/` 全部 61 个文件（约 2.5 万行），包括 14721 行的 `index.css`。
- **插画与装饰**：`fe:assets/ink/`、`assets/paper/`、`assets/home/`、`assets/collections/`、`assets/auth/`；`components/InkSketch.jsx`、`InkPageSketch.jsx`、`InkBrandMark.jsx`、`*Sketch*.jsx`、`HomeMarginObjects.jsx`、`HomeFriendshipArt.jsx`、`ArchiveCatDrawing.jsx`、`ArticleInkEnding.jsx`、`LoginCompanion.jsx`、`CollectionPaintedCover.jsx`、`CollectionStampAlbum.jsx`。
- **动效模块**：`fe:lib/inkPassage.js`、`inkScatter.js`、`inkScenes.js`、`inkSketchLibrary.js`、`inkSketchLoader.js`、`loginPageTurn.js`、`pageTear.js`、`pageTurnGeometry.js`、`paperMotion.js`、`paperCrumple.js`、`paperBallArt.js`、`themeInk.js`、`themeInkGeometry.js`、`articleBrowseTransition.js`、`collectionOpening.js`；`hooks/useArticlePageTurn.js`、`usePaperDisclosure.js`、`useFlipList.js`。
- **开发预览页**：`fe:pages/LoginTurnPreview.jsx`、`ThemeInkPreview.jsx`、`InkPassagePreview.jsx`、`PaperMotionPreview.jsx`。
- **旧设计资料**：`docs/frontend/DESIGN.md`、`skills/yingmo-handdrawn-ui/`、`designs/`——只作历史参考，规则不适用。
- **品牌影片**：`frontend/public/brand-film/`（D-024）。

## 4. 后端耦合（删减前必读）

审计结论（2026-11-19）：

- **`posts/browsing.py` 是全站帖子序列化中心**，被 19 个文件导入（home、search、archive、tags、categories、users、collections、explore、interactions 等）。不要改它的输出形状，除非同步检查所有调用方。
- **接着写（`posts/continuations.py`）** 被 `posts/links.py`、`posts/browsing.py`、`posts/revisions.py`、`posts/routes.py`、`collections/routes.py` 导入——挂在序列化与发文流程上，**不能单独删**。
- **站内链接（`posts/links.py`）** 被 `comments/routes.py`、`posts/revisions.py`、`posts/routes.py` 导入——保存文章与评论时建立“提到这篇”的索引。
- **修订（`posts/revisions.py`）** 被 `posts/routes.py`、`posts/continuations.py` 导入——编辑时自动生成。
- **共同回忆（`posts/memory_contributions.py`）** 被 `posts/revisions.py`、`posts/routes.py`、`admin/routes.py`、`collections/service.py`、`collections/routes.py` 导入。
- **阅读统计（`models/reading.py` 的 `PostReadEvent`）** 只被 `posts/routes.py` 使用——前端不调用就不会产生数据。
- **续火花**在自身目录外只有 6 处引用（蓝图、配置、命令、模型索引、通知类型、依赖），可以干净删除。
- **点赞**（`POST /interactions/posts/<id>/like`）旧前端未使用。
- 本地存储：`be:storage.py` 的 `LocalPrivateStorage`（`MEDIA_STORAGE_BACKEND=local`，默认）；邮件：`MAIL_BACKEND=console` 时打印到控制台。
- Markdown 渲染：`be:common/markdown.py` 的 `render_safe_markdown` 用 bleach 白名单输出安全 HTML，包含数学与媒体占位。

结论：后端能安全删除的主要是续火花；其余模块先保留，前端用到哪个接哪个。

---

## 附录：旧接口索引（前缀 `/api/v1`，不含续火花）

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
