import csv
import io
import math
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import current_user, require_admin
from app.models import AttendanceRecord, AuditLog, Booking, BookingStatus, Event, User
from app.services.email_service import send_email

router = APIRouter(prefix="/attendance", tags=["attendance"])


def haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate great-circle distance in meters between two GPS coordinates."""
    r = 6_371_000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


class CheckInIn(BaseModel):
    event_id: int
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)


class AbsenceReminderIn(BaseModel):
    response_window_minutes: int = Field(..., ge=1, le=1440)


def _registered_student_rows(db: Session, event_id: int):
    return (
        db.query(
            User,
            func.sum(Booking.tickets).label("tickets"),
            func.min(Booking.booked_at).label("booked_at"),
            AttendanceRecord,
        )
        .join(
            Booking,
            (Booking.user_id == User.id)
            & (Booking.event_id == event_id)
            & (Booking.status == BookingStatus.CONFIRMED),
        )
        .outerjoin(
            AttendanceRecord,
            (AttendanceRecord.user_id == User.id)
            & (AttendanceRecord.event_id == event_id)
            & (AttendanceRecord.status == "PRESENT"),
        )
        .group_by(User.id, AttendanceRecord.id)
        .order_by(User.last_name, User.first_name, User.email)
        .all()
    )


@router.post("/check-in", status_code=201)
def check_in(payload: CheckInIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    event = db.get(Event, payload.event_id)
    if not event:
        raise HTTPException(404, "Event or placement drive not found")
    if event.latitude is None or event.longitude is None:
        raise HTTPException(422, "Precise geofence location is not configured for this event/drive")

    registration = (
        db.query(Booking.id)
        .filter(
            Booking.event_id == event.id,
            Booking.user_id == user.id,
            Booking.status == BookingStatus.CONFIRMED,
        )
        .first()
    )
    if not registration:
        raise HTTPException(403, "A confirmed registration is required to mark attendance for this event.")

    already = (
        db.query(AttendanceRecord)
        .filter(
            AttendanceRecord.event_id == event.id,
            AttendanceRecord.user_id == user.id,
            AttendanceRecord.status == "PRESENT",
        )
        .first()
    )
    if already:
        raise HTTPException(409, "Attendance already marked as PRESENT for this location")

    dist = round(haversine_meters(payload.latitude, payload.longitude, event.latitude, event.longitude), 2)
    allowed = event.radius_meters or 200

    if dist > allowed:
        db.add(
            AuditLog(
                actor_id=user.id,
                action="attendance.rejected",
                detail=f"event={event.id} dist={dist:.1f}m allowed={allowed}m",
            )
        )
        db.commit()
        raise HTTPException(
            403,
            f"Outside precise location! You are {dist:.0f}m away from {event.venue} (allowed radius: {allowed}m).",
        )

    rec = AttendanceRecord(
        event_id=event.id,
        user_id=user.id,
        latitude=payload.latitude,
        longitude=payload.longitude,
        distance_meters=dist,
        status="PRESENT",
    )
    db.add(rec)
    db.add(
        AuditLog(
            actor_id=user.id,
            action="attendance.marked",
            detail=f"event={event.id} ({event.code}) dist={dist:.1f}m",
        )
    )
    send_email(
        db,
        user.email,
        f"TicketPulse Attendance Marked — {event.name}",
        f"Hello {user.first_name or user.email},\n\nYour presence has been verified at {event.venue} ({dist:.1f}m from pin).\nStatus: PRESENT\n",
    )
    db.commit()
    db.refresh(rec)
    return {
        "id": rec.id,
        "event_id": rec.event_id,
        "user_id": rec.user_id,
        "distance_meters": rec.distance_meters,
        "status": rec.status,
        "marked_at": rec.marked_at.isoformat(),
    }


@router.get("/me")
def my_attendance(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(AttendanceRecord, Event.name, Event.code, Event.venue)
        .join(Event, AttendanceRecord.event_id == Event.id)
        .filter(AttendanceRecord.user_id == user.id)
        .order_by(AttendanceRecord.marked_at.desc())
        .all()
    )
    return [
        {
            "id": r.id,
            "event_id": r.event_id,
            "event_name": name,
            "event_code": code,
            "venue": venue,
            "distance_meters": r.distance_meters,
            "status": r.status,
            "marked_at": r.marked_at.isoformat(),
        }
        for r, name, code, venue in rows
    ]


@router.get("/event/{event_id}/roster")
def event_attendance_roster(event_id: int, db: Session = Depends(get_db), _=Depends(require_admin)):
    event = db.get(Event, event_id)
    if not event:
        raise HTTPException(404, "Event not found")
    rows = _registered_student_rows(db, event_id)
    return [
        {
            "user_id": user.id,
            "full_name": " ".join(filter(None, [user.first_name, user.middle_name, user.last_name])) or user.email,
            "email": user.email,
            "phone": user.phone,
            "tickets": int(tickets or 0),
            "booked_at": booked_at.isoformat() if booked_at else None,
            "status": attendance.status if attendance else "ABSENT",
            "latitude": attendance.latitude if attendance else None,
            "longitude": attendance.longitude if attendance else None,
            "distance_meters": attendance.distance_meters if attendance else None,
            "marked_at": attendance.marked_at.isoformat() if attendance else None,
        }
        for user, tickets, booked_at, attendance in rows
    ]


@router.post("/event/{event_id}/remind-absent")
def remind_absent_students(
    event_id: int,
    payload: AbsenceReminderIn,
    user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    event = db.get(Event, event_id)
    if not event:
        raise HTTPException(404, "Event not found")
    if event.latitude is None or event.longitude is None:
        raise HTTPException(422, "Configure the event's geofence before sending attendance reminders.")

    absent = [row for row in _registered_student_rows(db, event_id) if row[3] is None]
    deadline = datetime.now(timezone.utc) + timedelta(minutes=payload.response_window_minutes)
    deadline_text = deadline.strftime("%A, %d %B %Y at %H:%M UTC")
    smtp_sent_count = 0
    for student, _, _, _ in absent:
        smtp_sent_count += send_email(
            db,
            student.email,
            f"Attendance reminder: {event.name}",
            (
                f"Hello {student.first_name or student.email},\n\n"
                f"Our records show that you have not yet checked in for {event.name} at {event.venue}.\n"
                f"Please arrive at the venue and mark your attendance within "
                f"{payload.response_window_minutes} minutes, by {deadline_text}.\n"
                "If you have already arrived, please check in using the event page or contact the event organizer.\n"
            ),
        )

    db.add(
        AuditLog(
            actor_id=user.id,
            action="attendance.absence_reminder_sent",
            detail=(
                f"event={event.id} recipients={len(absent)} "
                f"response_window_minutes={payload.response_window_minutes}"
            ),
        )
    )
    db.commit()
    return {
        "event_id": event.id,
        "notified_count": len(absent),
        "smtp_sent_count": smtp_sent_count,
        "outbox_count": len(absent),
        "deadline": deadline.isoformat(),
        "response_window_minutes": payload.response_window_minutes,
    }


@router.get("/event/{event_id}/report.csv")
def download_event_attendance_report(
    event_id: int,
    db: Session = Depends(get_db),
    _=Depends(require_admin),
):
    event = db.get(Event, event_id)
    if not event:
        raise HTTPException(404, "Event not found")

    rows = _registered_student_rows(db, event_id)
    present_count = sum(1 for _, _, _, attendance in rows if attendance is not None)
    output = io.StringIO(newline="")
    writer = csv.writer(output)
    writer.writerow(["Section", "Event", "Code", "Category", "Starts At", "Venue", "Venue Latitude",
                     "Venue Longitude", "Geofence Radius (m)", "Registered", "Present", "Absent",
                     "Name", "Role", "Email", "Phone", "Tickets", "Registration Date", "Attendance",
                     "Check-in Time", "Student Latitude", "Student Longitude", "Distance (m)"])
    writer.writerow([
        "SUMMARY", event.name, event.code, event.category, event.starts_at.isoformat(), event.venue,
        event.latitude, event.longitude, event.radius_meters, len(rows), present_count,
        len(rows) - present_count, "", "", "", "", "", "", "", "", "", "",
    ])
    for student, tickets, booked_at, attendance in rows:
        writer.writerow([
            "STUDENT", event.name, event.code, event.category, event.starts_at.isoformat(), event.venue,
            event.latitude, event.longitude, event.radius_meters, "", "", "",
            " ".join(filter(None, [student.first_name, student.middle_name, student.last_name])) or student.email,
            "", student.email, student.phone, int(tickets or 0),
            booked_at.isoformat() if booked_at else "",
            attendance.status if attendance else "ABSENT",
            attendance.marked_at.isoformat() if attendance else "",
            attendance.latitude if attendance else "",
            attendance.longitude if attendance else "",
            attendance.distance_meters if attendance else "",
        ])
    for contact in event.staff_contacts:
        writer.writerow([
            "STAFF", event.name, event.code, event.category, event.starts_at.isoformat(), event.venue,
            event.latitude, event.longitude, event.radius_meters, "", "", "",
            contact.full_name, contact.role, contact.email, contact.phone, "", "", "", "", "", "", "",
        ])

    filename = f"attendance-{event.code.lower()}.csv"
    return Response(
        content=output.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/event/{event_id}")
def event_attendance(event_id: int, db: Session = Depends(get_db), _=Depends(require_admin)):
    rows = (
        db.query(AttendanceRecord, User)
        .join(User, AttendanceRecord.user_id == User.id)
        .filter(AttendanceRecord.event_id == event_id)
        .order_by(AttendanceRecord.marked_at.desc())
        .all()
    )
    return [
        {
            "id": r.id,
            "user_id": u.id,
            "email": u.email,
            "full_name": " ".join(filter(None, [u.first_name, u.middle_name, u.last_name])) or u.email,
            "phone": u.phone,
            "distance_meters": r.distance_meters,
            "status": r.status,
            "marked_at": r.marked_at.isoformat(),
        }
        for r, u in rows
    ]
