from flask import current_app, request
from itsdangerous import BadData, URLSafeSerializer
from sqlalchemy import and_, or_

from app.common.time import isoformat_utc
from app.common.validation import parse_iso_datetime
from app.extensions import db


def parse_pagination(default_size=20, max_size=100):
    try:
        page = int(request.args.get("page", 1))
        size = int(request.args.get("page_size", default_size))
    except (TypeError, ValueError):
        return None
    if page < 1 or size < 1 or size > max_size:
        return None
    return page, size


def pagination_meta(page, size, total):
    return {
        "pagination": {
            "page": page,
            "page_size": size,
            "total": total,
            "total_pages": (total + size - 1) // size if total else 0,
            "has_next": page * size < total,
            "has_previous": page > 1,
        }
    }


def descending_cursor_page(statement, timestamp, identifier, position, *, scope, default_size=20):
    """Read a page ordered by a UTC timestamp and a unique integer tie-breaker."""
    cursors = URLSafeSerializer(current_app.config["SECRET_KEY"], salt=scope)
    try:
        size = int(request.args.get("page_size", default_size))
        if not 1 <= size <= 100:
            return None
        token = request.args.get("cursor")
        if token is not None:
            if len(token) > 512:
                return None
            raw_time, last_id = cursors.loads(token)
            last_time = parse_iso_datetime(raw_time)
            if last_time is None or type(last_id) is not int or not 1 <= last_id <= (1 << 63) - 1:
                return None
            statement = statement.where(or_(
                timestamp < last_time,
                and_(timestamp == last_time, identifier < last_id),
            ))
    except (BadData, OverflowError, TypeError, ValueError):
        return None

    rows = db.session.execute(statement.order_by(timestamp.desc(), identifier.desc()).limit(size + 1)).all()
    next_cursor = None
    if len(rows) > size:
        rows = rows[:size]
        last_time, last_id = position(rows[-1])
        next_cursor = cursors.dumps([isoformat_utc(last_time), last_id])
    return rows, {"next_cursor": next_cursor}
