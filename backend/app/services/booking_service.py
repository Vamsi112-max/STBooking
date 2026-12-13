from datetime import datetime, timedelta, timezone

from sqlalchemy import select, func
from sqlalchemy.orm import Session, joinedload

from app.config import get_settings
from app.errors import (
    AlreadyCancelledError,
    InvalidTicketCountError,
    NoHoldError,
    NotEnoughSeatsError,
    NotFoundError,
    PastEventError,
)
from app.models import (
    AuditLog,
    Booking,
    BookingStatus,
    Event,
    OutboxMessage,
    SeatHold,
    HoldStatus,
    WaitlistEntry,
)

settings = get_settings()


def _audit(db: Session, actor_id: int | None, action: str, detail: str) -> None:
    db.add(AuditLog(actor_id=actor_id, action=action, detail=detail))


def _outbox(db: Session, type_: str, payload: dict) -> None:
    db.add(OutboxMessage(type=type_, payload=payload))


def _seats_available(db: Session, event: Event) -> int:
    return event.seats_available


def _atomic_decrement_seats(db: Session, event_id: int, tickets: int) -> bool:
    """Atomically decrement seats_available if enough remain. Returns True on success."""
    result = db.execute(
        Event.__table__.update()
        .where(Event.id == event_id, Event.seats_available >= tickets)
        .values(seats_available=Event.seats_available - tickets)
    )
    return result.rowcount > 0


def create_hold(db: Session, user_id: int, event_id: int, tickets: int) -> SeatHold:
    if tickets <= 0:
        raise InvalidTicketCountError("Ticket count must be a positive whole number")

    event = db.get(Event, event_id)
    if event is None:
        raise NotFoundError("Event not found")

    # Ensure timezone-aware comparison (SQLite may return naive UTC)
    starts_at = event.starts_at
    if starts_at.tzinfo is None:
        starts_at = starts_at.replace(tzinfo=timezone.utc)
    if starts_at <= datetime.now(timezone.utc):
        raise PastEventError("Cannot book past events")

    available = _seats_available(db, event)
    if tickets > available:
        raise NotEnoughSeatsError(f"Only {available} seats available")

    hold = SeatHold(
        event_id=event_id,
        user_id=user_id,
        tickets=tickets,
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=settings.hold_ttl_minutes),
    )
    db.add(hold)
    _audit(db, user_id, "hold.created", f"event={event_id} tickets={tickets}")
    db.commit()
    db.refresh(hold)
    return hold


def confirm_booking_from_hold(db: Session, user_id: int, hold_id: int) -> Booking:
    hold = (
        db.query(SeatHold)
        .options(joinedload(SeatHold.event))
        .filter(SeatHold.id == hold_id, SeatHold.user_id == user_id)
        .first()
    )
    if hold is None or hold.status != HoldStatus.ACTIVE:
        raise NoHoldError("No active hold found")

    # Ensure timezone-aware comparison
    starts_at = hold.event.starts_at
    if starts_at.tzinfo is None:
        starts_at = starts_at.replace(tzinfo=timezone.utc)
    if starts_at <= datetime.now(timezone.utc):
        raise PastEventError("Cannot book past events")

    success = _atomic_decrement_seats(db, hold.event_id, hold.tickets)
    if not success:
        hold.status = HoldStatus.RELEASED
        db.commit()
        raise NotEnoughSeatsError("Seats no longer available")

    total_price = float(round(hold.tickets * hold.event.price, 2))
    booking = Booking(
        user_id=user_id,
        event_id=hold.event_id,
        tickets=hold.tickets,
        total_price=total_price,
    )
    hold.status = HoldStatus.CONFIRMED
    db.add(booking)
    _audit(db, user_id, "booking.confirmed", f"event={hold.event_id} tickets={hold.tickets} total={total_price}")
    _outbox(db, "booking.confirmed", {
        "booking_id": booking.id, "user_id": user_id, "event_id": hold.event_id,
        "tickets": hold.tickets, "total_price": total_price,
    })
    db.flush()
    from app.models import User as UserModel
    from app.services.email_service import send_email
    u = db.get(UserModel, user_id)
    if u:
        send_email(
            db,
            u.email,
            f"TicketPulse E-Ticket Confirmed — {hold.event.name} (#{booking.id})",
            (
                f"Hello {u.first_name or u.email},\n\n"
                f"Your booking is confirmed!\n"
                f"Booking ID: #{booking.id}\n"
                f"Event: {hold.event.name} ({hold.event.code})\n"
                f"Venue: {hold.event.venue}\n"
                f"Date & Time: {hold.event.starts_at}\n"
                f"Tickets: {hold.tickets}\n"
                f"Total Paid: ${total_price:.2f}\n\n"
                f"Show Booking #{booking.id} at the venue gate. Enjoy the event!\n"
            ),
        )
    db.commit()
    db.refresh(booking)
    return booking


def cancel_booking(db: Session, user_id: int, booking_id: int) -> Booking:
    booking = (
        db.query(Booking)
        .options(joinedload(Booking.event))
        .filter(Booking.id == booking_id, Booking.user_id == user_id)
        .first()
    )
    if booking is None:
        raise NotFoundError("Booking not found")
    if booking.status == BookingStatus.CANCELLED:
        raise AlreadyCancelledError("Booking already cancelled")

    # Ensure timezone-aware comparison (SQLite may return naive UTC)
    starts_at = booking.event.starts_at
    if starts_at.tzinfo is None:
        starts_at = starts_at.replace(tzinfo=timezone.utc)
    if starts_at <= datetime.now(timezone.utc):
        raise PastEventError("Cannot cancel after event has started")

    event = booking.event
    event.seats_available += booking.tickets
    booking.status = BookingStatus.CANCELLED
    booking.cancelled_at = datetime.now(timezone.utc)

    _audit(db, user_id, "booking.cancelled", f"event={event.id} tickets={booking.tickets}")
    _outbox(db, "booking.cancelled", {
        "booking_id": booking.id, "user_id": user_id, "event_id": event.id,
        "tickets": booking.tickets,
    })

    # Promote waitlist
    promote_waitlist(db, event.id)

    db.commit()
    db.refresh(booking)
    return booking


def my_bookings(db: Session, user_id: int, include_cancelled: bool = False):
    query = (
        db.query(Booking)
        .options(joinedload(Booking.event))
        .filter(Booking.user_id == user_id)
    )
    if not include_cancelled:
        query = query.filter(Booking.status == BookingStatus.CONFIRMED)
    return query.order_by(Booking.booked_at.desc()).all()


def promote_waitlist(db: Session, event_id: int) -> None:
    """Give the next waitlisted user a hold when seats become available."""
    event = db.get(Event, event_id)
    if event is None or event.seats_available <= 0:
        return

    entry = (
        db.query(WaitlistEntry)
        .filter(WaitlistEntry.event_id == event_id, WaitlistEntry.status == "WAITING")
        .order_by(WaitlistEntry.position)
        .first()
    )
    if not entry:
        return

    entry.status = "NOTIFIED"
    hold = SeatHold(
        event_id=event_id,
        user_id=entry.user_id,
        tickets=1,
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=settings.hold_ttl_minutes),
    )
    db.add(hold)
    _audit(db, None, "waitlist.promoted", f"event={event_id} user={entry.user_id}")
    _outbox(db, "waitlist.promoted", {
        "event_id": event_id, "user_id": entry.user_id, "hold_id": hold.id,
    })
    # Position recalc is lazy; we don't shift numbers on every promote


def join_waitlist(db: Session, user_id: int, event_id: int) -> WaitlistEntry:
    event = db.get(Event, event_id)
    if event is None:
        raise NotFoundError("Event not found")

    existing = db.scalar(
        select(WaitlistEntry.id).where(
            WaitlistEntry.event_id == event_id,
            WaitlistEntry.user_id == user_id,
        )
    )
    if existing:
        from app.errors import AlreadyBookedError
        raise AlreadyBookedError("Already on waitlist")

    max_pos = db.scalar(
        select(func.max(WaitlistEntry.position)).where(WaitlistEntry.event_id == event_id)
    ) or 0
    entry = WaitlistEntry(event_id=event_id, user_id=user_id, position=max_pos + 1)
    db.add(entry)
    _audit(db, user_id, "waitlist.joined", f"event={event_id} pos={entry.position}")
    db.commit()
    db.refresh(entry)
    return entry


def get_waitlist_position(db: Session, user_id: int, event_id: int) -> int | None:
    entry = db.scalar(
        select(WaitlistEntry).where(
            WaitlistEntry.event_id == event_id,
            WaitlistEntry.user_id == user_id,
        )
    )
    if entry is None:
        return None
    return entry.position


def cleanup_expired_holds(db: Session) -> int:
    """Sweeper: expire holds past their TTL, return seats, promote waitlist."""
    now = datetime.now(timezone.utc)
    expired = (
        db.query(SeatHold)
        .filter(SeatHold.status == HoldStatus.ACTIVE, SeatHold.expires_at < now)
        .all()
    )
    count = 0
    for hold in expired:
        event = db.get(Event, hold.event_id)
        if event:
            event.seats_available += hold.tickets
        hold.status = HoldStatus.EXPIRED
        _audit(db, hold.user_id, "hold.expired", f"event={hold.event_id} tickets={hold.tickets}")
        _outbox(db, "hold.expired", {"hold_id": hold.id, "event_id": hold.event_id})
        promote_waitlist(db, hold.event_id)
        count += 1
    db.commit()
    return count
