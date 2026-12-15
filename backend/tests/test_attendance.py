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

    hold = client.post("/bookings/hold", json={"event_id": eid, "tickets": 1}, headers=auth_header)
    assert hold.status_code == 201
    confirm = client.post("/bookings/confirm", json={"hold_id": hold.json()["id"]}, headers=auth_header)
    assert confirm.status_code == 201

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


def test_check_in_requires_confirmed_registration(client, admin_header, auth_header):
    event = client.post(
        "/events",
        json={
            "name": "Registered Drive",
            "venue": "Campus",
            "category": "Placement Drive",
            "starts_at": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
            "price": 0,
            "seats_total": 10,
            "latitude": 18.5204,
            "longitude": 73.8567,
        },
        headers=admin_header,
    )

    check_in = client.post(
        "/attendance/check-in",
        json={"event_id": event.json()["id"], "latitude": 18.5204, "longitude": 73.8567},
        headers=auth_header,
    )
    assert check_in.status_code == 403
    assert "confirmed registration" in check_in.json()["detail"]


def test_absent_reminder_roster_and_csv_report(
    client, admin_header, test_user, db_session
):
    from app.models import AttendanceRecord, Booking, BookingStatus, OutboxMessage, Role, User
    from app.security import hash_password

    event_response = client.post(
        "/events",
        json={
            "name": "Campus Placement Drive",
            "venue": "Main Hall",
            "category": "Placement Drive",
            "starts_at": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
            "price": 0,
            "seats_total": 70,
            "latitude": 18.5204,
            "longitude": 73.8567,
            "radius_meters": 150,
            "staff_contacts": [
                {"role": "Guide", "full_name": "Asha Guide", "email": "guide@example.com", "phone": "111"},
                {"role": "Faculty", "full_name": "Ravi Faculty", "email": "faculty@example.com", "phone": "222"},
                {
                    "role": "Placement Officer",
                    "full_name": "Mina Officer",
                    "email": "officer@example.com",
                    "phone": "333",
                },
            ],
        },
        headers=admin_header,
    )
    assert event_response.status_code == 201
    event_id = event_response.json()["id"]
    assert "staff_contacts" not in event_response.json()
    contacts = client.get(f"/events/{event_id}/staff-contacts", headers=admin_header)
    assert contacts.status_code == 200
    assert len(contacts.json()) == 3

    absent_user = User(
        email="absent@example.com",
        password_hash=hash_password("secret"),
        role=Role.USER,
    )
    db_session.add(absent_user)
    db_session.flush()
    db_session.add_all([
        Booking(
            user_id=test_user.id,
            event_id=event_id,
            tickets=2,
            total_price=0,
            status=BookingStatus.CONFIRMED,
        ),
        Booking(
            user_id=test_user.id,
            event_id=event_id,
            tickets=1,
            total_price=0,
            status=BookingStatus.CONFIRMED,
        ),
        Booking(
            user_id=absent_user.id,
            event_id=event_id,
            tickets=1,
            total_price=0,
            status=BookingStatus.CONFIRMED,
        ),
    ])
    db_session.add(
        AttendanceRecord(
            event_id=event_id,
            user_id=test_user.id,
            latitude=18.5205,
            longitude=73.8568,
            distance_meters=14.2,
            status="PRESENT",
        )
    )
    db_session.commit()

    roster = client.get(f"/attendance/event/{event_id}/roster", headers=admin_header)
    assert roster.status_code == 200
    assert len(roster.json()) == 2
    present = next(row for row in roster.json() if row["email"] == test_user.email)
    absent = next(row for row in roster.json() if row["email"] == absent_user.email)
    assert present["status"] == "PRESENT"
    assert present["tickets"] == 3
    assert present["latitude"] == 18.5205
    assert absent["status"] == "ABSENT"

    reminder = client.post(
        f"/attendance/event/{event_id}/remind-absent",
        json={"response_window_minutes": 25},
        headers=admin_header,
    )
    assert reminder.status_code == 200
    assert reminder.json()["notified_count"] == 1
    assert reminder.json()["smtp_sent_count"] == 0
    assert reminder.json()["outbox_count"] == 1
    assert reminder.json()["response_window_minutes"] == 25
    reminders = [
        message for message in db_session.query(OutboxMessage).all()
        if message.payload["to"] == absent_user.email
        and message.payload["subject"] == "Attendance reminder: Campus Placement Drive"
    ]
    assert len(reminders) == 1
    assert "25 minutes" in reminders[0].payload["body"]

    report = client.get(f"/attendance/event/{event_id}/report.csv", headers=admin_header)
    assert report.status_code == 200
    assert "text/csv" in report.headers["content-type"]
    assert "Campus Placement Drive" in report.text
    assert "18.5205" in report.text
    assert "ABSENT" in report.text
    assert "Asha Guide" in report.text
    assert "Ravi Faculty" in report.text
    assert "Mina Officer" in report.text


def test_staff_contacts_are_admin_only(client, admin_header):
    event = client.post(
        "/events",
        json={
            "name": "Private Staff Drive",
            "venue": "Campus",
            "category": "Placement Drive",
            "starts_at": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
            "price": 0,
            "seats_total": 10,
            "staff_contacts": [
                {"role": "Guide", "full_name": "Private Guide", "email": "private@example.com"}
            ],
        },
        headers=admin_header,
    )
    event_id = event.json()["id"]

    public_event = client.get(f"/events/{event_id}")
    assert public_event.status_code == 200
    assert "staff_contacts" not in public_event.json()

    forbidden = client.get(f"/events/{event_id}/staff-contacts")
    assert forbidden.status_code == 401
