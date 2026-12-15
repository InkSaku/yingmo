"""Job execution with an intent journal at the irreversible send boundary."""
from datetime import timedelta
import hashlib
import logging
import random
import re
import time

from sqlalchemy.exc import SQLAlchemyError

from app.common.auth import begin_account_write, can_sign_in
from app.common.time import isoformat_utc
from app.extensions import db
from app.models import SparkAccount, SparkContact, SparkDelivery, SparkJob, User
from app.models.spark import now_utc
from .notifications import notify_send_result
from .context import _execution
from .credentials import CredentialError, decrypt_state
from .errors import failure
from .names import identity_key, is_placeholder_name
from .service import (config_for, contact_names_for_day, enqueue, local_now, reset_schedule, resume_plan_after_check, resume_schedule,
                      selected_contacts, sending_plan_fingerprint, validation_fingerprint, validation_ready)


class Cancelled(Exception):
    pass


class DailyLimitReached(Exception):
    pass


def creator_daily_count(job):
    return db.session.scalar(db.select(db.func.count()).select_from(SparkDelivery).where(
        SparkDelivery.account_id == job.account_id, SparkDelivery.local_day == job.local_day,
        SparkDelivery.channel == "creator", SparkDelivery.status.in_(("sending", "succeeded", "unknown"))))


def assert_active(job_id):
    db.session.expire_all()
    job = db.session.get(SparkJob, job_id)
    if not job:
        raise Cancelled()
    account = db.session.get(SparkAccount, job.account_id)
    user = db.session.get(User, job.account_id)
    if (job.status != "running" or job.cancel_requested or not can_sign_in(user)
        or not account or not account.credential_ciphertext or account.credential_revision != job.credential_revision
        or (job.source in ("daily", "retry") and not config_for(account)["auto_run_enabled"])
        or (job.kind == "send" and account.session_status in ("expired", "blocked", "error"))
        or (job.kind == "send" and account.onboarding_required and not validation_ready(account))):
        raise Cancelled()
    return job, account


def identity_keys(account_id, item):
    """Hashed conversation/peer identities; stable when the friend renames."""
    return [key for key in (identity_key(account_id, "c", item.get("conversation_id")),
                            identity_key(account_id, "u", item.get("peer_id"))) if key]


def known_keys(contact):
    return set((contact.profile or {}).get("identity_keys") or [])


def add_aliases(contact, names, today, renamed_from=None):
    """Remember the other names this friend went by today so no rename sends twice."""
    profile = dict(contact.profile or {})
    aliases = (contact_names_for_day(contact, today) | set(names)) - {contact.display_name}
    if not aliases:
        return
    if profile.get("renamed_on") != today:
        profile.pop("renamed_from", None)
    profile.update(renamed_on=today, previous_names=sorted(aliases))
    if renamed_from and not is_placeholder_name(renamed_from):
        profile["renamed_from"] = renamed_from
    contact.profile = profile


def fold_contact(survivor, other, today):
    """Merge another record of the same friend into survivor and delete it.

    Keeps the selection, the harvested 抖音号 and the send history. Returns the
    names the folded record carried today, for the survivor's aliases.
    """
    if other.selected:
        orders = [order for order in ((survivor.selected_order if survivor.selected else None), other.selected_order)
                  if order is not None]
        survivor.selected, survivor.selected_order = True, min(orders, default=None)
    mine, theirs = dict(survivor.profile or {}), other.profile or {}
    if not mine.get("short_id") and theirs.get("short_id"):
        mine.update({key: theirs[key] for key in ("short_id", "user_id", "nickname", "ambiguous") if key in theirs})
    if not mine.get("peer_key") and theirs.get("peer_key"):
        mine["peer_key"] = theirs["peer_key"]
    if theirs.get("has_conversation") and not mine.get("has_conversation"):
        mine.update(has_conversation=True, channel="consumer")
    mine["streak_days"] = max(int(mine.get("streak_days") or 0), int(theirs.get("streak_days") or 0))
    keys = list(dict.fromkeys([*(mine.get("identity_keys") or []), *(theirs.get("identity_keys") or [])]))
    if keys:
        mine["identity_keys"] = keys[:6]
    survivor.profile = mine
    if other.last_sent_at and (not survivor.last_sent_at or other.last_sent_at > survivor.last_sent_at):
        survivor.last_sent_at = other.last_sent_at
    names = contact_names_for_day(other, today)
    db.session.delete(other)
    return names


def collapse_duplicates(account, today):
    """Fold records that share a conversation or peer identity into one friend.

    Earlier syncs could keep one friend twice: under the numeric id the chat list
    shows before a nickname loads, and under the nickname. Returns the remaining
    contacts.
    """
    contacts = list(db.session.scalars(db.select(SparkContact).where(SparkContact.account_id == account.user_id)
                                       .order_by(SparkContact.id)))
    parent = {contact.id: contact.id for contact in contacts}

    def root(contact_id):
        while parent[contact_id] != contact_id:
            parent[contact_id] = parent[parent[contact_id]]
            contact_id = parent[contact_id]
        return contact_id

    owner = {}
    for contact in contacts:
        for key in known_keys(contact):
            if key in owner:
                parent[root(contact.id)] = root(owner[key])
            else:
                owner[key] = contact.id
    groups = {}
    for contact in contacts:
        groups.setdefault(root(contact.id), []).append(contact)
    removed = set()
    for group in groups.values():
        if len(group) < 2:
            continue
        group.sort(key=lambda c: (not c.selected, not (c.profile or {}).get("has_conversation"),
                                  is_placeholder_name(c.display_name), not (c.profile or {}).get("short_id"), c.id))
        survivor, others = group[0], group[1:]
        names = set()
        for other in others:
            names |= fold_contact(survivor, other, today)
            removed.add(other.id)
        db.session.flush()
        if is_placeholder_name(survivor.display_name):
            real = next((other.display_name for other in others if not is_placeholder_name(other.display_name)), None)
            if real:
                names.add(survivor.display_name)
                survivor.display_name = real
        add_aliases(survivor, names, today)
    db.session.flush()
    return [contact for contact in contacts if contact.id not in removed]


def merge_consumer(account, items):
    """Merge the chat list, following renames by conversation identity.

    Returns {contact_id: previous_name} for identity-verified renames.
    """
    today = local_now().date().isoformat()
    contacts = collapse_duplicates(account, today)
    by_name = {c.display_name: c for c in contacts}
    by_key = {}
    for contact in contacts:
        for key in known_keys(contact):
            by_key.setdefault(key, contact)
    entries, names = [], set()
    for item in items[:500]:
        name = str(item.get("name", "")).strip()[:191]
        if name and name not in names:
            names.add(name)
            entries.append([None, name, item, identity_keys(account.user_id, item)])
    claimed = {}
    for entry in entries:
        _, name, _, keys = entry
        contact = next((by_key[k] for k in keys if k in by_key and by_key[k].id not in claimed), None)
        if contact is None:
            candidate = by_name.get(name)
            # A same-name record bound to another conversation is a different person.
            if candidate is not None and candidate.id not in claimed and (
                    not keys or not known_keys(candidate) or known_keys(candidate) & set(keys)):
                contact = candidate
        if contact is not None:
            if (is_placeholder_name(name) and not is_placeholder_name(contact.display_name)
                    and contact.display_name not in names):
                # The nickname had not loaded yet; keep the one already known.
                names.discard(name)
                names.add(contact.display_name)
                entry[1] = name = contact.display_name
            claimed[contact.id] = name
        entry[0] = contact

    owner = {name: contact for contact, name, _, _ in entries}
    renamed, changes, removed = {}, {}, set()
    for contact in contacts:
        target = claimed.get(contact.id)
        if target is not None and target != contact.display_name:
            renamed[contact.id] = contact.display_name
            changes[contact] = target
        elif target is None and contact.display_name in owner:
            successor = owner[contact.display_name]
            if successor is None and not known_keys(contact):
                # Unbound record of the same displayed name (e.g. manually added): adopt it.
                owner_entry = next(e for e in entries if e[1] == contact.display_name)
                owner_entry[0] = contact
                claimed[contact.id] = contact.display_name
            elif successor is not None and not known_keys(contact):
                # Same displayed name, now proven to be the renamed conversation: fold it in.
                fold_contact(successor, contact, today)
                removed.add(contact.id)
            else:
                # Another conversation previously used this name and is absent now.
                changes[contact] = f"{contact.display_name[:170]}（旧会话 #{contact.id}）"
    db.session.flush()
    if changes:
        # Two-step rename keeps the per-account unique name constraint valid for swaps.
        for contact in changes:
            contact.display_name = f"__spark_renaming_{contact.id}"
        db.session.flush()
        for contact, name in changes.items():
            contact.display_name = name
        db.session.flush()
        for contact in changes:
            if contact.id in renamed:
                add_aliases(contact, {renamed[contact.id]}, today, renamed_from=renamed[contact.id])

    for contact in contacts:
        if contact.id not in claimed and contact.id not in removed and contact.profile.get("has_conversation"):
            contact.profile = {**contact.profile, "missing_in_sync": True}
    for contact, name, item, keys in entries:
        if contact is None:
            contact = SparkContact(account_id=account.user_id, display_name=name, profile={})
            db.session.add(contact)
        streak = re.search(r"\d+", str(item.get("streak", "")))
        previous = contact.profile or {}
        profile = {**previous, "has_conversation": True, "channel": "consumer", "missing_in_sync": False,
                   "streak_days": int(streak.group()) if streak else 0}
        if keys:
            profile["identity_keys"] = list(dict.fromkeys([*keys, *(previous.get("identity_keys") or [])]))[:6]
        peer = identity_key(account.user_id, "u", item.get("peer_id"))
        if peer:
            profile["peer_key"] = peer
        if profile.get("nickname") == name:
            profile["join_confidence"] = "high"
        contact.profile = profile
    account.contacts_updated_at = now_utc()
    return renamed


def merge_creator(account, mapping):
    """Link harvested 抖音号 to friends: by peer sec_uid first, then 抖音号, then name."""
    today = local_now().date().isoformat()
    contacts = collapse_duplicates(account, today)
    normalize = lambda value: str(value).replace("\u00a0", " ").strip()
    by_key = {}
    for contact in contacts:
        for key in known_keys(contact):
            by_key.setdefault(key, contact)
    taken = {contact.display_name for contact in contacts}
    for sid, info in list(mapping.items())[:500]:
        sid = str(sid)[:191]
        name = str(info.get("nickname") or sid).strip()[:191]
        uid = str(info.get("user_id", ""))[:191]
        peer = identity_key(account.user_id, "u", uid)
        contact = by_key.get(peer) if peer else None
        if contact is None:
            contact = next((c for c in contacts if (c.profile or {}).get("short_id") == sid), None)
        linked = contact is not None
        if contact is None:
            # By name only when the record is not bound to a different person.
            candidates = [c for c in contacts if normalize(c.display_name) in (normalize(name), normalize(sid))
                          and (not peer or (c.profile or {}).get("peer_key") in (None, peer))]
            contact = next((c for c in candidates if c.profile.get("has_conversation")), next(iter(candidates), None))
        if contact is None:
            display = name if name not in taken else f"{name[:160]}（抖音号 {sid[:20]}）"
            if display in taken:
                continue
            contact = SparkContact(account_id=account.user_id, display_name=display,
                                   profile={"has_conversation": False, "channel": "creator"})
            db.session.add(contact)
            contacts.append(contact)
            taken.add(display)
            linked = True
        previous = contact.profile or {}
        ambiguous = bool(not linked and previous.get("short_id") and previous["short_id"] != sid)
        profile = {**previous, "nickname": name, "short_id": sid, "user_id": uid, "ambiguous": ambiguous,
                   "join_confidence": "high" if previous.get("has_conversation") and not ambiguous else "low"}
        if peer and (linked or not known_keys(contact)):
            profile["identity_keys"] = list(dict.fromkeys([*(previous.get("identity_keys") or []), peer]))[:6]
            profile["peer_key"] = peer
            by_key.setdefault(peer, contact)
        contact.profile = profile
        # Without a chat conversation the record only has the nickname to go by: follow it.
        if (linked and not profile.get("has_conversation") and contact.display_name != name
                and name not in taken):
            old = contact.display_name
            contact.display_name = name
            taken.add(name)
            add_aliases(contact, {old}, today, renamed_from=old)
    account.harvest_updated_at = now_utc()


def follow_renames(account, items):
    """Before sending: give renamed friends their new nickname, proven by identity.

    Only renames into names nobody else holds; a full sync sorts out the rest.
    Returns {contact_id: previous_name}.
    """
    today = local_now().date().isoformat()
    contacts = list(db.session.scalars(db.select(SparkContact).where(SparkContact.account_id == account.user_id)))
    by_key = {}
    for contact in contacts:
        for key in known_keys(contact):
            by_key.setdefault(key, contact)
    taken = {contact.display_name for contact in contacts}
    renamed = {}
    for item in items[:500]:
        name = str(item.get("name") or "").strip()[:191]
        keys = identity_keys(account.user_id, item)
        if not name or not keys or name in taken or is_placeholder_name(name):
            continue
        contact = next((by_key[key] for key in keys if key in by_key), None)
        # A record without a conversation becomes one only through a full sync.
        if contact is None or contact.id in renamed or not (contact.profile or {}).get("has_conversation"):
            continue
        renamed[contact.id] = contact.display_name
        contact.display_name = name
        taken.add(name)
        add_aliases(contact, {renamed[contact.id]}, today, renamed_from=renamed[contact.id])
    db.session.flush()
    return renamed


def refresh_names(job_id, driver, report):
    """Read the chat list once so a friend who renamed is still found tonight."""
    reader = getattr(driver, "chat_contacts", None)
    if reader is None:
        return
    report(stage="names", found=0)
    try:
        status, items = reader()
    except Exception:
        # Sending still works by the stored names; a failure here must not block it.
        logging.getLogger(__name__).info("spark: chat list unavailable before sending")
        return
    if status != "succeeded" or not items:
        return
    db.session.rollback()
    begin_account_write()
    job = db.session.get(SparkJob, job_id)
    db.session.scalar(db.select(SparkAccount).where(SparkAccount.user_id == job.account_id).with_for_update())
    job, account = assert_active(job_id)
    was_validated = validation_ready(account)
    checked_behavior = sending_plan_fingerprint(account)
    renamed = follow_renames(account, items)
    if renamed and was_validated:
        if checked_behavior != sending_plan_fingerprint(account, names=renamed):
            # Never let a rename undo tonight's passed check; send by the old names.
            db.session.rollback()
            return
        account.validation_fingerprint = validation_fingerprint(account)
    db.session.commit()


def progress_writer(job_id, interval=1.0):
    """Persist where a long browser step is, at most once a second per stage."""
    last = {"stage": None, "at": 0.0}

    def write(fields):
        now = time.monotonic()
        if fields.get("stage") == last["stage"] and now - last["at"] < interval:
            return
        last.update(stage=fields.get("stage"), at=now)
        try:
            begin_account_write()
            job = db.session.get(SparkJob, job_id, populate_existing=True)
            if job is None or job.status != "running":
                db.session.rollback()
                return
            result = dict(job.result or {})
            result["progress"] = {**(result.get("progress") or {}), **fields}
            job.result = result
            db.session.commit()
        except SQLAlchemyError:
            db.session.rollback()
    return write


def reserve_delivery(job, contact, channel):
    recipient = lambda name: hashlib.sha256(name.replace("\u00a0", " ").strip().encode()).hexdigest()
    key = recipient(contact.display_name)
    keys = {recipient(name) for name in contact_names_for_day(contact, job.local_day)}
    rows = db.session.scalars(db.select(SparkDelivery).where(
        SparkDelivery.account_id == job.account_id, SparkDelivery.local_day == job.local_day,
        SparkDelivery.recipient_key.in_(keys)).with_for_update()).all()
    if any(row.status in ("checking", "sending", "succeeded", "unknown") for row in rows):
        return None
    existing = next((row for row in rows if row.recipient_key == key), None)
    if existing is None:
        existing = SparkDelivery(account_id=job.account_id, local_day=job.local_day, recipient_key=key,
                                 display_name=contact.display_name, job_id=job.id, channel=channel, status="checking")
        db.session.add(existing)
    else:
        existing.job_id, existing.channel, existing.status, existing.reason = job.id, channel, "checking", ""
    db.session.flush()
    return existing.id


def mark_intent(job_id, delivery_id, limit):
    begin_account_write()
    try:
        job, _ = assert_active(job_id)
        delivery = db.session.get(SparkDelivery, delivery_id, with_for_update=True)
        if (delivery is None or delivery.job_id != job.id or delivery.status != "checking"
            or job.local_day != local_now().date().isoformat()):
            raise Cancelled()
        if delivery.channel == "creator" and creator_daily_count(job) >= limit:
            raise DailyLimitReached()
        delivery.status = "sending"
        db.session.commit()
    except Exception:
        db.session.rollback()
        raise


def interrupted(job_id, reason="任务中断，发送结果需要到抖音确认", *, cancelled=False, error_code=None, diagnostic=None):
    # The parent may still hold a running-job snapshot after the child committed
    # success. Discard that transaction and lock the current row before deciding
    # to interrupt; committed send intents remain the source of truth.
    db.session.rollback()
    begin_account_write()
    job = db.session.scalar(db.select(SparkJob).where(SparkJob.id == job_id).with_for_update()
                            .execution_options(populate_existing=True))
    if not job or job.status != "running":
        db.session.rollback()
        return
    unknown = False
    for delivery in db.session.scalars(db.select(SparkDelivery).where(SparkDelivery.job_id == job_id)):
        if delivery.status == "sending":
            delivery.status, delivery.reason = "unknown", reason
            unknown = True
        elif delivery.status == "checking":
            delivery.status, delivery.reason = "failed", "发送前任务已中断，未发送"
    job.status = "unknown" if unknown else "cancelled" if job.cancel_requested or cancelled else "failed"
    job.result = {**(job.result or {}), "message": reason,
                  **({"error_code": error_code} if error_code else {}),
                  **({"diagnostic": diagnostic} if diagnostic else {})}
    job.finished_at = now_utc()
    notify_send_result(job)
    db.session.commit()


def execute_job(job_id, driver_factory=None, *, sleep=time.sleep):
    # Driver injection is solely a Python testing seam; no API can select it.
    if driver_factory is None:
        from .driver import PlaywrightDriver
        driver_factory = PlaywrightDriver
    begin_account_write()
    job = db.session.get(SparkJob, job_id, with_for_update=True)
    if job is None or job.status not in ("queued", "running"):
        db.session.rollback()
        return
    if job.status == "queued":
        job.status, job.started_at = "running", now_utc()
        db.session.commit()
        begin_account_write()
    try:
        job, account = assert_active(job_id)
        cfg = config_for(account)
        state = decrypt_state(account.credential_ciphertext)
        if job.kind == "dry_run":
            account.validation_fingerprint = account.validated_at = None
    except Cancelled:
        interrupted(job_id, "任务已停止。", cancelled=True)
        return
    except CredentialError:
        job.status, job.finished_at = "failed", now_utc()
        job.result = {"message": "无法读取已保存的抖音登录信息，请重新扫码连接。如果仍然失败，请联系网站管理员。",
                      "error_code": "CREDENTIAL_UNREADABLE"}
        account.session_status = "error"
        reset_schedule(account)
        notify_send_result(job)
        db.session.commit()
        return
    if job.kind == "send" and job.local_day != local_now().date().isoformat():
        job.status, job.finished_at = "cancelled", now_utc()
        job.result = {"message": "任务已跨日，取消过期发送。"}
        notify_send_result(job)
        db.session.commit()
        return
    kind = job.kind
    db.session.commit()
    report = progress_writer(job_id)
    token = _execution.set({"config": cfg, "state": state, "progress": report})
    # Upstream operations may include private browser context in diagnostics.
    upstream_logger = logging.getLogger("douyin-spark")
    logger_was_disabled = upstream_logger.disabled
    upstream_logger.disabled = True
    events = []
    retry_names = []
    try:
        with driver_factory(cfg) as driver:
            if kind in ("sync", "harvest"):
                report({"stage": "open"})
                status, data = driver.sync() if kind == "sync" else driver.harvest()
                # Discard the browser operation's repeatable-read snapshot before
                # inspecting current selection/configuration. API edits lock the
                # same account row, so refreshing metadata cannot bless a new plan.
                account_id = job.account_id
                db.session.rollback()
                begin_account_write()
                db.session.scalar(db.select(SparkAccount).where(SparkAccount.user_id == account_id).with_for_update())
                db.session.scalar(db.select(SparkJob).where(SparkJob.id == job_id).with_for_update())
                job, account = assert_active(job_id)
                if kind == "sync" and status == "succeeded" and not data:
                    status, data = "failed", {"error_code": "SYNC_FAILED"}
                if status == "succeeded":
                    was_validated = validation_ready(account)
                    checked_behavior = sending_plan_fingerprint(account)
                    renamed = merge_consumer(account, data) if job.kind == "sync" else merge_creator(account, data) or {}
                    if was_validated:
                        # A conversation-identity rename is the same checked recipient.
                        if checked_behavior == sending_plan_fingerprint(account, names=renamed):
                            account.validation_fingerprint = validation_fingerprint(account)
                        else:
                            account.validation_fingerprint = account.validated_at = None
                    account.session_status = "ready"
                    resume_schedule(account)
                elif status in ("expired", "blocked"):
                    account.session_status = status
                    reset_schedule(account)
                job.status = status if status in ("succeeded", "expired", "blocked") else "failed"
                operation = "联系人同步" if job.kind == "sync" else "抖音号采集"
                if status == "succeeded":
                    job.result = {"message": f"{operation}完成", "count": len(data)}
                else:
                    fallback = {"expired": "LOGIN_EXPIRED", "blocked": "PLATFORM_VERIFICATION"}.get(status,
                        "SYNC_FAILED" if job.kind == "sync" else "HARVEST_FAILED")
                    public = failure(data.get("error_code", fallback) if isinstance(data, dict) else fallback)
                    job.result = {"message": f"{operation}未完成：{public['error']}", "count": 0,
                                  "error_code": public["error_code"]}
                    if isinstance(data, dict) and data.get("diagnostic"):
                        job.result["diagnostic"] = data["diagnostic"]
            else:
                if any((c.profile or {}).get("has_conversation") for c in selected_contacts(account)):
                    refresh_names(job_id, driver, lambda **fields: report(fields))
                    job, account = assert_active(job_id)
                targets = selected_contacts(account)
                checked_fingerprint = validation_fingerprint(account)
                only_names = (job.payload or {}).get("only_names")
                if only_names is not None:
                    # Retries name friends as they were; a rename since then is the same friend.
                    wanted = set(only_names)
                    targets = [c for c in targets if contact_names_for_day(c, job.local_day) & wanted]
                maximum = cfg["max_friends_per_run"]
                targets = targets[:500] if job.kind == "dry_run" else targets[:maximum] if maximum else targets[:500]
                creator_attempts = 0
                for index, contact in enumerate(targets):
                    begin_account_write()
                    job, account = assert_active(job_id)
                    # Selection changes take effect before the next recipient.
                    db.session.refresh(contact)
                    if not contact.selected:
                        db.session.rollback()
                        continue
                    dry = job.kind == "dry_run"
                    job.result = {"events": list(events), "progress": {
                        "stage": "deliver", "total": len(targets), "completed": len(events),
                        "current_name": contact.display_name,
                    }}
                    channel = "consumer" if contact.profile.get("has_conversation") else "creator"
                    event = {"name": contact.display_name, "channel": channel}
                    if contact.profile.get("ambiguous"):
                        event.update(status="skipped", reason="同名好友身份尚未确认")
                    elif contact.profile.get("missing_in_sync"):
                        event.update(status="skipped", reason="本次同步未找到该好友，请重新核对")
                    elif channel == "creator" and (not cfg["allow_first_message"] or creator_attempts >= 1):
                        event.update(status="skipped", reason="未启用首条消息或本轮已使用首条消息通道")
                    elif channel == "creator" and not dry and creator_daily_count(job) >= cfg["first_message_daily_limit"]:
                        event.update(status="skipped", reason="今日首条消息已达到上限")
                    else:
                        delivery_id = None if dry else reserve_delivery(job, contact, channel)
                        if not dry and delivery_id is None:
                            event.update(status="skipped", reason="今天已发送或有待确认结果，不会重复发送")
                        else:
                            contact_id = contact.id
                            recipient = contact.to_dict()
                            # Commit progress/reservation before entering the browser.
                            db.session.commit()

                            def before_send():
                                mark_intent(job_id, delivery_id, cfg["first_message_daily_limit"])
                            try:
                                status, reason = driver.send(recipient, random.choice(cfg["messages"]), dry, before_send)
                            except Cancelled:
                                raise
                            except DailyLimitReached:
                                status, reason = "skipped", "今日首条消息已达到上限"
                            except Exception:
                                db.session.rollback()
                                delivery = db.session.get(SparkDelivery, delivery_id) if delivery_id else None
                                status = "unknown" if delivery and delivery.status == "sending" else "failed"
                                reason = ("模拟检查遇到问题，没有发送消息，请稍后重试检查。" if dry
                                          else "发送结果未确认，请到手机抖音核对聊天记录；不会自动重发" if status == "unknown"
                                          else "发送前操作失败，未发送消息")
                            begin_account_write()
                            db.session.expire_all()
                            if not dry:
                                delivery = db.session.get(SparkDelivery, delivery_id)
                                attempted = delivery.status == "sending"
                                if attempted and status in ("failed", "skipped"):
                                    status, reason = "unknown", "已尝试发送，结果需要到抖音确认"
                                elif not attempted and status == "succeeded":
                                    status, reason = "failed", "发送前检查未完成"
                                delivery.status = "unknown" if attempted and status in ("expired", "blocked") else status
                                delivery.reason = reason
                                if status == "succeeded" and account.credential_revision == job.credential_revision:
                                    current_contact = db.session.get(SparkContact, contact_id)
                                    if current_contact is not None:
                                        current_contact.last_sent_at = now_utc()
                                if status in ("succeeded", "unknown") and channel == "creator":
                                    creator_attempts += 1
                                if status == "failed":
                                    retry_names.append(contact.display_name)
                            event.update(status=status, reason=reason)
                    events.append(event)
                    blocked = event["status"] in ("expired", "blocked")
                    gap = (random.uniform(cfg["send_gap_min"], cfg["send_gap_max"])
                           if index < len(targets) - 1 and not blocked else 0)
                    progress = {"stage": "deliver", "total": len(targets), "completed": len(events),
                                "current_name": None}
                    if gap:
                        # The pause between friends is deliberate; show when the next one starts.
                        progress.update(next_name=targets[index + 1].display_name,
                                        resume_at=isoformat_utc(now_utc() + timedelta(seconds=gap)))
                    job.result = {"events": list(events), "progress": progress}
                    if blocked and account.credential_revision == job.credential_revision:
                        account.session_status = event["status"]
                        reset_schedule(account)
                    db.session.commit()
                    if blocked:
                        break
                    if gap:
                        sleep(gap)
                begin_account_write()
                db.session.expire_all()
                same_binding = account.credential_revision == job.credential_revision
                statuses = {e["status"] for e in events}
                job.status = next((s for s in ("expired", "blocked", "unknown", "failed") if s in statuses), "succeeded")
                if job.kind == "send" and statuses == {"skipped"}:
                    job.status = "skipped"
                if "succeeded" in statuses and job.status == "failed":
                    job.status = "partial"
                if same_binding and job.status not in ("expired", "blocked") and "succeeded" in statuses:
                    account.session_status = "ready"
                if same_binding and job.kind == "dry_run" and events and len(events) == len(selected_contacts(account)) and all(e["status"] == "succeeded" for e in events) and checked_fingerprint == validation_fingerprint(account):
                    account.validation_fingerprint, account.validated_at = checked_fingerprint, now_utc()
                    resume_plan_after_check(account)
                if (same_binding and not job.cancel_requested and job.kind == "send" and retry_names
                    and job.source != "retry" and job.status not in ("expired", "blocked")):
                    enqueue(account, "send", "retry", f"{job.local_day}:retry", scheduled_at=now_utc() + timedelta(minutes=45),
                            only_names=retry_names, local_day=job.local_day)
                job.result = {"events": events, "summary": {s: sum(e["status"] == s for e in events) for s in statuses}}
                if same_binding and account.session_status == "ready":
                    # Preserve an existing due time; only restore suspended schedules.
                    if account.next_run_at is None:
                        reset_schedule(account)
        job.finished_at = now_utc()
        notify_send_result(job)
        db.session.commit()
    except Cancelled:
        interrupted(job_id, "任务已停止；已尝试发送的结果需要到抖音确认", cancelled=True)
    except Exception as error:
        db.session.rollback()
        operation = {"sync": "联系人同步", "harvest": "抖音号采集", "dry_run": "模拟检查", "send": "消息发送"}[kind]
        public = failure("RESULT_SAVE_FAILED" if isinstance(error, SQLAlchemyError) else "EXECUTION_FAILED")
        guidance = ("请先到抖音私信核对已发送的消息，再查看每位好友的执行结果，避免重复发送。" if kind == "send"
                    else "请稍后重试。如果多次失败，请联系网站管理员并提供这条记录的时间。")
        interrupted(job_id, f"{operation}未完成：{public['error']}{guidance}", error_code=public["error_code"],
                    diagnostic={"stage": "execution", "exception_type": type(error).__name__})
    finally:
        upstream_logger.disabled = logger_was_disabled
        _execution.reset(token)
