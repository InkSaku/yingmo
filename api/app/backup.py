import base64
from contextlib import ExitStack
from datetime import date, datetime, timezone
from decimal import Decimal
import hashlib
import json
from pathlib import Path, PurePosixPath
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile

import sqlalchemy as sa
from flask import current_app

from app.extensions import db
from app.spark.backup import EPHEMERAL_TABLES as SPARK_EPHEMERAL_TABLES, reset_restored_spark
from app.storage import get_storage

# 链接预览只是缓存（D-180），不进备份；恢复后作者再打开写作后台会重新抓。
EPHEMERAL_TABLES = SPARK_EPHEMERAL_TABLES | {"link_previews"}


BACKUP_FORMAT = "ying-mo-application-backup"
BACKUP_VERSION = 2


def _encode_value(value):
    if isinstance(value, (datetime, date)):
        return {"$type": "datetime", "value": value.isoformat()}
    if isinstance(value, bytes):
        return {"$type": "bytes", "value": base64.b64encode(value).decode("ascii")}
    if isinstance(value, Decimal):
        return {"$type": "decimal", "value": str(value)}
    return value


def _decode_value(value, column):
    if not isinstance(value, dict) or "$type" not in value:
        return value
    if value["$type"] == "bytes":
        return base64.b64decode(value["value"])
    if value["$type"] == "decimal":
        return Decimal(value["value"])
    if value["$type"] == "datetime":
        parsed = datetime.fromisoformat(value["value"])
        return parsed if isinstance(column.type, sa.DateTime) else parsed.date()
    raise ValueError("unsupported backup value")


def _json_bytes(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")


def _safe_storage_archive_path(key):
    if not isinstance(key, str):
        raise ValueError("invalid media storage key")
    normalized = PurePosixPath(key)
    if not normalized.parts or normalized.is_absolute() or ".." in normalized.parts:
        raise ValueError("invalid media storage key")
    return f"storage/{normalized}"


def _media_paths(rows):
    # 照片有原图、展示图、中间图、缩略图；文章附件有原文件与可选首页缩略图（D-179、D-181）。
    return sorted({
        _safe_storage_archive_path(row[column])
        for row in rows
        for column in ("storage_key", "display_key", "medium_key", "thumbnail_key")
        if row.get(column)
    })


def create_backup(output_path):
    output = Path(output_path).resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    output.touch(mode=0o600, exist_ok=False)
    checksums = {}
    try:
        with ZipFile(output, "w", compression=ZIP_DEFLATED, allowZip64=True) as archive:
            tables = {}
            with db.engine.connect() as connection:
                # SQLite's legacy driver does not start a read transaction for SELECT.
                if connection.dialect.name == "sqlite" and not connection.connection.driver_connection.in_transaction:
                    connection.exec_driver_sql("BEGIN")
                for table in db.metadata.sorted_tables:
                    rows = [
                        {column.name: _encode_value(row._mapping[column.name]) for column in table.columns}
                        for row in connection.execute(sa.select(table))
                    ] if table.name not in EPHEMERAL_TABLES else []
                    tables[table.name] = {
                        "name": table.name,
                        "columns": [column.name for column in table.columns],
                        "rows": rows,
                    }
            database_bytes = _json_bytes({
                "format": BACKUP_FORMAT,
                "version": BACKUP_VERSION,
                "created_at": datetime.now(timezone.utc).isoformat(),
                "tables": list(tables.values()),
            })
            archive.writestr("database.json", database_bytes)
            checksums["database.json"] = hashlib.sha256(database_bytes).hexdigest()

            storage = get_storage()
            for archive_path in _media_paths(tables["media"]["rows"] + tables["attachments"]["rows"]):
                key = archive_path.removeprefix("storage/")
                content = storage.read_if_exists(key)
                if content is None:
                    raise FileNotFoundError(f"media file missing from storage: {key}")
                archive.writestr(archive_path, content)
                checksums[archive_path] = hashlib.sha256(content).hexdigest()
            archive.writestr("checksums.json", _json_bytes(checksums))
    except Exception:
        output.unlink(missing_ok=True)
        raise
    return {"path": str(output), "tables": len(tables), "files": len(checksums)}


def _verify_archive(archive):
    if archive.testzip() is not None:
        raise ValueError("backup archive CRC check failed")
    names = archive.namelist()
    if len(names) != len(set(names)):
        raise ValueError("backup archive contains duplicate paths")
    try:
        checksums = json.loads(archive.read("checksums.json"))
    except KeyError as error:
        raise ValueError("backup archive is missing checksums.json") from error
    if not isinstance(checksums, dict) or "database.json" not in checksums:
        raise ValueError("backup checksum manifest is invalid")
    if set(names) != {"checksums.json", *checksums}:
        raise ValueError("backup archive contains unverified or missing files")
    for name, expected in checksums.items():
        path = PurePosixPath(name)
        if (
            not isinstance(expected, str)
            or len(expected) != 64
            or path.is_absolute()
            or ".." in path.parts
            or str(path) != name
            or (name != "database.json" and not name.startswith("storage/"))
        ):
            raise ValueError("backup checksum manifest contains an invalid entry")
        actual = hashlib.sha256(archive.read(name)).hexdigest()
        if actual != expected:
            raise ValueError(f"backup checksum mismatch: {name}")
    database = json.loads(archive.read("database.json"))
    if (not isinstance(database, dict) or database.get("format") != BACKUP_FORMAT
        or type(database.get("version")) is not int or database["version"] not in (1, BACKUP_VERSION)):
        raise ValueError("unsupported backup format")
    table_items = database.get("tables", [])
    if not isinstance(table_items, list) or not all(isinstance(item, dict) for item in table_items):
        raise ValueError("backup database table list is invalid")
    backup_tables = {item.get("name") for item in table_items}
    if len(backup_tables) != len(table_items):
        raise ValueError("backup database contains duplicate tables")
    expected_tables = set(db.metadata.tables)
    if database["version"] == 1:
        expected_tables = {name for name in expected_tables if not name.startswith("spark_")}
    # 早期备份没有置顶名单，恢复后按最新文章补位。
    if "article_pins" not in backup_tables:
        expected_tables.remove("article_pins")
    # 早期备份没有文章附件（D-179）。
    if "attachments" not in backup_tables:
        expected_tables.remove("attachments")
    # 早期备份没有链接预览缓存（D-180）。
    if "link_previews" not in backup_tables:
        expected_tables.remove("link_previews")
    if backup_tables != expected_tables:
        raise ValueError("backup schema does not match current application schema")
    rows_by_table = {}
    for item in table_items:
        table = db.metadata.tables[item["name"]]
        columns = [column.name for column in table.columns]
        # 早期备份没有中间图（D-185），恢复后用 backfill-medium-images 补。
        before_medium = table.name == "media" and "medium_key" not in (item.get("columns") or ())
        if before_medium:
            columns.remove("medium_key")
        if item.get("columns") != columns or not isinstance(item.get("rows"), list):
            raise ValueError(f"backup schema does not match table: {table.name}")
        if any(not isinstance(row, dict) or set(row) != set(columns) for row in item["rows"]):
            raise ValueError(f"backup row shape is invalid: {table.name}")
        rows_by_table[table.name] = [{**row, "medium_key": None} for row in item["rows"]] if before_medium else item["rows"]
    for name in _media_paths(rows_by_table["media"] + rows_by_table.get("attachments", [])):
        if name not in checksums:
            raise ValueError(f"backup is missing referenced media: {name}")
    return rows_by_table, list(checksums)


def verify_backup(input_path):
    source = Path(input_path).resolve()
    with ZipFile(source, "r") as archive:
        tables, files = _verify_archive(archive)
    return {"path": str(source), "tables": len(tables), "files": len(files)}


def _restore_media(archive, files, previous_files, undo):
    storage = get_storage()
    for index, name in enumerate(files):
        if not name.startswith("storage/"):
            continue
        key = name.removeprefix("storage/")
        restored = archive.read(name)
        previous = storage.read_if_exists(key)
        if previous == restored:
            continue
        if previous is None:
            undo.callback(storage.delete, key)
        else:
            saved = Path(previous_files) / str(index)
            saved.write_bytes(previous)

            @undo.callback
            def replace_previous(key=key, saved=saved):
                storage.put(key, saved.read_bytes())

        storage.put(key, restored)


def restore_backup(input_path):
    from app.spark.lock import worker_lock

    source = Path(input_path).resolve()
    with ZipFile(source, "r") as archive:
        rows_by_table, files = _verify_archive(archive)
        sorted_tables = list(db.metadata.sorted_tables)
        with (
            worker_lock(current_app.config["SPARK_WORKER_LOCK"]),
            TemporaryDirectory() as previous_files,
            ExitStack() as undo,
            db.engine.connect() as connection,
        ):
            with connection.begin():
                dialect = connection.dialect.name
                if dialect == "sqlite":
                    if not connection.connection.driver_connection.in_transaction:
                        connection.exec_driver_sql("BEGIN IMMEDIATE")
                    connection.exec_driver_sql("PRAGMA defer_foreign_keys=ON")
                elif dialect in {"mysql", "mariadb"}:
                    connection.exec_driver_sql("SET FOREIGN_KEY_CHECKS=0")
                try:
                    for table in reversed(sorted_tables):
                        connection.execute(table.delete())
                    for table in sorted_tables:
                        if table.name in EPHEMERAL_TABLES:
                            continue
                        rows = [
                            {column.name: _decode_value(row[column.name], column) for column in table.columns}
                            for row in rows_by_table.get(table.name, ())
                        ]
                        if rows:
                            connection.execute(table.insert(), rows)
                    reset_restored_spark(connection)
                finally:
                    if dialect in {"mysql", "mariadb"}:
                        connection.exec_driver_sql("SET FOREIGN_KEY_CHECKS=1")
                if dialect == "sqlite" and connection.exec_driver_sql("PRAGMA foreign_key_check").first():
                    raise ValueError("backup database contains invalid foreign keys")
                _restore_media(archive, files, previous_files, undo)
            undo.pop_all()
    db.session.remove()
    return {"path": str(source), "tables": len(rows_by_table), "files": len(files)}
