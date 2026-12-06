"""Keep the worker and backup restore mutually exclusive for this database."""
from contextlib import contextmanager
import fcntl
import os
from pathlib import Path


@contextmanager
def worker_lock(path):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    descriptor = os.open(path, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    try:
        os.fchmod(descriptor, 0o600)
        try:
            fcntl.flock(descriptor, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise ValueError("续火花后台已占用运行锁。") from None
        yield descriptor
    finally:
        os.close(descriptor)
