# 路线图

**当前切片：S0 地基**

按纵向切片推进：每个切片里后端先做减法、前端再接上，做完就能完整用起来。一次会话只做一个切片里的若干项；完成一项就勾掉，切片全部完成后把“当前切片”改到下一个。

功能与旧代码的对应关系见 `docs/FEATURE-MAP.md`，每项后面括号里的 `FM:` 指向该文件里的功能名。

每个页面开工前，在该项下面补三行（写进本文件）：

```text
唯一任务：……
首屏三样：……
其余功能去处：……
```

---

## S0 地基

### 后端 `api/`

- [x] 从 `reference/legacy/backend/` 复制到 `api/`。不复制：`migrations/versions/`（保留 `migrations/` 里的 `env.py`、`alembic.ini`、`script.py.mako`、`README`）、`scripts/run_local_spark.py`、任何 `.venv`、`instance/`、`.env`。
- [x] 删除续火花（D-011）：
  - `app/spark/` 整个目录；
  - `app/models/spark.py`，以及 `app/models/__init__.py` 第 40 行的导入；
  - `app/blueprints.py` 里 `spark_bp` 的导入与注册；
  - `app/commands.py` 里的 `spark-repair-harvest-pauses` 命令；
  - `app/notifications/routes.py` 里 `spark_send_result` 的处理；
  - `app/config.py` 里的 `SPARK_*` 配置；
  - `requirements.txt` 里的 `playwright`；
  - `.env.example` 里的 `SPARK_*`。
  删除后用 `git grep -i spark -- api` 确认没有残留（不要用 `grep -r`，它会搜进 `api/.venv` 的第三方包而误报）。
- [x] 重新生成迁移：`flask --app run.py db migrate -m "initial schema"`，然后 `db upgrade`；确认 `db heads` 只有一个头。
- [x] `.env.example` 写本地默认值：SQLite、`MEDIA_STORAGE_BACKEND=local`、`MAIL_BACKEND=console`、一个本地邀请码、`CORS_ORIGINS=http://127.0.0.1:5173`。密钥用占位说明，不写真值。
- [x] 重写演示数据脚本 `api/scripts/seed_demo.py`（旧脚本只生成合集时间轴数据，不够用）。要求**故意包含难看的真实情况**：
  - 5 位成员（含 1 位没有头像和简介的新成员），全部用同一个演示密码；
  - 40 篇以上文章与随记，跨两到三年：超长标题、无图、竖图、横图、一次 9 张、只有一句话的随记、含代码块与公式的文章、带地点和心情的随记；
  - 3 个合集，成员组合各不相同，其中一个有封面、一个没有；
  - 评论（含回复）、收藏、回应、通知；
  - 可见范围覆盖：仅自己、所有成员、合集内；
  - 图片放在 `api/scripts/demo_media/`，通过存储层写入，不直接拼文件路径。
- [x] 最小接口测试 `api/tests/`（D-015）：注册→登录→刷新→退出；三种可见范围的读取裁决；合集成员与非成员的读写；受保护媒体对无权用户返回 404/403。
  - 现状：`config.py` 只有 development 与 production，没有测试配置类；`app/mail.py` 只有 console 与 smtp，没有内存邮件后端（旧注释里的 “Tests use memory” 不存在）。
  - 做法：用 `create_app("development", config_overrides={...})` 指定内存库（`sqlite://`）、关闭限流等；要截获邮件里的令牌，在 fixture 里把 `app.extensions["yingmo_mailer"]` 换成记录邮件的假对象。找回密码只发给已验证邮箱的账号。
- [x] `python -m compileall -q app migrations scripts run.py`、`pip check`、`pytest` 全部通过。

### 前端 `web/`

- [x] 用 Vite 搭 React 19 + React Router 项目；ESLint；`/api` 代理到 `http://127.0.0.1:8000`；`npm run check` = lint + build + 包体预算校验（参考 `reference/legacy/frontend/scripts/verify-build.mjs` 的预算部分）。
- [ ] 按 AGENTS.md 的分层建目录：`app/ api/ data/ content/ media/ ui/ motion/ pages/ styles/`。
- [x] 移植接口客户端与认证（FM: 认证与会话）：`lib/api.js`、`lib/authInvalidation.js`、`lib/mobileSession.js`、`contexts/AuthContext.jsx` 的逻辑、`components/RouteGuards.jsx` 的逻辑。
- [x] 样式地基：从 `paper-story-ui` 的 `assets/theme.css` 改写出 `styles/tokens.css`（浅色 + 深色，D-022）、`styles/base.css`；字体用 `@fontsource` 自托管并非阻塞加载（D-021）。
  - 已做：`tokens.css` 里有一套随主题变化的 `--ps-*` token；Paper Story 的通用组件（页头、药丸、排版、切换钮、文章卡、显现）在全站共用的 `paper.css`；叙事页专用的剧场与夜章在 `story.css`，固定浅色（D-028）。
- [x] 外壳：桌面顶栏（字标 + 导航 + 写作 + 通知 + 我的；下滚收起、上滚带纱幕回来）、手机底栏（首页 / 发现 / 写作 / 我的，含安全区）、主题切换（约 0.3s 淡入）。导航只放已经做好的页面。
  - 已做（D-028）：样板的边角页头（三行字标 + 导航 + 主题 + 退出，下滚收起、上滚带纱幕），中间常驻「写一笔」胶囊（手机在底部）。导航项写在 `app/Shell.jsx` 的 `MEMBER_NAV`，页面做好一个加一项；写作、通知、我的等页面做好再加。手机底栏等导航有两项以上再做。
  - 登录页沿用现有的表单与排版，只换了页头；按样板重做留到 S1 认证页。
- [ ] `ui/` 基础组件：Button、Pill、Chip、Capsule、TextField、Select、Tabs、Row（目录行）、PhotoFrame（按比例分档：横 / 竖 / 方 / 多图）、Sheet（手机底部面板）、Dialog、Toast、Sticker、加载 / 空 / 错误状态。
- [ ] 组件页 `/dev/kit`（只在开发环境）：所有组件的浅色与深色，并放“难看内容”样例：超长标题、无图、竖图、9 张图、一句话随记、空状态、报错。
  - 唯一任务是检查组件在两套主题下的排版和交互。首屏放页面标题、主题和控件，从下方查看照片与各状态，弹层从对应控件打开。
- [x] 移植 story-motion 引擎为 `motion/`（React 钩子 + 剧场组件），只在用到的页面按需加载。
  - 已做：`motion/story-motion.js` 的 `mountStory(root)` 可装可卸，`motion/useStory.js` 是钩子；剧场照样板用 `data-ps-*` 声明，没有另做剧场组件。随游客首页一起按需加载。
- [x] 质检脚本：在 `web/scripts/qa/` 放一份 `paper-story-ui` 的 `shoot.mjs`，扩展“先用演示账号在 `/login` 登录再截图”的步骤；输出到 `qa-output/`。

**S0 完成标准**：后端测试通过、演示数据可一键生成；前端能用演示账号登录并看到空的外壳；`/dev/kit` 浅色与深色截图通过；`npm run check` 通过。

---

## S1 能读

- [x] 游客首页 `/`（FM: 游客首页）——完整 Paper Story 叙事，不含任何成员内容（D-027：提前到 S0 做，照搬 starter 样板只换中文；图片仍是参考图，等品牌照片）：
  - 首屏锁排：「把今天」+ 笔记本贴纸 /「放进时间里」（不用墨团，D-023 变更）；副标题；「进入映墨 →」与「有邀请码？加入我们」；
  - 剧场一「信念」：逐字点亮 + 品牌照片拼贴（约 270vh）；
  - 剧场二「那天 / 后来」：同一张照片的灯箱交换（约 300vh）；
  - 衬线换气段；
  - 夜章：两条宣言、画布分镜短片、三栏「写下来 / 一起留存 / 日后重读」、巨字收尾「进入 / 映墨」；
  - 「怎么加入」三步与页脚。
  - 两个剧场都要跑胶片条。
- [ ] `/about`（FM: 关于）。
- [ ] 认证页：登录、邀请码注册、忘记密码、重置密码、邮箱验证（FM: 认证与会话）。
- [ ] 首页 `/home` 的阅读部分（FM: 首页时间流）：
  - 进度（框架已搭，D-028）：锁排「朋友的 / 近况」+ 贴纸、随记胶囊（只有入口）、全部 / 随记 / 文章筛选、主推卡片、按天分组的时间流、往前翻页、受保护图片与头像、加载 / 空 / 出错状态。还差：往年今日与合集插页、读完回来的阅读位置、卡片链接（等文章与随记详情页）。
  - 唯一任务：读到朋友的近况，并随手写下一笔；
  - 首屏三样：标题锁排「朋友的 / 近况」+ 主推一条、快速随记胶囊（S1 先放入口，S2 接通）、时间流；
  - 其余功能去处：往年今日与共同合集作为时间流插页；置顶放到 P1；新成员「第一封信」保留为首屏的替代主推。
- [ ] 内容渲染管线移植（FM: 内容渲染）：后端安全 HTML → React；图片、Live Photo、公式（按需加载 KaTeX）、代码块（按需加载高亮、复制按钮）、站内链接。
- [ ] 文章详情与随记详情（FM: 文章阅读、随记阅读）：卷首、开篇影像、正文（默认宋体）、目录、阅读设置（字号、宋体 / 黑体、代码字体）、篇末。互动栏在 S3 接通。
- [ ] 照片灯箱（FM: 照片灯箱）：拿起放回、拖动翻页、下拉关闭、双指缩放、键盘可用。
- [ ] 404 页。

---

## S2 能写

- [ ] 写作页 `/write`、`/write/:id`（FM: 写作，D-012）：Markdown 源码编辑、常用格式工具栏、粘贴与拖拽上传图片、实时预览、自动保存与离线草稿、发布弹层（类型、可见范围、合集、分类、标签、文章网址）、放弃这篇。
- [ ] 首页快速随记胶囊接通（FM: 快速随记）：按钮 → 输入 → 完成三态，发布成功后插入时间流。
- [ ] 我的内容 `/me/posts`（含草稿筛选）与“我的”概览 `/me`（FM: 我的内容、我的概览）。

---

## S3 能一起用

- [ ] 合集列表 `/collections` 与合集详情 `/collections/:slug`（内容、时间轴、共同影像三个视图）（FM: 合集）。
- [ ] 新建合集、管理合集（名称、简介、封面、成员选择：搜索 + 逐个选 + 全选；创建者不可取消）（FM: 合集管理）。
- [ ] 评论与回复、收藏、回应（FM: 互动）。
- [ ] 通知列表与未读数（FM: 通知）。
- [ ] 资料与账号设置：昵称、简介、头像、邮箱验证状态与重发（FM: 设置）。后端没有单独的“修改密码”接口，改密码走找回密码流程；不在 P0 新增接口。
- [ ] **P0 验收**：全站截图矩阵（1440 / 390 × 浅色 / 深色）、两个剧场的胶片条、键盘与减少动态检查、`npm run check` 与 `pytest` 通过。

---

## S4 P1 回归（每项回来前先做减法审计，补上“三问”）

- [ ] 文章列表、随记列表（FM: 文章与随记列表）
- [ ] 搜索（FM: 搜索）
- [ ] 归档与时间标尺（FM: 归档）
- [ ] 分类、标签（FM: 分类与标签）
- [ ] 成员主页（FM: 成员主页）
- [ ] 往年今日（FM: 往年今日）
- [ ] 年度回顾——第二个叙事页，两个剧场：旁白轨（四季）+ 翻相册（年度带图记录）（FM: 年度回顾）
- [ ] 漫游（FM: 漫游）
- [ ] 收藏页、我的评论、我的合集、我的媒体（FM: 我的）
- [ ] 登录设备、数据导出、修订历史（FM: 账号与数据）
- [ ] 接着写、提到这篇、站内链接预览（FM: 接着写与站内链接）
- [ ] 共同回忆（FM: 共同回忆）
- [ ] 首页置顶（依赖后台精选，FM: 首页精选）
- [ ] 手机时间流左右滑收藏与回应（FM: 首页时间流）

---

## S5 P2

- [ ] 后台界面：用户管理、首页精选、站点设置（D-014，FM: 管理后台）
- [ ] 可视编辑器（D-012，FM: 写作）
- [ ] 合集目录树与拖拽整理（FM: 合集目录）
- [ ] 字符图与流程图渲染、Notebook 导入（D-013，FM: 内容渲染）
- [ ] 阅读统计（FM: 阅读统计）
- [ ] PWA、上线配置与部署（届时另写决定）
