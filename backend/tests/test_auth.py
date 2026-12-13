import pytest


def test_register_success(client):
    resp = client.post("/auth/register", json={"email": "new@example.com", "password": "secret"})
    assert resp.status_code == 201
    data = resp.json()
    assert "access_token" in data
    assert data["role"] == "USER"


def test_register_duplicate_email(client, test_user):
    resp = client.post("/auth/register", json={"email": "test@example.com", "password": "secret"})
    assert resp.status_code == 409


def test_login_success(client, test_user):
    resp = client.post("/auth/login", json={"email": "test@example.com", "password": "secret"})
    assert resp.status_code == 200
    assert "access_token" in resp.json()


def test_login_wrong_password(client, test_user):
    resp = client.post("/auth/login", json={"email": "test@example.com", "password": "wrong"})
    assert resp.status_code == 401


def test_login_nonexistent(client):
    resp = client.post("/auth/login", json={"email": "nope@example.com", "password": "secret"})
    assert resp.status_code == 401
