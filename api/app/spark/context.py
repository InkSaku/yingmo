from contextvars import ContextVar

_execution = ContextVar("spark_execution")


def execution_config():
    return _execution.get()["config"]


def execution_state():
    return _execution.get()["state"]


def report_progress(**fields):
    """Tell the running job where a long browser step is; a no-op outside a job."""
    callback = (_execution.get(None) or {}).get("progress")
    if callback is not None:
        callback(fields)
