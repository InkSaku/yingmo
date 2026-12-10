# 映墨 · yingmo

一个人的博客：写文章，拍照片。访客可以直接阅读公开内容，续火花需要账号，只有作者能写（D-139）。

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

- **公开阅读站（`/`、`/posts`、`/posts/:slug`、`/notes`、`/notes/:id`、`/album`、`/archive`、`/categories`、`/tags`、`/search`、`/about`、账号页、404）**：统一遵循第三代视觉语言 **`docs/DESIGN-LANGUAGE.md`**（D-074、D-075、D-095），开工前必须加载项目内置的 **「映墨暗房画册」(`yingmo-monograph-ui`)** skill（`.agents/skills/yingmo-monograph-ui/SKILL.md`）。核心视觉 DNA：暖白书纸 `#FBFAF6` / 炭黑夜纸 `#141413`、零彩色 UI 强调色（仅暗朱红用于报错与危险确认）、清瘦宋体（`Noto Serif SC 200/300/400`，禁用 `700/900`）+ `Instrument Serif` 西文数字 + 等宽字、零卡片零冗余分隔线、真实实拍摄影与无图纯排印兜底、光学与暗房微动效。彻底告别公开页中的粗黑描边控件（`ink-cut-ui`）、电光蓝 `#0085FC`、贴纸与旧粗墨线稿插画（`ink-wit-poster`）。
- **暖墨极简线稿的绝对边界（D-095，严禁越界）**：整站主体是大片留白的摄影画册，**实拍在场，线稿绝不登场**。核心内容与摄影页（`/`、`/posts*`、`/notes*`、`/album`、`/archive`、`/categories`、`/tags`、`/about`、`/studio`）绝对禁入任何手绘线稿、彩底色卡或陶土点缀；仅允许在天然无实拍的**边缘功能门厅与空/错态**（账号认证页 D-093、搜索空境与异常态 D-094、404/断网报错）使用经驯化的极简开放单线稿——且必须**零背景色块、零圆角底框、瘦笔触配细宋体、线条随 `currentColor`、至多单点赤陶 `#CF7557`/`#D98364`（严禁灰蓝/橄榄绿/烟粉彩底卡进入站内，亦严禁泄露为按钮或文字强调色）**。站内书眉与浏览器标签页站标始终死守绝对单色 `currentColor`；中明度彩底品牌牌仅限站外头像与外部衍生场景。
- **锁视觉语言，不锁单页布局**：本规范只锁住全站一脉相承的审美风格与材质语法，不提前写死各页面具体布局；每次改造新页面前，先围绕内容本质做真实摄影驱动的原型方案并由维护者拍板，再落地代码。
- **私有工具区豁免**：写作后台 `/studio/*` 与续火花 `/tools/spark` 暂不纳入本次前台改版，维持现有高效率工具界面（如需局部维护后台控件，仍可参考 `ink-cut-ui`）。
- 样式只有一套来源：`web/src/styles/` 的 tokens（浅色 + 深色）。`paper.css` 只放样板的通用基元（`ps-` 前缀），映墨自己的页面样式放在各自的样式文件里，类名不用 `ps-` 前缀。不用 Tailwind，不用图标库（用 Unicode 箭头与极简自绘 SVG），不为单页另造页头或彩色强调色。
- 真实内容是乱的：版面必须同时照顾长标题、无图、竖图、多图、很短的文章、空状态与报错；原型与演示严禁使用假矢量图，统一选用真实实拍摄影。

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

- 权限只在后端裁决（`api/app/common/auth.py`、`api/app/access.py` 与各 service）。访客可以读取**公开且已发布**的内容；草稿与「仅自己」只有作者看得到。前端不猜测、不扩大可见范围。
- 删除或改动模块前，先看 `docs/FEATURE-MAP.md` 的“后端耦合”一节：`posts/browsing.py` 是全站帖子序列化中心，接着写、站内链接、修订都挂在发文流程上，要先断开引用再删。
- 首页的标题、摘要和品牌封面由后端直接写进 HTML。文章和相册返回通用页面信息，内容由公开阅读接口提供（D-139）。
- 表结构变化通过 Flask-Migrate 生成迁移并提交。本地阶段可以重建数据库，但迁移链从 S0 的初始迁移开始保持连续。
- 本地只用 SQLite + 本地存储；不要连接任何真实数据库或对象存储。

### 6. 安全与隐私

- 用 `flask create-admin` 创建唯一的作者账号。续火花用户通过邮箱验证自行注册与找回密码（D-139）。作者可以用 `flask reset-password` 重置密码。
- 写作后台在 `/studio`。只有作者登录后，站内「索引」的账号区才显示后台入口。Access Token 只放前端内存。Refresh Token 由 HttpOnly Cookie 管理，刷新与退出携带 `X-CSRF-TOKEN`。
- 访客可以查看公开照片重新编码的展示图与缩略图，派生图会移除 EXIF 和 GPS。原图只有作者在后台能取（D-032、D-139）。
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
- 权限检查：访客可打开公开发布的文章、相册和派生图，地点按文章设置显示。验证草稿、仅自己、原图及写作接口的作者权限，以及续火花的会话与账号隔离。
- 勾掉 `docs/ROADMAP.md` 里完成的项；新的决定写进 `docs/DECISIONS.md`；功能状态有变化时更新 `docs/FEATURE-MAP.md`。

## 提交

- 小步提交，一个提交只做一件事，提交信息写清楚改了什么。
- 推送与开合并请求由维护者决定，agent 不擅自推送。
