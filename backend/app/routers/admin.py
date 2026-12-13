from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.deps import require_admin
from app.database import get_db
from app.models import AuditLog, Booking, BookingStatus, Event, Role, SeatHold, HoldStatus, User, WaitlistEntry, utcnow

router = APIRouter(prefix="/admin", tags=["admin"])


class Overview(BaseModel):
    total_users: int
    online_users: int
    total_events: int
    total_bookings: int
    revenue: float
    active_holds: int
    sold_out_events: int
    waitlisted_users: int


class TopEvent(BaseModel):
    id: int
    code: str
    name: str
    seats_available: int
    seats_total: int
    bookings: int
    revenue: float


class TopUser(BaseModel):
    id: int
    email: str
    spend: float
    bookings: int


class CategoryStat(BaseModel):
    category: str
    events: int
    seats: int


class TimelinePoint(BaseModel):
    day: str
    bookings: int


@router.get("/overview", response_model=Overview)
def overview(db: Session = Depends(get_db), _=Depends(require_admin)):
    total_users = db.query(User).count()
    cutoff = datetime.now(timezone.utc) - timedelta(minutes=2)
    online_users = db.query(User).filter(User.last_seen_at != None, User.last_seen_at >= cutoff).count()
    total_events = db.query(Event).count()
    total_bookings = db.query(Booking).filter(Booking.status == BookingStatus.CONFIRMED).count()
    revenue = db.query(func.coalesce(func.sum(Booking.total_price), 0)).filter(Booking.status == BookingStatus.CONFIRMED).scalar()
    active_holds = db.query(SeatHold).filter(SeatHold.status == HoldStatus.ACTIVE).count()
    sold_out = db.query(Event).filter(Event.seats_available == 0).count()
    waitlisted = db.query(WaitlistEntry).filter(WaitlistEntry.status == "WAITING").count()

    return Overview(
        total_users=total_users, online_users=online_users, total_events=total_events, total_bookings=total_bookings,
        revenue=float(revenue or 0), active_holds=active_holds,
        sold_out_events=sold_out, waitlisted_users=waitlisted,
    )


@router.get("/top-events", response_model=list[TopEvent])
def top_events(limit: int = Query(10, ge=1, le=50), db: Session = Depends(get_db), _=Depends(require_admin)):
    rows = (
        db.query(
            Event.id, Event.code, Event.name, Event.seats_available, Event.seats_total,
            func.count(Booking.id).label("bookings"),
            func.coalesce(func.sum(Booking.total_price), 0).label("revenue"),
        )
        .outerjoin(Booking, (Booking.event_id == Event.id) & (Booking.status == BookingStatus.CONFIRMED))
        .group_by(Event.id)
        .order_by(func.count(Booking.id).desc())
        .limit(limit)
        .all()
    )
    return [
        TopEvent(
            id=r.id, code=r.code, name=r.name,
            seats_available=r.seats_available, seats_total=r.seats_total,
            bookings=r.bookings, revenue=float(r.revenue),
        )
        for r in rows
    ]


@router.get("/top-users", response_model=list[TopUser])
def top_users(limit: int = Query(10, ge=1, le=50), db: Session = Depends(get_db), _=Depends(require_admin)):
    rows = (
        db.query(
            User.id, User.email,
            func.coalesce(func.sum(Booking.total_price), 0).label("spend"),
            func.count(Booking.id).label("bookings"),
        )
        .join(Booking, Booking.user_id == User.id)
        .filter(Booking.status == BookingStatus.CONFIRMED)
        .group_by(User.id)
        .order_by(func.coalesce(func.sum(Booking.total_price), 0).desc())
        .limit(limit)
        .all()
    )
    return [
        TopUser(id=r.id, email=r.email, spend=float(r.spend), bookings=r.bookings)
        for r in rows
    ]


@router.get("/categories", response_model=list[CategoryStat])
def categories(db: Session = Depends(get_db), _=Depends(require_admin)):
    rows = (
        db.query(Event.category, func.count(Event.id).label("events"), func.coalesce(func.sum(Event.seats_total), 0).label("seats"))
        .group_by(Event.category)
        .all()
    )
    return [CategoryStat(category=r.category, events=r.events, seats=r.seats) for r in rows]


@router.get("/timeline", response_model=list[TimelinePoint])
def timeline(days: int = Query(14, ge=1, le=90), db: Session = Depends(get_db), _=Depends(require_admin)):
    since = utcnow() - timedelta(days=days)
    rows = (
        db.query(func.date(Booking.booked_at).label("day"), func.count(Booking.id).label("count"))
        .filter(Booking.status == BookingStatus.CONFIRMED, Booking.booked_at >= since)
        .group_by(func.date(Booking.booked_at))
        .order_by(func.date(Booking.booked_at).desc())
        .all()
    )
    return [TimelinePoint(day=str(r.day), bookings=r.count) for r in rows]


@router.get("/events/{event_id}/bookings")
def event_bookings(event_id: int, db: Session = Depends(get_db), _=Depends(require_admin)):
    rows = (
        db.query(Booking, User.email)
        .join(User, Booking.user_id == User.id)
        .filter(Booking.event_id == event_id)
        .order_by(Booking.booked_at.desc())
        .all()
    )
    return [
        {"id": b.id, "user_email": email, "tickets": b.tickets, "total_price": b.total_price,
         "booked_at": b.booked_at.isoformat(), "status": b.status.value}
        for b, email in rows
    ]


@router.get("/holds")
def active_holds(db: Session = Depends(get_db), _=Depends(require_admin)):
    rows = (
        db.query(SeatHold, Event.code, Event.name, User.email)
        .join(Event, SeatHold.event_id == Event.id)
        .join(User, SeatHold.user_id == User.id)
        .filter(SeatHold.status == HoldStatus.ACTIVE)
        .order_by(SeatHold.expires_at)
        .all()
    )
    return [
        {"id": h.id, "event_id": h.event_id, "event_code": code, "event_name": name,
         "user_email": email, "tickets": h.tickets, "expires_at": h.expires_at.isoformat()}
        for h, code, name, email in rows
    ]


@router.get("/waitlist")
def waitlist(db: Session = Depends(get_db), _=Depends(require_admin)):
    rows = (
        db.query(WaitlistEntry, Event.code, Event.name, User.email)
        .join(Event, WaitlistEntry.event_id == Event.id)
        .join(User, WaitlistEntry.user_id == User.id)
        .filter(WaitlistEntry.status == "WAITING")
        .order_by(WaitlistEntry.event_id, WaitlistEntry.position)
        .all()
    )
    return [
        {"id": e.id, "event_id": e.event_id, "event_code": code, "event_name": name,
         "user_email": email, "position": e.position, "joined_at": e.joined_at.isoformat()}
        for e, code, name, email in rows
    ]


def _is_online(last_seen: datetime | None) -> bool:
    if not last_seen:
        return False
    dt = last_seen if last_seen.tzinfo else last_seen.replace(tzinfo=timezone.utc)
    return (datetime.now(timezone.utc) - dt).total_seconds() <= 120


@router.get("/users")
def list_users(db: Session = Depends(get_db), _=Depends(require_admin)):
    users = db.query(User).order_by(User.created_at.desc()).all()
    return [
        {
            "id": u.id,
            "email": u.email,
            "first_name": u.first_name,
            "middle_name": u.middle_name,
            "last_name": u.last_name,
            "phone": u.phone,
            "gender": u.gender,
            "role": u.role.value,
            "email_verified": u.email_verified,
            "admin_verified": u.admin_verified,
            "verification_status": u.verification_status,
            "is_online": _is_online(u.last_seen_at),
            "last_seen_at": u.last_seen_at.isoformat() if u.last_seen_at else None,
            "created_at": u.created_at.isoformat(),
        }
        for u in users
    ]


@router.get("/users/{user_id}")
def get_user_profile(user_id: int, db: Session = Depends(get_db), _=Depends(require_admin)):
    u = db.get(User, user_id)
    if not u:
        raise HTTPException(404, "User not found")
    bookings = (
        db.query(Booking, Event.name, Event.code)
        .join(Event, Booking.event_id == Event.id)
        .filter(Booking.user_id == u.id)
        .order_by(Booking.booked_at.desc())
        .limit(20)
        .all()
    )
    return {
        "id": u.id,
        "email": u.email,
        "first_name": u.first_name,
        "middle_name": u.middle_name,
        "last_name": u.last_name,
        "phone": u.phone,
        "gender": u.gender,
        "role": u.role.value,
        "email_verified": u.email_verified,
        "admin_verified": u.admin_verified,
        "verification_status": u.verification_status,
        "is_online": _is_online(u.last_seen_at),
        "last_seen_at": u.last_seen_at.isoformat() if u.last_seen_at else None,
        "created_at": u.created_at.isoformat(),
        "bookings": [
            {
                "id": b.id,
                "event_name": ev_name,
                "event_code": ev_code,
                "tickets": b.tickets,
                "total_price": float(b.total_price),
                "status": b.status.value,
                "booked_at": b.booked_at.isoformat(),
            }
            for b, ev_name, ev_code in bookings
        ],
    }


@router.get("/audit-logs")
def audit_logs(
    role: str = Query("ALL"),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    _=Depends(require_admin),
):
    q = (
        db.query(AuditLog, User)
        .outerjoin(User, AuditLog.actor_id == User.id)
        .order_by(AuditLog.created_at.desc())
    )
    role_up = role.upper()
    if role_up == "USER":
        q = q.filter(User.role == Role.USER)
    elif role_up == "ADMIN":
        q = q.filter(User.role == Role.ADMIN)
    elif role_up == "SYSTEM":
        q = q.filter(AuditLog.actor_id == None)

    rows = q.limit(limit).all()
    return [
        {
            "id": log.id,
            "actor_id": log.actor_id,
            "actor_email": user.email if user else "System / Sweeper",
            "actor_name": " ".join(filter(None, [user.first_name, user.last_name])) if user else "System",
            "actor_role": user.role.value if user else "SYSTEM",
            "action": log.action,
            "detail": log.detail,
            "created_at": log.created_at.isoformat(),
        }
        for log, user in rows
    ]


@router.post("/users/{user_id}/verify")
def verify_user(user_id: int, db: Session = Depends(get_db), _=Depends(require_admin)):
    from fastapi import HTTPException
    from app.services.email_service import send_email

    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "User not found")
    user.admin_verified = True
    user.verification_status = "VERIFIED"
    send_email(
        db,
        user.email,
        "TicketPulse — Account Approved by Admin",
        f"Hello {user.first_name or user.email},\n\nGreat news! Your TicketPulse account has been verified by an administrator. You can now sign in and book events.\n",
    )
    db.commit()
    return {"id": user.id, "verification_status": user.verification_status}


@router.post("/users/{user_id}/reject")
def reject_user(user_id: int, db: Session = Depends(get_db), _=Depends(require_admin)):
    from fastapi import HTTPException
    from app.services.email_service import send_email

    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "User not found")
    user.admin_verified = False
    user.verification_status = "REJECTED"
    send_email(
        db,
        user.email,
        "TicketPulse — Account Verification Update",
        f"Hello {user.first_name or user.email},\n\nYour account verification was not approved by an administrator.\n",
    )
    db.commit()
    return {"id": user.id, "verification_status": user.verification_status}
