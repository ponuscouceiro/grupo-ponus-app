# GRUPO PONUS backend regression tests: auth, privacy, users, trucks, shifts, requests, incidents, calendar, notifications
import os
import uuid
from datetime import date
import pytest
import requests

BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p})
    return r


@pytest.fixture(scope="module")
def admin():
    r = login("grupoponus", "0000")
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="module")
def driver():
    r = login("alejandro", "1234")
    assert r.status_code == 200, r.text
    d = r.json()
    return {"h": {"Authorization": f"Bearer {d['token']}"}, "id": d["user"]["id"]}


@pytest.fixture(scope="module")
def other_driver(admin):
    # TEST_ user created for privacy + shift tests
    uname = f"test_{uuid.uuid4().hex[:6]}"
    r = requests.post(f"{API}/users", headers=admin, json={"username": uname, "name": "TEST_Chofer", "phone": "699" + uuid.uuid4().hex[:6], "pin": "4321"})
    assert r.status_code == 200, r.text
    u = r.json()
    tok = login(uname, "4321").json()["token"]
    yield {"id": u["id"], "h": {"Authorization": f"Bearer {tok}"}, "username": uname, "phone": u["phone"]}
    requests.put(f"{API}/users/{u['id']}", headers=admin, json={"username": uname, "name": "TEST_Chofer", "active": False})


# --- Auth
class TestAuth:
    def test_admin_login(self):
        r = login("grupoponus", "0000")
        assert r.status_code == 200 and r.json()["user"]["role"] == "admin"
        assert "pin_hash" not in r.json()["user"]

    def test_driver_login_and_phone(self):
        assert login("alejandro", "1234").json()["user"]["role"] == "driver"
        r = login("600111222", "1234")
        assert r.status_code == 200 and r.json()["user"]["username"] == "alejandro"

    def test_bad_pin(self):
        assert login("alejandro", "9999").status_code == 401

    def test_me(self, driver):
        r = requests.get(f"{API}/auth/me", headers=driver["h"])
        assert r.status_code == 200 and r.json()["username"] == "alejandro"
        assert requests.get(f"{API}/auth/me").status_code == 401

    def test_pin_change_and_revert(self, other_driver):
        h = other_driver["h"]
        assert requests.put(f"{API}/auth/pin", headers=h, json={"current_pin": "0000", "new_pin": "5555"}).status_code == 400
        assert requests.put(f"{API}/auth/pin", headers=h, json={"current_pin": "4321", "new_pin": "12"}).status_code == 422
        assert requests.put(f"{API}/auth/pin", headers=h, json={"current_pin": "4321", "new_pin": "5555"}).status_code == 200
        assert login(other_driver["username"], "5555").status_code == 200
        assert requests.put(f"{API}/auth/pin", headers=h, json={"current_pin": "5555", "new_pin": "4321"}).status_code == 200


# --- Privacy
class TestPrivacy:
    def test_driver_cannot_list_users(self, driver):
        assert requests.get(f"{API}/users", headers=driver["h"]).status_code == 403

    def test_driver_cannot_see_other_calendar(self, driver, other_driver):
        r = requests.get(f"{API}/calendar", headers=driver["h"], params={"month": "2026-10", "user_id": other_driver["id"]})
        assert r.status_code == 403

    def test_lists_only_own(self, driver):
        for ep in ["requests", "incidents"]:
            r = requests.get(f"{API}/{ep}", headers=driver["h"])
            assert r.status_code == 200
            assert all(x["user_id"] == driver["id"] for x in r.json())


# --- Users + directory
class TestUsers:
    def test_users_crud(self, admin, other_driver):
        r = requests.get(f"{API}/users/{other_driver['id']}", headers=admin)
        assert r.status_code == 200 and r.json()["name"] == "TEST_Chofer"
        r = requests.put(f"{API}/users/{other_driver['id']}", headers=admin, json={"username": other_driver["username"], "name": "TEST_Chofer", "surname": "Upd", "phone": other_driver["phone"]})
        assert r.status_code == 200 and r.json()["surname"] == "Upd"
        assert requests.post(f"{API}/users", headers=admin, json={"username": other_driver["username"], "name": "x", "pin": "1111"}).status_code == 409
        assert requests.post(f"{API}/users", headers=admin, json={"username": "test_nopin", "name": "x"}).status_code == 400

    def test_directory(self, driver, other_driver):
        r = requests.get(f"{API}/directory", headers=driver["h"])
        assert r.status_code == 200
        ids = [x["id"] for x in r.json()]
        assert other_driver["id"] in ids
        assert all("pin_hash" not in x for x in r.json())


# --- Trucks
class TestTrucks:
    def test_truck_crud_checks(self, admin, driver):
        plate = f"TEST {uuid.uuid4().hex[:4].upper()}"
        body = {"plate": plate, "km_current": 100000, "itv_expiry": "2099-01-01", "insurance_expiry": "2099-01-01",
                "tachograph_expiry": "2099-01-01", "extinguisher_expiry": "2099-01-01", "maintenance_next_date": "2099-01-01",
                "maintenance_last_km": 90000, "maintenance_interval_km": 30000}
        r = requests.post(f"{API}/trucks", headers=admin, json=body)
        assert r.status_code == 200 and r.json()["all_ok"] is True
        tid = r.json()["id"]
        assert requests.post(f"{API}/trucks", headers=admin, json=body).status_code == 409
        assert requests.post(f"{API}/trucks", headers=driver["h"], json=body).status_code == 403
        r = requests.put(f"{API}/trucks/{tid}", headers=admin, json={**body, "itv_expiry": "2020-01-01"})
        c = {x["key"]: x["ok"] for x in r.json()["checks"]}
        assert c["itv_expiry"] is False and r.json()["all_ok"] is False
        r = requests.put(f"{API}/trucks/{tid}", headers=admin, json={**body, "km_current": 120000})
        c = {x["key"]: x["ok"] for x in r.json()["checks"]}
        assert c["maintenance_km"] is False
        g = requests.get(f"{API}/trucks/{tid}", headers=driver["h"])
        assert g.status_code == 200 and g.json()["km_current"] == 120000
        requests.delete(f"{API}/trucks/{tid}", headers=admin)
        assert tid not in [t["id"] for t in requests.get(f"{API}/trucks", headers=admin).json()]


# --- Shifts, requests, incidents, calendar (use TEST_ driver)
class TestFlows:
    def test_shift_flow(self, admin, other_driver):
        h = other_driver["h"]
        trucks = requests.get(f"{API}/trucks", headers=h).json()
        assert len(trucks) >= 1
        t = trucks[0]
        start = (t.get("km_current") or 0) + 10
        assert requests.post(f"{API}/shifts/start", headers=h, json={"truck_id": "nope", "start_km": 1}).status_code == 404
        r = requests.post(f"{API}/shifts/start", headers=h, json={"truck_id": t["id"], "start_km": start})
        assert r.status_code == 200, r.text
        day = r.json()["date"]
        assert requests.post(f"{API}/shifts/start", headers=h, json={"truck_id": t["id"], "start_km": start}).status_code == 400
        assert requests.get(f"{API}/shifts/current", headers=h).json()["status"] == "open"
        assert requests.post(f"{API}/shifts/end", headers=h, json={"end_km": start - 1}).status_code == 400
        r = requests.post(f"{API}/shifts/end", headers=h, json={"end_km": start + 250})
        assert r.status_code == 200 and r.json()["status"] == "closed"
        assert requests.get(f"{API}/trucks/{t['id']}", headers=h).json()["km_current"] == start + 250
        cal = requests.get(f"{API}/calendar", headers=h, params={"month": day[:7]}).json()
        e = [x for x in cal["entries"] if x["date"] == day]
        assert e and e[0]["type"] == "asistencia"
        assert cal["summary"]["km"] >= 250 and cal["summary"]["worked"] >= 1

    def test_request_approve_flow(self, admin, other_driver):
        h = other_driver["h"]
        r = requests.post(f"{API}/requests", headers=h, json={"type": "dia_libre", "start_date": "2026-11-10", "end_date": "2026-11-12", "reason": "TEST_"})
        assert r.status_code == 200
        rid = r.json()["id"]
        assert requests.post(f"{API}/requests", headers=h, json={"type": "dia_libre", "start_date": "2026-11-12", "end_date": "2026-11-10"}).status_code == 400
        assert requests.post(f"{API}/requests", headers=h, json={"type": "xx", "start_date": "2026-11-12", "end_date": "2026-11-12"}).status_code == 400
        n = requests.get(f"{API}/notifications", headers=admin).json()
        assert any(x["ref"] == rid for x in n["items"])
        assert requests.post(f"{API}/requests/{rid}/decide", headers=h, json={"approve": True}).status_code == 403
        d = requests.post(f"{API}/requests/{rid}/decide", headers=admin, json={"approve": True})
        assert d.status_code == 200 and d.json()["status"] == "approved"
        cal = requests.get(f"{API}/calendar", headers=admin, params={"month": "2026-11", "user_id": other_driver["id"]}).json()
        es = {x["date"]: x for x in cal["entries"]}
        for dd in ["2026-11-10", "2026-11-11", "2026-11-12"]:
            assert es[dd]["type"] == "otros"
        dn = requests.get(f"{API}/notifications", headers=h).json()
        assert any("aprobada" in x["title"] for x in dn["items"]) and dn["unread"] >= 1
        assert requests.post(f"{API}/notifications/read-all", headers=h).status_code == 200
        assert requests.get(f"{API}/notifications", headers=h).json()["unread"] == 0

    def test_incident_flow(self, admin, other_driver, driver):
        h = other_driver["h"]
        t = requests.get(f"{API}/trucks", headers=h).json()[0]
        r = requests.post(f"{API}/incidents", headers=h, json={"truck_id": t["id"], "description": "TEST_ golpe espejo", "date": "2026-10-20"})
        assert r.status_code == 200
        iid = r.json()["id"]
        assert any(x["ref"] == iid for x in requests.get(f"{API}/notifications", headers=admin).json()["items"])
        assert iid not in [x["id"] for x in requests.get(f"{API}/incidents", headers=driver["h"]).json()]
        u = requests.put(f"{API}/incidents/{iid}", headers=admin, json={"status": "approved", "responsibility": "Chófer", "admin_notes": "TEST"})
        assert u.status_code == 200 and u.json()["responsibility"] == "Chófer" and u.json()["status"] == "approved"
        for p in [{"truck_id": t["id"]}, {"year": 2026}, {"month": "2026-10"}]:
            assert iid in [x["id"] for x in requests.get(f"{API}/incidents", headers=admin, params=p).json()]
        assert iid not in [x["id"] for x in requests.get(f"{API}/incidents", headers=admin, params={"month": "2026-09"}).json()]

    def test_calendar_admin_edit(self, admin, other_driver):
        uid = other_driver["id"]
        r = requests.put(f"{API}/calendar", headers=admin, json={"user_id": uid, "date": "2026-12-01", "type": "baja", "reason": "TEST_ gripe"})
        assert r.status_code == 200 and r.json()["type"] == "baja"
        assert requests.put(f"{API}/calendar", headers=admin, json={"user_id": uid, "date": "2026-12-01", "type": "zzz"}).status_code == 400
        assert requests.put(f"{API}/calendar", headers=other_driver["h"], json={"user_id": uid, "date": "2026-12-01", "type": "baja"}).status_code == 403
        cal = requests.get(f"{API}/calendar", headers=admin, params={"month": "2026-12", "user_id": uid}).json()
        assert cal["summary"]["counts"]["baja"] == 1 and cal["summary"]["absences"] == 1
        assert requests.delete(f"{API}/calendar", headers=admin, params={"user_id": uid, "date": "2026-12-01"}).status_code == 200
        cal = requests.get(f"{API}/calendar", headers=admin, params={"month": "2026-12", "user_id": uid}).json()
        assert not [x for x in cal["entries"] if x["date"] == "2026-12-01"]

    def test_holidays(self, driver):
        jul = requests.get(f"{API}/calendar", headers=driver["h"], params={"month": "2026-07"}).json()["holidays"]
        assert any(x["date"] == "2026-07-25" and x["name"] == "Día Nacional de Galicia" for x in jul)
        apr = {x["date"]: x["name"] for x in requests.get(f"{API}/calendar", headers=driver["h"], params={"month": "2026-04"}).json()["holidays"]}
        assert apr.get("2026-04-02") == "Jueves Santo" and apr.get("2026-04-03") == "Viernes Santo"

    def test_admin_summary(self, admin, driver):
        r = requests.get(f"{API}/admin/summary", headers=admin)
        assert r.status_code == 200
        for k in ["pending_requests", "pending_incidents", "trucks_total", "trucks_alert", "drivers", "unread"]:
            assert isinstance(r.json()[k], int)
        assert requests.get(f"{API}/admin/summary", headers=driver["h"]).status_code == 403


# --- Edge cases (robustness)
class TestEdge:
    def test_invalid_month_not_500(self, driver):
        r = requests.get(f"{API}/calendar", headers=driver["h"], params={"month": "bad"})
        assert r.status_code < 500, f"got {r.status_code}"

    def test_request_bad_date_format(self, other_driver):
        r = requests.post(f"{API}/requests", headers=other_driver["h"], json={"type": "vacaciones", "start_date": "abc", "end_date": "abd"})
        assert r.status_code in (400, 422), f"got {r.status_code} - invalid dates accepted"
