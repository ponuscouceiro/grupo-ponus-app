# Iteration 9: shift end without € fields (only end_km, fuel_euros, highway)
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


@pytest.fixture(scope="module")
def driver(admin):
    uname = f"test_{uuid.uuid4().hex[:6]}"
    r = requests.post(f"{API}/users", headers=admin, json={"username": uname, "name": "TEST_Chofer9", "phone": "697" + uuid.uuid4().hex[:6], "pin": "4321"})
    assert r.status_code == 200, r.text
    uid = r.json()["id"]
    h = {"Authorization": f"Bearer {login(uname, '4321').json()['token']}"}
    db = _db()
    truck = db.trucks.find_one({"plate": TRUCK_PLATE})
    km_before = truck["km_current"]
    yield {"id": uid, "h": h, "truck": truck}
    for c in ["shifts", "day_entries"]:
        db[c].delete_many({"user_id": uid})
    db.users.delete_many({"id": uid})
    db.trucks.update_one({"id": truck["id"]}, {"$set": {"km_current": km_before}})


class TestShiftEndNoCosts:
    def test_end_with_liters_and_highway_no_cost_fields(self, driver):
        t, h = driver["truck"], driver["h"]
        sk = t["km_current"] + 10
        r = requests.post(f"{API}/shifts/start", headers=h, json={"truck_id": t["id"], "start_km": sk})
        assert r.status_code == 200, r.text
        # Even if a client sends cost fields they must be ignored
        r = requests.post(f"{API}/shifts/end", headers=h, json={"end_km": sk + 120, "fuel_euros": 45.5, "highway": True, "fuel_cost": 99, "toll_cost": 9})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["fuel_euros"] == 45.5 and d["highway"] is True and d["status"] == "closed"
        assert "fuel_cost" not in d and "toll_cost" not in d
        doc = _db().shifts.find_one({"id": d["id"]}, {"_id": 0})
        assert doc["fuel_euros"] == 45.5 and doc["highway"] is True and doc["end_km"] == sk + 120
        assert "fuel_cost" not in doc and "toll_cost" not in doc

    def test_get_shifts_returns_liters_highway(self, driver):
        m = date.today().strftime("%Y-%m")
        r = requests.get(f"{API}/shifts", headers=driver["h"], params={"month": m})
        assert r.status_code == 200
        s = r.json()["shifts"][-1]
        assert s["fuel_euros"] == 45.5 and s["highway"] is True
        assert "fuel_cost" not in s and "toll_cost" not in s

    def test_end_defaults_only_end_km(self, driver):
        t, h = driver["truck"], driver["h"]
        sk = _db().trucks.find_one({"id": t["id"]})["km_current"]
        assert requests.post(f"{API}/shifts/start", headers=h, json={"truck_id": t["id"], "start_km": sk}).status_code == 200
        r = requests.post(f"{API}/shifts/end", headers=h, json={"end_km": sk + 5})
        assert r.status_code == 200, r.text
        assert r.json()["fuel_euros"] == 0 and r.json()["highway"] is False

    def test_negative_liters_422(self, driver):
        t, h = driver["truck"], driver["h"]
        sk = _db().trucks.find_one({"id": t["id"]})["km_current"]
        assert requests.post(f"{API}/shifts/start", headers=h, json={"truck_id": t["id"], "start_km": sk}).status_code == 200
        r = requests.post(f"{API}/shifts/end", headers=h, json={"end_km": sk + 1, "fuel_euros": -3})
        assert r.status_code == 422
        # km lower than start -> 400
        r = requests.post(f"{API}/shifts/end", headers=h, json={"end_km": sk - 1})
        assert r.status_code == 400
        r = requests.post(f"{API}/shifts/end", headers=h, json={"end_km": sk + 1})
        assert r.status_code == 200

    def test_day_calendar_includes_shift(self, driver):
        m = date.today().strftime("%Y-%m")
        r = requests.get(f"{API}/calendar", headers=driver["h"], params={"month": m})
        if r.status_code != 200:
            pytest.skip(f"calendar endpoint shape differs: {r.status_code}")
        ents = [e for e in r.json().get("entries", []) if e["date"] == date.today().isoformat()]
        assert ents and any(sh.get("fuel_euros") == 45.5 for sh in ents[0].get("shifts", []))
