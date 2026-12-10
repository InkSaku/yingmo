"""How the chat list names a friend, and when that name is not a real nickname."""
import hashlib
import re

# 抖音私信列表在对方昵称加载出来之前，会先把对方的数字 ID 当作会话标题。
_PLACEHOLDER = re.compile(r"\d{8,}")


def is_placeholder_name(name):
    return bool(_PLACEHOLDER.fullmatch(str(name or "").strip()))


def identity_key(account_id, prefix, value):
    """Hash a stable platform id ("c" conversation, "u" peer sec_uid) per member."""
    value = str(value or "").strip()
    if not value:
        return None
    return hashlib.sha256(f"{account_id}:{prefix}:{value}".encode()).hexdigest()[:32]
