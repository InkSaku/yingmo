from pathlib import Path
from unittest.mock import Mock

import pytest
from flask_migrate import upgrade

from app import create_app
from app.extensions import db


@pytest.fixture
def mailer():
    return Mock(spec=["send"])


@pytest.fixture
def app(tmp_path, mailer):
    application = create_app(
        "development",
        config_overrides={
            "TESTING": True,
            "SECRET_KEY": "s0-local-tests-only-signing-key-not-for-deployment",
            "JWT_SECRET_KEY": "s0-local-tests-only-jwt-key-not-for-deployment",
            "SQLALCHEMY_DATABASE_URI": "sqlite://",
            "RATELIMIT_ENABLED": False,
            "RATELIMIT_STORAGE_URI": "memory://",
            "REGISTRATION_INVITE_CODE": "test-invite",
            "MEDIA_STORAGE_BACKEND": "local",
            "UPLOAD_ROOT": tmp_path / "media",
            "MAIL_BACKEND": "console",
            "SITE_URL": "http://127.0.0.1:5173",
        },
    )
    application.extensions["yingmo_mailer"] = mailer
    migrations = Path(__file__).resolve().parents[1] / "migrations"
    with application.app_context():
        upgrade(directory=str(migrations))

    yield application

    with application.app_context():
        db.engine.dispose()


@pytest.fixture
def client(app):
    return app.test_client(use_cookies=False)
