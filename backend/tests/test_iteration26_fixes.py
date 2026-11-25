# Iteration 26: retest of it25 fixes - start_shift Madrid date, consumption_by_truck, office admin 403, daily report run
import os
import sys
import uuid
import datetime
import pytest
import requests
from zoneinfo import ZoneInfo
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('/app/backend/.env')
load_dotenv('/app/frontend/.env')
BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
TODAY_ES = datetime.datetime.now(ZoneInfo("Europe/Madrid")).date()
sys.path.insert(0, '/app/backend')


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p}, timeout=30)
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}, r.json()["user"]


ADMIN_H, _ = login("grupoponus", "0000")
CREATED = {"users": [], "trucks": []}


def mk_user(role="driver", can_clock=True):
    uname = f"test_{uuid.uuid4().hex[:8]}"
    r = requests.post(f"{API}/users", headers=ADMIN_H, json={"username": uname, "name": "TEST", "surname": uname, "role": role,
                                                              "can_clock": can_clock, "pin": "4321"})
    assert r.status_code == 200, r.text
    CREATED["users"].append(r.json()["id"])
    return login(uname, "4321")


def mk_truck(km=1000):
    r = requests.post(f"{API}/trucks", headers=ADMIN_H, json={"plate": f"TST{uuid.uuid4().hex[:5].upper()}", "km_current": km})
    assert r.status_code == 200, r.text
    CREATED["trucks"].append(r.json()["id"])
    return r.json()


def client_id():
    cs = requests.get(f"{API}/clients", headers=ADMIN_H).json()
    return cs[0]["id"] if cs else None


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    for uid in CREATED["users"]:
        for c in ("shifts", "day_entries", "checklists"):
            db[c].delete_many({"user_id": uid})
        db.notifications.delete_many({"target": uid})
        requests.delete(f"{API}/users/{uid}", headers=ADMIN_H)
        db.users.delete_one({"id": uid})
    for tid in CREATED["trucks"]:
        requests.delete(f"{API}/trucks/{tid}", headers=ADMIN_H)
        db.trucks.delete_one({"id": tid})


# start_shift date = Madrid date
def test_start_shift_uses_madrid_date():
    h, u = mk_user()
    t = mk_truck(5000)
    r = requests.post(f"{API}/shifts/start", headers=h, json={"truck_id": t["id"], "start_km": 5000, "client_id": client_id()})
    assert r.status_code == 200, r.text
    assert r.json()["date"] == TODAY_ES.isoformat()
    doc = db.shifts.find_one({"user_id": u["id"]})
    assert doc["date"] == TODAY_ES.isoformat() and doc["status"] == "open"


# office-only admin cannot clock (regression)
def test_office_admin_start_403():
    h, u = mk_user(role="admin", can_clock=False)
    assert u.get("can_clock") is False
    t = mk_truck()
    r = requests.post(f"{API}/shifts/start", headers=h, json={"truck_id": t["id"], "start_km": 1000, "client_id": client_id()})
    assert r.status_code == 403


# consumption_by_truck groups refuels per truck (unit)
def test_consumption_by_truck_unit():
    import server
    shifts = [
        {"truck_id": "A", "refuels": [{"km": 1000, "liters": 50}, {"km": 1500, "liters": 100}]},  # 100L/500km
        {"truck_id": "B", "refuels": [{"km": 200000, "liters": 30}, {"km": 200500, "liters": 150}]},  # 150L/500km
    ]
    assert server.consumption_by_truck(shifts) == 25.0  # 250 L / 1000 km
    # mixed series (old bug) would have used 1000..200500 km -> ~0.14
    assert server.full_tank_consumption(server.truck_refuels(shifts)) != 25.0
    assert server.consumption_by_truck([{"truck_id": "A", "refuels": [{"km": 1, "liters": 5}]}]) is None
    assert server.consumption_by_truck([]) is None


# daily report still runs (run once only)
def test_daily_report_run_once():
    r = requests.post(f"{API}/reports/daily/run", headers=ADMIN_H, timeout=240)
    assert r.status_code == 200, r.text
    assert r.json()["ok"] is True and r.json()["file_id"]
    st = db.settings.find_one({"key": "daily_report"})
    assert r.json()["file_id"] in st["file_ids"]
