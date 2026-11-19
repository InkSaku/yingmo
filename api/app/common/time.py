from datetime import datetime, timedelta, timezone

from sqlalchemy.ext.compiler import compiles
from sqlalchemy.sql.functions import FunctionElement
from sqlalchemy.types import DateTime

# 映墨的日历按中国时间（D-029）：「往年今日」的“今天”、记录落在哪一天，都以北京时间为准。
# 中国自 1991 年起不实行夏令时，固定 +8 小时即准确，不需要时区数据库。
COMMUNITY_UTC_OFFSET_HOURS = 8
COMMUNITY_TZ = timezone(timedelta(hours=COMMUNITY_UTC_OFFSET_HOURS), "Asia/Shanghai")


def isoformat_utc(value):
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    else:
        value = value.astimezone(timezone.utc)
    return value.isoformat().replace("+00:00", "Z")


def community_today(now=None):
    """映墨日历上的今天（北京时间）。"""
    return (now or datetime.now(timezone.utc)).astimezone(COMMUNITY_TZ).date()


def to_community_time(value):
    """数据库里的 UTC 时间 → 北京时间；无时区的值按 UTC 理解。"""
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(COMMUNITY_TZ)


class community_time(FunctionElement):
    """SQL 表达式：把存储的 UTC 时间平移到北京时间，再交给 extract 取年月日。"""

    type = DateTime()
    inherit_cache = True
    name = "community_time"


@compiles(community_time, "sqlite")
def _community_time_sqlite(element, compiler, **kw):
    value = compiler.process(element.clauses, **kw)
    return f"datetime({value}, '+{COMMUNITY_UTC_OFFSET_HOURS} hours')"


@compiles(community_time, "mysql")
def _community_time_mysql(element, compiler, **kw):
    value = compiler.process(element.clauses, **kw)
    return f"DATE_ADD({value}, INTERVAL {COMMUNITY_UTC_OFFSET_HOURS} HOUR)"


@compiles(community_time)
def _community_time_default(element, compiler, **kw):
    value = compiler.process(element.clauses, **kw)
    return f"({value} + INTERVAL '{COMMUNITY_UTC_OFFSET_HOURS} hours')"
