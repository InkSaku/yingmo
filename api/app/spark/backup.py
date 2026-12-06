"""Resume a restored snapshot with its history intact and its schedules paused."""
from app.models import SparkAccount, SparkDelivery, SparkJob
from app.models.spark import now_utc


EPHEMERAL_TABLES = frozenset({"spark_login_sessions", "spark_worker_state"})


def reset_restored_spark(connection):
    accounts = SparkAccount.__table__
    jobs = SparkJob.__table__
    deliveries = SparkDelivery.__table__
    now = now_utc()
    for user_id, config in connection.execute(accounts.select().with_only_columns(
        accounts.c.user_id, accounts.c.config
    )).all():
        connection.execute(accounts.update().where(accounts.c.user_id == user_id).values(
            config={**(config or {}), "auto_run_enabled": False},
            onboarding_required=True,
            validation_fingerprint=None,
            validated_at=None,
            next_run_at=None,
            next_harvest_at=None,
        ))

    send_intents = set(connection.scalars(deliveries.select().with_only_columns(deliveries.c.job_id)
        .where(deliveries.c.status == "sending")))
    pending = jobs.select().with_only_columns(jobs.c.id, jobs.c.result).where(jobs.c.status.in_(("queued", "running")))
    for job_id, result in connection.execute(pending).all():
        attempted = job_id in send_intents
        message = "已从备份恢复，发送结果待核对。" if attempted else "已从备份恢复，原任务已结束。"
        connection.execute(jobs.update().where(jobs.c.id == job_id).values(
            status="unknown" if attempted else "cancelled", cancel_requested=True, finished_at=now,
            result={**(result or {}), "message": message},
        ))
    connection.execute(deliveries.update().where(deliveries.c.status == "sending").values(
        status="unknown", reason="已从备份恢复，发送结果待核对。", updated_at=now))
    connection.execute(deliveries.update().where(deliveries.c.status == "checking").values(
        status="failed", reason="已从备份恢复，发送前的检查已结束。", updated_at=now))
