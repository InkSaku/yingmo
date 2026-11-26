# 映墨 · yingmo

一个人的博客：写文章，拍照片。首页向访客展示，读者登录后阅读，只有作者能写（D-040）。

映墨原本是邀请制的朋友记录空间（旧项目 Ying-Mo V3.2），2026-11-19 转向个人博客（D-030）。这是**重建版**：后端从旧项目照抄后做减法，前端从零按 Paper Story 设计语言重做。当前处于**本地开发阶段**，没有线上数据，也没有读者，不需要考虑数据迁移或上线切换。

**为什么转向**：功能多了，入口和页面跟着变多，精力都花在“能用”的平常页面上，没有余力打磨细节。demo 之所以清爽、传神，是因为功能少、视觉突出。所以映墨只保留很少的页面，每一页都按 demo 的标准打磨。

## 开始任何工作前

按顺序读：

1. `docs/ROADMAP.md`：现在做到哪一个切片、下一项是什么。**只做当前切片里的事。**
2. `docs/DECISIONS.md`：已经定下的决定。与它冲突的做法，先停下来问维护者。
3. `docs/FEATURE-MAP.md`：每个功能留还是删、对应旧代码的哪些文件与接口。

## 目录

```text
api/                 后端：Flask + SQLAlchemy（从旧项目 backend/ 复制后做减法）
web/                 前端：React + Vite + React Router（从零搭建）
docs/                路线图、决定记录、功能地图
reference/legacy/    旧项目 Ying-Mo V3.2 的只读快照（已被 .gitignore 忽略，不提交）
```

旧代码从 `reference/legacy/` 抄：后端在 `reference/legacy/backend/`，前端在 `reference/legacy/frontend/src/`。这个目录不进版本库，换一台电脑克隆本仓库后需要重建：

```bash
git clone --depth 1 https://github.com/InkSaku/Ying-Mo-V3.2.git reference/legacy
rm -rf reference/legacy/.git
mv reference/legacy/AGENTS.md reference/legacy/AGENTS.legacy.md
mv reference/legacy/.claude reference/legacy/.claude.legacy
```

因此旧仓库 Ying-Mo-V3.2 只归档，不要删除。

## 铁律

### 1. 少而精

- 只做 ROADMAP 当前切片列出的事。**第一阶段（首页、文章页、相册、写作后台）全部完成之前，不加任何新功能。**
- “旧版有”“朋友空间时代做过”都不是加回来的理由。已经放弃的功能见 `docs/DECISIONS.md` 的 D-030 到 D-033。
- 每个页面开工前先回答三个问题，写进对应切片：这一页的唯一任务是什么？首屏放哪三样？其余功能放到哪一层？
- 公开页面少，所以每一页都要按 demo（`paper-story-ui` 的 starter 样板）的标准打磨：版面、字距、换行、图片比例、空状态、深色模式、手机宽度，一样不落。
- 删除功能必须先记进 `docs/DECISIONS.md`。

### 2. 旧代码怎么用

- `reference/legacy/` 只读，不改、不提交。旧项目自己的说明已改名为 `AGENTS.legacy.md`，其中的规则**不适用**于本项目。
- **可以照抄逻辑**：接口客户端与认证刷新、内容渲染管线、草稿自动保存与离线草稿、图片上传、Slug 生成、灯箱手势、格式化与分页。清单见 `docs/FEATURE-MAP.md` 的“移植清单”。
- **绝不照抄界面**：旧的 CSS、类名、页面结构、手绘线稿、墨团（D-023 变更）、`ink*` / `paper*` / `pageTurn*` / `themeInk*` 等动效模块一律不搬。旧的 `docs/frontend/DESIGN.md` 与 `skills/yingmo-handdrawn-ui` 已作废。
- 旧前端里数据请求和界面写在一起。照抄逻辑时，把请求移到 `web/src/api/` 与 `web/src/data/`，界面重写。

### 3. 界面

- 所有界面工作先加载 **`paper-story-ui`** skill（骨架、滚动剧场与纸/夜皮肤；Claude Code 用户目录 `~/.claude/skills/paper-story-ui/`，或直接读其 `SKILL.md` 与 `references/`）；涉及**交互组件、按钮、工具栏、弹层、图标或微交互**时，同时加载项目内置的 **`ink-cut-ui`** skill（`.agents/skills/ink-cut-ui/SKILL.md`），先看 `assets/` 视觉基准图再动手，杜绝 1.45px 细线通用图标与灰药丸泛滥。
- 滚动剧场只用在首页 `/`，最多 2 个；其余页面只用皮肤、首屏落定与 22px reveal（D-020 变更）。
- 首页的全暖纸透明粗墨物件（`.webp`，保留 `hero-study.jpg` 作分享图）、贴纸与黏土像按 `docs/HOME.md`（D-038、D-041）；文章题图、分享卡片与 404 的插画用作者的 `ink-wit-poster` 墨线画风，按 `docs/ILLUSTRATION.md`（D-039）。实拍照片留在 `/album` 与正文配图中，不与插画混用。
- 样式只有一套来源：`web/src/styles/` 的 tokens（浅色 + 深色）。`paper.css` 只放样板的通用组件（`ps-` 前缀），映墨自己的页面样式放在各自的样式文件里，类名不用 `ps-` 前缀。不用 Tailwind，不用图标库（用 Unicode 箭头与自绘 SVG），不为单页另造颜色、按钮或页头。
- 真实内容是乱的：版面必须同时照顾长标题、无图、竖图、多图、很短的文章、空状态与报错。

### 4. 前端分层

```text
web/src/
  app/      路由、外壳、全局状态（作者登录、主题）
  api/      唯一发请求的地方：请求客户端、认证刷新、按资源封装的接口函数
  data/     每种资源一个数据钩子（useLatest、usePost、useAlbum…）与格式化
  content/  内容渲染：后端安全 HTML → React，图片占位、公式、代码、站内链接
  media/    公开图片、懒加载、灯箱
  ui/       设计系统组件：胶囊、照片框、切换钮、对话框、贴纸、加载 / 空 / 错误状态…
  motion/   story-motion 引擎（React 版）与日常页的落定、显现
  pages/    薄页面：只组合 data 与 ui，不直接请求；写作后台在 pages/studio/
  styles/   tokens、字体、base、通用组件、各页样式
```

页面与 `ui/` 组件里不出现 `fetch` 或接口路径。

### 5. 后端

- 权限只在后端裁决（`api/app/common/auth.py`、`api/app/access.py` 与各 service）。读者登录后读取**公开且已发布**的内容；草稿与「仅自己」只有作者看得到。前端不猜测、不扩大可见范围。
- 删除或改动模块前，先看 `docs/FEATURE-MAP.md` 的“后端耦合”一节：`posts/browsing.py` 是全站帖子序列化中心，接着写、站内链接、修订都挂在发文流程上，要先断开引用再删。
- 首页的标题、摘要和品牌封面由后端直接写进 HTML。文章和相册返回通用页面信息，内容由登录后的接口提供（D-040）。
- 表结构变化通过 Flask-Migrate 生成迁移并提交。本地阶段可以重建数据库，但迁移链从 S0 的初始迁移开始保持连续。
- 本地只用 SQLite + 本地存储；不要连接任何真实数据库或对象存储。

### 6. 安全与隐私

- 用 `flask create-admin` 创建唯一的作者账号。读者通过邮件验证自行注册和找回密码（D-040）。作者也可以用 `flask reset-password` 重置密码。
- 写作后台在 `/studio`，不出现在任何公开导航和页面里。Access Token 只放前端内存；Refresh Token 由 HttpOnly Cookie 管理，刷新与退出携带 `X-CSRF-TOKEN`。
- 登录读者可以查看重新编码的展示图与缩略图，派生图会移除 EXIF 和 GPS。原图只有作者在后台能取（D-032、D-040）。
- 地点默认不公开，每篇手动打开才显示。照片与文字里出现朋友时，发布前由作者自己确认对方愿意。

## 常用命令

后端（Python 3.11+）：

```bash
cd api
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
flask --app run.py db upgrade
flask --app run.py create-admin
python scripts/seed_demo.py
python run.py                 # http://127.0.0.1:8000
pytest                        # 接口测试
```

前端：

```bash
cd web
npm install
npm run dev                   # http://127.0.0.1:5173，/api 代理到 8000
npm run check                 # lint + build + 包体预算
```

## 完成标准（每个切片都要满足）

- 功能连本地后端可用，演示数据下走通主流程；后端 `pytest` 通过，前端 `npm run check` 通过，控制台无报错。
- 截图矩阵：1440 × 900 与 390 × 844，浅色与深色，用 `web/scripts/qa/shoot.mjs`；首页的两个剧场加跑胶片条。截图放 `qa-output/`（不提交）。
- 键盘可操作、焦点可见、`prefers-reduced-motion` 下不出错；手机宽度无横向滚动。
- 权限检查：退出后文章、相册和图片接口要求登录。读者只能看到公开发布的文章和派生图，地点仍按文章设置显示。
- 勾掉 `docs/ROADMAP.md` 里完成的项；新的决定写进 `docs/DECISIONS.md`；功能状态有变化时更新 `docs/FEATURE-MAP.md`。

## 提交

- 小步提交，一个提交只做一件事，提交信息写清楚改了什么。
- 推送与开合并请求由维护者决定，agent 不擅自推送。
