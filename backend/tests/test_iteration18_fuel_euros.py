# Iteration 18: shift end with fuel_euros (replaces fuel_liters), year-summary fuel_euros, file uploads, request types regression
import io
import os
import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('/app/backend/.env')
load_dotenv('/app/frontend/.env')
BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
TRUCK_PLATE = "1234 ABC"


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
    shifts_before = {s["id"] for s in db.shifts.find({}, {"id": 1})}
    files_before = {f["id"] for f in db.files.find({}, {"id": 1})}
    req_before = {r["id"] for r in db.requests.find({}, {"id": 1})}
    notif_before = {n["id"] for n in db.notifications.find({}, {"id": 1})}
    entries_before = {e["id"] for e in db.day_entries.find({}, {"id": 1})}
    trucks = {t["id"]: t.get("km_current") for t in db.trucks.find({}, {"id": 1, "km_current": 1})}
    yield
    db.shifts.delete_many({"id": {"$nin": list(shifts_before)}})
    db.files.delete_many({"id": {"$nin": list(files_before)}})
    db.requests.delete_many({"id": {"$nin": list(req_before)}})
    db.notifications.delete_many({"id": {"$nin": list(notif_before)}})
    db.day_entries.delete_many({"id": {"$nin": list(entries_before)}})
    for tid, km in trucks.items():
        db.trucks.update_one({"id": tid}, {"$set": {"km_current": km}})


def truck():
    return db.trucks.find_one({"plate": TRUCK_PLATE, "active": True})


def client_id():
    c = db.clients.find_one({"active": True})
    return c["id"] if c else None


# --- Shift end with euros ---
class TestShiftEndEuros:
    def test_end_validations_and_persist(self, driver):
        t = truck()
        sk = t["km_current"]
        body = {"truck_id": t["id"], "start_km": sk}
        if client_id():
            body["client_id"] = client_id()
        r = requests.post(f"{API}/shifts/start", json=body, headers=driver[0])
        assert r.status_code == 200, r.text
        # old field only -> fuel_euros missing -> 422
        assert requests.post(f"{API}/shifts/end", json={"end_km": sk + 40, "fuel_liters": 10, "highway": False}, headers=driver[0]).status_code == 422
        assert requests.post(f"{API}/shifts/end", json={"end_km": sk + 40, "fuel_euros": -0.01, "highway": False}, headers=driver[0]).status_code == 422
        assert requests.post(f"{API}/shifts/end", json={"end_km": sk + 40, "fuel_euros": 5}, headers=driver[0]).status_code == 422
        assert requests.post(f"{API}/shifts/end", json={"end_km": sk + 40, "fuel_euros": "abc", "highway": False}, headers=driver[0]).status_code == 422
        r4 = requests.post(f"{API}/shifts/end", json={"end_km": sk + 40, "fuel_euros": 85.37, "highway": True}, headers=driver[0])
        assert r4.status_code == 200, r4.text
        d = r4.json()
        assert d["fuel_euros"] == 85.37 and d["highway"] is True and d["status"] == "closed"
        assert "fuel_liters" not in d
        saved = db.shifts.find_one({"id": d["id"]})
        assert saved["fuel_euros"] == 85.37 and "fuel_liters" not in saved
        assert requests.get(f"{API}/shifts/current", headers=driver[0]).json() is None

    def test_end_zero_euros_ok(self, driver):
        t = truck()
        sk = t["km_current"]
        body = {"truck_id": t["id"], "start_km": sk}
        if client_id():
            body["client_id"] = client_id()
        assert requests.post(f"{API}/shifts/start", json=body, headers=driver[0]).status_code == 200
        r = requests.post(f"{API}/shifts/end", json={"end_km": sk + 10, "fuel_euros": 0, "highway": False}, headers=driver[0])
        assert r.status_code == 200 and r.json()["fuel_euros"] == 0

    def test_shifts_list_returns_euros(self, driver, admin):
        from datetime import date
        month = date.today().strftime("%Y-%m")
        j = requests.get(f"{API}/shifts", params={"month": month}, headers=driver[0]).json()
        vals = [s.get("fuel_euros") for s in j["shifts"] if s.get("fuel_euros") is not None]
        assert 85.37 in vals and 0 in vals
        allr = requests.get(f"{API}/shifts/all", params={"month": month}, headers=admin[0])
        assert allr.status_code == 200
        mine = [x for x in allr.json() if x["user"]["username"] == "alejandro"][0] if "username" in allr.json()[0]["user"] else None
        if mine:
            assert any(s.get("fuel_euros") == 85.37 for s in mine["shifts"])

    def test_year_summary_fuel_euros(self, driver, admin):
        from datetime import date
        y = date.today().year
        r = requests.get(f"{API}/calendar/year-summary", params={"year": y}, headers=driver[0])
        assert r.status_code == 200
        d = r.json()
        assert "fuel_euros" in d and "fuel_liters" not in d
        uid = driver[1]["id"]
        shifts = list(db.shifts.find({"user_id": uid, "date": {"$gte": f"{y}-01-01", "$lte": f"{y}-12-31"}}))
        assert d["fuel_euros"] == round(sum(s.get("fuel_euros") or 0 for s in shifts), 2)
        assert d["fuel_euros"] >= 85.37
        ra = requests.get(f"{API}/calendar/year-summary", params={"year": y, "user_id": uid}, headers=admin[0])
        assert ra.status_code == 200 and ra.json()["fuel_euros"] == d["fuel_euros"]


# --- File uploads (incident attachments + truck docs) ---
PNG = bytes.fromhex("89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000D49444154789C63F8FFFF3F0005FE02FEA7D605A40000000049454E44AE426082")


class TestUploads:
    def test_incident_file_upload(self, driver):
        r = requests.post(f"{API}/files", files={"file": ("TEST_foto.png", io.BytesIO(PNG), "image/png")}, data={"scope": "incident"}, headers=driver[0])
        if r.status_code == 503:
            pytest.skip("Drive not configured")
        assert r.status_code == 200, r.text
        j = r.json()
        assert j["scope"] == "incident" and j["mime"] == "image/png" and "_id" not in j
        g = requests.get(f"{API}/files/{j['id']}", headers=driver[0])
        assert g.status_code == 200 and g.content[:4] == PNG[:4]
        # incident with photo
        inc = requests.post(f"{API}/incidents", json={"truck_id": truck()["id"], "description": "TEST_incidencia foto", "date": "2026-01-10", "photo_ids": [j["id"]]}, headers=driver[0])
        assert inc.status_code == 200, inc.text
        db.incidents.delete_one({"id": inc.json()["id"]})

    def test_truck_doc_upload_admin(self, admin, driver):
        tid = truck()["id"]
        r = requests.post(f"{API}/trucks/{tid}/documents", files={"file": ("TEST_doc.pdf", io.BytesIO(b"%PDF-1.4 test"), "application/pdf")}, data={"kind": "itv"}, headers=admin[0])
        if r.status_code == 503:
            pytest.skip("Drive not configured")
        assert r.status_code == 200, r.text
        assert r.json()["scope"] == "truck" and r.json()["kind"] == "itv"
        rd = requests.post(f"{API}/trucks/{tid}/documents", files={"file": ("TEST_doc.pdf", io.BytesIO(b"%PDF"), "application/pdf")}, headers=driver[0])
        assert rd.status_code == 403


# --- Regression: request types ---
class TestRequestTypes:
    @pytest.mark.parametrize("t,ok", [("vacaciones", True), ("vacaciones_ant", True), ("asuntos_propios", True), ("baja", False), ("dia_libre", False), ("baja_medica", False)])
    def test_employee_request_types(self, driver, t, ok):
        r = requests.post(f"{API}/requests", json={"type": t, "start_date": "2026-11-02", "end_date": "2026-11-03", "reason": "TEST_"}, headers=driver[0])
        assert (r.status_code == 200) == ok, f"{t}: {r.status_code} {r.text}"

    def test_admin_baja_medica_day(self, admin, driver):
        uid = driver[1]["id"]
        r = requests.put(f"{API}/calendar", json={"user_id": uid, "date": "2026-11-20", "type": "baja_medica", "reason": "TEST_"}, headers=admin[0])
        assert r.status_code == 200, r.text
        cal = requests.get(f"{API}/calendar", params={"month": "2026-11", "user_id": uid}, headers=admin[0]).json()
        assert any(e["date"] == "2026-11-20" and e["type"] == "baja_medica" for e in cal["entries"])
        requests.delete(f"{API}/calendar", params={"user_id": uid, "date": "2026-11-20"}, headers=admin[0])
