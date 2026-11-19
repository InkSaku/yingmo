from datetime import datetime, timezone

from app.extensions import db
from app.common.time import isoformat_utc


def utcnow():
    return datetime.now(timezone.utc)


class SiteSetting(db.Model):
    __tablename__ = "site_settings"

    key = db.Column(db.String(100), primary_key=True)
    value = db.Column(db.JSON, nullable=False)
    updated_by_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class AdminLog(db.Model):
    __tablename__ = "admin_logs"
    __table_args__ = (
        db.UniqueConstraint("idempotency_key", name="uq_admin_logs_idempotency_key"),
        db.Index("ix_admin_logs_operator_created", "operator_id", "created_at"),
        db.Index("ix_admin_logs_target", "target_type", "target_id"),
    )

    id = db.Column(db.Integer, primary_key=True)
    operator_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    request_id = db.Column(db.String(64), nullable=False)
    action = db.Column(db.String(80), nullable=False)
    target_type = db.Column(db.String(40), nullable=False)
    target_id = db.Column(db.String(100), nullable=False)
    before_data = db.Column(db.JSON, nullable=True)
    after_data = db.Column(db.JSON, nullable=True)
    reason = db.Column(db.String(500), nullable=True)
    idempotency_key = db.Column(db.String(100), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    operator = db.relationship("User")

    def to_dict(self):
        return {
            "id": self.id,
            "operator": self.operator.public_dict() if self.operator else None,
            "request_id": self.request_id,
            "action": self.action,
            "target_type": self.target_type,
            "target_id": self.target_id,
            "before": self.before_data,
            "after": self.after_data,
            "reason": self.reason,
            "idempotency_key": self.idempotency_key,
            "created_at": isoformat_utc(self.created_at),
        }
