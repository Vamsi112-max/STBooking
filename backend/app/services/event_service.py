import secrets
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.errors import EventCodeTakenError, InvalidGeofenceError, NotFoundError, PastEventError
from app.models import AuditLog, Event, EventStaffContact


def _generate_event_code(db: Session) -> str:
    while True:
        code = "EVT-" + secrets.token_hex(3).upper()
        exists = db.scalar(select(Event.id).where(Event.code == code))
        if exists is None:
            return code


def _validate_geofence_coordinates(latitude: float | None, longitude: float | None) -> None:
    if (latitude is None) != (longitude is None):
        raise InvalidGeofenceError("Latitude and longitude must both be provided to configure attendance.")


def _search_filters(query, name: str | None, venue: str | None, category: str | None,
                    date_from: datetime | None, date_to: datetime | None,
                    price_max: float | None):
    if name:
        query = query.where(Event.name.ilike(f"%{name}%"))
    if venue:
        query = query.where(Event.venue.ilike(f"%{venue}%"))
    if category:
        query = query.where(Event.category.ilike(f"%{category}%"))
    if date_from:
        query = query.where(Event.starts_at >= date_from)
    if date_to:
        query = query.where(Event.starts_at <= date_to)
    if price_max is not None:
        query = query.where(Event.price <= price_max)
    return query


def create_event(db: Session, *, code: str | None, name: str, description: str,
                 venue: str, category: str, starts_at: datetime, price: float,
                 seats_total: int, created_by: int,
                 latitude: float | None = None, longitude: float | None = None,
                 radius_meters: int = 200,
                 staff_contacts: list[dict] | None = None) -> Event:
    if starts_at <= datetime.now(timezone.utc):
        raise PastEventError("Event must start in the future")

    _validate_geofence_coordinates(latitude, longitude)

    if code:
        exists = db.scalar(select(Event.id).where(Event.code == code))
        if exists:
            raise EventCodeTakenError(f"Event code '{code}' is already taken")
    else:
        code = _generate_event_code(db)

    event = Event(
        code=code, name=name, description=description, venue=venue,
        category=category, starts_at=starts_at, price=price,
        seats_total=seats_total, seats_available=seats_total,
        latitude=latitude, longitude=longitude, radius_meters=radius_meters,
        created_by=created_by,
        staff_contacts=[EventStaffContact(**contact) for contact in staff_contacts or []],
    )
    db.add(event)
    db.add(AuditLog(actor_id=created_by, action="event.created", detail=f"{code} {name}"))
    db.commit()
    db.refresh(event)
    return event


def update_event(db: Session, event_id: int, actor_id: int, **fields) -> Event:
    event = db.get(Event, event_id)
    if event is None:
        raise NotFoundError("Event not found")

    if "code" in fields and fields["code"] and fields["code"] != event.code:
        exists = db.scalar(select(Event.id).where(Event.code == fields["code"], Event.id != event_id))
        if exists:
            raise EventCodeTakenError(f"Event code '{fields['code']}' is already taken")

    if "starts_at" in fields and fields["starts_at"] and fields["starts_at"] <= datetime.now(timezone.utc):
        raise PastEventError("Event must start in the future")

    latitude = fields.get("latitude", event.latitude)
    longitude = fields.get("longitude", event.longitude)
    _validate_geofence_coordinates(latitude, longitude)

    allowed = {
        "code", "name", "description", "venue", "category", "starts_at", "price",
        "latitude", "longitude", "radius_meters", "staff_contacts",
    }
    for key, value in fields.items():
        if key == "staff_contacts":
            event.staff_contacts = [EventStaffContact(**contact) for contact in value or []]
            continue
        if key in allowed and (value is not None or key in {"latitude", "longitude"}):
            setattr(event, key, value)

    db.add(AuditLog(actor_id=actor_id, action="event.updated", detail=f"{event.code}"))
    db.commit()
    db.refresh(event)
    return event


def add_seats(db: Session, event_id: int, actor_id: int, count: int) -> Event:
    event = db.get(Event, event_id)
    if event is None:
        raise NotFoundError("Event not found")
    if count <= 0:
        from app.errors import InvalidTicketCountError
        raise InvalidTicketCountError("Seat count must be a positive whole number")

    event.seats_total += count
    event.seats_available += count
    db.add(AuditLog(actor_id=actor_id, action="event.seats_added", detail=f"{event.code} +{count}"))
    db.commit()
    db.refresh(event)
    return event


def delete_event(db: Session, event_id: int, actor_id: int) -> None:
    event = db.get(Event, event_id)
    if event is None:
        raise NotFoundError("Event not found")
    db.add(AuditLog(actor_id=actor_id, action="event.deleted", detail=f"{event.code}"))
    db.delete(event)
    db.commit()


def search_events(db: Session, *, name: str | None = None, venue: str | None = None,
                  category: str | None = None, date_from: datetime | None = None,
                  date_to: datetime | None = None, price_max: float | None = None,
                  include_past: bool = True, page: int = 1, size: int = 20):
    query = select(Event)
    query = _search_filters(query, name, venue, category, date_from, date_to, price_max)
    if not include_past:
        query = query.where(Event.starts_at >= datetime.now(timezone.utc))

    total = db.scalar(select(func.count()).select_from(query.subquery()))
    rows = (
        db.execute(query.order_by(Event.starts_at).limit(size).offset((page - 1) * size))
        .scalars()
        .all()
    )
    return rows, total
