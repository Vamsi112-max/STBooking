import math
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import current_user, require_admin
from app.models import AttendanceRecord, AuditLog, Event, User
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


@router.post("/check-in", status_code=201)
def check_in(payload: CheckInIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    event = db.get(Event, payload.event_id)
    if not event:
        raise HTTPException(404, "Event or placement drive not found")
    if event.latitude is None or event.longitude is None:
        raise HTTPException(422, "Precise geofence location is not configured for this event/drive")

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
