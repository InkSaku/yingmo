from app.extensions import db


class AccountToken(db.Model):
    __tablename__ = "account_tokens"
    __table_args__ = (
        db.CheckConstraint(
            "(purpose = 'register' AND user_id IS NULL) OR "
            "(purpose = 'password_reset' AND user_id IS NOT NULL)",
            name="ck_account_tokens_purpose_user",
        ),
    )

    token_hash = db.Column(db.String(64), primary_key=True)
    purpose = db.Column(db.String(32), nullable=False)
    email = db.Column(db.String(254), nullable=False)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), index=True)
    expires_at = db.Column(db.DateTime(timezone=True), nullable=False, index=True)
