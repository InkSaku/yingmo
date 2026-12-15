import click
from datetime import datetime, timedelta, timezone
import re
from sqlalchemy import or_
from flask import current_app
from flask.cli import with_appcontext

from app.extensions import db
from app.models import AccountToken, Media, MediaKind, RefreshSession, User, UserRole
from app.models.session import revoke_account_sessions
from app.common.auth import begin_account_write
from app.storage import get_storage
from app.common.validation import USERNAME_RE, normalize_email, normalize_username, valid_account_password


EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def _validate_password(password):
    if not valid_account_password(password):
        raise click.ClickException("密码长度需为 8–128 个字符。")


def register_commands(app):
    @app.cli.command("warm-serif-subsets")
    @with_appcontext
    def warm_serif_subsets_command():
        """在本机预切公开阅读页的桌面和手机宋体子集。"""
        from app.serif_warmup import warm_serif_subsets

        try:
            pages, generated, cached = warm_serif_subsets()
        except (ImportError, OSError, RuntimeError) as exc:
            raise click.ClickException(str(exc)) from exc
        click.echo(f"预热 {pages} 个公开页面，新增 {generated} 个宋体子集，复用 {cached} 个。")

    @app.cli.command("backup-create")
    @click.option("--output", required=True, type=click.Path(dir_okay=False, path_type=str))
    @with_appcontext
    def backup_create(output):
        from app.backup import create_backup
        try:
            summary = create_backup(output)
        except (OSError, ValueError) as error:
            raise click.ClickException(str(error)) from error
        click.echo(f"backup created: {summary['path']} ({summary['tables']} tables, {summary['files']} files)")

    @app.cli.command("backup-verify")
    @click.option("--input", "input_path", required=True, type=click.Path(exists=True, dir_okay=False, path_type=str))
    @with_appcontext
    def backup_verify(input_path):
        from app.backup import verify_backup
        try:
            summary = verify_backup(input_path)
        except (OSError, ValueError) as error:
            raise click.ClickException(str(error)) from error
        click.echo(f"backup verified: {summary['path']} ({summary['tables']} tables, {summary['files']} files)")

    @app.cli.command("backup-restore")
    @click.option("--input", "input_path", required=True, type=click.Path(exists=True, dir_okay=False, path_type=str))
    @click.option("--confirm", required=True, help="必须明确填写 RESTORE。")
    @with_appcontext
    def backup_restore(input_path, confirm):
        from app.backup import restore_backup
        if confirm != "RESTORE":
            raise click.ClickException("恢复会覆盖当前数据库；--confirm 必须填写 RESTORE。")
        try:
            summary = restore_backup(input_path)
        except (OSError, ValueError) as error:
            raise click.ClickException(str(error)) from error
        click.echo(f"backup restored: {summary['path']}")

    @app.cli.command("create-admin")
    @click.option("--username", prompt=True)
    @click.option("--nickname", prompt=True)
    @click.option("--email", prompt=True)
    @click.option("--password", prompt=True, hide_input=True, confirmation_prompt=True)
    @with_appcontext
    def create_admin(username, nickname, email, password):
        normalized = normalize_username(username)
        email_normalized = normalize_email(email)
        if not USERNAME_RE.fullmatch(normalized):
            raise click.ClickException("username 必须为 3–32 位小写字母、数字、-、_。")
        if not EMAIL_RE.fullmatch(email_normalized) or len(email_normalized) > 254:
            raise click.ClickException("邮箱格式不正确。")
        if not 1 <= len(nickname.strip()) <= 50:
            raise click.ClickException("昵称长度需为 1–50 个字符。")
        _validate_password(password)
        if db.engine.dialect.name == "sqlite":
            db.session.execute(db.text("BEGIN IMMEDIATE"))
        if db.session.scalar(db.select(User.id).where(User.role == UserRole.SYSTEM_ADMIN.value).limit(1)):
            raise click.ClickException("作者账号已存在。请用 reset-password 重置密码。")
        if db.session.scalar(db.select(User.id).where(or_(
            User.username_normalized == normalized,
            User.email_normalized == email_normalized,
        ))):
            raise click.ClickException("用户名或邮箱已存在。")
        user = User(
            username=normalized,
            username_normalized=normalized,
            nickname=nickname.strip(),
            email=email_normalized,
            email_normalized=email_normalized,
            role=UserRole.SYSTEM_ADMIN.value,
        )
        user.set_password(password)
        db.session.add(user)
        db.session.commit()
        click.echo(f"已创建作者账号 {user.username_normalized}")

    @app.cli.command("reset-password")
    @click.password_option()
    @with_appcontext
    def reset_password(password):
        _validate_password(password)
        begin_account_write()
        authors = db.session.scalars(
            db.select(User).where(User.role == UserRole.SYSTEM_ADMIN.value).limit(2).with_for_update()
        ).all()
        if len(authors) != 1:
            raise click.ClickException("重置密码需要恰好一位作者。")
        author = authors[0]
        author.set_password(password)
        db.session.execute(db.delete(AccountToken).where(AccountToken.user_id == author.id))
        revoke_account_sessions(author.id, datetime.now(timezone.utc))
        db.session.commit()
        click.echo(f"已重置 {author.username_normalized} 的密码，现有登录会话已失效。")

    @app.cli.command("cleanup-orphan-media")
    @click.option("--older-than-hours", default=24, type=click.IntRange(min=1), show_default=True)
    @click.option("--dry-run/--delete", default=True, show_default=True)
    @with_appcontext
    def cleanup_orphan_media(older_than_hours, dry_run):
        cutoff=datetime.now(timezone.utc)-timedelta(hours=older_than_hours)
        rows=db.session.scalars(db.select(Media).where(
            Media.bound_type.is_(None),Media.created_at<cutoff,
        ).order_by(Media.id)).all()
        click.echo(f"orphan media candidates: {len(rows)}")
        if dry_run:
            return
        storage=get_storage()
        paths=set()
        for media in rows:
            paths.update([
                key for key in (media.storage_key, media.display_key, media.medium_key, media.thumbnail_key) if key
            ])
            db.session.delete(media)
        db.session.commit()
        removed=0
        for key in paths:
            if storage.delete(key): removed+=1
        click.echo(f"deleted media rows: {len(rows)}; files: {removed}")

    @app.cli.command("purge-expired-sessions")
    @with_appcontext
    def purge_expired_sessions():
        now=datetime.now(timezone.utc)
        rows=db.session.scalars(db.select(RefreshSession).where(RefreshSession.expires_at<=now)).all()
        for row in rows:
            db.session.delete(row)
        db.session.commit()
        click.echo(f"deleted expired sessions: {len(rows)}")

    @app.cli.command("backfill-medium-images")
    @with_appcontext
    def backfill_medium_images():
        """给 D-185 之前上传的照片补长边 1280 的中间图。可重复执行，已有的跳过。"""
        from app.media_memory import create_image_medium

        rows = db.session.scalars(db.select(Media).where(
            Media.medium_key.is_(None), Media.deleted_at.is_(None),
            Media.kind.in_((MediaKind.IMAGE, MediaKind.LIVE_PHOTO_IMAGE)),
        ).order_by(Media.id)).all()
        created = 0
        for media in rows:
            if create_image_medium(media):
                created += 1
                db.session.commit()
        click.echo(f"backfilled medium images: created={created}, skipped={len(rows) - created}")

    @app.cli.command("backfill-attachment-previews")
    @click.option("--force", is_flag=True, default=False, help="重新生成所有已有附件的预览与缩略图。")
    @with_appcontext
    def backfill_attachment_previews(force):
        from app.attachments import apply_attachment_preview
        from app.models import Attachment

        storage = get_storage()
        rows = db.session.scalars(db.select(Attachment).order_by(Attachment.id.asc())).all()
        updated = 0
        skipped = 0
        for item in rows:
            has_preview = any((
                item.thumbnail_key,
                item.preview_title,
                item.preview_excerpt,
                item.preview_meta,
                item.page_count,
            ))
            if has_preview and not force:
                skipped += 1
                continue
            raw = storage.read_if_exists(item.storage_key)
            if raw is None:
                skipped += 1
                continue
            before = (
                item.preview_title,
                item.preview_excerpt,
                item.preview_is_code,
                item.preview_meta,
                item.page_count,
                item.thumbnail_key,
            )
            old_thumb = item.thumbnail_key
            new_thumb = apply_attachment_preview(item, raw)
            if old_thumb and old_thumb != new_thumb:
                storage.delete(old_thumb)
            after = (
                item.preview_title,
                item.preview_excerpt,
                item.preview_is_code,
                item.preview_meta,
                item.page_count,
                item.thumbnail_key,
            )
            if after != before:
                updated += 1
            else:
                skipped += 1
        db.session.commit()
        click.echo(f"backfilled attachment previews: updated={updated}, skipped={skipped}")
