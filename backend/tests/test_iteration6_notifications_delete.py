# Iteration 6: notifications delete (single + clear read), ownership isolation, regression login
import os
import uuid
import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"


def _db():
    env = dict(l.strip().split('=', 1) for l in open('/app/backend/.env') if '=' in l)
    return MongoClient(env['MONGO_URL'].strip('"'))[env['DB_NAME'].strip('"')]


def login(u, p):
    return requests.post(f"{API}/auth/login", json={"username": u, "pin": p})


@pytest.fixture(scope="module")
def admin():
    r = login("grupoponus", "0000")
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def _mk_driver(admin):
    uname = f"test_{uuid.uuid4().hex[:6]}"
    r = requests.post(f"{API}/users", headers=admin, json={"username": uname, "name": "TEST_Notif", "phone": "698" + uuid.uuid4().hex[:6], "pin": "4321"})
    assert r.status_code == 200, r.text
    u = r.json()
    tok = login(uname, "4321").json()["token"]
    return {"id": u["id"], "h": {"Authorization": f"Bearer {tok}"}, "username": uname}


@pytest.fixture(scope="module")
def drivers(admin):
    a, b = _mk_driver(admin), _mk_driver(admin)
    yield a, b
    db = _db()
    for d in (a, b):
        db.requests.delete_many({"user_id": d["id"]})
        db.notifications.delete_many({"target": d["id"]})
        db.notifications.delete_many({"target": "admin", "body": {"$regex": "^TEST_Notif"}})
        db.users.delete_one({"id": d["id"]})


def _submit(d):
    r = requests.post(f"{API}/requests", headers=d["h"], json={"type": "vacaciones", "start_date": "2026-03-02", "end_date": "2026-03-03", "reason": "TEST_"})
    assert r.status_code == 200, r.text
    return r.json()


def _notifs(h):
    r = requests.get(f"{API}/notifications", headers=h)
    assert r.status_code == 200
    return r.json()


class TestNotificationDelete:
    def test_request_creates_notifs(self, admin, drivers):
        a, _ = drivers
        _submit(a)
        mine = _notifs(a["h"])["items"]
        assert any(n["title"] == "Solicitud enviada" for n in mine)
        assert all(n["target"] == a["id"] for n in mine)
        adm = _notifs(admin)["items"]
        assert any(n["target"] == "admin" and n["body"].startswith("TEST_Notif") for n in adm)

    def test_driver_cannot_delete_other_driver_notif(self, drivers):
        a, b = drivers
        nid = _notifs(a["h"])["items"][0]["id"]
        r = requests.delete(f"{API}/notifications/{nid}", headers=b["h"])
        assert r.status_code == 404
        assert any(n["id"] == nid for n in _notifs(a["h"])["items"])

    def test_driver_cannot_delete_admin_notif(self, admin, drivers):
        a, _ = drivers
        adm = [n for n in _notifs(admin)["items"] if n["target"] == "admin"]
        nid = adm[0]["id"]
        r = requests.delete(f"{API}/notifications/{nid}", headers=a["h"])
        assert r.status_code == 404
        assert any(n["id"] == nid for n in _notifs(admin)["items"])

    def test_driver_clear_does_not_touch_others(self, admin, drivers):
        a, b = drivers
        _submit(b)
        before_admin = {n["id"] for n in _notifs(admin)["items"]}
        requests.post(f"{API}/notifications/read-all", headers=a["h"])
        r = requests.delete(f"{API}/notifications", headers=a["h"])
        assert r.status_code == 200 and r.json()["deleted"] >= 1
        assert _notifs(a["h"])["items"] == []
        assert len(_notifs(b["h"])["items"]) >= 1
        # parallel suites may add admin notifs; ensure none of the pre-existing ones were removed
        assert before_admin <= {n["id"] for n in _notifs(admin)["items"]}

    def test_clear_only_deletes_read(self, drivers):
        _, b = drivers
        items = _notifs(b["h"])
        assert items["unread"] >= 1
        r = requests.delete(f"{API}/notifications", headers=b["h"])
        assert r.status_code == 200 and r.json()["deleted"] == 0
        assert len(_notifs(b["h"])["items"]) == len(items["items"])

    def test_owner_delete_single_and_404_after(self, drivers):
        _, b = drivers
        nid = _notifs(b["h"])["items"][0]["id"]
        r = requests.delete(f"{API}/notifications/{nid}", headers=b["h"])
        assert r.status_code == 200 and r.json()["ok"] is True
        assert not any(n["id"] == nid for n in _notifs(b["h"])["items"])
        assert requests.delete(f"{API}/notifications/{nid}", headers=b["h"]).status_code == 404

    def test_admin_delete_admin_target(self, admin, drivers):
        adm = [n for n in _notifs(admin)["items"] if n["target"] == "admin" and n["body"].startswith("TEST_Notif")]
        nid = adm[0]["id"]
        r = requests.delete(f"{API}/notifications/{nid}", headers=admin)
        assert r.status_code == 200
        assert not any(n["id"] == nid for n in _notifs(admin)["items"])

    def test_admin_cannot_delete_driver_notif(self, admin, drivers):
        a, _ = drivers
        _submit(a)
        nid = _notifs(a["h"])["items"][0]["id"]
        assert requests.delete(f"{API}/notifications/{nid}", headers=admin).status_code == 404

    def test_unauth(self):
        assert requests.delete(f"{API}/notifications/x").status_code in (401, 403)
        assert requests.delete(f"{API}/notifications").status_code in (401, 403)

    def test_nonexistent_404(self, admin):
        assert requests.delete(f"{API}/notifications/does-not-exist", headers=admin).status_code == 404
