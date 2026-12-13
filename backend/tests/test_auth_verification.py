def test_full_registration_otp_admin_approval_and_reset_password(client, admin_header):
    payload = {
        "email": "priya@example.in",
        "password": "initial-password",
        "first_name": "Priya",
        "middle_name": "Rani",
        "last_name": "Nair",
        "phone": "+91 9876543210",
        "gender": "Female",
        "require_verification": True,
    }
    reg = client.post("/auth/register", json=payload)
    assert reg.status_code == 201
    reg_data = reg.json()
    assert reg_data["verification_status"] == "PENDING_OTP"
    otp = reg_data["dev_otp_preview"]
    assert otp and len(otp) == 6

    # Login blocked before OTP verification
    blocked_otp = client.post("/auth/login", json={"email": "priya@example.in", "password": "initial-password"})
    assert blocked_otp.status_code == 403

    # Verify OTP
    ver = client.post("/auth/verify-otp", json={"email": "priya@example.in", "otp": otp})
    assert ver.status_code == 200
    assert ver.json()["verification_status"] == "PENDING_ADMIN"

    # Login still blocked before Admin verification
    blocked_admin = client.post("/auth/login", json={"email": "priya@example.in", "password": "initial-password"})
    assert blocked_admin.status_code == 403

    # Admin lists users and approves Priya
    users_resp = client.get("/admin/users", headers=admin_header)
    assert users_resp.status_code == 200
    priya = [u for u in users_resp.json() if u["email"] == "priya@example.in"][0]
    assert priya["first_name"] == "Priya"
    assert priya["phone"] == "+91 9876543210"
    assert priya["gender"] == "Female"

    approve = client.post(f"/admin/users/{priya['id']}/verify", headers=admin_header)
    assert approve.status_code == 200
    assert approve.json()["verification_status"] == "VERIFIED"

    # Login now succeeds
    ok = client.post("/auth/login", json={"email": "priya@example.in", "password": "initial-password"})
    assert ok.status_code == 200
    assert ok.json()["access_token"]

    # Forgot password & reset
    fp = client.post("/auth/forgot-password", json={"email": "priya@example.in"})
    assert fp.status_code == 200
    reset_otp = fp.json()["dev_otp_preview"]
    assert reset_otp

    rp = client.post(
        "/auth/reset-password",
        json={"email": "priya@example.in", "otp": reset_otp, "new_password": "updated-password"},
    )
    assert rp.status_code == 200

    # Login with new password succeeds
    ok2 = client.post("/auth/login", json={"email": "priya@example.in", "password": "updated-password"})
    assert ok2.status_code == 200
