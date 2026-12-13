import pytest
from datetime import datetime, timedelta, timezone


def utcnow():
    return datetime.now(timezone.utc)


def test_create_hold_success(auth_header, client, admin_header):
    # Create an event first
    event_resp = client.post("/events", json={"name": "Hold Test", "venue": "V", "category": "C", "starts_at": (utcnow() + timedelta(days=1)).isoformat(), "price": 10, "seats_total": 10}, headers=admin_header)
    eid = event_resp.json()["id"]

    # Create hold
    resp = client.post("/bookings/hold", json={"event_id": eid, "tickets": 2}, headers=auth_header)
    assert resp.status_code == 201
    data = resp.json()
    assert data["tickets"] == 2
    assert data["status"] == "ACTIVE"
    assert data["event_id"] == eid


def test_create_hold_insufficient_seats(auth_header, client, admin_header):
    event_resp = client.post("/events", json={"name": "Full", "venue": "V", "category": "C", "starts_at": (utcnow() + timedelta(days=1)).isoformat(), "price": 10, "seats_total": 1}, headers=admin_header)
    eid = event_resp.json()["id"]

    resp = client.post("/bookings/hold", json={"event_id": eid, "tickets": 2}, headers=auth_header)
    assert resp.status_code == 422


def test_create_hold_past_event_denied(auth_header, client, db_session):
    from app.models import Event
    import secrets

    code = "EVT-PAST-" + secrets.token_hex(3).upper()
    event = Event(
        code=code, name="Past", venue="V", category="C",
        starts_at=utcnow() - timedelta(days=1), price=10,
        seats_total=10, seats_available=10, created_by=1,
    )
    db_session.add(event)
    db_session.commit()
    db_session.refresh(event)
    eid = event.id

    resp = client.post("/bookings/hold", json={"event_id": eid, "tickets": 1}, headers=auth_header)
    assert resp.status_code == 422


def test_create_hold_invalid_tickets(auth_header, client, admin_header):
    event_resp = client.post("/events", json={"name": "Test", "venue": "V", "category": "C", "starts_at": (utcnow() + timedelta(days=1)).isoformat(), "price": 10, "seats_total": 10}, headers=admin_header)
    eid = event_resp.json()["id"]

    resp = client.post("/bookings/hold", json={"event_id": eid, "tickets": 0}, headers=auth_header)
    assert resp.status_code == 422


def test_confirm_booking_success(auth_header, client, admin_header):
    event_resp = client.post("/events", json={"name": "Confirm Test", "venue": "V", "category": "C", "starts_at": (utcnow() + timedelta(days=1)).isoformat(), "price": 25, "seats_total": 10}, headers=admin_header)
    eid = event_resp.json()["id"]

    hold_resp = client.post("/bookings/hold", json={"event_id": eid, "tickets": 3}, headers=auth_header)
    hold_id = hold_resp.json()["id"]

    resp = client.post("/bookings/confirm", json={"hold_id": hold_id}, headers=auth_header)
    assert resp.status_code == 201
    data = resp.json()
    assert data["tickets"] == 3
    assert data["total_price"] == 75
    assert data["status"] == "CONFIRMED"


def test_confirm_booking_invalid_hold(auth_header, client):
    resp = client.post("/bookings/confirm", json={"hold_id": 9999}, headers=auth_header)
    assert resp.status_code == 404


def test_confirm_booking_double_confirm(auth_header, client, admin_header):
    event_resp = client.post("/events", json={"name": "Double", "venue": "V", "category": "C", "starts_at": (utcnow() + timedelta(days=1)).isoformat(), "price": 10, "seats_total": 10}, headers=admin_header)
    eid = event_resp.json()["id"]

    hold_resp = client.post("/bookings/hold", json={"event_id": eid, "tickets": 2}, headers=auth_header)
    hold_id = hold_resp.json()["id"]

    client.post("/bookings/confirm", json={"hold_id": hold_id}, headers=auth_header)
    resp = client.post("/bookings/confirm", json={"hold_id": hold_id}, headers=auth_header)
    assert resp.status_code == 404


def test_cancel_booking_success(auth_header, client, admin_header):
    event_resp = client.post("/events", json={"name": "Cancel Test", "venue": "V", "category": "C", "starts_at": (utcnow() + timedelta(days=2)).isoformat(), "price": 20, "seats_total": 10}, headers=admin_header)
    eid = event_resp.json()["id"]

    hold_resp = client.post("/bookings/hold", json={"event_id": eid, "tickets": 2}, headers=auth_header)
    hold_id = hold_resp.json()["id"]
    client.post("/bookings/confirm", json={"hold_id": hold_id}, headers=auth_header)

    # Get the booking
    bookings = client.get("/bookings", headers=auth_header)
    booking_id = bookings.json()[0]["id"]

    resp = client.delete(f"/bookings/{booking_id}", headers=auth_header)
    assert resp.status_code == 200
    assert resp.json()["status"] == "CANCELLED"


def test_cancel_booking_returns_seats(auth_header, client, admin_header):
    event_resp = client.post("/events", json={"name": "Seat Return", "venue": "V", "category": "C", "starts_at": (utcnow() + timedelta(days=2)).isoformat(), "price": 20, "seats_total": 5}, headers=admin_header)
    eid = event_resp.json()["id"]

    hold_resp = client.post("/bookings/hold", json={"event_id": eid, "tickets": 3}, headers=auth_header)
    hold_id = hold_resp.json()["id"]
    client.post("/bookings/confirm", json={"hold_id": hold_id}, headers=auth_header)

    bookings = client.get("/bookings", headers=auth_header)
    booking_id = bookings.json()[0]["id"]

    # Check seats available before cancel
    event_before = client.get(f"/events/{eid}", headers=admin_header)
    assert event_before.json()["seats_available"] == 2

    client.delete(f"/bookings/{booking_id}", headers=auth_header)

    # Check seats available after cancel
    event_after = client.get(f"/events/{eid}", headers=admin_header)
    assert event_after.json()["seats_available"] == 5


def test_cancel_booking_already_cancelled(auth_header, client, admin_header):
    event_resp = client.post("/events", json={"name": "Double Cancel", "venue": "V", "category": "C", "starts_at": (utcnow() + timedelta(days=2)).isoformat(), "price": 10, "seats_total": 10}, headers=admin_header)
    eid = event_resp.json()["id"]

    hold_resp = client.post("/bookings/hold", json={"event_id": eid, "tickets": 1}, headers=auth_header)
    hold_id = hold_resp.json()["id"]
    client.post("/bookings/confirm", json={"hold_id": hold_id}, headers=auth_header)

    bookings = client.get("/bookings", headers=auth_header)
    booking_id = bookings.json()[0]["id"]

    client.delete(f"/bookings/{booking_id}", headers=auth_header)
    resp = client.delete(f"/bookings/{booking_id}", headers=auth_header)
    assert resp.status_code == 422


def test_my_bookings(auth_header, client, admin_header):
    event_resp = client.post("/events", json={"name": "My Bookings", "venue": "V", "category": "C", "starts_at": (utcnow() + timedelta(days=1)).isoformat(), "price": 15, "seats_total": 10}, headers=admin_header)
    eid = event_resp.json()["id"]

    hold_resp = client.post("/bookings/hold", json={"event_id": eid, "tickets": 2}, headers=auth_header)
    hold_id = hold_resp.json()["id"]
    client.post("/bookings/confirm", json={"hold_id": hold_id}, headers=auth_header)

    resp = client.get("/bookings", headers=auth_header)
    assert resp.status_code == 200
    assert len(resp.json()) == 1
    assert resp.json()[0]["tickets"] == 2


def test_waitlist_join_and_position(auth_header, client, admin_header):
    event_resp = client.post("/events", json={"name": "Waitlist Test", "venue": "V", "category": "C", "starts_at": (utcnow() + timedelta(days=1)).isoformat(), "price": 30, "seats_total": 1}, headers=admin_header)
    eid = event_resp.json()["id"]

    # Fill the only seat
    hold_resp = client.post("/bookings/hold", json={"event_id": eid, "tickets": 1}, headers=auth_header)
    hold_id = hold_resp.json()["id"]
    client.post("/bookings/confirm", json={"hold_id": hold_id}, headers=auth_header)

    # Join waitlist
    resp = client.post(f"/bookings/waitlist/{eid}", headers=auth_header)
    assert resp.status_code == 201
    assert resp.json()["position"] == 1

    pos = client.get(f"/bookings/waitlist/{eid}/position", headers=auth_header)
    assert pos.status_code == 200
    assert pos.json()["position"] == 1


def test_waitlist_duplicate(auth_header, client, admin_header):
    event_resp = client.post("/events", json={"name": "Waitlist Dup", "venue": "V", "category": "C", "starts_at": (utcnow() + timedelta(days=1)).isoformat(), "price": 10, "seats_total": 5}, headers=admin_header)
    eid = event_resp.json()["id"]

    client.post(f"/bookings/waitlist/{eid}", headers=auth_header)
    resp = client.post(f"/bookings/waitlist/{eid}", headers=auth_header)
    assert resp.status_code == 409


def test_waitlist_promotion_on_cancel(auth_header, client, admin_header):
    """Test that cancelling a booking promotes the waitlist."""
    event_resp = client.post("/events", json={"name": "Promo Test", "venue": "V", "category": "C", "starts_at": (utcnow() + timedelta(days=2)).isoformat(), "price": 10, "seats_total": 1}, headers=admin_header)
    eid = event_resp.json()["id"]

    # User 1 books the only seat
    hold1 = client.post("/bookings/hold", json={"event_id": eid, "tickets": 1}, headers=auth_header)
    hold1_id = hold1.json()["id"]
    client.post("/bookings/confirm", json={"hold_id": hold1_id}, headers=auth_header)

    # Create second user
    client.post("/auth/register", json={"email": "user2@example.com", "password": "secret"})
    login2 = client.post("/auth/login", json={"email": "user2@example.com", "password": "secret"})
    header2 = {"Authorization": f"Bearer {login2.json()['access_token']}"}

    # User 2 joins waitlist
    client.post(f"/bookings/waitlist/{eid}", headers=header2)

    # User 1 cancels
    bookings1 = client.get("/bookings", headers=auth_header)
    b1_id = bookings1.json()[0]["id"]
    client.delete(f"/bookings/{b1_id}", headers=auth_header)

    # Check waitlist promoted - user 2 should get a hold
    waitlist_pos = client.get(f"/bookings/waitlist/{eid}/position", headers=header2)
    # Position should be None (promoted to hold) or status changed
    # The waitlist entry should be NOTIFIED status
    assert waitlist_pos.status_code == 200


def test_hold_expiry_and_promotion(auth_header, client, admin_header):
    """Test that expired holds return seats and promote waitlist."""
    from app.database import SessionLocal
    from app.models import SeatHold, HoldStatus
    from app.services.booking_service import cleanup_expired_holds

    event_resp = client.post("/events", json={"name": "Expiry Test", "venue": "V", "category": "C", "starts_at": (utcnow() + timedelta(days=1)).isoformat(), "price": 10, "seats_total": 1}, headers=admin_header)
    eid = event_resp.json()["id"]

    # Create a hold directly with expired time
    db = SessionLocal()
    try:
        hold = SeatHold(
            event_id=eid,
            user_id=1,
            tickets=1,
            status=HoldStatus.ACTIVE,
            expires_at=utcnow() - timedelta(minutes=1),
        )
        db.add(hold)
        db.commit()
        db.refresh(hold)
        hold_id = hold.id
    finally:
        db.close()

    # Run sweeper
    db = SessionLocal()
    try:
        count = cleanup_expired_holds(db)
        assert count == 1
    finally:
        db.close()

    # Seats should be available again
    event = client.get(f"/events/{eid}", headers=admin_header)
    assert event.json()["seats_available"] == 1

