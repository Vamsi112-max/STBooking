from datetime import datetime, timedelta, timezone


def test_customer_agent_fallback_search_and_confirm(client, monkeypatch):
    from app.services import ai_copilot

    # Force deterministic offline fallback so test doesn't depend on external network
    monkeypatch.setattr(ai_copilot.settings, "openrouter_api_key", "")

    resp = client.post(
        "/ai/customer",
        json={"message": "Show me concerts in Mumbai", "context": {"current_path": "/events"}},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "reply" in data
    assert isinstance(data["steps"], list) and len(data["steps"]) >= 1

    # Confirm booking when active hold exists
    resp2 = client.post(
        "/ai/customer",
        json={"message": "Confirm my payment", "context": {"has_active_hold": True}},
    )
    assert resp2.status_code == 200
    assert resp2.json()["steps"][0]["action"] == "confirm_booking"


def test_atomic_confirm_prevents_oversell_on_last_seat(client, admin_header, auth_header):
    # Create event with exactly 1 seat
    ev = client.post(
        "/events",
        json={
            "name": "Last Seat Concert",
            "venue": "Wankhede Stadium, Mumbai",
            "category": "Concert",
            "starts_at": (datetime.now(timezone.utc) + timedelta(days=2)).isoformat(),
            "price": 100.0,
            "seats_total": 1,
        },
        headers=admin_header,
    )
    assert ev.status_code == 201
    eid = ev.json()["id"]

    # Two holds created for the 1 remaining seat
    h1 = client.post("/bookings/hold", json={"event_id": eid, "tickets": 1}, headers=auth_header)
    h2 = client.post("/bookings/hold", json={"event_id": eid, "tickets": 1}, headers=admin_header)
    assert h1.status_code == 201
    assert h2.status_code == 201

    # First confirm succeeds, second confirm is rejected cleanly (422 NotEnoughSeats)
    c1 = client.post("/bookings/confirm", json={"hold_id": h1.json()["id"]}, headers=auth_header)
    c2 = client.post("/bookings/confirm", json={"hold_id": h2.json()["id"]}, headers=admin_header)
    assert c1.status_code == 201
    assert c2.status_code == 422

    # Verify seats_available == 0 (never negative)
    ev_after = client.get(f"/events/{eid}").json()
    assert ev_after["seats_available"] == 0
