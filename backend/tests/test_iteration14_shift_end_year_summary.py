# Iteration 14: shift end requires fuel_euros+highway, start validation, year-summary (vacations excluded), monthly absences
import os
import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('/app/backend/.env')
BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
TRUCK_PLATE = "1234 ABC"
TEST_DATES = ["2026-03-02", "2026-03-03", "2026-03-04", "2026-03-05"]  # day entries created by this test (cleaned)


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
    before = {s["id"] for s in db.shifts.find({}, {"id": 1})}
    trucks = {t["id"]: t.get("km_current") for t in db.trucks.find({}, {"id": 1, "km_current": 1})}
    clients_before = {c["id"] for c in db.clients.find({}, {"id": 1})}
    yield
    db.shifts.delete_many({"id": {"$nin": list(before)}})
    for tid, km in trucks.items():
        db.trucks.update_one({"id": tid}, {"$set": {"km_current": km}})
    db.clients.update_many({"id": {"$nin": list(clients_before)}}, {"$set": {"active": False}})
    u = db.users.find_one({"username": "alejandro"})
    db.day_entries.delete_many({"user_id": u["id"], "date": {"$in": TEST_DATES}})


def truck_id():
    return db.trucks.find_one({"plate": TRUCK_PLATE, "active": True})["id"]


# --- Shift start / end validation ---
class TestShiftEnd:
    def test_start_missing_truck_422(self, driver):
        r = requests.post(f"{API}/shifts/start", json={"start_km": 100}, headers=driver[0])
        assert r.status_code == 422

    def test_start_missing_km_422(self, driver):
        r = requests.post(f"{API}/shifts/start", json={"truck_id": truck_id()}, headers=driver[0])
        assert r.status_code == 422

    def test_start_requires_client_when_active(self, admin, driver):
        c = requests.post(f"{API}/clients", json={"name": "TEST_Cliente14"}, headers=admin[0])
        assert c.status_code == 200
        r = requests.post(f"{API}/shifts/start", json={"truck_id": truck_id(), "start_km": 245260}, headers=driver[0])
        assert r.status_code == 400 and "empresa" in r.json()["detail"].lower()
        requests.delete(f"{API}/clients/{c.json()['id']}", headers=admin[0])

    def test_end_requires_fuel_and_highway(self, driver):
        r = requests.post(f"{API}/shifts/start", json={"truck_id": truck_id(), "start_km": 245260}, headers=driver[0])
        assert r.status_code == 200, r.text
        r1 = requests.post(f"{API}/shifts/end", json={"end_km": 245300, "highway": False}, headers=driver[0])
        assert r1.status_code == 422, r1.text
        r2 = requests.post(f"{API}/shifts/end", json={"end_km": 245300, "fuel_euros": 0}, headers=driver[0])
        assert r2.status_code == 422, r2.text
        r3 = requests.post(f"{API}/shifts/end", json={"end_km": 245300, "fuel_euros": -1, "highway": False}, headers=driver[0])
        assert r3.status_code == 422, r3.text
        r4 = requests.post(f"{API}/shifts/end", json={"end_km": 245300, "fuel_euros": 12.5, "highway": True}, headers=driver[0])
        assert r4.status_code == 200, r4.text
        d = r4.json()
        assert d["fuel_euros"] == 12.5 and d["highway"] is True and d["status"] == "closed"
        cur = requests.get(f"{API}/shifts/current", headers=driver[0]).json()
        assert cur is None
        saved = db.shifts.find_one({"id": d["id"]})
        assert saved["fuel_euros"] == 12.5 and saved["highway"] is True


# --- Year summary ---
class TestYearSummary:
    def test_year_summary_shape_and_vacations_excluded(self, admin, driver):
        uid = driver[1]["id"]
        base = requests.get(f"{API}/calendar/year-summary?year=2026", headers=driver[0])
        assert base.status_code == 200, base.text
        b = base.json()
        for k in ["year", "counts", "worked", "absences", "working_days", "km", "fuel_euros"]:
            assert k in b
        assert b["year"] == 2026 and isinstance(b["working_days"], int) and 240 <= b["working_days"] <= 262
        for dt, typ in zip(TEST_DATES, ["vacaciones", "baja", "otros", "vacaciones_ant"]):
            r = requests.put(f"{API}/calendar", json={"user_id": uid, "date": dt, "type": typ}, headers=admin[0])
            if r.status_code != 200:
                pytest.fail(f"PUT {typ}: {r.status_code} {r.text}")
        a = requests.get(f"{API}/calendar/year-summary?year=2026", headers=driver[0]).json()
        assert a["counts"]["vacaciones"] == b["counts"]["vacaciones"] + 1
        assert a["absences"] == b["absences"] + 2, (b, a)  # only baja + otros
        assert a["absences"] == a["counts"]["baja"] + a["counts"]["otros"]
        # monthly
        m = requests.get(f"{API}/calendar?month=2026-03", headers=driver[0]).json()["summary"]
        assert m["absences"] == m["counts"]["baja"] + m["counts"]["otros"]
        assert m["counts"]["vacaciones"] >= 1

    def test_year_summary_km_fuel(self, driver):
        d = requests.get(f"{API}/calendar/year-summary?year=2026", headers=driver[0]).json()
        shifts = list(db.shifts.find({"user_id": driver[1]["id"], "date": {"$gte": "2026-01-01", "$lte": "2026-12-31"}}))
        assert d["km"] == sum((s.get("end_km") or s["start_km"]) - s["start_km"] for s in shifts)
        assert d["fuel_euros"] == round(sum(s.get("fuel_euros") or 0 for s in shifts), 2)

    def test_admin_other_user(self, admin, driver):
        r = requests.get(f"{API}/calendar/year-summary?year=2026&user_id={driver[1]['id']}", headers=admin[0])
        assert r.status_code == 200 and r.json()["year"] == 2026

    def test_driver_other_user_403(self, admin, driver):
        r = requests.get(f"{API}/calendar/year-summary?year=2026&user_id={admin[1]['id']}", headers=driver[0])
        assert r.status_code == 403

    def test_no_auth_401(self):
        r = requests.get(f"{API}/calendar/year-summary?year=2026")
        assert r.status_code in (401, 403)

    def test_invalid_year(self, driver):
        r = requests.get(f"{API}/calendar/year-summary?year=abc", headers=driver[0])
        assert r.status_code == 422
        r2 = requests.get(f"{API}/calendar/year-summary?year=0", headers=driver[0])
        assert r2.status_code < 500, f"year=0 -> {r2.status_code}"


# --- Regression: admin month endpoints used by PDFs ---
class TestRegression:
    def test_calendar_all_and_shifts_all(self, admin):
        a = requests.get(f"{API}/calendar/all?month=2026-10", headers=admin[0])
        s = requests.get(f"{API}/shifts/all?month=2026-10", headers=admin[0])
        assert a.status_code == 200 and isinstance(a.json(), list) and "summary" in a.json()[0]
        assert s.status_code == 200 and isinstance(s.json(), list) and "shifts" in s.json()[0]

    def test_driver_shifts_month(self, driver):
        r = requests.get(f"{API}/shifts?month=2026-10&user_id={driver[1]['id']}", headers=driver[0])
        assert r.status_code == 200 and any(x["date"] == "2026-10-26" for x in r.json()["shifts"])
