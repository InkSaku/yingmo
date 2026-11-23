import smtplib
import ssl
from email.message import EmailMessage

from flask import current_app


def validate_mail_settings(config):
    backend = config["MAIL_BACKEND"]
    if backend not in {"console", "smtp"}:
        raise RuntimeError("MAIL_BACKEND must be console or smtp")
    if backend == "smtp" and (not config["MAIL_FROM"] or not config["SMTP_HOST"]):
        raise RuntimeError("MAIL_FROM and SMTP_HOST are required for SMTP")


def send_account_mail(recipient, subject, text):
    config = current_app.config
    if config["MAIL_BACKEND"] == "console":
        current_app.logger.info("本地邮件\n收件人 %s\n%s\n%s", recipient, subject, text)
        return

    email = EmailMessage()
    email["From"] = config["MAIL_FROM"]
    email["To"] = recipient
    email["Subject"] = subject
    email.set_content(text)
    implicit_tls = config["SMTP_PORT"] == 465
    context = ssl.create_default_context()
    connect = smtplib.SMTP_SSL if implicit_tls else smtplib.SMTP
    options = {"timeout": config["SMTP_TIMEOUT_SECONDS"]}
    if implicit_tls:
        options["context"] = context
    try:
        with connect(config["SMTP_HOST"], config["SMTP_PORT"], **options) as client:
            if config["SMTP_USE_TLS"] and not implicit_tls:
                client.starttls(context=context)
            if config["SMTP_USERNAME"]:
                client.login(config["SMTP_USERNAME"], config["SMTP_PASSWORD"])
            client.send_message(email)
    except (OSError, smtplib.SMTPException):
        # SMTP errors may contain the address. The request response stays the same for every email.
        current_app.logger.warning("账号邮件发送失败，请检查 SMTP 配置与服务器状态。")
