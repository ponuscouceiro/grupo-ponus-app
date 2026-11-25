# GRUPO PONUS iteration 2 regressions: login validation, calendar/request validation, re-decide guard, summary, truck detail for driver
import os
from datetime import date
import pytest
import requests

BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"


def login(u, p):
    return requests.post(f"{API}/auth/login", json={"username": u, "pin": p})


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


# Auth: empty / blank username rejected
@pytest.mark.parametrize("uname", ["", "   "])
def test_login_empty_username_401(uname):
    r = login(uname, "1234")
    assert r.status_code == 401
    assert "token" not in r.json()


def test_login_by_phone_still_works():
    r = login("600111222", "1234")
    assert r.status_code == 200
    assert r.json()["user"]["username"] == "alejandro"


# Calendar: bad month -> 400
@pytest.mark.parametrize("m", ["bad", "2026-13", "2026-1", ""])
def test_calendar_bad_month_400(driver, m):
    r = requests.get(f"{API}/calendar", params={"month": m}, headers=driver["h"])
    assert r.status_code == 400, r.text


def test_calendar_good_month(driver):
    m = date.today().strftime("%Y-%m")
    r = requests.get(f"{API}/calendar", params={"month": m}, headers=driver["h"])
    assert r.status_code == 200
    d = r.json()
    assert d["user"]["id"] == driver["id"]
    assert set(["entries", "holidays", "summary"]) <= set(d)
    assert isinstance(d["summary"]["working_days"], int)


# Requests: invalid dates -> 400
@pytest.mark.parametrize("s,e", [("bad", "2026-01-02"), ("2026-02-30", "2026-03-01"), ("2026-05-10", "2026-05-01")])
def test_request_invalid_dates_400(driver, s, e):
    r = requests.post(f"{API}/requests", headers=driver["h"], json={"type": "vacaciones", "start_date": s, "end_date": e, "reason": "TEST_bad"})
    assert r.status_code == 400, r.text


# Requests: approve then re-decide -> 400, and day entries created; cleanup
def test_request_approve_then_redecide_400(admin, driver):
    sd = "2027-08-02"
    r = requests.post(f"{API}/requests", headers=driver["h"], json={"type": "dia_libre", "start_date": sd, "end_date": "2027-08-03", "reason": "TEST_iter2"})
    assert r.status_code == 200, r.text
    rid = r.json()["id"]
    try:
        r1 = requests.post(f"{API}/requests/{rid}/decide", headers=admin, json={"approve": True, "note": "ok"})
        assert r1.status_code == 200 and r1.json()["status"] == "approved"
        r2 = requests.post(f"{API}/requests/{rid}/decide", headers=admin, json={"approve": False, "note": "no"})
        assert r2.status_code == 400, r2.text
        cal = requests.get(f"{API}/calendar", params={"month": "2027-08"}, headers=driver["h"]).json()
        ents = {e["date"]: e for e in cal["entries"]}
        assert ents["2027-08-02"]["type"] == "otros"
        assert ents["2027-08-03"]["request_id"] == rid
        reqs = requests.get(f"{API}/requests/mine", headers=driver["h"]).json()
        assert [x for x in reqs if x["id"] == rid][0]["status"] == "approved"
    finally:
        for d in ["2027-08-02", "2027-08-03"]:
            requests.delete(f"{API}/calendar", params={"user_id": driver["id"], "date": d}, headers=admin)


def test_decide_unknown_request_404(admin):
    r = requests.post(f"{API}/requests/nope-id/decide", headers=admin, json={"approve": True})
    assert r.status_code == 404


# Admin summary: working_today == distinct users with shifts today
def test_admin_summary_shape(admin):
    r = requests.get(f"{API}/admin/summary", headers=admin)
    assert r.status_code == 200
    d = r.json()
    for k in ["pending_requests", "pending_incidents", "trucks_total", "trucks_alert", "drivers", "working_today", "unread"]:
        assert isinstance(d[k], int), k
    assert d["working_today"] <= d["drivers"] + 1


# Trucks: driver can read detail with checks + documents
def test_driver_truck_detail(driver):
    ts = requests.get(f"{API}/trucks", headers=driver["h"]).json()
    assert ts, "no trucks seeded"
    t = [x for x in ts if x["plate"] == "1234 ABC"] or ts
    r = requests.get(f"{API}/trucks/{t[0]['id']}", headers=driver["h"])
    assert r.status_code == 200
    d = r.json()
    keys = {c["key"] for c in d["checks"]}
    assert {"itv_expiry", "insurance_expiry", "tachograph_expiry", "extinguisher_expiry", "maintenance_km"} <= keys
    assert isinstance(d["documents"], list)
    assert all(isinstance(c["ok"], bool) for c in d["checks"])


def test_truck_detail_404(driver):
    r = requests.get(f"{API}/trucks/does-not-exist", headers=driver["h"])
    assert r.status_code == 404


# Shift start/end via API, with summary working_today check; cleanup by ending shift
def test_shift_cycle_and_working_today(admin, driver):
    cur = requests.get(f"{API}/shifts/current", headers=driver["h"]).json()
    if cur:
        pytest.skip("driver already has an open shift")
    t = [x for x in requests.get(f"{API}/trucks", headers=driver["h"]).json()][0]
    km = int(t.get("km_current") or 0)
    before = requests.get(f"{API}/admin/summary", headers=admin).json()["working_today"]
    s = requests.post(f"{API}/shifts/start", headers=driver["h"], json={"truck_id": t["id"], "start_km": km})
    assert s.status_code == 200, s.text
    try:
        dup = requests.post(f"{API}/shifts/start", headers=driver["h"], json={"truck_id": t["id"], "start_km": km})
        assert dup.status_code == 400
        after = requests.get(f"{API}/admin/summary", headers=admin).json()["working_today"]
        assert after >= before and after - before <= 1
    finally:
        e = requests.post(f"{API}/shifts/end", headers=driver["h"], json={"end_km": km})
        assert e.status_code == 200, e.text
