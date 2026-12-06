# 映墨 · yingmo

一个人的博客：拍下来，拆开看，再老老实实写清楚。

首页向访客展示品牌与近况，读者通过邮件验证注册后登录阅读，只有作者能写作与管理。后端基于 Flask + SQLAlchemy，前端基于 React + Vite + React Router，以暖白纸面、炭黑暗房、粗墨版画贴纸与 `ink-cut-ui` 木刻交互工艺手写排版，不依赖 Tailwind 或外部图标库。

## 1.0 包含的功能

- **首页 `/`**：独立专刊 5 章节架构，含钢笔交互与批注、炭黑暗房 X-RAY 透视与短片检片台、登录后展示真实最近文章与暗房印样。
- **文章 `/posts` & `/posts/:slug`**：瑞士报刊 7/5 不对称画廊、Markdown 安全渲染、KaTeX 公式、代码高亮、浮动目录、阅读排版设置、系列文章接续（接着写）与文末分类/标签跳转。
- **随记 `/notes` & `/notes/:id`**：按北京时间日期组织的图文短记流与共用灯箱。
- **暗房相册 `/album`**：按月成卷、画册成卷 / 叠卡成摞 / 胶片印样三视图、底部微型胶卷定位坞、沉浸取景模式与竖排缩略图检片灯箱；公开展示图自动重新编码并移除 EXIF 与定位信息。
- **归档、分类、标签与搜索**：
  - `/archive`：粘性编年目录、年份占比条、年度月度印记与目录/详览双密度切换。
  - `/categories` & `/tags`：发丝线编目与纸面活字标本墙，与归档页共享维度切换条。
  - `/search`：`/` 全局聚焦、防抖标题建议、键盘选择、字面高亮、命中主题分面与编辑空境。
- **关于 `/about`**：精炼宋体版记与透明 WebGL 2 可掀角模切藏书票贴纸台（支持自定义头像与多种光学/版画质感、背面拉丝银水印与纸底隐藏彩蛋）。
- **写作后台 `/studio`**：文章与随记草稿自动保存与离线恢复、`.ipynb` 导入、校样预览、修订历史与版本恢复、分类与标签管理、作者资料与头像设置。
- **部署与备份**：Caddy 反向代理样例、数据库与媒体打包备份、校验与原子恢复命令（见 [docs/DEPLOY.md](docs/DEPLOY.md)）。

## 目录结构

```text
api/        Flask + SQLAlchemy 后端接口、认证与权限裁决、媒体派生、备份命令与测试
web/        React 19 + Vite 前端应用、手写设计系统样式与 WebGL 交互组件
deploy/     Caddy 反向代理配置样例
docs/       路线图、架构决定记录、功能地图与部署准备手册
.agents/    项目内置的 ink-cut-ui 粗墨木刻界面工艺规范与视觉锚点
```

## 本地启动

### 后端（Python 3.11+）

```bash
cd api
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
flask --app run.py db upgrade
flask --app run.py create-admin
python scripts/seed_demo.py
python run.py                 # http://127.0.0.1:8000
```

运行接口测试：

```bash
cd api && .venv/bin/pytest
```

#### 续火花本地 worker

在 `api/` 激活同一个虚拟环境并升级数据库。Chromium 安装一次即可，worker 在单独的终端运行。

```bash
python -m playwright install chromium
python scripts/run_local_spark.py --check
python scripts/run_local_spark.py
```

首次自检会将加密密钥写入本地 `api/.env`。已运行的 Flask 进程需重启一次以读取密钥。自检启动空白 Chromium 并检查 SQLite 和密钥。前端联调所需接口见[续火花功能地图](docs/FEATURE-MAP.md#7-续火花d-068)。

### 前端（Node.js 20+）

```bash
cd web
npm install
npm run dev                   # http://127.0.0.1:5173，/api 自动代理到 8000
```

运行代码检查、生产构建与包体预算校验：

```bash
cd web && npm run check
```

## 文档与上线准备

- 架构与设计决定：[docs/DECISIONS.md](docs/DECISIONS.md)
- 迭代路线图：[docs/ROADMAP.md](docs/ROADMAP.md)
- 功能地图：[docs/FEATURE-MAP.md](docs/FEATURE-MAP.md)
- 反向代理与备份恢复：[docs/DEPLOY.md](docs/DEPLOY.md)
