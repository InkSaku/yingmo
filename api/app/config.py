import os
import secrets
import sys
from datetime import timedelta
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _origins():
    value = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
    return tuple(x.strip() for x in value.split(",") if x.strip())


def _db_url(name, default):
    return os.getenv(name, default).strip()


class BaseConfig:
    APP_ENV = "development"
    DEBUG = False
    TESTING = False
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {"pool_pre_ping": True}

    SECRET_KEY = os.getenv("SECRET_KEY") or secrets.token_urlsafe(32)
    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY") or secrets.token_urlsafe(32)
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(minutes=int(os.getenv("JWT_ACCESS_TOKEN_EXPIRES_MINUTES", "15")))
    JWT_REFRESH_TOKEN_EXPIRES = timedelta(days=int(os.getenv("JWT_REFRESH_TOKEN_EXPIRES_DAYS", "30")))
    # 刚被轮换的 Refresh Token 在此秒数内再次出现（多标签页同时刷新、刷新响应因跳转丢失）时仍可换取新会话。
    JWT_REFRESH_REUSE_GRACE_SECONDS = int(os.getenv("JWT_REFRESH_REUSE_GRACE_SECONDS", "30"))
    JWT_TOKEN_LOCATION = ["headers", "cookies"]
    JWT_REFRESH_COOKIE_NAME = "yingmo_refresh_token"
    JWT_REFRESH_COOKIE_PATH = "/api/v1/auth"
    JWT_COOKIE_SAMESITE = "Lax"
    JWT_COOKIE_SECURE = False
    JWT_COOKIE_CSRF_PROTECT = True

    CORS_ORIGINS = _origins()
    RATELIMIT_STORAGE_URI = os.getenv("RATELIMIT_STORAGE_URI", "memory://")
    RATELIMIT_HEADERS_ENABLED = True
    RATELIMIT_DEFAULT = os.getenv("RATE_LIMIT_API", "300 per minute")
    RATE_LIMIT_LOGIN = os.getenv("RATE_LIMIT_LOGIN", "10 per minute")
    RATE_LIMIT_REFRESH = os.getenv("RATE_LIMIT_REFRESH", "30 per minute")
    RATE_LIMIT_UPLOAD = os.getenv("RATE_LIMIT_UPLOAD", "120 per hour")
    RATE_LIMIT_ACCOUNT_IP = os.getenv("RATE_LIMIT_ACCOUNT_IP", "10 per hour")
    RATE_LIMIT_ACCOUNT_EMAIL = os.getenv("RATE_LIMIT_ACCOUNT_EMAIL", "3 per hour")

    MAIL_BACKEND = os.getenv("MAIL_BACKEND", "console").strip().lower()
    MAIL_FROM = os.getenv("MAIL_FROM", "").strip()
    SMTP_HOST = os.getenv("SMTP_HOST", "").strip()
    SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USERNAME = os.getenv("SMTP_USERNAME", "")
    SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
    SMTP_USE_TLS = os.getenv("SMTP_USE_TLS", "true").lower() in {"true", "1", "yes"}
    SMTP_TIMEOUT_SECONDS = int(os.getenv("SMTP_TIMEOUT_SECONDS", "10"))

    UPLOAD_ROOT = Path(os.getenv("UPLOAD_ROOT", BASE_DIR / "uploads")).expanduser()
    MEDIA_STORAGE_BACKEND = os.getenv("MEDIA_STORAGE_BACKEND", "local").strip().lower()
    S3_BUCKET = os.getenv("S3_BUCKET", "").strip()
    S3_PREFIX = os.getenv("S3_PREFIX", "yingmo-media").strip()
    S3_ENDPOINT_URL = os.getenv("S3_ENDPOINT_URL", "").strip()
    S3_REGION = os.getenv("S3_REGION", "").strip()
    S3_ACCESS_KEY_ID = os.getenv("S3_ACCESS_KEY_ID", "").strip()
    S3_SECRET_ACCESS_KEY = os.getenv("S3_SECRET_ACCESS_KEY", "").strip()
    IMAGE_MAX_BYTES = int(os.getenv("IMAGE_MAX_BYTES", str(15 * 1024 * 1024)))
    MAX_CONTENT_LENGTH = int(os.getenv("MAX_CONTENT_LENGTH", str(32 * 1024 * 1024)))
    # 文章附件单个上限（D-179）。只有附件上传接口放宽请求体，其余接口仍按 MAX_CONTENT_LENGTH。
    FILE_MAX_BYTES = int(os.getenv("FILE_MAX_BYTES", str(50 * 1024 * 1024)))
    # 写作后台抓取正文链接的标题与小图（D-180）；关掉后只显示域名和网址。
    LINK_PREVIEW_FETCH = os.getenv("LINK_PREVIEW_FETCH", "true").lower() in {"true", "1", "yes"}
    # 本机开着代理的 fake-ip 模式时，公网域名会解析到 198.18.0.0/15，只在本地 .env 放行；线上留空。
    LINK_PREVIEW_EXTRA_NETWORKS = os.getenv("LINK_PREVIEW_EXTRA_NETWORKS", "")
    SITE_URL = os.getenv("SITE_URL", "http://localhost:5173").rstrip("/")
    WEB_DIST_DIR = BASE_DIR.parent / "web" / "dist"
    # 宋体按需子集（D-182）：从构建产物的原分片切出页面用到的字，缓存在本机磁盘。
    FONT_SUBSET_CACHE_DIR = Path(os.getenv("FONT_SUBSET_CACHE_DIR", BASE_DIR / "instance" / "font-subsets")).expanduser()
    FONT_SUBSET_CACHE_MAX_MB = int(os.getenv("FONT_SUBSET_CACHE_MAX_MB", "256"))
    RATE_LIMIT_FONT_SUBSET = os.getenv("RATE_LIMIT_FONT_SUBSET", "240 per minute")
    FONT_SUBSET_MAX_CONCURRENCY = max(1, int(os.getenv("FONT_SUBSET_MAX_CONCURRENCY", "2")))
    FONT_SUBSET_QUEUE_TIMEOUT_SECONDS = float(os.getenv("FONT_SUBSET_QUEUE_TIMEOUT_SECONDS", "5"))
    TRUST_PROXY_COUNT = int(os.getenv("TRUST_PROXY_COUNT", "0"))

    SPARK_CREDENTIAL_KEY = os.getenv("SPARK_CREDENTIAL_KEY", "").strip()
    SPARK_WORKER_LOCK = os.getenv("SPARK_WORKER_LOCK", str(BASE_DIR / "instance" / "spark-worker.lock"))
    SPARK_LOGIN_HEADLESS = os.getenv("SPARK_LOGIN_HEADLESS", "true").lower() in {"true", "1", "yes"}
    SPARK_TASK_TIMEOUT_SECONDS = int(os.getenv("SPARK_TASK_TIMEOUT_SECONDS", "1200"))

    @classmethod
    def database_uri(cls):
        return _db_url("DATABASE_URL", "sqlite+pysqlite:///yingmo_dev.db")


class DevelopmentConfig(BaseConfig):
    APP_ENV = "development"
    DEBUG = True
    if "SPARK_LOGIN_HEADLESS" not in os.environ:
        SPARK_LOGIN_HEADLESS = sys.platform not in {"darwin", "win32"}


class ProductionConfig(BaseConfig):
    APP_ENV = "production"
    JWT_COOKIE_SECURE = True
    SECRET_KEY = os.getenv("SECRET_KEY")
    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY")

    @classmethod
    def database_uri(cls):
        url = _db_url("DATABASE_URL", "")
        if not url.startswith("mysql+pymysql://"):
            raise RuntimeError("Production DATABASE_URL must use mysql+pymysql://")
        if "charset=utf8mb4" not in url.lower():
            raise RuntimeError("Production DATABASE_URL must include charset=utf8mb4")
        return url

    @classmethod
    def validate(cls, app):
        problems = []
        for key in ("SECRET_KEY", "JWT_SECRET_KEY"):
            value = app.config.get(key)
            if not isinstance(value, str) or len(value.encode("utf-8")) < 32:
                problems.append(f"{key} must be at least 32 bytes")
        if app.config.get("SECRET_KEY") == app.config.get("JWT_SECRET_KEY"):
            problems.append("SECRET_KEY and JWT_SECRET_KEY must differ")
        origins = app.config.get("CORS_ORIGINS", ())
        if not origins or "*" in origins:
            problems.append("CORS_ORIGINS must be explicit in production")
        if str(app.config.get("RATELIMIT_STORAGE_URI", "")).startswith("memory://"):
            problems.append("RATELIMIT_STORAGE_URI must use shared storage in production")
        if app.config["MAIL_BACKEND"] != "smtp":
            problems.append("MAIL_BACKEND must be smtp in production")
        if app.config["SMTP_PORT"] != 465 and not app.config["SMTP_USE_TLS"]:
            problems.append("SMTP must use TLS in production")
        if app.config.get("MEDIA_STORAGE_BACKEND") != "s3":
            problems.append("MEDIA_STORAGE_BACKEND must be s3 in production")
        elif not app.config.get("S3_BUCKET"):
            problems.append("S3_BUCKET is required when MEDIA_STORAGE_BACKEND=s3")
        site_url = urlsplit(str(app.config.get("SITE_URL", "")))
        if site_url.scheme.lower() != "https" or not site_url.netloc:
            problems.append("SITE_URL must be an absolute https URL in production")
        elif (
            site_url.username
            or site_url.password
            or site_url.query
            or site_url.fragment
            or site_url.path not in ("", "/")
        ):
            problems.append("SITE_URL must be a credential-free https origin")
        if problems:
            raise RuntimeError("Invalid production configuration: " + "; ".join(problems))


CONFIGS = {
    "development": DevelopmentConfig,
    "production": ProductionConfig,
}


def get_config(name):
    try:
        return CONFIGS[name]
    except KeyError as exc:
        raise ValueError(f"Unsupported APP_ENV: {name}") from exc
