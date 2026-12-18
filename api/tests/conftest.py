from pathlib import Path

import pytest
from flask_migrate import upgrade

from app import create_app
from app.extensions import db


@pytest.fixture
def app_config():
    """Extra settings for one test: parametrize ``app_config`` directly."""
    return {}


@pytest.fixture
def app(tmp_path, app_config):
    application = create_app(
        "development",
        config_overrides={
            "TESTING": True,
            "SECRET_KEY": "s0-local-tests-only-signing-key-not-for-deployment",
            "JWT_SECRET_KEY": "s0-local-tests-only-jwt-key-not-for-deployment",
            "SQLALCHEMY_DATABASE_URI": "sqlite://",
            "RATELIMIT_ENABLED": False,
            "RATELIMIT_STORAGE_URI": "memory://",
            "MEDIA_STORAGE_BACKEND": "local",
            "UPLOAD_ROOT": tmp_path / "media",
            "MAIL_BACKEND": "console",
            "SITE_URL": "http://127.0.0.1:5173",
            # 测试不连外网；要抓取的用例自己打开并替换网络层。
            "LINK_PREVIEW_FETCH": False,
            # 本机续火花 worker 在跑时会占住默认运行锁，测试改用临时目录里的锁。
            "SPARK_WORKER_LOCK": str(tmp_path / "spark-worker.lock"),
            **app_config,
        },
    )
    migrations = Path(__file__).resolve().parents[1] / "migrations"
    with application.app_context():
        upgrade(directory=str(migrations))

    yield application

    with application.app_context():
        db.engine.dispose()


@pytest.fixture
def client(app):
    return app.test_client(use_cookies=False)
