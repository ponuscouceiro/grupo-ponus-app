# Iteration 8: admin inbox hide (requests/incidents), shift end with fuel/highway, GET /shifts monthly route sheet data
import os
import uuid
from datetime import date
import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
TRUCK_PLATE = "1234 ABC"


def _db():
    env = {}
    for line in open('/app/backend/.env'):
        if '=' in line:
            k, v = line.strip().split('=', 1)
            env[k] = v.strip('"')
    return MongoClient(env['MONGO_URL'])[env['DB_NAME']]


def login(u, p):
    return requests.post(f"{API}/auth/login", json={"username": u, "pin": p})


@pytest.fixture(scope="module")
def admin():
    r = login("grupoponus", "0000")
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def _mk_driver(admin):
    uname = f"test_{uuid.uuid4().hex[:6]}"
    r = requests.post(f"{API}/users", headers=admin, json={"username": uname, "name": "TEST_Chofer", "phone": "698" + uuid.uuid4().hex[:6], "pin": "4321"})
    assert r.status_code == 200, r.text
    u = r.json()
    tok = login(uname, "4321").json()["token"]
    return {"id": u["id"], "h": {"Authorization": f"Bearer {tok}"}}


@pytest.fixture(scope="module")
def drivers(admin):
    d1, d2 = _mk_driver(admin), _mk_driver(admin)
    db = _db()
    truck = db.trucks.find_one({"plate": TRUCK_PLATE})
    km_before = truck["km_current"]
    yield d1, d2, truck
    ids = [d1["id"], d2["id"]]
    for c in ["shifts", "day_entries", "requests", "incidents"]:
        db[c].delete_many({"user_id": {"$in": ids}})
    db.users.delete_many({"id": {"$in": ids}})
    db.notifications.delete_many({"$or": [{"target": {"$in": ids}}, {"body": {"$regex": "TEST_"}}]})
    db.trucks.update_one({"id": truck["id"]}, {"$set": {"km_current": km_before}})


# ---- Hide from admin inbox ----
class TestHide:
    def test_hide_request_flow(self, admin, drivers):
        d1, _, _ = drivers
        r = requests.post(f"{API}/requests", headers=d1["h"], json={"type": "vacaciones", "start_date": "2026-03-10", "end_date": "2026-03-11", "reason": "TEST_vac"})
        assert r.status_code == 200, r.text
        rid = r.json()["id"]
        # pending -> 400
        r = requests.post(f"{API}/requests/{rid}/hide", headers=admin)
        assert r.status_code == 400
        # driver -> 403
        r = requests.post(f"{API}/requests/{rid}/hide", headers=d1["h"])
        assert r.status_code == 403
        assert requests.post(f"{API}/requests/{rid}/decide", headers=admin, json={"approve": True}).status_code == 200
        r = requests.post(f"{API}/requests/{rid}/hide", headers=admin)
        assert r.status_code == 200 and r.json()["ok"] is True
        inbox = requests.get(f"{API}/requests", headers=admin, params={"inbox": "true"}).json()
        assert rid not in [x["id"] for x in inbox]
        allr = requests.get(f"{API}/requests", headers=admin).json()
        assert rid in [x["id"] for x in allr]
        mine = requests.get(f"{API}/requests/mine", headers=d1["h"]).json()
        assert rid in [x["id"] for x in mine]
        cal = requests.get(f"{API}/calendar", headers=admin, params={"user_id": d1["id"], "month": "2026-03"})
        assert cal.status_code == 200, cal.text
        txt = str(cal.json())
        assert "2026-03-10" in txt and "2026-03-11" in txt and "vacaciones" in txt

    def test_hide_404(self, admin):
        assert requests.post(f"{API}/requests/nope/hide", headers=admin).status_code == 404
        assert requests.post(f"{API}/incidents/nope/hide", headers=admin).status_code == 404

    def test_hide_incident_flow(self, admin, drivers):
        d1, _, truck = drivers
        r = requests.post(f"{API}/incidents", headers=d1["h"], json={"truck_id": truck["id"], "description": "TEST_incid hide", "date": "2026-03-05"})
        assert r.status_code == 200, r.text
        iid = r.json()["id"]
        assert requests.post(f"{API}/incidents/{iid}/hide", headers=admin).status_code == 400
        assert requests.post(f"{API}/incidents/{iid}/hide", headers=d1["h"]).status_code == 403
        assert requests.put(f"{API}/incidents/{iid}", headers=admin, json={"status": "resolved"}).status_code == 200
        assert requests.post(f"{API}/incidents/{iid}/hide", headers=admin).status_code == 200
        ids = lambda p: [x["id"] for x in requests.get(f"{API}/incidents", headers=admin, params=p).json()]
        assert iid not in ids({"inbox": "true"})
        assert iid in ids({})
        assert iid in ids({"truck_id": truck["id"]})
        assert iid in ids({"month": "2026-03"})
        assert iid in ids({"year": 2026})


# ---- Shift end with fuel/highway + GET /shifts ----
class TestShiftFuel:
    def test_shift_highway_yes(self, admin, drivers):
        d1, _, truck = drivers
        s = requests.post(f"{API}/shifts/start", headers=d1["h"], json={"truck_id": truck["id"], "start_km": 100})
        assert s.status_code == 200, s.text
        e = requests.post(f"{API}/shifts/end", headers=d1["h"], json={"end_km": 250, "fuel_euros": 45.5, "fuel_cost": 70.25, "highway": True, "toll_cost": 12.4})
        assert e.status_code == 200, e.text
        j = e.json()
        # iteration 9: € fields removed -> ignored by backend
        assert j["fuel_euros"] == 45.5 and "fuel_cost" not in j and j["highway"] is True and "toll_cost" not in j and j["status"] == "closed"

    def test_shift_highway_no_toll_zero(self, admin, drivers):
        d1, _, truck = drivers
        assert requests.post(f"{API}/shifts/start", headers=d1["h"], json={"truck_id": truck["id"], "start_km": 250}).status_code == 200
        e = requests.post(f"{API}/shifts/end", headers=d1["h"], json={"end_km": 300, "fuel_euros": 10, "fuel_cost": 15, "highway": False, "toll_cost": 9.9})
        assert e.status_code == 200, e.text
        assert "toll_cost" not in e.json() and e.json()["highway"] is False

    def test_shift_end_defaults_and_validation(self, drivers):
        d1, _, truck = drivers
        assert requests.post(f"{API}/shifts/start", headers=d1["h"], json={"truck_id": truck["id"], "start_km": 300}).status_code == 200
        assert requests.post(f"{API}/shifts/end", headers=d1["h"], json={"end_km": 310, "fuel_euros": -1}).status_code == 422
        e = requests.post(f"{API}/shifts/end", headers=d1["h"], json={"end_km": 310})
        assert e.status_code == 200
        assert e.json()["fuel_euros"] == 0 and e.json()["highway"] is False and "toll_cost" not in e.json()

    def test_list_shifts_month(self, admin, drivers):
        d1, d2, _ = drivers
        month = date.today().strftime("%Y-%m")
        r = requests.get(f"{API}/shifts", headers=admin, params={"month": month, "user_id": d1["id"]})
        assert r.status_code == 200, r.text
        j = r.json()
        assert j["user"]["id"] == d1["id"] and "pin_hash" not in str(j["user"])
        assert len(j["shifts"]) == 3
        assert round(sum(s["fuel_euros"] for s in j["shifts"]), 2) == 55.5
        assert sum((s["end_km"] - s["start_km"]) for s in j["shifts"]) == 210
        assert "_id" not in j["shifts"][0]
        # driver own (no user_id)
        own = requests.get(f"{API}/shifts", headers=d1["h"], params={"month": month})
        assert own.status_code == 200 and len(own.json()["shifts"]) == 3
        # driver asking other -> 403
        assert requests.get(f"{API}/shifts", headers=d2["h"], params={"month": month, "user_id": d1["id"]}).status_code == 403
        # d2 sees none
        assert requests.get(f"{API}/shifts", headers=d2["h"], params={"month": month}).json()["shifts"] == []
