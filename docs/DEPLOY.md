# 上线准备

## 当前线上（2026-12-03）

- `映墨.online` 沿用 Nginx 和现有 HTTPS 证书。`yingmo-vnext.service` 在 `127.0.0.1:8101` 运行网站，`yingmo-vnext-spark.service` 独立处理续火花。代码位于 `/var/www/yingmo-releases/20261203-r1`，生产库为 `ym_next_20261203_r1`。旧域名下已安装的应用仍可通过原入口载入新版。
- `/etc/nginx/yingmo-public-access.paused` 存在时，公网的网站和 API 返回 `503`。续火花 worker 继续执行已保存的排期。
- 切换保留 12 个账号、5 个有效的续火花绑定、4 个已校验的发送计划、历史任务与 239 条私有回执。上线前演练通过旧会话刷新、旧账号密码登录、凭证解密及回执权限检查。上线后验证了新版 worker 心跳与计划时间。
- 私有备份在 `/var/backups/yingmo/20261203-r1/`。`legacy-final.mysql.sql.gz` 为切换时的旧库完整备份，已在独立库恢复核对。`legacy-media/` 含 207 个媒体对象和逐文件 SHA-256 清单。原库与旧站运行文件也保留在服务器上。
- 切换后的账号和发送记录写入新版库。回退到旧版前需要对齐这部分数据，尤其是已执行的投递记录。

## PWA 安装清单上线（D-106）

- `web/dist` 包含 `/app.webmanifest` 和 `/assets/pwa/` 安装图标。生产 Nginx 目前在 `/app.webmanifest` 返回旧静态清单。上线时删除该路径的旧静态映射，让请求转发到新版 Flask。
- 在 HTTPS 首页核对 `rel="manifest"` 和 `apple-touch-icon`。直接请求 `/app.webmanifest` 核对媒体类型 `application/manifest+json`、应用标识 `/`、新安装名「映墨」及可读的新图标地址。后续换图标时使用新文件名，便于浏览器识别安装图标变更。
- Chrome 已安装的 App 检测到更名或换图标后，可在 App 的三点菜单查看更新。iPhone 上用 Safari 将首页重新添加到主屏幕，以获取新版图标。[Chrome 的更新说明](https://developer.chrome.com/blog/improvements-to-web-app-updates) · [iPhone 的安装说明](https://support.apple.com/zh-cn/guide/iphone/iphea86e5236/27/ios/27)

## 新站部署样例

Caddy 接收站点的 HTTPS 请求，转发给本机 Gunicorn。Flask 返回页面、Vite 构建资源、接口和分享图。首页 HTML 使用 `SITE_URL` 生成绝对地址。文章和相册使用通用 HTML，公开内容和派生图由阅读接口提供。Gunicorn 监听 `127.0.0.1:8000`，Flask 信任这一层代理的转发头。[Caddy 反向代理文档](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)

从仓库根目录构建前端并检查代理配置。将示例域名换成站点域名。

```sh
(cd web && npm ci && npm run check)
export YINGMO_SITE_ADDRESS=blog.example.com
caddy validate --config deploy/Caddyfile --adapter caddyfile
```

部署时保留 `web/dist`、`web/public/mark.svg` 和 `web/src/assets/home/west-lake.webp`。Caddy 进程需要读取 `deploy/Caddyfile` 及 `YINGMO_SITE_ADDRESS`。上游端口变化时，同步设置 `YINGMO_UPSTREAM` 与 Gunicorn 的 `BIND`。

在 Gunicorn 和迁移命令的进程环境中设置以下配置。

- `BIND=127.0.0.1:8000`、`TRUST_PROXY_COUNT=1`、`APP_ENV=production`。`SITE_URL` 和 `CORS_ORIGINS` 使用最终的 HTTPS 站点地址。
- `DATABASE_URL` 使用 `mysql+pymysql://` 并包含 `charset=utf8mb4`。`RATELIMIT_STORAGE_URI` 使用共享存储。
- `MEDIA_STORAGE_BACKEND=s3`，并配置私有存储桶和访问凭据。`MAIL_BACKEND=smtp`，并配置使用 TLS 的邮件服务。
- `SECRET_KEY` 与 `JWT_SECRET_KEY` 分别设置不同的值，各至少 32 字节。

环境变量就绪后，从 `api/` 执行迁移，再启动 Gunicorn。全新站点使用 `flask --app run.py create-admin` 建立作者账号。

```sh
flask --app run.py db upgrade
gunicorn -c gunicorn.conf.py run:app
```

从 D-185 之前的版本升级时，迁移后再执行一次补图，给旧照片生成长边 1280 的中间图。可以在站点运行时执行，也可以重复执行；补完之前，旧照片照常显示展示图。

```sh
flask --app run.py backfill-medium-images
```

从仓库根目录启动 Caddy。

```sh
caddy run --config deploy/Caddyfile --adapter caddyfile
```

正式站点启动后，从外部网络检查 `/api/v1/health`、首页分享图及微信卡片。用读者和作者会话复验登录、令牌刷新、已发布文章和媒体的访问权限。

## 宋体子集与预压缩（D-182、D-189）

更新到 D-182 时，在 `api/` 的虚拟环境里重装依赖。新增的 `fonttools[woff]` 含 brotli。没装时，字体子集接口返回 `503`，页面改用整片字体，显示正常，但流量不会减少。

```sh
pip install -r requirements.txt
```

字体子集缓存放在发布目录之外，属主为运行 Gunicorn 的用户。分片哈希没变时，新版本可以接着用旧缓存。上限 `FONT_SUBSET_CACHE_MAX_MB` 默认为 256；每个 worker 的最大并发切字数 `FONT_SUBSET_MAX_CONCURRENCY` 默认为 2，排队超过 `FONT_SUBSET_QUEUE_TIMEOUT_SECONDS`（默认 5 秒）时返回 `503`，前端自动回退整片。

```sh
FONT_SUBSET_CACHE_DIR=/var/cache/yingmo/font-subsets
```

普通流量下让 Flask 直接读磁盘发缓存即可（单次约 0.2–0.3 ms），Flask 会在隔天命中时刷新文件 `mtime`，保留按最久未使用淘汰（LRU）。如果确实希望由 Nginx 直接发缓存命中而不进 Gunicorn，把下面这段放在转发 `/api/` 的 location 之前，`@yingmo_app` 换成转发到 `127.0.0.1:8101` 的命名 location（转发头与 `/api/` 相同）。注意三点：

1. 不要给 `add_header Cache-Control` 加 `always`，避免文件读权出错等 `4xx`/`5xx` 响应被缓存一年；同时子 `location` 里的 `add_header` 会覆盖 `server` 级继承的安全响应头（如 HSTS），需要时在该块内一并补写。
2. Nginx worker（常见为 `www-data`）必须对缓存目录具备遍历权限、对生成的 `.woff2` 具备读权限（例如目录 `0755`、文件 `0644` 或同组可读），否则文件存在但无权读取时 `try_files` 会直接返回 `403` 而不是回退 `@yingmo_app`。
3. 命中完全绕过 Flask 后，`mtime` 不再刷新，缓存满 256 MB 时的清理会退化为按生成时间先后淘汰（FIFO）。

```nginx
location ~ ^/api/v1/fonts/serif/(v1/[\w-]+\.[\w-]+/[\w-]+\.woff2)$ {
    root /var/cache/yingmo/font-subsets;
    types { font/woff2 woff2; }
    add_header Cache-Control "public, max-age=31536000, immutable";
    try_files /$1 @yingmo_app;
}
```

`web/dist` 里 1 KB 以上的文本资源旁边已有 `.br` 和 `.gz`。**仅当 Nginx 直接从本地磁盘 `web/dist` 托管 `/assets/` 时**，在发 `/assets/` 的 location 里加 `gzip_static on;`（装了 Ubuntu 软件源里的 `libnginx-mod-http-brotli-static` 后再加 `brotli_static on;`）才会生效；若 `/assets/` 仍是反代给 Flask，这两项不会起作用。没开时，Nginx 照旧现压，这些文件不会用到。改完用 `nginx -t` 检查，再重载 Nginx。

若是从初版 D-182 升级到包含认证隐私修复的版本，发布后建议清空线上 `FONT_SUBSET_CACHE_DIR` 里的旧缓存，并按运维流程轮转或清理升级前含 `/api/v1/fonts/serif/` 的访问日志。

### 可选的宋体预热（D-189）

迁移数据库并生成本次发布的 `web/dist` 后，可以在切流前预切公开页面。发布新长文后也可以重跑。用运行 Gunicorn 的非 root 用户、同一套环境变量和虚拟环境，在 `api/` 下执行。确认 `FONT_SUBSET_CACHE_DIR` 指向共享缓存目录，且保留了 `web/dist/.vite/serif-slices.json` 和原分片。

```sh
# 仅在该用户还没有与项目 Playwright 版本配套的 Chromium 时安装一次
python -m playwright install chromium
flask --app run.py warm-serif-subsets
```

命令需要能启动带沙箱的无头 Chromium。它在本机以匿名读者身份依次排版桌面和手机页面。浏览器请求由进程内的 Flask 客户端处理，无需启动网站或访问站点域名，图片用占位像素代替。首页、各公开索引、空搜索页、关于页、每篇当前公开已发布的文章与随记都按前端实际生成的网址写缓存。翻页、搜索词、弹层和不同阅读状态出现的新字仍可按需现切。

命令打印页面数、新增和复用的子集数。已有文件直接复用，新文件仍受目录容量和淘汰规则约束。构建缺失、浏览器无法启动、子集生成或写盘失败时命令返回非零，修复后可重跑。跳过预热也能正常按需切字。D-189 沿用 `v1`，已有的 Nginx 规则和修复隐私问题后的磁盘缓存都可沿用。每个 Gunicorn worker 另在内存里保留最近 32 个解包后的源分片，进程退出即释放。

## 备份与恢复

备份归档包含账户、稿件、原图和派生媒体，按私有数据保管。在应用停止写入期间备份与恢复，以保持数据库和媒体存储一致。恢复会覆盖目标库中的应用表及归档中的同名媒体。先将目标库迁移到当前版本，再校验和恢复。续火花接入前的版本 1 归档可恢复到当前库，新表从空数据开始。

版本 2 归档保留续火花的加密登录态和历史。请在归档外保管 `SPARK_CREDENTIAL_KEY`。恢复时先停止续火花 worker，临时扫码会话清空，待执行任务结束，发送计划暂停。已开始投递且结果未确认的记录进入待核对状态。

在 `api/` 下激活虚拟环境后执行下列命令。演练创建两个临时 SQLite 文件及各自的媒体目录。

```sh
work=$(mktemp -d "${TMPDIR:-/tmp}/yingmo-backup.XXXXXX")
export APP_ENV=development MAIL_BACKEND=console MEDIA_STORAGE_BACKEND=local
export RATELIMIT_STORAGE_URI=memory://
export DATABASE_URL="sqlite+pysqlite:///$work/source.db" UPLOAD_ROOT="$work/source-media"
flask --app run.py db upgrade
flask --app run.py create-admin
python scripts/seed_demo.py
flask --app run.py backup-create --output "$work/yingmo.zip"

export DATABASE_URL="sqlite+pysqlite:///$work/restored.db" UPLOAD_ROOT="$work/restored-media"
flask --app run.py db upgrade
flask --app run.py backup-verify --input "$work/yingmo.zip"
flask --app run.py backup-restore --input "$work/yingmo.zip" --confirm RESTORE
```

恢复后确认作者可以登录、已发布文章可以打开、派生图和原图按角色授权。命令输出的文件数包含 `database.json`。演练中 11 张应用表逐行一致，72 个媒体文件逐字节一致。
