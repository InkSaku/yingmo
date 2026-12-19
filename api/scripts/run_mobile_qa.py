#!/usr/bin/env python3
"""启动面向实体手机局域网验收的隔离实例（不触碰本地开发库与 uploads）。

用法：
    cd api && .venv/bin/python scripts/run_mobile_qa.py
    cd api && .venv/bin/python scripts/run_mobile_qa.py --reset --port 8188
"""

import argparse
import os
import secrets
import shutil
import socket
import subprocess
import sys
from pathlib import Path

API_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = API_DIR.parent
WEB_DIST = REPO_DIR / "web" / "dist"
DEFAULT_STATE_DIR = REPO_DIR / "qa-output" / "mobile-lan"


def detect_lan_ip():
    """探测本机局域网 IPv4，失败时回退 127.0.0.1。"""
    for iface in ("en0", "en1"):
        try:
            ip = subprocess.check_output(["ipconfig", "getifaddr", iface], text=True, stderr=subprocess.DEVNULL).strip()
            if ip:
                return ip
        except Exception:
            pass
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.connect(("192.0.2.1", 80))
            ip = sock.getsockname()[0]
            if ip and not ip.startswith("127."):
                return ip
    except Exception:
        pass
    return "127.0.0.1"


def ensure_state(state_dir: Path, reset: bool):
    if reset and state_dir.exists():
        shutil.rmtree(state_dir)
    state_dir.mkdir(parents=True, exist_ok=True)
    uploads = state_dir / "uploads"
    uploads.mkdir(exist_ok=True)
    secrets_file = state_dir / "secrets.env"
    if not secrets_file.exists():
        secrets_file.write_text(
            f"SECRET_KEY={secrets.token_urlsafe(48)}\n"
            f"JWT_SECRET_KEY={secrets.token_urlsafe(48)}\n"
            f"QA_PASSWORD=MobileQA!{secrets.token_hex(4)}\n",
            encoding="utf-8",
        )
    kv = {}
    for line in secrets_file.read_text(encoding="utf-8").splitlines():
        if "=" in line:
            k, v = line.split("=", 1)
            kv[k.strip()] = v.strip()
    return state_dir / "mobile_qa.sqlite", uploads, kv


def seed_long_drafts(app):
    """补充两篇专供实体手机输入测试的长文草稿（1.6 万字短行 + 1.6 万字常规段落）。"""
    from app.extensions import db
    from app.models import Post, PostStatus, PostType, User, UserRole, Visibility

    with app.app_context():
        author = db.session.scalar(db.select(User).where(User.role == UserRole.SYSTEM_ADMIN.value).limit(1))
        if not author:
            return {}
        created = {}
        specs = [
            (
                "long_lines",
                "【真机输入测试】1.6 万字 · 3400+ 短行草稿",
                "\n\n".join(f"## 小节 {i}" if i % 10 == 0 else "窗外一株梧桐。" for i in range(2000))[:16000],
            ),
            (
                "long_para",
                "【真机输入测试】1.6 万字 · 常规长段落草稿",
                "\n\n".join(
                    f"## 第 {i // 10 + 1} 章"
                    if i % 10 == 0
                    else "窗外一株梧桐。今天下了些小雨，下午沿着河一直走到桥下，回来路过那家没能一起去过的唱片店。有人在窗边看书。"
                    for i in range(600)
                )[:16000],
            ),
        ]
        for key, title, body in specs:
            existing = db.session.scalar(
                db.select(Post).where(Post.author_id == author.id, Post.title == title).limit(1)
            )
            if existing:
                created[key] = existing.id
                continue
            post = Post(
                author_id=author.id,
                post_type=PostType.ARTICLE.value,
                status=PostStatus.DRAFT.value,
                visibility=Visibility.PUBLIC.value,
                title=title,
                body=body,
                content_format="markdown",
            )
            db.session.add(post)
            db.session.flush()
            created[key] = post.id
        db.session.commit()
        return created


def main():
    parser = argparse.ArgumentParser(description="启动映墨实体手机局域网验收实例")
    parser.add_argument("--host", default="0.0.0.0", help="监听地址（默认 0.0.0.0）")
    parser.add_argument("--port", type=int, default=8188, help="监听端口（默认 8188）")
    parser.add_argument("--ip", default="", help="手动指定局域网 IP（默认自动探测）")
    parser.add_argument("--state-dir", default=str(DEFAULT_STATE_DIR), help="隔离数据库与媒体目录")
    parser.add_argument("--reset", action="store_true", help="清空并重建隔离验收数据")
    args = parser.parse_args()

    if not (WEB_DIST / "index.html").is_file():
        print("未找到 web/dist/index.html，请先在 web/ 下执行 npm run build。", file=sys.stderr)
        sys.exit(1)

    lan_ip = args.ip.strip() or detect_lan_ip()
    site_url = f"http://{lan_ip}:{args.port}"
    state_dir = Path(args.state_dir).expanduser().resolve()
    db_path, uploads_dir, kv = ensure_state(state_dir, args.reset)
    first_boot = not db_path.exists()

    env = os.environ.copy()
    env.update({
        "APP_ENV": "development",
        "MAIL_BACKEND": "console",
        "MEDIA_STORAGE_BACKEND": "local",
        "RATELIMIT_STORAGE_URI": "memory://",
        "RATE_LIMIT_LOGIN": "60 per minute",
        "DATABASE_URL": f"sqlite+pysqlite:///{db_path}",
        "UPLOAD_ROOT": str(uploads_dir),
        "SITE_URL": site_url,
        "CORS_ORIGINS": f"{site_url},http://127.0.0.1:{args.port},http://localhost:{args.port}",
        "SECRET_KEY": kv["SECRET_KEY"],
        "JWT_SECRET_KEY": kv["JWT_SECRET_KEY"],
        "SPARK_WORKER_LOCK": str(state_dir / "spark-worker.lock"),
    })
    os.environ.update(env)

    if first_boot:
        print("初始化隔离 SQLite 与演示数据...")
        subprocess.run([sys.executable, "-m", "flask", "--app", "run.py", "db", "upgrade"], cwd=API_DIR, env=env, check=True)
        subprocess.run(
            [
                sys.executable, "-m", "flask", "--app", "run.py", "create-admin",
                "--username", "qa_author",
                "--nickname", "映墨验收",
                "--email", "qa@example.com",
                "--password", kv["QA_PASSWORD"],
            ],
            cwd=API_DIR,
            env=env,
            check=True,
        )
        subprocess.run([sys.executable, "scripts/seed_demo.py"], cwd=API_DIR, env=env, check=True)

    sys.path.insert(0, str(API_DIR))
    from app import create_app
    from flask import request, send_file

    app = create_app("development")
    draft_ids = seed_long_drafts(app)

    @app.before_request
    def serve_precompressed_assets():
        path = request.path
        if not path.startswith("/assets/") or not path.endswith((".js", ".css", ".svg")):
            return None
        accept = request.headers.get("Accept-Encoding", "")
        for enc, ext in (("br", ".br"), ("gzip", ".gz")):
            if enc not in accept:
                continue
            candidate = (WEB_DIST / (path[1:] + ext)).resolve()
            if not candidate.is_relative_to(WEB_DIST / "assets") or not candidate.is_file():
                continue
            mime = {"js": "application/javascript", "css": "text/css", "svg": "image/svg+xml"}[path.rsplit(".", 1)[-1]]
            resp = send_file(candidate, mimetype=mime, max_age=31536000)
            resp.headers["Content-Encoding"] = enc
            resp.headers["Vary"] = "Accept-Encoding"
            return resp
        return None

    print("\n" + "=" * 60)
    print("映墨 · 实体手机局域网验收站已就绪（隔离数据，不影响本地开发库）")
    print("=" * 60)
    print(f"手机访问地址: {site_url}")
    print(f"写作后台入口: {site_url}/studio")
    print(f"验收作者账号: qa_author")
    print(f"验收作者密码: {kv['QA_PASSWORD']}")
    if draft_ids.get("long_lines"):
        print(f"1.6 万字短行草稿: {site_url}/studio/{draft_ids['long_lines']}")
    if draft_ids.get("long_para"):
        print(f"1.6 万字段落草稿: {site_url}/studio/{draft_ids['long_para']}")
    print(f"数据目录:     {state_dir}")
    print("-" * 60)
    print("提示：局域网 HTTP 下登录、写稿、传图、断网/锁屏恢复均可直接测；")
    print("仅「粘贴图片」(Clipboard API) 与 PWA 安装需在 HTTPS 环境测试。")
    print("按 Ctrl+C 停止服务。\n", flush=True)

    app.run(host=args.host, port=args.port, debug=False, use_reloader=False, threaded=True)


if __name__ == "__main__":
    main()
