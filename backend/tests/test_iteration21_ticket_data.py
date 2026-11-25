# Iteration 21: GET /api/files/{id}/data (base64 data URI for fuel ticket images embedded in route sheet PDFs)
import os
import base64
import datetime
import jwt
import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv
from drive_cleanup_helper import upload_ticket, purge_files, PNG

load_dotenv('/app/backend/.env')
load_dotenv('/app/frontend/.env')
BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"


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
def img(driver):
    return upload_ticket(API, driver[0], name="TEST_ticket21.png")


@pytest.fixture(scope="module")
def pdf(driver):
    return upload_ticket(API, driver[0], name="TEST_ticket21.pdf", mime="application/pdf", data=PDF)


def other_headers():
    other = db.users.find_one({"role": {"$ne": "admin"}, "username": {"$ne": "alejandro"}, "active": True})
    if not other:
        pytest.skip("no other driver")
    return {"Authorization": f"Bearer {jwt.encode({'sub': other['id']}, os.environ['JWT_SECRET'], algorithm='HS256')}"}


class TestFileData:
    def test_owner_image_data_uri(self, driver, img):
        r = requests.get(f"{API}/files/{img['id']}/data", headers=driver[0], timeout=60)
        assert r.status_code == 200, r.text
        j = r.json()
        assert set(j) == {"id", "mime", "name", "data_uri"}
        assert j["id"] == img["id"] and j["mime"] == "image/png" and j["name"] == "TEST_ticket21.png"
        assert j["data_uri"].startswith("data:image/png;base64,")
        assert base64.b64decode(j["data_uri"].split(",", 1)[1]) == PNG

    def test_admin_image_data_uri(self, admin, img):
        r = requests.get(f"{API}/files/{img['id']}/data", headers=admin[0], timeout=60)
        assert r.status_code == 200 and r.json()["data_uri"].startswith("data:image/png;base64,")

    def test_pdf_returns_null_data_uri(self, driver, admin, pdf):
        for h in (driver[0], admin[0]):
            r = requests.get(f"{API}/files/{pdf['id']}/data", headers=h, timeout=60)
            assert r.status_code == 200, r.text
            assert r.json() == {"id": pdf["id"], "mime": "application/pdf", "name": "TEST_ticket21.pdf", "data_uri": None}

    def test_other_driver_403(self, img, pdf):
        h = other_headers()
        for f in (img, pdf):
            assert requests.get(f"{API}/files/{f['id']}/data", headers=h, timeout=60).status_code == 403

    def test_missing_404(self, driver):
        r = requests.get(f"{API}/files/does-not-exist/data", headers=driver[0])
        assert r.status_code == 404 and r.json()["detail"] == "Archivo no encontrado"

    def test_unauth_401(self, img):
        assert requests.get(f"{API}/files/{img['id']}/data").status_code == 401

    def test_query_token_works(self, admin, img):
        tok = admin[0]["Authorization"][7:]
        assert requests.get(f"{API}/files/{img['id']}/data?token={tok}", timeout=60).status_code == 200

    def test_deleted_file_404(self, driver, admin):
        f = upload_ticket(API, driver[0], name="TEST_del21.png")
        assert requests.delete(f"{API}/files/{f['id']}", headers=admin[0]).status_code == 200
        assert requests.get(f"{API}/files/{f['id']}/data", headers=driver[0]).status_code == 404


class TestRefuelFlowForPdf:
    def test_refuel_with_image_and_pdf_visible_in_shifts(self, driver, admin, img, pdf):
        h, u = driver
        assert not db.shifts.find_one({"user_id": u["id"], "status": "open"}), "driver already has open shift"
        t = db.trucks.find_one({"active": True}, sort=[("plate", 1)])
        c = db.clients.find_one({"active": True})
        r = requests.post(f"{API}/shifts/start", json={"truck_id": t["id"], "start_km": t["km_current"], "client_id": c["id"] if c else None}, headers=h)
        assert r.status_code == 200, r.text
        assert requests.post(f"{API}/shifts/fuel", json={"euros": 40.5, "photo_ids": [img["id"]]}, headers=h).status_code == 200
        assert requests.post(f"{API}/shifts/fuel", json={"euros": 10, "photo_ids": [pdf["id"]]}, headers=h).status_code == 200
        month = datetime.date.today().strftime("%Y-%m")
        mine = requests.get(f"{API}/shifts?month={month}&user_id={u['id']}", headers=h).json()
        sh = next(s for s in mine["shifts"] if s["id"] == r.json()["id"])
        assert [x["photo_ids"] for x in sh["refuels"]] == [[img["id"]], [pdf["id"]]] and sh["fuel_euros"] == 50.5
        allr = requests.get(f"{API}/shifts/all?month={month}", headers=admin[0]).json()
        d = next(x for x in allr if x["user"]["id"] == u["id"])
        assert any(s["id"] == r.json()["id"] and len(s["refuels"]) == 2 for s in d["shifts"])
        assert requests.post(f"{API}/shifts/end", json={"end_km": t["km_current"] + 30, "highway": False}, headers=h).status_code == 200
