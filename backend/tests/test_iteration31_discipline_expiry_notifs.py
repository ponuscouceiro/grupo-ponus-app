# Iteration 31: employee discipline status API, discipline PDF, expiry alerts (dedupe), per-admin notifications
import os
import subprocess
import time
import uuid
from datetime import date, timedelta
import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('/app/backend/.env')
load_dotenv('/app/frontend/.env')
BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]

# Minimal valid PDF bytes for a directly-inserted TEST signature (drive_file_id set so it is never uploaded)
FAKE_PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p}, timeout=30)
    assert r.status_code == 200, r.text
    return r.json()["token"], r.json()["user"]


ADMIN_T, ADMIN_U = login("grupoponus", "0000")
DRIVER_T, DRIVER_U = login("alejandro", "1234")
AH = {"Authorization": f"Bearer {ADMIN_T}"}
DH = {"Authorization": f"Bearer {DRIVER_T}"}
CREATED = {"users": [], "sigs": [], "trucks": [], "notifs": [], "alert_keys": []}


def make_user(role="driver"):
    uname = f"test_{uuid.uuid4().hex[:8]}"
    r = requests.post(f"{API}/users", headers=AH, json={"username": uname, "name": "TEST_Tmp", "surname": "X",
                                                     "pin": "4321", "role": role}, timeout=30)
    assert r.status_code in (200, 201), r.text
    uid = r.json()["id"]
    CREATED["users"].append(uid)
    tok, u = login(uname, "4321")
    return {"Authorization": f"Bearer {tok}"}, u


def restart_backend():
    subprocess.run(["sudo", "supervisorctl", "restart", "backend"], check=True, capture_output=True)
    for _ in range(40):
        time.sleep(1.5)
        try:
            if requests.get(f"{API}/auth/me", headers=AH, timeout=10).status_code == 200:
                time.sleep(3)  # let startup expiry check finish
                return
        except Exception:
            pass
    pytest.fail("backend did not come back")


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    if CREATED["sigs"]:
        db.discipline_signatures.delete_many({"id": {"$in": CREATED["sigs"]}})
    for uid in CREATED["users"]:
        requests.delete(f"{API}/users/{uid}", headers=AH, timeout=60)
        db.discipline_signatures.delete_many({"user_id": uid})
    for tid in CREATED["trucks"]:
        requests.delete(f"{API}/trucks/{tid}", headers=AH, timeout=60)
        db.notifications.delete_many({"ref": tid, "kind": "expiry"})
        db.expiry_alerts.delete_many({"key": {"$regex": f"^{tid}:"}})
    if CREATED["notifs"]:
        db.notifications.delete_many({"id": {"$in": CREATED["notifs"]}})


# ---- discipline status / pdf ----
class TestDisciplineStatus:
    def test_driver_forbidden(self):
        r = requests.get(f"{API}/users/{DRIVER_U['id']}/discipline", headers=DH, timeout=30)
        assert r.status_code == 403

    def test_unauth(self):
        r = requests.get(f"{API}/users/{DRIVER_U['id']}/discipline", timeout=30)
        assert r.status_code == 401

    def test_unsigned_user_empty_list(self):
        _, u = make_user()
        r = requests.get(f"{API}/users/{u['id']}/discipline", headers=AH, timeout=30)
        assert r.status_code == 200 and r.json() == []

    def test_signed_list_and_pdf(self):
        _, u = make_user()
        sid = f"TEST_{uuid.uuid4().hex}"
        db.discipline_signatures.insert_one({"id": sid, "user_id": u["id"], "user_name": "TEST_Tmp X", "dni": "00000000T",
                                             "version": "2026", "signed_at": "2026-01-01T10:00:00+00:00",
                                             "pdf": FAKE_PDF, "drive_file_id": "TEST_skip"})
        CREATED["sigs"].append(sid)
        r = requests.get(f"{API}/users/{u['id']}/discipline", headers=AH, timeout=30)
        assert r.status_code == 200
        lst = r.json()
        assert len(lst) == 1 and lst[0]["id"] == sid and lst[0]["dni"] == "00000000T" and lst[0]["version"] == "2026"
        assert "pdf" not in lst[0] and "_id" not in lst[0]
        p = requests.get(f"{API}/discipline/{sid}/pdf", params={"token": ADMIN_T}, timeout=30)
        assert p.status_code == 200
        assert p.headers["content-type"].startswith("application/pdf")
        assert p.content.startswith(b"%PDF")
        assert "inline" in p.headers.get("content-disposition", "")
        # driver cannot fetch pdf
        assert requests.get(f"{API}/discipline/{sid}/pdf", params={"token": DRIVER_T}, timeout=30).status_code == 403

    def test_real_admin_signature_pdf(self):
        lst = requests.get(f"{API}/users/{ADMIN_U['id']}/discipline", headers=AH, timeout=30).json()
        if not lst:
            pytest.skip("admin not signed")
        p = requests.get(f"{API}/discipline/{lst[0]['id']}/pdf?token={ADMIN_T}", timeout=60)
        assert p.status_code == 200 and p.content[:4] == b"%PDF" and len(p.content) > 5000

    def test_pdf_unknown_404(self):
        r = requests.get(f"{API}/discipline/nope-{uuid.uuid4().hex}/pdf", params={"token": ADMIN_T}, timeout=30)
        assert r.status_code == 404


# ---- per-admin notifications ----
class TestPerAdminNotifications:
    def test_read_and_delete_isolated(self):
        h2, a2 = make_user("admin")
        n1, n2 = f"TEST_{uuid.uuid4().hex}", f"TEST_{uuid.uuid4().hex}"
        for nid in (n1, n2):
            db.notifications.insert_one({"id": nid, "target": "admin", "title": "TEST_notif", "body": "x", "kind": "info",
                                         "ref": None, "read": False, "created_at": "2099-01-01T00:00:00+00:00"})
            CREATED["notifs"].append(nid)

        def items(h):
            return {n["id"]: n for n in requests.get(f"{API}/notifications", headers=h, timeout=30).json()["items"]}

        assert n1 in items(AH) and n1 in items(h2)
        # temp admin deletes n1 -> main admin still sees it
        assert requests.delete(f"{API}/notifications/{n1}", headers=h2, timeout=30).status_code == 200
        assert n1 not in items(h2)
        assert n1 in items(AH)
        # second delete by same admin -> 404
        assert requests.delete(f"{API}/notifications/{n1}", headers=h2, timeout=30).status_code == 404
        # temp admin read-all -> n2 read for temp, unread for main
        u_main_before = requests.get(f"{API}/notifications", headers=AH, timeout=30).json()["unread"]
        assert requests.post(f"{API}/notifications/read-all", headers=h2, timeout=30).status_code == 200
        assert items(h2)[n2]["read"] is True
        assert items(AH)[n2]["read"] is False
        assert requests.get(f"{API}/notifications", headers=AH, timeout=30).json()["unread"] == u_main_before
        assert requests.get(f"{API}/notifications", headers=h2, timeout=30).json()["unread"] == 0
        # temp admin clears read -> n2 gone for temp, still there for main
        assert requests.delete(f"{API}/notifications", headers=h2, timeout=30).status_code == 200
        assert n2 not in items(h2)
        assert n2 in items(AH) and items(AH)[n2]["read"] is False
        # raw fields not leaked
        assert "read_by" not in items(AH)[n2] and "deleted_by" not in items(AH)[n2]


# ---- expiry alerts ----
class TestExpiryAlerts:
    def test_existing_1234abc_alerts(self):
        items = requests.get(f"{API}/notifications", headers=AH, timeout=30).json()["items"]
        titles = [n["title"] for n in items if n["kind"] == "expiry"]
        assert any(t.startswith("ITV 1234 ABC: caduca en") for t in titles), titles
        assert any(t.startswith("Tacógrafo 1234 ABC: caducó hace") for t in titles), titles
        # drivers must not see admin expiry alerts
        d = requests.get(f"{API}/notifications", headers=DH, timeout=30).json()["items"]
        assert not [n for n in d if n["kind"] == "expiry"]

    def test_new_truck_alert_and_no_duplicates_after_restart(self):
        soon = (date.today() + timedelta(days=10)).isoformat()
        far = "2099-01-01"
        plate = f"TEST {uuid.uuid4().hex[:4].upper()}"
        r = requests.post(f"{API}/trucks", headers=AH, json={"plate": plate, "itv_expiry": soon, "insurance_expiry": far,
                                                          "tachograph_expiry": far, "extinguisher_expiry": "2020-01-01"}, timeout=30)
        assert r.status_code in (200, 201), r.text
        tid = r.json()["id"]
        CREATED["trucks"].append(tid)
        before_1234 = db.notifications.count_documents({"kind": "expiry", "title": {"$regex": "1234 ABC"}})
        restart_backend()
        n = list(db.notifications.find({"kind": "expiry", "ref": tid}, {"_id": 0}))
        titles = sorted(x["title"] for x in n)
        assert len(n) == 2, titles
        assert any(t.startswith(f"ITV {plate}: caduca en") for t in titles), titles
        assert any(t.startswith(f"Extintores {plate}: caducó hace") for t in titles), titles
        assert all(x["target"] == "admin" for x in n)
        restart_backend()
        assert db.notifications.count_documents({"kind": "expiry", "ref": tid}) == 2
        assert db.notifications.count_documents({"kind": "expiry", "title": {"$regex": "1234 ABC"}}) == before_1234
        # changing the date creates a new alert (new key)
        new = (date.today() + timedelta(days=5)).isoformat()
        assert requests.put(f"{API}/trucks/{tid}", headers=AH, json={"plate": plate, "itv_expiry": new, "insurance_expiry": far,
                                                                  "tachograph_expiry": far, "extinguisher_expiry": "2020-01-01"},
                            timeout=30).status_code == 200
        restart_backend()
        assert db.notifications.count_documents({"kind": "expiry", "ref": tid}) == 3
