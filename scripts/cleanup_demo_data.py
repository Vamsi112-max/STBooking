"""Remove only the repository's known demo events and demo-user records."""
import os
import sys

from sqlalchemy import or_

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend")))

from app.database import Base, SessionLocal, engine
from app.models import (
    AttendanceRecord,
    AuditLog,
    Booking,
    Event,
    EventStaffContact,
    OutboxMessage,
    SeatHold,
    User,
    WaitlistEntry,
)


DEMO_EVENT_CODES = (
    "ARIJIT-MUM",
    "COLD-AHM",
    "IPL-BLR",
    "IND-MUM",
    "MUGHAL-DEL",
    "NCPA-MUM",
    "PYCON-IN",
    "KUBE-HYD",
    "TDD-BLR",
    "AI-PUN",
    "SUN-GOA",
    "NH7-PUN",
    "ARR-CHN",
    "ISL-KOL",
    "TED-DEL",
    "ZAKIR-MUM",
    "RUST-HYD",
    "JLF-JAI",
    "BGMI-DEL",
    "KOC-BIEN",
)
DEMO_EVENT_NAMES = (
    "Arijit Singh: Soulful Symphony Live",
    "Coldplay: Music of the Spheres India",
    "IPL Playoff Qualifier 1",
    "India vs Australia ODI",
    "Mughal-e-Azam: The Musical",
    "NCPA Symphony Orchestra Gala",
    "PyCon India Summit 2026",
    "CloudNative & KubeDay India",
    "Incubyte TDD Craft Workshop",
    "LLM Agents & Eval Bootcamp",
    "Sunburn Goa Weekend Pass",
    "NH7 Weekender Live",
    "A.R. Rahman: Jai Ho Live",
    "ISL Semifinal: Mohun Bagan vs BFC",
    "TEDx New Delhi Future Tech",
    "Zakir Khan: Tathastu Live",
    "Async Systems & Rust Deep Dive",
    "Jaipur Literature & Arts Fest",
    "India Esports Masters Final",
    "Kochi-Muziris Classical & Arts Night",
)
DEMO_USER_EMAIL = "user@ticketpulse.dev"
DEMO_EVENT_MARKERS = DEMO_EVENT_CODES + DEMO_EVENT_NAMES


def cleanup_demo_data(dry_run: bool = False) -> dict[str, int]:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        event_ids = [
            row[0]
            for row in db.query(Event.id).filter(Event.code.in_(DEMO_EVENT_CODES)).all()
        ]
        demo_user = db.query(User).filter(User.email == DEMO_USER_EMAIL).first()
        demo_user_id = demo_user.id if demo_user else None

        deleted: dict[str, int] = {}
        if event_ids:
            deleted["attendance"] = (
                db.query(AttendanceRecord)
                .filter(AttendanceRecord.event_id.in_(event_ids))
                .delete(synchronize_session=False)
            )
            deleted["bookings"] = (
                db.query(Booking)
                .filter(Booking.event_id.in_(event_ids))
                .delete(synchronize_session=False)
            )
            deleted["holds"] = (
                db.query(SeatHold)
                .filter(SeatHold.event_id.in_(event_ids))
                .delete(synchronize_session=False)
            )
            deleted["waitlist"] = (
                db.query(WaitlistEntry)
                .filter(WaitlistEntry.event_id.in_(event_ids))
                .delete(synchronize_session=False)
            )
            deleted["staff_contacts"] = (
                db.query(EventStaffContact)
                .filter(EventStaffContact.event_id.in_(event_ids))
                .delete(synchronize_session=False)
            )

        deleted["event_audit_logs"] = 0
        if event_ids:
            event_detail_filter = or_(*(AuditLog.detail.contains(code) for code in DEMO_EVENT_CODES))
            deleted["event_audit_logs"] = (
                db.query(AuditLog)
                .filter(event_detail_filter)
                .delete(synchronize_session=False)
            )

        deleted["outbox_messages"] = 0
        messages = db.query(OutboxMessage).all()
        demo_message_ids = []
        for message in messages:
            payload = message.payload or {}
            content = " ".join(
                str(payload.get(key, ""))
                for key in ("subject", "body")
            )
            if (
                payload.get("to") == DEMO_USER_EMAIL
                or any(marker in content for marker in DEMO_EVENT_MARKERS)
            ):
                demo_message_ids.append(message.id)
        if demo_message_ids:
            deleted["outbox_messages"] = (
                db.query(OutboxMessage)
                .filter(OutboxMessage.id.in_(demo_message_ids))
                .delete(synchronize_session=False)
            )

        deleted["demo_events"] = (
            db.query(Event)
            .filter(Event.id.in_(event_ids))
            .delete(synchronize_session=False)
            if event_ids
            else 0
        )
        event_ids_query = db.query(Event.id)
        deleted["orphan_bookings"] = (
            db.query(Booking)
            .filter(~Booking.event_id.in_(event_ids_query))
            .delete(synchronize_session=False)
        )
        deleted["orphan_holds"] = (
            db.query(SeatHold)
            .filter(~SeatHold.event_id.in_(event_ids_query))
            .delete(synchronize_session=False)
        )
        deleted["orphan_waitlist"] = (
            db.query(WaitlistEntry)
            .filter(~WaitlistEntry.event_id.in_(event_ids_query))
            .delete(synchronize_session=False)
        )
        deleted["orphan_attendance"] = (
            db.query(AttendanceRecord)
            .filter(~AttendanceRecord.event_id.in_(event_ids_query))
            .delete(synchronize_session=False)
        )
        deleted["orphan_staff_contacts"] = (
            db.query(EventStaffContact)
            .filter(~EventStaffContact.event_id.in_(event_ids_query))
            .delete(synchronize_session=False)
        )

        if demo_user_id is not None:
            remaining_demo_user_records = any(
                db.query(model.id).filter(column == demo_user_id).first()
                for model, column in (
                    (Booking, Booking.user_id),
                    (SeatHold, SeatHold.user_id),
                    (WaitlistEntry, WaitlistEntry.user_id),
                    (AttendanceRecord, AttendanceRecord.user_id),
                    (Event, Event.created_by),
                )
            )
            if not remaining_demo_user_records:
                deleted["demo_user_audit_logs"] = (
                    db.query(AuditLog)
                    .filter(AuditLog.actor_id == demo_user_id)
                    .delete(synchronize_session=False)
                )
                deleted["demo_users"] = (
                    db.query(User)
                    .filter(User.id == demo_user_id)
                    .delete(synchronize_session=False)
                )
            else:
                deleted["demo_users"] = 0
                deleted["demo_user_audit_logs"] = 0

        if dry_run:
            db.rollback()
        else:
            db.commit()
        return deleted
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="Report matching demo data without deleting it.")
    args = parser.parse_args()
    counts = cleanup_demo_data(dry_run=args.dry_run)
    if args.dry_run:
        print("Dry run; nothing was deleted.")
    label = "Matching known demo data" if args.dry_run else "Removed known demo data"
    print(label + ": " + ", ".join(f"{key}={value}" for key, value in counts.items()))
