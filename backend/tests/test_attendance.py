from datetime import datetime, timedelta, timezone


def test_geofenced_placement_drive_attendance(client, admin_header, auth_header):
    # Admin creates a Placement Drive with precise Pune coordinates (radius 200m)
    ev = client.post(
        "/events",
        json={
            "name": "Incubyte Campus Placement Drive",
            "venue": "COEP Tech Auditorium, Pune",
            "category": "Placement Drive",
            "starts_at": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
            "price": 0.0,
            "seats_total": 100,
            "latitude": 18.5204,
            "longitude": 73.8567,
            "radius_meters": 200,
        },
        headers=admin_header,
    )
    assert ev.status_code == 201
    eid = ev.json()["id"]

    # Student in Mumbai (~120 km away) is rejected (403)
    far = client.post(
        "/attendance/check-in",
        json={"event_id": eid, "latitude": 19.0760, "longitude": 72.8777},
        headers=auth_header,
    )
    assert far.status_code == 403

    # Student inside 200m geofence (~55m away) marks presence (201)
    near = client.post(
        "/attendance/check-in",
        json={"event_id": eid, "latitude": 18.5208, "longitude": 73.8570},
        headers=auth_header,
    )
    assert near.status_code == 201
    data = near.json()
    assert data["status"] == "PRESENT"
    assert data["distance_meters"] <= 200

    # Duplicate check-in is blocked (409)
    dup = client.post(
        "/attendance/check-in",
        json={"event_id": eid, "latitude": 18.5208, "longitude": 73.8570},
        headers=auth_header,
    )
    assert dup.status_code == 409

    # Admin inspects attendance for the drive
    att_list = client.get(f"/attendance/event/{eid}", headers=admin_header)
    assert att_list.status_code == 200
    assert len(att_list.json()) == 1
    assert att_list.json()[0]["status"] == "PRESENT"
