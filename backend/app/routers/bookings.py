from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.deps import current_user
from app.database import get_db
from app.models import Booking, BookingStatus, Event, SeatHold, HoldStatus, WaitlistEntry, User
from app.routers.ws import broadcast_event
from app.services.booking_service import (
    create_hold, confirm_booking_from_hold, cancel_booking, my_bookings,
    join_waitlist, get_waitlist_position, promote_waitlist,
)

router = APIRouter(prefix="/bookings", tags=["bookings"])


def _build_ws_state(db: Session, event_id: int, event_name: str) -> dict:
    ev = db.get(Event, event_id)
    holds = db.query(SeatHold).filter(
        SeatHold.event_id == event_id, SeatHold.status == HoldStatus.ACTIVE
    ).all()
    return {
        "type": "state",
        "event": event_name,
        "event_id": event_id,
        "seats_available": ev.seats_available if ev else 0,
        "holds": [{"tickets": h.tickets, "expires_at": h.expires_at.isoformat()} for h in holds],
    }


class HoldIn(BaseModel):
    event_id: int
    tickets: int = Field(..., ge=1)


class HoldOut(BaseModel):
    id: int
    event_id: int
    tickets: int
    expires_at: str
    status: str


class ConfirmIn(BaseModel):
    hold_id: int


class BookingOut(BaseModel):
    id: int
    event_id: int
    event_name: str
    event_code: str
    tickets: int
    total_price: float
    booked_at: str
    status: str

    model_config = ConfigDict(from_attributes=True)


class WaitlistOut(BaseModel):
    position: int
    status: str


@router.post("/hold", response_model=HoldOut, status_code=201)
def hold_seats(payload: HoldIn, background_tasks: BackgroundTasks, user: User = Depends(current_user), db: Session = Depends(get_db)):
    try:
        hold = create_hold(db, user.id, payload.event_id, payload.tickets)
        background_tasks.add_task(broadcast_event, payload.event_id, _build_ws_state(db, payload.event_id, "hold.created"))
        return HoldOut(
            id=hold.id, event_id=hold.event_id, tickets=hold.tickets,
            expires_at=hold.expires_at.isoformat(), status=hold.status.value,
        )
    except Exception as e:
        if hasattr(e, "status_code"):
            raise HTTPException(e.status_code, str(e))
        raise


@router.post("/confirm", response_model=BookingOut, status_code=201)
def confirm(payload: ConfirmIn, background_tasks: BackgroundTasks, user: User = Depends(current_user), db: Session = Depends(get_db)):
    try:
        booking = confirm_booking_from_hold(db, user.id, payload.hold_id)
        background_tasks.add_task(broadcast_event, booking.event_id, _build_ws_state(db, booking.event_id, "booking.confirmed"))
        return BookingOut(
            id=booking.id, event_id=booking.event_id,
            event_name=booking.event.name, event_code=booking.event.code,
            tickets=booking.tickets, total_price=booking.total_price,
            booked_at=booking.booked_at.isoformat(), status=booking.status.value,
        )
    except Exception as e:
        if hasattr(e, "status_code"):
            raise HTTPException(e.status_code, str(e))
        raise


@router.get("", response_model=list[BookingOut])
def list_mine(
    include_cancelled: bool = False,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    bookings = my_bookings(db, user.id, include_cancelled)
    return [
        BookingOut(
            id=b.id, event_id=b.event_id,
            event_name=b.event.name, event_code=b.event.code,
            tickets=b.tickets, total_price=b.total_price,
            booked_at=b.booked_at.isoformat(), status=b.status.value,
        )
        for b in bookings
    ]


@router.get("/holds", response_model=list[HoldOut])
def my_holds(user: User = Depends(current_user), db: Session = Depends(get_db)):
    holds = (
        db.query(SeatHold)
        .filter(SeatHold.user_id == user.id, SeatHold.status == HoldStatus.ACTIVE)
        .order_by(SeatHold.expires_at)
        .all()
    )
    return [
        HoldOut(
            id=h.id, event_id=h.event_id, tickets=h.tickets,
            expires_at=h.expires_at.isoformat(), status=h.status.value,
        )
        for h in holds
    ]


@router.delete("/{booking_id}", response_model=BookingOut)
def cancel(booking_id: int, background_tasks: BackgroundTasks, user: User = Depends(current_user), db: Session = Depends(get_db)):
    try:
        booking = cancel_booking(db, user.id, booking_id)
        background_tasks.add_task(broadcast_event, booking.event_id, _build_ws_state(db, booking.event_id, "booking.cancelled"))
        return BookingOut(
            id=booking.id, event_id=booking.event_id,
            event_name=booking.event.name, event_code=booking.event.code,
            tickets=booking.tickets, total_price=booking.total_price,
            booked_at=booking.booked_at.isoformat(), status=booking.status.value,
        )
    except Exception as e:
        if hasattr(e, "status_code"):
            raise HTTPException(e.status_code, str(e))
        raise


@router.post("/waitlist/{event_id}", response_model=WaitlistOut, status_code=201)
def waitlist(event_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    try:
        entry = join_waitlist(db, user.id, event_id)
        return WaitlistOut(position=entry.position, status=entry.status)
    except Exception as e:
        if hasattr(e, "status_code"):
            raise HTTPException(e.status_code, str(e))
        raise


@router.get("/waitlist/{event_id}/position", response_model=WaitlistOut)
def waitlist_pos(event_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    entry = (
        db.query(WaitlistEntry)
        .filter(WaitlistEntry.event_id == event_id, WaitlistEntry.user_id == user.id)
        .first()
    )
    if entry is None:
        raise HTTPException(404, "Not on waitlist")
    return WaitlistOut(position=entry.position, status=entry.status)
