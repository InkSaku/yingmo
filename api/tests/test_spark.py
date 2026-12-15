from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import hashlib
from io import BytesIO
import json
from pathlib import Path
from threading import Barrier
from uuid import uuid4
from zipfile import ZipFile

from cryptography.fernet import Fernet
from flask_migrate import upgrade
from PIL import Image
import pytest

from app import create_app
from app.backup import create_backup, restore_backup, verify_backup
from app.extensions import db
from app.models import SparkAccount, SparkDelivery, SparkJob, SparkLoginSession, SparkNotification, User
from app.models.spark import now_utc
from app.spark.executor import Cancelled, execute_job, mark_intent, reserve_delivery
from app.spark.lock import worker_lock
from app.spark.login_browser import identity_profile
from app.spark.login_session import claim_login, run_login
from app.spark.service import schedule_due, selected_contacts
from app.spark.worker import claim_job, recover_interrupted


SPARK = "/api/v1/spark"
PASSWORD = "local-spark-test-password"


@pytest.fixture
def spark_app(tmp_path):
    app = create_app("development", config_overrides={
        "TESTING": True,
        "SQLALCHEMY_DATABASE_URI": f"sqlite:///{tmp_path / 'spark.sqlite'}",
        "SPARK_CREDENTIAL_KEY": Fernet.generate_key(),
        "SPARK_WORKER_LOCK": str(tmp_path / "spark.lock"),
        "RATELIMIT_STORAGE_URI": "memory://",
        "MEDIA_STORAGE_BACKEND": "local",
        "UPLOAD_ROOT": tmp_path / "media",
        "MAIL_BACKEND": "console",
    })
    with app.app_context():
        upgrade(directory=str(Path(__file__).resolve().parents[1] / "migrations"))
        for name in ("xiaoyu", "xiaolin"):
            user = User(
                username=name, username_normalized=name, nickname=name,
                email=f"{name}@example.test", email_normalized=f"{name}@example.test",
                email_verified_at=datetime.now(timezone.utc),
            )
            user.set_password(PASSWORD)
            db.session.add(user)
        db.session.commit()
    yield app
    with app.app_context():
        db.engine.dispose()


def data(response, status=200):
    body = response.get_json()
    assert response.status_code == status, body
    assert body["ok"]
    return body["data"]


def login(client, username):
    token = data(client.post("/api/v1/auth/login", json={
        "identifier": username, "password": PASSWORD,
    }))["access_token"]
    return {"Authorization": f"Bearer {token}"}


def browser_state(uid):
    return {"cookies": [
        {"name": "sessionid", "value": "test-session-only", "domain": ".douyin.com", "path": "/"},
        {"name": "uid_tt", "value": uid, "domain": ".douyin.com", "path": "/"},
    ], "origins": []}


def import_state(client, headers, uid="first-account"):
    return data(client.post(f"{SPARK}/credentials", headers=headers, data={
        "file": (BytesIO(json.dumps(browser_state(uid)).encode()), "state.json"),
    }))


def queue_job(client, headers, kind, request_id=None):
    return client.post(f"{SPARK}/jobs", headers=headers, json={
        "kind": kind, "request_id": request_id or str(uuid4()),
    })


class Platform:
    def __init__(self, names=("阿宁",)):
        self.contacts = [{"name": name, "conversation_id": f"conversation-{index}", "streak": "8 天"}
                         for index, name in enumerate(names)]
        self.sent = []

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return None

    def sync(self):
        return "succeeded", self.contacts

    def send(self, contact, message, dry_run, before_send):
        if not dry_run:
            before_send()
            self.sent.append((contact["display_name"], message))
        return "succeeded", "本地模拟通过"


def work_once(app, platform):
    with app.app_context():
        job = claim_job()
        assert job is not None
        job_id = job.id
        execute_job(job_id, lambda _: platform, sleep=lambda _: None)
        return db.session.get(SparkJob, job_id).to_dict()


def checked_plan(app, client, headers, platform):
    import_state(client, headers)
    job = data(queue_job(client, headers, "sync"), 202)
    assert work_once(app, platform)["id"] == job["id"]
    overview = data(client.get(SPARK, headers=headers))
    data(client.put(f"{SPARK}/contacts", headers=headers, json={
        "entries": [{"id": contact["id"], "selected": True} for contact in overview["contacts"]],
    }))
    data(client.put(f"{SPARK}/config", headers=headers, json={
        "messages": ["早安"], "schedule_time": "09:00", "jitter_minutes": 0,
    }))
    assert client.put(f"{SPARK}/config", headers=headers, json={"auto_run_enabled": True}).status_code == 409
    data(queue_job(client, headers, "dry_run"), 202)
    assert work_once(app, platform)["status"] == "succeeded"
    assert platform.sent == []
    enabled = data(client.put(f"{SPARK}/config", headers=headers, json={"auto_run_enabled": True}))
    assert enabled["validation_ready"] and enabled["step_progress"]["completed"] == [True] * 4
    return enabled


def test_unbound_summary_and_login_return(spark_app, monkeypatch):
    client = spark_app.test_client()
    for endpoint in ("", "/summary", "/login-helper", "/notifications", "/notifications/unread-count"):
        assert client.get(f"{SPARK}{endpoint}").status_code == 401
    headers = login(client, "xiaoyu")
    assert data(client.get(f"{SPARK}/summary", headers=headers)) == {"bound": False}
    with spark_app.app_context():
        assert db.session.scalar(db.select(db.func.count(SparkAccount.user_id))) == 0
    document = client.get("/tools/spark")
    assert document.status_code == 200
    assert "续火花 · 映墨" in document.get_data(as_text=True)
    assert "no-store" in document.headers["Cache-Control"]

    messages = []
    monkeypatch.setattr("app.auth.account.send_account_mail", lambda *args: messages.append(args))
    response = client.post("/api/v1/auth/register", json={
        "email": "spark-reader@example.test", "next": "/tools/spark#spark-history",
    })
    assert response.status_code == 202
    assert "next=%2Ftools%2Fspark%23spark-history" in messages[0][2]


def test_qr_confirmation_and_verification_stay_with_owner(spark_app):
    client = spark_app.test_client()
    first, second = login(client, "xiaoyu"), login(client, "xiaolin")
    new_login = lambda headers, **fields: data(client.post(f"{SPARK}/login-sessions", headers=headers, json=fields), 202)
    old = new_login(first)
    assert new_login(first)["id"] == old["id"]
    session_id = new_login(first, force_new=True)["id"]
    route = f"{SPARK}/login-sessions/{session_id}"
    assert client.get(f"{SPARK}/login-sessions/{old['id']}/qr", headers=first).status_code == 409
    for action in ("qr", "verification"):
        assert client.get(f"{route}/{action}", headers=second).status_code == 404
    for action in ("confirm", "cancel", "interaction"):
        assert client.post(f"{route}/{action}", headers=second, json={}).status_code == 404

    image = BytesIO()
    Image.new("RGB", (2, 2), "white").save(image, format="PNG")
    png = image.getvalue()
    state = browser_state("扫码关联账号")

    def observe(qr, status, check):
        qr(png)
        response = client.get(f"{route}/qr", headers=first)
        assert response.status_code == 200 and response.data == png
        assert response.mimetype == "image/png" and "no-store" in response.headers["Cache-Control"]
        status("verifying")
        status("verification_preview", {"image": png, "revision": "first-preview"})
        preview = client.get(f"{route}/verification", headers=first)
        assert preview.data == png and preview.headers["X-Spark-Revision"] == "first-preview"
        action = {"type": "text", "text": "123456"}
        assert client.post(f"{route}/interaction", headers=first, json={
            "revision": "outdated", "sequence": 0, "action": action,
        }).status_code == 409
        applied = data(client.post(f"{route}/interaction", headers=first, json={
            "revision": "first-preview", "sequence": 0, "action": action,
        }), 202)
        assert applied == {"sequence": 1}
        assert check() == {"revision": "first-preview", "action": action}
        assert check() is None
        return state, identity_profile(state)

    with spark_app.app_context():
        assert claim_login().id == session_id
        run_login(session_id, observer=observe)
        session = db.session.get(SparkLoginSession, session_id)
        assert session.status == "awaiting_confirmation", session.reason
        assert session.qr_ciphertext is None and session.verification_ciphertext is None
    for _ in range(2):
        overview = data(client.post(f"{route}/confirm", headers=first))
        assert len(overview["jobs"]) == 1 and overview["jobs"][0]["source"] == "auto_bind"
    assert data(client.get(f"{SPARK}/summary", headers=second)) == {"bound": False}
    with spark_app.app_context():
        session = db.session.get(SparkLoginSession, session_id)
        account = db.session.get(SparkAccount, session.account_id)
        assert session.candidate_ciphertext is None and session.interaction_ciphertext is None
        assert account.credential_revision == 1
        assert "test-session-only" not in account.credential_ciphertext
        assert db.session.scalar(db.select(db.func.count(SparkAccount.user_id))) == 1


def test_send_retries_are_idempotent_and_notifications_are_private(spark_app):
    client = spark_app.test_client()
    first, second = login(client, "xiaoyu"), login(client, "xiaolin")
    platform = Platform()
    overview = checked_plan(spark_app, client, first, platform)
    other_contact = client.put(f"{SPARK}/contacts", headers=second, json={
        "entries": [{"id": overview["contacts"][0]["id"], "selected": False}],
    })
    assert other_contact.status_code == 404

    request_id = str(uuid4())
    job = data(queue_job(client, first, "send", request_id), 202)
    assert data(queue_job(client, first, "send", request_id), 202)["id"] == job["id"]
    assert client.post(f"{SPARK}/jobs/{job['id']}/cancel", headers=second).status_code == 404
    assert work_once(spark_app, platform)["status"] == "succeeded"
    assert platform.sent == [("阿宁", "早安")]
    assert data(queue_job(client, first, "send", request_id), 202)["status"] == "succeeded"
    assert data(client.get(f"{SPARK}/summary", headers=first))["delivered_today"] == 1
    data(queue_job(client, first, "send"), 202)
    assert work_once(spark_app, platform)["status"] == "skipped"
    assert platform.sent == [("阿宁", "早安")]

    notifications = data(client.get(f"{SPARK}/notifications", headers=first))
    assert len(notifications) == 2
    assert notifications[1]["job_id"] == job["id"]
    assert data(client.get(f"{SPARK}/notifications", headers=second)) == []
    assert data(client.get(f"{SPARK}/notifications/unread-count", headers=first)) == {"unread_count": 2}
    mark_path = f"{SPARK}/notifications/{notifications[1]['id']}/read"
    assert client.post(mark_path, headers=second).status_code == 404
    read = data(client.post(mark_path, headers=first))
    assert read["is_read"]
    assert data(client.post(mark_path, headers=first))["read_at"] == read["read_at"]
    assert data(client.post(f"{SPARK}/notifications/read-all", headers=first)) == {"updated_count": 1}
    assert data(client.get(f"{SPARK}/notifications/unread-count", headers=first)) == {"unread_count": 0}


def test_reconnect_retains_choices_and_rebinding_clears_them(spark_app):
    client = spark_app.test_client()
    headers = login(client, "xiaoyu")
    checked_plan(spark_app, client, headers, Platform())
    old_job = data(queue_job(client, headers, "send"), 202)
    invalid_state = {**browser_state("intrinsic"), "origins": [{"origin": "https://[broken"}]}
    invalid = client.post(f"{SPARK}/credentials", headers=headers, data={
        "file": (BytesIO(json.dumps(invalid_state).encode()), "state.json"),
    })
    assert invalid.status_code == 422
    assert data(client.get(SPARK, headers=headers))["jobs"][0]["status"] == "queued"

    same = import_state(client, headers)
    assert same["contacts"][0]["selected"] and same["account_profile"]["plan_was_enabled"]
    assert not same["config"]["auto_run_enabled"] and not same["validation_ready"]
    assert same["jobs"][0]["id"] == old_job["id"] and same["jobs"][0]["status"] == "cancelled"
    swapped = import_state(client, headers, uid="different-account")
    assert swapped["contacts"] == [] and not swapped["account_profile"]["plan_was_enabled"]
    open_session = data(client.post(f"{SPARK}/login-sessions", headers=headers, json={}), 202)
    unbound = data(client.delete(f"{SPARK}/credentials", headers=headers))
    assert not unbound["bound"] and unbound["login_session"] is None
    assert client.post(f"{SPARK}/login-sessions/{open_session['id']}/confirm", headers=headers).status_code == 409


def test_harvest_and_same_day_renames_preserve_the_check_and_delivery(spark_app):
    class PlatformWithHarvest(Platform):
        def harvest(self):
            return "succeeded", {"test-short-id": {"nickname": "阿宁", "user_id": "test-user"}}

    client = spark_app.test_client()
    headers = login(client, "xiaoyu")
    platform = PlatformWithHarvest()
    ready = checked_plan(spark_app, client, headers, platform)
    contact_id = ready["contacts"][0]["id"]
    data(queue_job(client, headers, "send"), 202)
    assert work_once(spark_app, platform)["status"] == "succeeded"

    data(queue_job(client, headers, "harvest"), 202)
    assert work_once(spark_app, platform)["status"] == "succeeded"
    after_harvest = data(client.get(SPARK, headers=headers))
    assert after_harvest["validation_ready"] and after_harvest["next_run_at"] == ready["next_run_at"]
    assert after_harvest["contacts"][0]["short_id"] == "test-short-id"
    for name in ("阿宁的新名字", "又改的名字"):
        platform.contacts[0]["name"] = name
        data(queue_job(client, headers, "sync"), 202)
        assert work_once(spark_app, platform)["status"] == "succeeded"

    after_rename = data(client.get(SPARK, headers=headers))
    assert after_rename["validation_ready"]
    contact, = after_rename["contacts"]
    assert contact["id"] == contact_id and contact["display_name"] == "又改的名字"
    assert contact["selected"] and contact["delivered_today"]
    assert data(client.get(f"{SPARK}/summary", headers=headers))["delivered_today"] == 1
    data(queue_job(client, headers, "send"), 202)
    assert work_once(spark_app, platform)["status"] == "skipped"
    assert len(platform.sent) == 1


def test_claim_is_atomic_and_cancelled_work_is_not_executed(spark_app):
    client = spark_app.test_client()
    headers = login(client, "xiaoyu")
    platform = Platform()
    checked_plan(spark_app, client, headers, platform)
    job = data(queue_job(client, headers, "send"), 202)
    barrier = Barrier(2, timeout=5)

    def claim():
        with spark_app.app_context():
            barrier.wait()
            claimed = claim_job()
            return claimed.id if claimed else None

    with ThreadPoolExecutor(max_workers=2) as pool:
        outcomes = list(pool.map(lambda _: claim(), range(2)))
    assert outcomes.count(job["id"]) == 1 and outcomes.count(None) == 1
    assert data(client.post(f"{SPARK}/jobs/{job['id']}/cancel", headers=headers))["cancel_requested"]
    with spark_app.app_context():
        execute_job(job["id"], lambda _: platform, sleep=lambda _: None)
        assert db.session.get(SparkJob, job["id"]).status == "cancelled"
        assert db.session.scalar(db.select(db.func.count(SparkNotification.id))) == 1
    assert platform.sent == []


def test_retries_target_only_pre_send_failures(spark_app):
    class PartlyFailedPlatform(Platform):
        def send(self, contact, message, dry_run, before_send):
            if dry_run:
                return super().send(contact, message, dry_run, before_send)
            if contact["display_name"] == "阿宁":
                return "failed", "无法定位输入框"
            before_send()
            raise RuntimeError("Simulate a disconnect after the permanent send boundary")

    client = spark_app.test_client()
    headers = login(client, "xiaoyu")
    platform = PartlyFailedPlatform(("阿宁", "阿若"))
    checked_plan(spark_app, client, headers, platform)
    task = data(queue_job(client, headers, "send"), 202)
    result = work_once(spark_app, platform)
    assert result["status"] == "unknown"
    with spark_app.app_context():
        retry = db.session.scalar(db.select(SparkJob).where(SparkJob.source == "retry"))
        assert retry.payload["only_names"] == ["阿宁"]
        assert retry.scheduled_at > db.session.get(SparkJob, task["id"]).finished_at + timedelta(minutes=44)
        deliveries = db.session.scalars(db.select(SparkDelivery)).all()
        assert {delivery.display_name: delivery.status for delivery in deliveries} == {
            "阿宁": "failed", "阿若": "unknown",
        }
    assert data(client.get(f"{SPARK}/summary", headers=headers))["delivered_today"] == 0


def test_restart_preserves_uncertain_delivery_and_rechecks_account(spark_app):
    client = spark_app.test_client()
    headers = login(client, "xiaoyu")
    platform = Platform()
    checked_plan(spark_app, client, headers, platform)
    job_id = data(queue_job(client, headers, "send"), 202)["id"]
    with spark_app.app_context():
        job = claim_job()
        account_id = job.account_id
        account = db.session.get(SparkAccount, account_id)
        delivery_id = reserve_delivery(job, selected_contacts(account)[0], "consumer")
        db.session.commit()
        mark_intent(job_id, delivery_id, 1)
        for _ in range(2):
            recover_interrupted()
        assert db.session.get(SparkJob, job_id).status == "unknown"
        assert db.session.get(SparkDelivery, delivery_id).status == "unknown"
        assert db.session.scalar(db.select(db.func.count(SparkNotification.id))) == 1
    data(queue_job(client, headers, "send"), 202)
    assert work_once(spark_app, platform)["status"] == "skipped"
    assert platform.sent == []

    queued_id = data(queue_job(client, headers, "send"), 202)["id"]
    with spark_app.app_context():
        db.session.get(User, account_id).status = "deactivated"
        db.session.commit()
    assert client.get(SPARK, headers=headers).status_code == 403
    assert work_once(spark_app, platform)["status"] == "cancelled"
    assert platform.sent == []
    with spark_app.app_context():
        assert db.session.get(SparkJob, queued_id).status == "cancelled"


def test_schedules_use_beijing_days_and_keep_weekly_work_when_pausing(spark_app):
    client = spark_app.test_client()
    headers = login(client, "xiaoyu")
    checked_plan(spark_app, client, headers, Platform())
    now = datetime(2026, 11, 29, 16, 2)  # 00:02 Beijing time on Nov 30.
    with spark_app.app_context():
        account = db.session.scalar(db.select(SparkAccount))
        account.next_run_at = now - timedelta(minutes=5)
        account.next_harvest_at = now - timedelta(minutes=1)
        db.session.commit()
        schedule_due(now)
        assert db.session.scalar(db.select(SparkJob).where(SparkJob.source == "daily")) is None
        weekly = db.session.scalar(db.select(SparkJob).where(SparkJob.source == "weekly"))
        assert weekly.local_day == "2026-11-30"
        account.next_run_at = now - timedelta(minutes=1)
        db.session.commit()
        schedule_due(now)
        schedule_due(now)
        daily = db.session.scalars(db.select(SparkJob).where(SparkJob.source == "daily")).all()
        assert len(daily) == 1 and daily[0].local_day == "2026-11-30"
        daily_id, weekly_id = daily[0].id, weekly.id

    data(client.put(f"{SPARK}/config", headers=headers, json={"auto_run_enabled": False}))
    with spark_app.app_context():
        assert db.session.get(SparkJob, daily_id).status == "cancelled"
        assert db.session.get(SparkJob, weekly_id).status == "queued"


def test_cross_day_intent_stops_before_send(spark_app, monkeypatch):
    client = spark_app.test_client()
    headers = login(client, "xiaoyu")
    checked_plan(spark_app, client, headers, Platform())
    task = data(queue_job(client, headers, "send"), 202)
    with spark_app.app_context():
        job = claim_job()
        account = db.session.get(SparkAccount, job.account_id)
        delivery_id = reserve_delivery(job, selected_contacts(account)[0], "consumer")
        db.session.commit()
        next_day = datetime.fromisoformat(task["local_day"]) + timedelta(days=1)
        monkeypatch.setattr("app.spark.executor.local_now", lambda: next_day)
        with pytest.raises(Cancelled):
            mark_intent(job.id, delivery_id, 1)
        assert db.session.get(SparkDelivery, delivery_id).status == "checking"
        recover_interrupted()
        assert db.session.get(SparkDelivery, delivery_id).status == "failed"


def test_backup_restore_clears_active_work_and_accepts_pre_spark_backup(spark_app, tmp_path):
    client = spark_app.test_client()
    headers = login(client, "xiaoyu")
    checked_plan(spark_app, client, headers, Platform())
    data(queue_job(client, headers, "send"), 202)
    data(client.post(f"{SPARK}/login-sessions", headers=headers, json={}), 202)
    snapshot, previous = tmp_path / "current.zip", tmp_path / "before-spark.zip"
    with spark_app.app_context():
        job = claim_job()
        job_id = job.id
        account = db.session.get(SparkAccount, job.account_id)
        delivery_id = reserve_delivery(job, selected_contacts(account)[0], "consumer")
        db.session.commit()
        mark_intent(job_id, delivery_id, 1)
        create_backup(snapshot)
        with worker_lock(spark_app.config["SPARK_WORKER_LOCK"]), pytest.raises(ValueError, match="运行锁"):
            restore_backup(snapshot)
        restore_backup(snapshot)
        assert db.session.get(SparkJob, job_id).status == "unknown"
        assert db.session.get(SparkDelivery, delivery_id).status == "unknown"
        assert db.session.scalar(db.select(db.func.count(SparkLoginSession.id))) == 0
        account = db.session.scalar(db.select(SparkAccount))
        assert account.credential_ciphertext and account.next_run_at is None
        assert not account.config["auto_run_enabled"]

        with ZipFile(snapshot) as current, ZipFile(previous, "w") as old:
            database = json.loads(current.read("database.json"))
            database["version"] = 1
            database["tables"] = [table for table in database["tables"] if not table["name"].startswith("spark_")]
            content = json.dumps(database).encode()
            old.writestr("database.json", content)
            old.writestr("checksums.json", json.dumps({"database.json": hashlib.sha256(content).hexdigest()}))
        assert verify_backup(previous)["tables"] == len(database["tables"])
        restore_backup(previous)
        assert db.session.scalar(db.select(db.func.count(User.id))) == 2
        assert db.session.scalar(db.select(db.func.count(SparkAccount.user_id))) == 0


def test_chat_list_keeps_one_entry_when_the_nickname_loads_late():
    from app.spark.vendor.automation import _merge_extracted

    merged = _merge_extracted([
        {"name": "93283148027", "streak": "", "conversation_id": "c-1", "peer_id": "sec-1"},
        {"name": "阿宁", "streak": "12", "conversation_id": "c-1", "peer_id": "sec-1"},
        {"name": "4362499536198766", "streak": "3", "conversation_id": "c-2", "peer_id": "sec-2"},
        {"name": "小林", "streak": "", "conversation_id": "c-3", "peer_id": "sec-3"},
        {"name": "小林", "streak": "", "conversation_id": "c-4", "peer_id": "sec-4"},
        {"name": "阿若", "streak": "5", "conversation_id": "", "peer_id": ""},
        {"name": "阿若", "streak": "", "conversation_id": "c-5", "peer_id": ""},
    ])
    by_name = {entry["name"]: entry for entry in merged}
    assert set(by_name) == {"阿宁", "4362499536198766", "小林", "阿若"}
    assert by_name["阿宁"]["conversation_id"] == "c-1" and by_name["阿宁"]["streak"] == "12"
    # Two different people with one name lose their ids; sending refuses the ambiguity.
    assert by_name["小林"]["duplicate"] and not by_name["小林"]["conversation_id"]
    assert by_name["阿若"]["conversation_id"] == "c-5" and by_name["阿若"]["streak"] == "5"


def test_sync_folds_records_of_one_friend_and_keeps_the_choice(spark_app):
    client = spark_app.test_client()
    headers = login(client, "xiaoyu")
    import_state(client, headers)
    platform = Platform()
    # An earlier sync read the numeric id before the nickname loaded.
    platform.contacts = [
        {"name": "93283148027", "conversation_id": "c-1", "peer_id": "sec-1", "streak": ""},
        {"name": "阿若", "conversation_id": "c-2", "peer_id": "sec-2", "streak": "3 天"},
    ]
    data(queue_job(client, headers, "sync"), 202)
    work_once(spark_app, platform)
    platform.contacts = [{"name": "阿宁", "conversation_id": "c-1", "peer_id": "sec-1", "streak": "9 天"},
                         platform.contacts[1]]
    with spark_app.app_context():
        # Records left behind by the old merge: the same conversation under two names.
        from app.models import SparkContact
        rows = {c.display_name: c for c in db.session.scalars(db.select(SparkContact))}
        twin = SparkContact(account_id=rows["阿若"].account_id, display_name="阿宁", selected=True,
                            selected_order=0, profile={**rows["93283148027"].profile, "short_id": "aning"})
        db.session.add(twin)
        db.session.commit()
    data(queue_job(client, headers, "sync"), 202)
    assert work_once(spark_app, platform)["status"] == "succeeded"

    contacts = data(client.get(SPARK, headers=headers))["contacts"]
    assert sorted(c["display_name"] for c in contacts) == ["阿宁", "阿若"]
    aning = next(c for c in contacts if c["display_name"] == "阿宁")
    assert aning["selected"] and aning["short_id"] == "aning" and aning["streak_days"] == 9
    assert not aning.get("renamed_from")


def test_sending_follows_a_rename_and_harvest_links_by_sec_uid(spark_app):
    from app.spark.context import report_progress

    class RenamingPlatform(Platform):
        def __init__(self):
            super().__init__()
            self.contacts[0]["peer_id"] = "sec-aning"
            self.listing = None
            self.progress = []

        def sync(self):
            report_progress(stage="scan", found=1)
            with spark_app.app_context():
                job = db.session.scalar(db.select(SparkJob).where(SparkJob.status == "running"))
                self.progress.append(job.result.get("progress"))
            return super().sync()

        def chat_contacts(self):
            return "succeeded", self.listing or self.contacts

        def harvest(self):
            return "succeeded", {
                "aning_new_id": {"nickname": "宁宁", "user_id": "sec-aning"},
                "aruo": {"nickname": "阿若", "user_id": "sec-aruo"},
            }

    client = spark_app.test_client()
    headers = login(client, "xiaoyu")
    platform = RenamingPlatform()
    ready = checked_plan(spark_app, client, headers, platform)
    assert platform.progress[0] == {"stage": "scan", "found": 1}
    contact_id = ready["contacts"][0]["id"]

    # The friend renamed after the last sync; tonight's send finds them by identity.
    platform.listing = [{"name": "宁宁", "conversation_id": "conversation-0", "peer_id": "sec-aning", "streak": "9"}]
    data(queue_job(client, headers, "send"), 202)
    assert work_once(spark_app, platform)["status"] == "succeeded"
    assert platform.sent == [("宁宁", "早安")]
    after = data(client.get(SPARK, headers=headers))
    contact, = after["contacts"]
    assert contact["id"] == contact_id and contact["display_name"] == "宁宁"
    assert contact["renamed_from"] == "阿宁" and contact["delivered_today"]
    assert after["validation_ready"]

    # The harvest links the 抖音号 to that conversation instead of adding a stranger.
    data(queue_job(client, headers, "harvest"), 202)
    assert work_once(spark_app, platform)["status"] == "succeeded"
    contacts = {c["display_name"]: c for c in data(client.get(SPARK, headers=headers))["contacts"]}
    assert set(contacts) == {"宁宁", "阿若"}
    assert contacts["宁宁"]["short_id"] == "aning_new_id" and contacts["宁宁"]["id"] == contact_id
    assert not contacts["阿若"]["has_conversation"]


def test_plan_state_tracks_ready_pause_recheck_and_rebind(spark_app):
    client = spark_app.test_client()
    headers = login(client, "xiaoyu")
    platform = Platform()

    assert data(client.get(SPARK, headers=headers))["plan_state"] == "unbound"

    import_state(client, headers)
    assert data(client.get(SPARK, headers=headers))["plan_state"] == "needs_recheck"
    data(queue_job(client, headers, "sync"), 202)
    assert work_once(spark_app, platform)["status"] == "succeeded"
    overview = data(client.get(SPARK, headers=headers))
    data(client.put(f"{SPARK}/contacts", headers=headers, json={
        "entries": [{"id": contact["id"], "selected": True} for contact in overview["contacts"]],
    }))
    data(client.put(f"{SPARK}/config", headers=headers, json={
        "messages": ["早安"], "schedule_time": "09:00", "jitter_minutes": 0,
    }))
    assert data(client.get(SPARK, headers=headers))["plan_state"] == "needs_recheck"

    data(queue_job(client, headers, "dry_run"), 202)
    assert work_once(spark_app, platform)["status"] == "succeeded"
    ready = data(client.get(SPARK, headers=headers))
    assert ready["plan_state"] == "ready_to_enable"
    assert not ready["account_profile"]["plan_was_enabled"]

    enabled = data(client.put(f"{SPARK}/config", headers=headers, json={"auto_run_enabled": True}))
    assert enabled["plan_state"] == "enabled"

    paused = data(client.put(f"{SPARK}/config", headers=headers, json={"auto_run_enabled": False}))
    assert paused["plan_state"] == "paused"
    assert not paused["account_profile"]["plan_was_enabled"]
    reloaded = data(client.get(SPARK, headers=headers))
    assert reloaded["plan_state"] == "paused"

    # Changing non-validation fields while paused preserves paused state.
    rescheduled = data(client.put(f"{SPARK}/config", headers=headers, json={"schedule_time": "21:30"}))
    assert rescheduled["plan_state"] == "paused"

    # Changing validation-affecting fields requires a fresh check rather than staying paused.
    recheck = data(client.put(f"{SPARK}/config", headers=headers, json={"messages": ["晚安"], "auto_run_enabled": False}))
    assert recheck["plan_state"] == "needs_recheck"
    data(queue_job(client, headers, "dry_run"), 202)
    assert work_once(spark_app, platform)["status"] == "succeeded"
    assert data(client.get(SPARK, headers=headers))["plan_state"] == "ready_to_enable"

    # Re-enable, then reconnect same account: requires recheck first, then resumes as paused.
    assert data(client.put(f"{SPARK}/config", headers=headers, json={"auto_run_enabled": True}))["plan_state"] == "enabled"
    same = import_state(client, headers)
    assert same["plan_state"] == "needs_recheck"
    assert same["account_profile"]["plan_was_enabled"]
    data(queue_job(client, headers, "dry_run"), 202)
    assert work_once(spark_app, platform)["status"] == "succeeded"
    assert data(client.get(SPARK, headers=headers))["plan_state"] == "paused"

    # Reconnecting the same account while manually paused keeps the pause, and so does
    # reconnecting again before the previous reconnect was checked.
    assert import_state(client, headers)["plan_state"] == "needs_recheck"
    again = import_state(client, headers)
    assert again["plan_state"] == "needs_recheck"
    assert not again["account_profile"]["plan_was_enabled"]
    data(queue_job(client, headers, "dry_run"), 202)
    assert work_once(spark_app, platform)["status"] == "succeeded"
    assert data(client.get(SPARK, headers=headers))["plan_state"] == "paused"

    # Switching to a different account clears pause & reconnect flags.
    swapped = import_state(client, headers, uid="different-account")
    assert swapped["plan_state"] == "needs_recheck"
    assert not swapped["account_profile"]["plan_was_enabled"]
    data(queue_job(client, headers, "sync"), 202)
    assert work_once(spark_app, platform)["status"] == "succeeded"
    swapped_overview = data(client.get(SPARK, headers=headers))
    data(client.put(f"{SPARK}/contacts", headers=headers, json={
        "entries": [{"id": contact["id"], "selected": True} for contact in swapped_overview["contacts"]],
    }))
    data(queue_job(client, headers, "dry_run"), 202)
    assert work_once(spark_app, platform)["status"] == "succeeded"
    assert data(client.get(SPARK, headers=headers))["plan_state"] == "ready_to_enable"


def test_check_restores_plan_turned_off_for_recheck(spark_app):
    """改好友或问候要重新检查时，原先开着的每日自动发送在检查通过后自动开回来（D-184）。"""
    class Flaky(Platform):
        fail = False

        def send(self, contact, message, dry_run, before_send):
            if self.fail:
                return "failed", "无法定位输入框"
            return super().send(contact, message, dry_run, before_send)

    client = spark_app.test_client()
    headers = login(client, "xiaoyu")
    platform = Flaky(names=("阿宁", "小满"))
    enabled = checked_plan(spark_app, client, headers, platform)
    assert enabled["plan_state"] == "enabled" and not enabled["plan_resume_after_check"]
    ids = {contact["display_name"]: contact["id"] for contact in enabled["contacts"]}

    def pick(*names):
        return data(client.put(f"{SPARK}/contacts", headers=headers, json={
            "entries": [{"id": ids[name], "selected": name in names} for name in ids],
        }))

    def check(status="succeeded"):
        data(queue_job(client, headers, "dry_run"), 202)
        assert work_once(spark_app, platform)["status"] == status
        return data(client.get(SPARK, headers=headers))

    # 改好友：先关上每日自动发送，记下检查通过后要恢复；检查前再改问候也还记得。
    changed = pick("阿宁")
    assert changed["plan_state"] == "needs_recheck" and changed["plan_resume_after_check"]
    assert not changed["config"]["auto_run_enabled"] and changed["next_run_at"] is None
    again = data(client.put(f"{SPARK}/config", headers=headers, json={"messages": ["晚安"], "auto_run_enabled": False}))
    assert again["plan_state"] == "needs_recheck" and again["plan_resume_after_check"]

    # 检查没过不恢复，下一次通过再恢复；模拟检查不发任何消息。
    platform.fail = True
    failed = check("failed")
    assert failed["plan_state"] == "needs_recheck" and failed["plan_resume_after_check"]
    platform.fail = False
    restored = check()
    assert restored["plan_state"] == "enabled" and restored["config"]["auto_run_enabled"]
    assert restored["next_run_at"] and not restored["plan_resume_after_check"]
    assert platform.sent == []

    # 检查前亲手拨过开关，就以那一次为准。
    pick("阿宁", "小满")
    off = data(client.put(f"{SPARK}/config", headers=headers, json={"auto_run_enabled": False}))
    assert not off["plan_resume_after_check"]
    assert check()["plan_state"] == "ready_to_enable"

    # 手动暂停后改好友，检查通过后仍然关着。
    data(client.put(f"{SPARK}/config", headers=headers, json={"auto_run_enabled": True}))
    assert data(client.put(f"{SPARK}/config", headers=headers, json={"auto_run_enabled": False}))["plan_state"] == "paused"
    assert not pick("阿宁")["plan_resume_after_check"]
    assert not check()["config"]["auto_run_enabled"]

    # 后台兜底在检查失效时关掉计划，也记下要恢复。
    data(client.put(f"{SPARK}/config", headers=headers, json={"auto_run_enabled": True}))
    with spark_app.app_context():
        account = db.session.scalar(db.select(SparkAccount))
        account.validated_at = None
        db.session.commit()
        schedule_due()
    held = data(client.get(SPARK, headers=headers))
    assert not held["config"]["auto_run_enabled"] and held["plan_resume_after_check"]
    assert check()["plan_state"] == "enabled"

    # 今天的定时任务因改好友被取消，恢复后今天这一次照常排上，不被取消的那条挡住。
    now = now_utc()
    with spark_app.app_context():
        account = db.session.scalar(db.select(SparkAccount))
        account.next_run_at = now - timedelta(minutes=1)
        db.session.commit()
        schedule_due(now)
        cancelled_id = db.session.scalar(db.select(SparkJob.id).where(SparkJob.source == "daily"))
    pick("阿宁", "小满")
    assert check()["plan_state"] == "enabled"
    with spark_app.app_context():
        assert db.session.get(SparkJob, cancelled_id).status == "cancelled"
        account = db.session.scalar(db.select(SparkAccount))
        account.next_run_at = now - timedelta(minutes=1)
        db.session.commit()
        schedule_due(now)
        daily = db.session.scalars(db.select(SparkJob).where(SparkJob.source == "daily", SparkJob.status == "queued")).all()
        assert len(daily) == 1 and daily[0].id != cancelled_id


def test_worker_heartbeat_throttles_writes_within_interval(spark_app, monkeypatch):
    from app.spark import worker as spark_worker

    clock = [100.0]
    monkeypatch.setattr(spark_worker.time, "monotonic", lambda: clock[0])
    monkeypatch.setattr(spark_worker, "_last_heartbeat_at", None)
    with spark_app.app_context():
        assert spark_worker.heartbeat(min_interval=10) is True
        clock[0] = 104.0
        assert spark_worker.heartbeat(min_interval=10) is False
        clock[0] = 110.0
        assert spark_worker.heartbeat(min_interval=10) is True
        clock[0] = 111.0
        assert spark_worker.heartbeat() is True
