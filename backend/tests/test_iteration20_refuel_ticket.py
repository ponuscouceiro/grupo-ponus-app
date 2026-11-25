# Iteration 20: refuel ticket photo mandatory on POST /shifts/fuel (photo_ids owned by user), calendar exposes refuels, admin can open ticket
import os
import datetime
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
    snap = {c: {d["id"] for d in db[c].find({}, {"id": 1})} for c in ["shifts", "day_entries", "files", "notifications"]}
    trucks = {t["id"]: t.get("km_current") for t in db.trucks.find({}, {"id": 1, "km_current": 1})}
    yield
    purge_files(db, [d["id"] for d in db.files.find({"id": {"$nin": list(snap["files"])}}, {"id": 1})])
    for c, ids in snap.items():
        db[c].delete_many({"id": {"$nin": list(ids)}})
    for tid, km in trucks.items():
        db.trucks.update_one({"id": tid}, {"$set": {"km_current": km}})


@pytest.fixture(scope="module")
def open_shift(driver):
    h, u = driver
    assert not db.shifts.find_one({"user_id": u["id"], "status": "open"}), "driver already has open shift; aborting"
    t = db.trucks.find_one({"active": True}, sort=[("plate", 1)])
    c = db.clients.find_one({"active": True})
    r = requests.post(f"{API}/shifts/start", json={"truck_id": t["id"], "start_km": t["km_current"], "client_id": c["id"] if c else None}, headers=h)
    assert r.status_code == 200, r.text
    return r.json()


@pytest.fixture(scope="module")
def ticket(driver):
    h, _ = driver
    return upload_ticket(API, h)


class TestRefuelTicketValidation:
    def test_missing_photo_ids_422(self, driver, open_shift):
        h, _ = driver
        r = requests.post(f"{API}/shifts/fuel", json={"euros": 30}, headers=h)
        assert r.status_code == 422

    def test_empty_photo_ids_422(self, driver, open_shift):
        h, _ = driver
        r = requests.post(f"{API}/shifts/fuel", json={"euros": 30, "photo_ids": []}, headers=h)
        assert r.status_code == 422

    def test_nonexistent_photo_400(self, driver, open_shift):
        h, _ = driver
        r = requests.post(f"{API}/shifts/fuel", json={"euros": 30, "photo_ids": ["nope-123"]}, headers=h)
        assert r.status_code == 400
        assert r.json()["detail"] == "Adjunta la foto del ticket"

    def test_foreign_owner_photo_400(self, driver, admin, open_shift):
        h, _ = driver
        ah, _ = admin
        f = upload_ticket(API, ah, name="TEST_admin_ticket.png")
        r = requests.post(f"{API}/shifts/fuel", json={"euros": 30, "photo_ids": [f["id"]]}, headers=h)
        assert r.status_code == 400 and r.json()["detail"] == "Adjunta la foto del ticket"

    def test_mixed_valid_invalid_400(self, driver, open_shift, ticket):
        h, _ = driver
        r = requests.post(f"{API}/shifts/fuel", json={"euros": 30, "photo_ids": [ticket["id"], "bogus"]}, headers=h)
        assert r.status_code == 400

    def test_deleted_file_400(self, driver, admin, open_shift):
        h, _ = driver
        ah, _ = admin
        f = upload_ticket(API, h, name="TEST_del.png")
        assert requests.delete(f"{API}/files/{f['id']}", headers=ah).status_code == 200
        r = requests.post(f"{API}/shifts/fuel", json={"euros": 30, "photo_ids": [f["id"]]}, headers=h)
        assert r.status_code == 400

    def test_no_state_change_after_rejections(self, driver, open_shift):
        h, _ = driver
        cur = requests.get(f"{API}/shifts/current", headers=h).json()
        assert cur["fuel_euros"] == 0 and cur["refuels"] == []


class TestRefuelTicketValid:
    def test_valid_refuels_accumulate_with_photos(self, driver, open_shift, ticket):
        h, _ = driver
        r = requests.post(f"{API}/shifts/fuel", json={"euros": 45.5, "photo_ids": [ticket["id"]]}, headers=h)
        assert r.status_code == 200, r.text
        assert r.json()["fuel_euros"] == 45.5
        assert r.json()["refuels"][-1]["photo_ids"] == [ticket["id"]]
        t2 = upload_ticket(API, h, name="TEST_ticket2.jpg", mime="image/jpeg")
        # duplicate id in list is allowed (set compare)
        r = requests.post(f"{API}/shifts/fuel", json={"euros": 20.25, "photo_ids": [t2["id"], t2["id"]]}, headers=h)
        assert r.status_code == 200, r.text
        assert r.json()["fuel_euros"] == 65.75 and len(r.json()["refuels"]) == 2
        doc = db.shifts.find_one({"id": open_shift["id"]})
        assert doc["fuel_euros"] == 65.75 and doc["refuels"][0]["photo_ids"] == [ticket["id"]]

    def test_calendar_exposes_refuels(self, driver, admin, open_shift, ticket):
        h, u = driver
        ah, _ = admin
        month = datetime.date.today().strftime("%Y-%m")
        today = datetime.date.today().isoformat()
        for hh, path in [(h, f"/calendar?month={month}"), (ah, f"/calendar?month={month}&user_id={u['id']}")]:
            r = requests.get(f"{API}{path}", headers=hh)
            assert r.status_code == 200, (path, r.text)
            e = next(x for x in r.json()["entries"] if x["date"] == today)
            sh = next(s for s in e["shifts"] if s["id"] == open_shift["id"])
            assert sh["refuels"][0]["photo_ids"] == [ticket["id"]]

    def test_ticket_file_access(self, driver, admin, ticket):
        h, _ = driver
        ah, _ = admin
        r = requests.get(f"{API}/files/{ticket['id']}", headers=ah, timeout=60)
        assert r.status_code == 200 and r.headers["content-type"].startswith("image/") and len(r.content) > 0
        tok = ah["Authorization"][7:]
        assert requests.get(f"{API}/files/{ticket['id']}?token={tok}", timeout=60).status_code == 200
        assert requests.get(f"{API}/files/{ticket['id']}", headers=h, timeout=60).status_code == 200

    def test_other_driver_cannot_open_ticket(self, ticket):
        other = db.users.find_one({"role": {"$ne": "admin"}, "username": {"$ne": "alejandro"}, "active": True})
        if not other:
            pytest.skip("no other driver")
        # cannot login without PIN; simulate via jwt
        import jwt
        tok = jwt.encode({"sub": other["id"]}, os.environ["JWT_SECRET"], algorithm="HS256")
        r = requests.get(f"{API}/files/{ticket['id']}", headers={"Authorization": f"Bearer {tok}"}, timeout=60)
        assert r.status_code == 403

    def test_end_shift_keeps_refuels(self, driver, open_shift):
        h, _ = driver
        r = requests.post(f"{API}/shifts/end", json={"end_km": open_shift["start_km"] + 50, "highway": False}, headers=h)
        assert r.status_code == 200
        assert r.json()["fuel_euros"] == 65.75 and len(r.json()["refuels"]) == 2
