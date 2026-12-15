from datetime import datetime
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.deps import current_user, require_admin
from app.database import get_db
from app.models import Role, Event, User
from app.services.event_service import (
    create_event, update_event, add_seats, delete_event, search_events,
)

router = APIRouter(prefix="/events", tags=["events"])


class EventStaffContactIn(BaseModel):
    role: str = Field(..., pattern="^(Guide|Faculty|Placement Officer)$")
    full_name: str = Field(..., min_length=1, max_length=160)
    email: str = Field("", max_length=255)
    phone: str = Field("", max_length=30)


class EventStaffContactOut(EventStaffContactIn):
    id: int

    model_config = ConfigDict(from_attributes=True)


class EventIn(BaseModel):
    code: Optional[str] = Field(None, max_length=32)
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    description: str = ""
    venue: Optional[str] = Field(None, min_length=1, max_length=200)
    category: Optional[str] = Field(None, min_length=1, max_length=50)
    starts_at: Optional[datetime] = None
    price: Optional[float] = Field(None, ge=0)
    seats_total: Optional[int] = Field(None, ge=1)
    latitude: Optional[float] = Field(None, ge=-90, le=90)
    longitude: Optional[float] = Field(None, ge=-180, le=180)
    radius_meters: Optional[int] = Field(200, ge=10, le=50000)
    staff_contacts: Optional[list[EventStaffContactIn]] = None


class EventOut(BaseModel):
    id: int
    code: str
    name: str
    description: str
    venue: str
    category: str
    starts_at: datetime
    price: float
    seats_total: int
    seats_available: int
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    radius_meters: int = 200

    model_config = ConfigDict(from_attributes=True)


class EventListOut(BaseModel):
    items: list[EventOut]
    total: int
    page: int
    size: int


@router.post("", response_model=EventOut, status_code=201)
def create(payload: EventIn, user: User = Depends(require_admin), db: Session = Depends(get_db)):
    try:
        return create_event(
            db,
            code=payload.code,
            name=payload.name,
            description=payload.description,
            venue=payload.venue,
            category=payload.category,
            starts_at=payload.starts_at,
            price=payload.price,
            seats_total=payload.seats_total,
            created_by=user.id,
            latitude=payload.latitude,
            longitude=payload.longitude,
            radius_meters=payload.radius_meters or 200,
            staff_contacts=[contact.model_dump() for contact in payload.staff_contacts or []],
        )
    except Exception as e:
        if hasattr(e, "status_code"):
            raise HTTPException(e.status_code, str(e))
        raise


@router.get("", response_model=EventListOut)
def list_events(
    name: Optional[str] = None,
    venue: Optional[str] = None,
    category: Optional[str] = None,
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
    price_max: Optional[float] = None,
    include_past: bool = False,
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    items, total = search_events(
        db,
        name=name, venue=venue, category=category,
        date_from=date_from, date_to=date_to,
        price_max=price_max, include_past=include_past,
        page=page, size=size,
    )
    return EventListOut(items=items, total=total, page=page, size=size)


@router.get("/{event_id}", response_model=EventOut)
def get_event(event_id: int, db: Session = Depends(get_db)):
    event = db.get(Event, event_id)
    if not event:
        raise HTTPException(404, "Event not found")
    return event


@router.get("/{event_id}/staff-contacts", response_model=list[EventStaffContactOut])
def event_staff_contacts(
    event_id: int,
    db: Session = Depends(get_db),
    _=Depends(require_admin),
):
    event = db.get(Event, event_id)
    if not event:
        raise HTTPException(404, "Event not found")
    return event.staff_contacts


@router.patch("/{event_id}", response_model=EventOut)
def update(event_id: int, payload: EventIn, user: User = Depends(require_admin), db: Session = Depends(get_db)):
    try:
        return update_event(db, event_id, user.id, **payload.model_dump(exclude_unset=True))
    except Exception as e:
        if hasattr(e, "status_code"):
            raise HTTPException(e.status_code, str(e))
        raise


@router.post("/{event_id}/seats", response_model=EventOut)
def add(event_id: int, background_tasks: BackgroundTasks, count: int = Query(..., ge=1), user: User = Depends(require_admin), db: Session = Depends(get_db)):
    try:
        ev = add_seats(db, event_id, user.id, count)
        from app.routers.ws import broadcast_event
        from app.routers.bookings import _build_ws_state
        background_tasks.add_task(broadcast_event, event_id, _build_ws_state(db, event_id, "seats.added"))
        return ev
    except Exception as e:
        if hasattr(e, "status_code"):
            raise HTTPException(e.status_code, str(e))
        raise


@router.delete("/{event_id}", status_code=204)
def delete(event_id: int, user: User = Depends(require_admin), db: Session = Depends(get_db)):
    try:
        delete_event(db, event_id, user.id)
    except Exception as e:
        if hasattr(e, "status_code"):
            raise HTTPException(e.status_code, str(e))
        raise
