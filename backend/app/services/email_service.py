import logging
import smtplib
from email.message import EmailMessage

from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import OutboxMessage

logger = logging.getLogger("ticketpulse.email")


def send_email(db: Session, to_email: str, subject: str, body: str) -> bool:
    """Send an email via SMTP if configured, and always record in OutboxMessage."""
    settings = get_settings()
    sent_via_smtp = False

    if settings.smtp_host and settings.smtp_user and settings.smtp_password:
        try:
            msg = EmailMessage()
            msg["Subject"] = subject
            msg["From"] = settings.smtp_from or settings.smtp_user
            msg["To"] = to_email
            msg.set_content(body)

            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as server:
                server.starttls()
                server.login(settings.smtp_user, settings.smtp_password)
                server.send_message(msg)
            sent_via_smtp = True
        except Exception as exc:
            logger.warning("SMTP send failed for %s: %s", to_email, exc)

    logger.info("[EMAIL -> %s] %s | %s", to_email, subject, body.replace("\n", " "))
    db.add(
        OutboxMessage(
            type="email.sent" if sent_via_smtp else "email.simulated",
            payload={"to": to_email, "subject": subject, "body": body, "smtp": sent_via_smtp},
        )
    )
    return sent_via_smtp
