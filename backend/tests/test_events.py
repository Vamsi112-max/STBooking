import pytest
from datetime import datetime, timedelta, timezone


def utcnow():
    return datetime.now(timezone.utc)


def test_create_event_success(admin_header, client):
    payload = {
        "name": "Taylor Swift Concert",
        "venue": "Stadium",
        "category": "Concert",
        "starts_at": (utcnow() + timedelta(days=7)).isoformat(),
        "price": 99.99,
        "seats_total": 100,
    }
    resp = client.post("/events", json=payload, headers=admin_header)
    assert resp.status_code == 201
    data = resp.json()
    assert data["name"] == "Taylor Swift Concert"
    assert data["code"].startswith("EVT-")
    assert data["seats_available"] == 100


def test_create_event_past_start_denied(admin_header, client):
    payload = {
        "name": "Past Event",
        "venue": "Hall",
        "category": "Theater",
        "starts_at": (utcnow() - timedelta(days=1)).isoformat(),
        "price": 10,
        "seats_total": 50,
    }
    resp = client.post("/events", json=payload, headers=admin_header)
    assert resp.status_code == 422


def test_create_event_duplicate_code(admin_header, client):
    code = "EVT-TEST01"
    base = {
        "name": "Event 1", "venue": "A", "category": "Concert",
        "starts_at": (utcnow() + timedelta(days=1)).isoformat(), "price": 10, "seats_total": 10,
    }
    client.post("/events", json={**base, "code": code}, headers=admin_header)
    resp = client.post("/events", json={**base, "name": "Event 2", "code": code}, headers=admin_header)
    assert resp.status_code == 409


def test_list_events_search_filters(admin_header, client):
    # Create test events
    base_time = utcnow() + timedelta(days=2)
    client.post("/events", json={"name": "Rock Fest", "venue": "Arena", "category": "Concert", "starts_at": base_time.isoformat(), "price": 100, "seats_total": 200}, headers=admin_header)
    client.post("/events", json={"name": "Jazz Night", "venue": "Club", "category": "Concert", "starts_at": (base_time + timedelta(days=5)).isoformat(), "price": 50, "seats_total": 100}, headers=admin_header)
    client.post("/events", json={"name": "Comedy Show", "venue": "Theater", "category": "Comedy", "starts_at": base_time.isoformat(), "price": 30, "seats_total": 80}, headers=admin_header)

    # Filter by name
    resp = client.get("/events?name=Rock", headers=admin_header)
    assert resp.status_code == 200
    assert resp.json()["total"] == 1
    assert resp.json()["items"][0]["name"] == "Rock Fest"

    # Filter by category
    resp = client.get("/events?category=Concert", headers=admin_header)
    assert resp.status_code == 200
    assert resp.json()["total"] == 2

    # Filter by price
    resp = client.get("/events?price_max=60", headers=admin_header)
    assert resp.status_code == 200
    assert resp.json()["total"] == 2

    # Filter by date range (use date-only format)
    date_from = base_time.strftime("%Y-%m-%d")
    date_to = (base_time + timedelta(days=2)).strftime("%Y-%m-%d")
    resp = client.get(f"/events?date_from={date_from}&date_to={date_to}", headers=admin_header)
    assert resp.status_code == 200
    assert resp.json()["total"] == 2  # Rock Fest + Comedy Show


def test_get_event_not_found(admin_header, client):
    resp = client.get("/events/9999", headers=admin_header)
    assert resp.status_code == 404


def test_update_event(admin_header, client):
    create = client.post("/events", json={"name": "Orig", "venue": "V", "category": "C", "starts_at": (utcnow() + timedelta(days=3)).isoformat(), "price": 10, "seats_total": 10}, headers=admin_header)
    eid = create.json()["id"]
    resp = client.patch(f"/events/{eid}", json={"name": "Updated", "price": 25}, headers=admin_header)
    assert resp.status_code == 200
    assert resp.json()["name"] == "Updated"
    assert resp.json()["price"] == 25


def test_add_seats(admin_header, client):
    create = client.post("/events", json={"name": "Add Seats", "venue": "V", "category": "C", "starts_at": (utcnow() + timedelta(days=1)).isoformat(), "price": 10, "seats_total": 10}, headers=admin_header)
    eid = create.json()["id"]
    resp = client.post(f"/events/{eid}/seats?count=20", headers=admin_header)
    assert resp.status_code == 200
    assert resp.json()["seats_total"] == 30
    assert resp.json()["seats_available"] == 30


def test_delete_event(admin_header, client):
    create = client.post("/events", json={"name": "To Delete", "venue": "V", "category": "C", "starts_at": (utcnow() + timedelta(days=1)).isoformat(), "price": 10, "seats_total": 10}, headers=admin_header)
    eid = create.json()["id"]
    resp = client.delete(f"/events/{eid}", headers=admin_header)
    assert resp.status_code == 204
    get = client.get(f"/events/{eid}", headers=admin_header)
    assert get.status_code == 404
