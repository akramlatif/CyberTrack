from fastapi.testclient import TestClient
import os
import uuid
from backend.main import app
from backend.core import connect
from backend.auth import database
import pytest


@pytest.fixture
def client():
    with connect() as db:
        app.dependency_overrides[database] = lambda: db
        with TestClient(app) as c:
            yield c
        app.dependency_overrides.clear()
        db.rollback()


def login(c, name="analyst"):
    response = c.post(
        "/api/login",
        json={"username": name, "password": os.environ[name.upper() + "_PASSWORD"]},
    )
    c.headers["Authorization"] = "Bearer " + response.json()["token"]


def test_public_signup(client):
    c = client
    db = app.dependency_overrides[database]()
    names = ["new_" + uuid.uuid4().hex for _ in range(2)]
    password = uuid.uuid4().hex
    data = dict(username=names[0], password=password)
    for invalid in [
        dict(role="Administrator"),
        dict(username="bad user"),
        dict(password="short"),
        dict(password=" " * 12),
    ]:
        assert c.post("/api/signup", json={**data, **invalid}).status_code == 422
    for name in names:
        r = c.post("/api/signup", json={**data, "username": name.upper()})
        assert r.status_code == 201 and r.json() == {"username": name}
        assert (
            db.execute("SELECT password_hash FROM users WHERE username=%s", (name,))
            .fetchone()["password_hash"]
            .startswith("$argon2")
        )
    assert c.post("/api/signup", json=data).status_code == 409
    assert c.post("/api/signup", json={**data, "username": "ADMIN"}).status_code == 409
    assert c.post("/api/login", json={**data, "password": "wrong"}).status_code == 401
    ids = set()
    for name in names:
        r = c.post("/api/login", json={**data, "username": name.upper()})
        c.headers["Authorization"] = "Bearer " + r.json()["token"]
        dashboard = c.get("/api/dashboard").json()
        ids.add(dashboard["user"]["id"])
        assert dashboard["user"]["role"] == "Dashboard Viewer"
        sample = dashboard["rows"][0]["id"]
        assert set(c.get("/api/incidents/" + sample).json()) == {
            "description",
            "source",
            "uncertainty",
        }
        for path in [
            "/api/users",
            "/api/activity",
            "/api/files",
            "/api/files/" + str(uuid.uuid4()),
            "/api/explore?name=Tables",
            "/api/benchmark",
        ]:
            assert c.get(path).status_code == 403
        assert c.post("/api/incidents", json={}).status_code == 403
        assert c.post("/api/users", json=data).status_code == 403
    assert len(ids) == 2
    db.execute(
        "UPDATE incidents SET description='Private revision', revision=revision+1 WHERE id=%s",
        (sample,),
    )
    assert c.get("/api/incidents/" + sample).status_code == 404
    assert sample not in {r["id"] for r in c.get("/api/dashboard").json()["rows"]}


def test_signup_quota(client):
    db = app.dependency_overrides[database]()
    data = dict(username="admin", password=uuid.uuid4().hex)
    assert client.post("/api/signup", json=data).status_code == 409
    db.execute("UPDATE signup_limits SET attempts=10")
    assert client.post("/api/signup", json=data).status_code == 429
    db.execute("UPDATE signup_limits SET started=now()-interval '11 minutes'")
    assert client.post("/api/signup", json=data).status_code == 409


def test_roles(client):
    c = client
    assert c.get("/api/dashboard").status_code in [401, 403]
    login(c, "viewer")
    assert c.get("/api/users").status_code == 403
    assert c.get("/api/benchmark").status_code == 403
    assert c.post("/api/incidents", json={}).status_code == 403
    login(c, "admin")
    assert len(c.get("/api/users").json()) >= 3


def test_geo(client):
    c = client
    login(c)
    assert len(c.get("/api/dashboard").json()["rows"]) >= 1000
    assert {
        r["city"] for r in c.get("/api/dashboard?center=2&km=5").json()["rows"]
    } == {"Lahore"}
    assert c.get("/api/dashboard?region=South%20Asia%20window").json()["rows"]
    for name in [
        "Weekly comparison",
        "Nearest",
        "Routes",
        "Regions",
        "As of",
        "Tables",
        "Relations",
    ]:
        assert c.get("/api/explore", params={"name": name}).json()["rows"]
    assert c.get("/api/explore?name=DROP").status_code == 404
    plans = c.get("/api/benchmark").json()["rows"]
    print(plans)
    assert plans[0]["matches"] == plans[1]["matches"] > 0


def test_report(client):
    c = client
    login(c)
    payload = dict(
        operation=str(uuid.uuid4()),
        title="Synthetic test",
        src="192.0.2.1",
        device=1,
        origin=2,
        category="Phishing",
        severity="High",
        occurred="2026-01-02T00:00:00Z",
    )
    uid = c.post("/api/incidents", json=payload).json()["incident"]
    assert c.post("/api/incidents", json=payload).json()["incident"] == uid
    path = "/api/incidents/" + uid
    before = c.get(path).json()["versions"][0]["recorded"]
    change = dict(
        operation=str(uuid.uuid4()),
        revision=1,
        status="Resolved",
        description="Test",
        effective="2026-02-02T00:00:00Z",
    )
    assert c.patch(path, json=change).json()["result"] == "Updated"
    assert (
        c.patch(path, json={**change, "operation": str(uuid.uuid4())}).json()["result"]
        == "Conflict"
    )
    detail = c.get(path).json()
    assert [r["status"] for r in detail["versions"]] == ["Resolved", "Open"]
    db = app.dependency_overrides[database]()
    for valid, known, status in [
        ("2026-01-10", None, "Open"),
        ("2026-02-10", before, "Open"),
        ("2026-02-10", None, "Resolved"),
    ]:
        assert (
            db.execute(
                "SELECT snapshot->>'status' s FROM incident_versions WHERE incident=%s AND valid @> %s::timestamptz AND system_time @> coalesce(%s::timestamptz,clock_timestamp())",
                (uid, valid, known),
            ).fetchone()["s"]
            == status
        )
    assert (
        c.post("/api/files/" + uid, files={"file": ("bad.png", b"bad")}).status_code
        == 422
    )
    fid = c.post("/api/files/" + uid, files={"file": ("../a.log", b"example")}).json()[
        "id"
    ]
    assert c.get("/api/files/" + fid).content == b"example"
    assert c.get("/api/activity").json()["history"]
