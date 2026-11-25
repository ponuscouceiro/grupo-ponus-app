# Iteration 19 (updated it20: refuels need photo_ids): refuels during shift (/shifts/fuel), shift end without fuel, driver truck lock (trucks list + incidents)
import os
import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv
from drive_cleanup_helper import upload_ticket, purge_files

load_dotenv('/app/backend/.env')
load_dotenv('/app/frontend/.env')
BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}, r.json()["user"]


@pytest.fixture(scope="module")
def admin():
    return login("grupoponus", "0000")


@pytest.fixture(scope="module")
def driver():
    return login("alejandro", "1234")


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    snap = {c: {d["id"] for d in db[c].find({}, {"id": 1})} for c in ["shifts", "incidents", "notifications", "day_entries", "files"]}
    trucks = {t["id"]: t.get("km_current") for t in db.trucks.find({}, {"id": 1, "km_current": 1})}
    yield
    purge_files(db, [d["id"] for d in db.files.find({"id": {"$nin": list(snap["files"])}}, {"id": 1})])
    for c, ids in snap.items():
        db[c].delete_many({"id": {"$nin": list(ids)}})
    for tid, km in trucks.items():
        db.trucks.update_one({"id": tid}, {"$set": {"km_current": km}})


def trucks_active():
    return list(db.trucks.find({"active": True}).sort("plate", 1))


def client_id():
    c = db.clients.find_one({"active": True})
    return c["id"] if c else None


def close_open(uid):
    db.shifts.delete_many({"user_id": uid, "status": "open"})


# --- No open shift ---
class TestNoShift:
    def test_refuel_without_shift_400(self, driver):
        h, u = driver
        close_open(u["id"])
        r = requests.post(f"{API}/shifts/fuel", json={"euros": 20, "photo_ids": ["x"]}, headers=h)
        assert r.status_code == 400
        assert "jornada" in r.json()["detail"].lower()

    def test_trucks_all_without_shift(self, driver):
        h, _ = driver
        r = requests.get(f"{API}/trucks", headers=h)
        assert r.status_code == 200
        assert len(r.json()) == len(trucks_active())

    def test_incident_any_truck_without_shift(self, driver):
        h, _ = driver
        t = trucks_active()[-1]
        r = requests.post(f"{API}/incidents", json={"truck_id": t["id"], "description": "TEST_ sin jornada"}, headers=h)
        assert r.status_code == 200, r.text


# --- Open shift flow ---
class TestShiftFlow:
    def test_flow(self, driver, admin):
        h, u = driver
        ah, _ = admin
        close_open(u["id"])
        ts = trucks_active()
        assert len(ts) >= 2
        mine, other = ts[0], ts[1]
        r = requests.post(f"{API}/shifts/start", json={"truck_id": mine["id"], "start_km": mine["km_current"], "client_id": client_id()}, headers=h)
        assert r.status_code == 200, r.text
        assert r.json()["fuel_euros"] == 0 and r.json()["refuels"] == []

        # trucks restricted for driver
        r = requests.get(f"{API}/trucks", headers=h)
        assert r.status_code == 200
        assert [t["id"] for t in r.json()] == [mine["id"]]
        # admin sees all
        r = requests.get(f"{API}/trucks", headers=ah)
        assert len(r.json()) == len(ts)

        # incidents
        r = requests.post(f"{API}/incidents", json={"truck_id": other["id"], "description": "TEST_ otro camion"}, headers=h)
        assert r.status_code == 400
        assert "camión" in r.json()["detail"]
        r = requests.post(f"{API}/incidents", json={"truck_id": mine["id"], "description": "TEST_ mi camion"}, headers=h)
        assert r.status_code == 200
        assert r.json()["plate"] == mine["plate"]

        pid = [upload_ticket(API, h)["id"]]
        # validation
        for bad in [0, -5, 5000.01, "abc"]:
            r = requests.post(f"{API}/shifts/fuel", json={"euros": bad, "photo_ids": pid}, headers=h)
            assert r.status_code == 422, (bad, r.status_code)
        r = requests.post(f"{API}/shifts/fuel", json={"euros": 5000, "photo_ids": pid}, headers=h)
        assert r.status_code == 200
        requests.post  # noqa
        # reset accumulated (to test sums cleanly)
        db.shifts.update_one({"user_id": u["id"], "status": "open"}, {"$set": {"fuel_euros": 0, "refuels": []}})

        # refuels accumulate
        r1 = requests.post(f"{API}/shifts/fuel", json={"euros": 40.556, "photo_ids": pid}, headers=h)
        assert r1.status_code == 200 and r1.json()["fuel_euros"] == 40.56
        r2 = requests.post(f"{API}/shifts/fuel", json={"euros": 25.2, "photo_ids": pid}, headers=h)
        assert r2.json()["fuel_euros"] == 65.76
        assert len(r2.json()["refuels"]) == 2
        cur = requests.get(f"{API}/shifts/current", headers=h).json()
        assert cur["fuel_euros"] == 65.76 and [x["euros"] for x in cur["refuels"]] == [40.56, 25.2]

        # end: fuel_euros in body is ignored, accumulated kept
        r = requests.post(f"{API}/shifts/end", json={"end_km": mine["km_current"] + 120, "highway": True, "fuel_euros": 999}, headers=h)
        assert r.status_code == 200, r.text
        assert r.json()["fuel_euros"] == 65.76 and r.json()["status"] == "closed"
        sid = r.json()["id"]
        doc = db.shifts.find_one({"id": sid})
        assert doc["fuel_euros"] == 65.76 and doc["highway"] is True and doc["end_km"] == mine["km_current"] + 120

        # after close: all trucks again + refuel blocked
        assert len(requests.get(f"{API}/trucks", headers=h).json()) == len(ts)
        assert requests.post(f"{API}/shifts/fuel", json={"euros": 5, "photo_ids": pid}, headers=h).status_code == 400

    def test_end_without_refuels_zero(self, driver):
        h, u = driver
        close_open(u["id"])
        db.shifts.delete_many({"user_id": u["id"], "date": __import__("datetime").date.today().isoformat(), "fuel_euros": 65.76})
        t = trucks_active()[0]
        r = requests.post(f"{API}/shifts/start", json={"truck_id": t["id"], "start_km": 1, "client_id": client_id()}, headers=h)
        assert r.status_code == 200, r.text
        r = requests.post(f"{API}/shifts/end", json={"end_km": 10}, headers=h)
        assert r.status_code == 422  # highway required
        r = requests.post(f"{API}/shifts/end", json={"end_km": 10, "highway": False}, headers=h)
        assert r.status_code == 200
        assert r.json()["fuel_euros"] == 0
