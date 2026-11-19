# 映墨 · yingmo

写字，也和朋友一起记录生活。一个邀请制的朋友记录空间：文章、随记、私有媒体、共同合集、互动与回顾。

这是映墨的**重建版**：后端从旧项目 Ying-Mo V3.2 照抄后做减法，前端从零按 Paper Story 设计语言重做。当前处于**本地开发阶段**——没有线上数据，没有其他用户，不需要考虑数据迁移、登录状态延续或上线切换。

## 开始任何工作前

按顺序读：

1. `docs/ROADMAP.md`——现在做到哪一个切片、下一项是什么。**只做当前切片里的事。**
2. `docs/DECISIONS.md`——已经定下的决定。与它冲突的做法先停下来问维护者。
3. `docs/FEATURE-MAP.md`——每个功能对应旧代码的哪些文件、哪些接口，新版怎么处理。

## 目录

```text
api/                 后端：Flask + SQLAlchemy（从旧项目 backend/ 复制后做减法）
web/                 前端：React + Vite + React Router（从零搭建）
docs/                路线图、决定记录、功能地图
reference/legacy/    旧项目 Ying-Mo V3.2 的只读快照（已被 .gitignore 忽略，不提交）
```

`api/` 与 `web/` 在 S0 切片中创建；创建之前以 `docs/ROADMAP.md` 为准。

旧代码从 `reference/legacy/` 抄：后端在 `reference/legacy/backend/`，前端在 `reference/legacy/frontend/src/`。这个目录不进版本库，换一台电脑克隆本仓库后需要重建：

```bash
git clone --depth 1 https://github.com/InkSaku/Ying-Mo-V3.2.git reference/legacy
rm -rf reference/legacy/.git
mv reference/legacy/AGENTS.md reference/legacy/AGENTS.legacy.md
mv reference/legacy/.claude reference/legacy/.claude.legacy
```

因此旧仓库 Ying-Mo-V3.2 只归档、不要删除。

## 铁律

### 1. 减法原则

- 只做 ROADMAP 当前切片列出的事；**P0 全部完成之前不加任何新功能**，“旧版有”不是加回来的理由。
- 一个功能回归前先回答三个问题，写进对应切片：这一页的唯一任务是什么？首屏放哪三样？其余功能放到哪一层（一次点击可达的菜单 / 底部面板 / 切换页，或“我的”与设置）？
- 删掉的只能是装饰与已明确放弃的功能；功能层面的删除必须先记进 `docs/DECISIONS.md`。

### 2. 旧代码怎么用

- `reference/legacy/` 只读，不改、不提交。旧项目自己的说明已改名为 `AGENTS.legacy.md`，其中规则**不适用**于本项目。
- **可以照抄逻辑**：接口客户端与认证刷新、受保护媒体与 Blob 生命周期、内容渲染管线、草稿自动保存与离线草稿、图片上传、Slug 生成、格式化与分页。清单见 `docs/FEATURE-MAP.md` 的“移植清单”。
- **绝不照抄界面**：旧的 CSS、类名、页面结构、手绘线稿、墨团动画、`ink*` / `paper*` / `pageTurn*` / `themeInk*` 等动效模块一律不搬。旧的 `docs/frontend/DESIGN.md` 与 `skills/yingmo-handdrawn-ui` 已作废。
- 旧前端里数据请求和界面写在一起；照抄逻辑时把请求移到 `web/src/api/` 与 `web/src/data/`，界面重写。

### 3. 界面

- 所有界面工作先加载 **`paper-story-ui`** skill（Claude Code 用户目录 `~/.claude/skills/paper-story-ui/`），遵守它的骨架与皮肤规则。没有这个 skill 的 agent，读该目录下的 `SKILL.md` 与 `references/`。
- 滚动剧场只用在游客首页 `/` 与年度回顾 `/year-in-review`，每页最多 2 个；其余页面只用皮肤、首屏落定与 22px reveal。
- 样式只有一套来源：`web/src/styles/` 的 tokens（浅色 + 深色）。不用 Tailwind，不用图标库（用 Unicode 箭头与自绘 SVG），不为单页另造颜色、按钮或页头。
- 真实内容是乱的：版面必须同时照顾长标题、无图、竖图、多图、只有一句话的随记、空状态与报错。

### 4. 前端分层

```text
web/src/
  app/      路由、外壳、全局状态（认证、主题）
  api/      唯一发请求的地方：请求客户端、认证刷新、按资源封装的接口函数
  data/     每种资源一个数据钩子（useFeed、usePost、useCollection…）
  content/  内容渲染：后端安全 HTML → React，媒体占位、公式、代码、站内链接
  media/    受保护媒体、Blob 生命周期、灯箱
  ui/       设计系统组件：Button、Pill、Capsule、Row、PhotoFrame、Sheet、Dialog、Tabs、Sticker…
  motion/   story-motion 引擎（React 版）
  pages/    薄页面：只组合 data 与 ui，不直接请求
  styles/   tokens、字体、base
```

页面与 `ui/` 组件里不出现 `fetch` 或接口路径。

### 5. 后端

- 权限只在后端裁决（`api/app/access.py` 与各 service）；前端不猜测、不扩大可见范围。
- 删除或改动模块前，先看 `docs/FEATURE-MAP.md` 的“后端耦合”一节：`posts/browsing.py` 是全站帖子序列化，接着写、提到这篇、修订、共同回忆都挂在发文流程上，不能单独拔掉。
- 表结构变化通过 Flask-Migrate 生成迁移并提交。本地阶段可以重建数据库，但迁移链从 S0 的初始迁移开始保持连续。
- 本地只用 SQLite + 本地私有存储 + 控制台邮件；不要连接任何真实数据库或对象存储。

### 6. 保留的安全约定

- Access Token 只放前端内存；Refresh Token 由 HttpOnly Cookie 管理，刷新与退出携带 `X-CSRF-TOKEN`。
- 邮箱验证、密码重置的令牌只从 URL 片段 `#token=` 读取，读完立即用 History API 清除；相关页面 `no-referrer`。
- 游客可访问的只有 `/`、`/about` 与认证页面，它们不含任何成员内容；受保护路由先确认登录状态，再请求内容。
- 媒体只经受保护接口读取；同时最多 4 个请求、接近视口才加载；退出或会话失效时立即释放 Blob URL。

## 常用命令（S0 完成后生效）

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
pytest                        # 最小接口测试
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
- 截图矩阵：1440 × 900 与 390 × 844，浅色与深色，用 `paper-story-ui` 的 `scripts/shoot.mjs`；有滚动剧场的页面加跑胶片条。截图放 `qa-output/`（不提交）。
- 键盘可操作、焦点可见、`prefers-reduced-motion` 下不出错；手机宽度无横向滚动。
- 勾掉 `docs/ROADMAP.md` 里完成的项；新的决定写进 `docs/DECISIONS.md`；功能状态有变化时更新 `docs/FEATURE-MAP.md`。

## 提交

- 小步提交，一个提交只做一件事，提交信息写清楚改了什么。
- 推送与开合并请求由维护者决定，agent 不擅自推送。
