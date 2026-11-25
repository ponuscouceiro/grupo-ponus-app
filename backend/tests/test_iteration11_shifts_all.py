# Iteration 11: GET /api/shifts/all (admin-only, all active users' route sheets) + /api/shifts regression
import os
import uuid
import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
MONTH = "2026-10"
MONTH2 = "2026-09"


def login(u, p):
    return requests.post(f"{API}/auth/login", json={"username": u, "pin": p})


@pytest.fixture(scope="module")
def admin_h():
    r = login("grupoponus", "0000")
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="module")
def driver_h():
    r = login("alejandro", "1234")
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="module")
def temp_user(admin_h):
    """Temporary user + shifts inserted directly in DB (avoid touching real trucks). Cleaned up afterwards."""
    db = MongoClient(os.environ.get("MONGO_URL", "mongodb://localhost:27017"))[os.environ.get("DB_NAME", "test_database")]
    uname = f"test_it11_{uuid.uuid4().hex[:6]}"
    r = requests.post(f"{API}/users", json={"username": uname, "name": "TEST_It11", "surname": "Temp", "pin": "4321"}, headers=admin_h)
    assert r.status_code == 200, r.text
    u = r.json()
    shifts = [
        {"id": f"TEST_it11_{i}", "user_id": u["id"], "user_name": "TEST_It11 Temp", "truck_id": "TEST_truck", "plate": "TEST-0000",
         "date": d, "start_km": sk, "end_km": ek, "status": "closed", "fuel_euros": fl, "highway": hw, "started_at": f"{d}T08:0{i}:00"}
        for i, (d, sk, ek, fl, hw) in enumerate([
            (f"{MONTH}-05", 1000, 1200, 50.5, True),
            (f"{MONTH}-06", 1200, 1350, 0, False),
            (f"{MONTH2}-10", 900, 1000, 20, True),
        ])
    ]
    db.shifts.insert_many([dict(s) for s in shifts])
    yield u
    db.shifts.delete_many({"user_id": u["id"]})
    db.day_entries.delete_many({"user_id": u["id"]})
    db.users.delete_one({"id": u["id"]})


class TestShiftsAll:
    def test_admin_gets_all_active_users(self, admin_h, temp_user):
        r = requests.get(f"{API}/shifts/all", params={"month": MONTH}, headers=admin_h)
        assert r.status_code == 200, r.text
        data = r.json()
        assert isinstance(data, list)
        users = requests.get(f"{API}/users", headers=admin_h).json()
        active = {u["id"] for u in users if u.get("active")}
        got = [d["user"]["id"] for d in data]
        assert set(got) == active and len(got) == len(set(got))
        for d in data:
            assert "_id" not in d and "pin_hash" not in d["user"]
            assert isinstance(d["shifts"], list)
            for s in d["shifts"]:
                assert "_id" not in s and s["user_id"] == d["user"]["id"]
                assert s["date"].startswith(MONTH)

    def test_temp_user_shifts_filtered_by_month(self, admin_h, temp_user):
        data = requests.get(f"{API}/shifts/all", params={"month": MONTH}, headers=admin_h).json()
        mine = next(d for d in data if d["user"]["id"] == temp_user["id"])
        assert [s["date"] for s in mine["shifts"]] == [f"{MONTH}-05", f"{MONTH}-06"]  # sorted by started_at
        assert mine["shifts"][0]["fuel_euros"] == 50.5 and mine["shifts"][0]["highway"] is True
        data2 = requests.get(f"{API}/shifts/all", params={"month": MONTH2}, headers=admin_h).json()
        mine2 = next(d for d in data2 if d["user"]["id"] == temp_user["id"])
        assert len(mine2["shifts"]) == 1 and mine2["shifts"][0]["date"] == f"{MONTH2}-10"

    def test_matches_single_user_endpoint(self, admin_h):
        data = requests.get(f"{API}/shifts/all", params={"month": MONTH}, headers=admin_h).json()
        for d in data:
            single = requests.get(f"{API}/shifts", params={"month": MONTH, "user_id": d["user"]["id"]}, headers=admin_h).json()
            assert [s["id"] for s in single["shifts"]] == [s["id"] for s in d["shifts"]]

    def test_real_data_present_for_client_users(self, admin_h):
        data = requests.get(f"{API}/shifts/all", params={"month": MONTH}, headers=admin_h).json()
        names = {d["user"]["username"]: len(d["shifts"]) for d in data}
        print("shift counts 2026-10:", names)
        assert names.get("alejandro", 0) > 0

    def test_inactive_user_excluded(self, admin_h, temp_user):
        db = MongoClient(os.environ.get("MONGO_URL", "mongodb://localhost:27017"))[os.environ.get("DB_NAME", "test_database")]
        db.users.update_one({"id": temp_user["id"]}, {"$set": {"active": False}})
        try:
            data = requests.get(f"{API}/shifts/all", params={"month": MONTH}, headers=admin_h).json()
            assert temp_user["id"] not in [d["user"]["id"] for d in data]
        finally:
            db.users.update_one({"id": temp_user["id"]}, {"$set": {"active": True}})

    def test_driver_forbidden(self, driver_h):
        r = requests.get(f"{API}/shifts/all", params={"month": MONTH}, headers=driver_h)
        assert r.status_code == 403

    def test_no_auth(self):
        r = requests.get(f"{API}/shifts/all", params={"month": MONTH})
        assert r.status_code in (401, 403)

    @pytest.mark.parametrize("bad", ["2026-13", "2026-1", "abc", "2026-00", ""])
    def test_bad_month(self, admin_h, bad):
        r = requests.get(f"{API}/shifts/all", params={"month": bad}, headers=admin_h)
        assert r.status_code == 400, f"{bad}: {r.status_code}"

    def test_missing_month(self, admin_h):
        r = requests.get(f"{API}/shifts/all", headers=admin_h)
        assert r.status_code == 422

    def test_driver_own_shifts_regression(self, driver_h):
        r = requests.get(f"{API}/shifts", params={"month": MONTH}, headers=driver_h)
        assert r.status_code == 200 and r.json()["user"]["username"] == "alejandro"
