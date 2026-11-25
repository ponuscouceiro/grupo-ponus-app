# Iteration 22: Emergent Object Storage replaces Google Drive (files, truck docs, refuel tickets, incidents, requests, no /drive endpoints)
import base64
import io
import os
import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('/app/backend/.env')
load_dotenv('/app/frontend/.env')
API = os.environ['EXPO_PUBLIC_BACKEND_URL'].rstrip('/') + "/api"
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
COLS = ["shifts", "day_entries", "files", "notifications", "incidents", "requests"]

PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==")
PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p}, timeout=30)
    assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + r.json()["token"]}, r.json()["token"]


@pytest.fixture(scope="module", autouse=True)
def snapshot():
    snap = {c: [d["id"] for d in db[c].find({}, {"id": 1})] for c in COLS}
    trucks = {t["id"]: t.get("km_current") for t in db.trucks.find({}, {"id": 1, "km_current": 1})}
    yield
    for c in COLS:
        db[c].delete_many({"id": {"$nin": snap[c]}})
    for tid, km in trucks.items():
        db.trucks.update_one({"id": tid}, {"$set": {"km_current": km}})


@pytest.fixture(scope="module")
def admin():
    return login("grupoponus", "0000")


@pytest.fixture(scope="module")
def driver():
    return login("alejandro", "1234")


@pytest.fixture(scope="module")
def other_driver(admin):
    # temporary second driver (cristian PIN unknown) -> create TEST_ user, deactivate after
    h, _ = admin
    import uuid
    uname = f"test_{uuid.uuid4().hex[:6]}"
    r = requests.post(f"{API}/users", json={"username": uname, "name": "TEST_other", "pin": "4321"}, headers=h, timeout=30)
    assert r.status_code == 200, r.text
    uid = r.json()["id"]
    yield login(uname, "4321")
    db.users.delete_one({"id": uid})


def upload(h, name="TEST_photo.png", mime="image/png", data=PNG, scope="private"):
    return requests.post(f"{API}/files", files={"file": (name, io.BytesIO(data), mime)}, data={"scope": scope}, headers=h, timeout=120)


@pytest.fixture(scope="module")
def driver_img(driver):
    r = upload(driver[0])
    assert r.status_code == 200, r.text
    return r.json()


class TestFiles:
    def test_upload_returns_storage_path(self, driver_img):
        assert driver_img["storage_path"].startswith("grupo-ponus/uploads/")
        assert driver_img["mime"] == "image/png" and driver_img["size"] == len(PNG)
        assert "drive_id" not in driver_img and "_id" not in driver_img
        assert db.files.find_one({"id": driver_img["id"]})["storage_path"] == driver_img["storage_path"]

    def test_get_file_bytes_header_auth(self, driver, driver_img):
        r = requests.get(f"{API}/files/{driver_img['id']}", headers=driver[0], timeout=60)
        assert r.status_code == 200 and r.content == PNG
        assert r.headers["content-type"].startswith("image/png")

    def test_get_file_query_token(self, driver, driver_img):
        r = requests.get(f"{API}/files/{driver_img['id']}?token={driver[1]}", timeout=60)
        assert r.status_code == 200 and r.content == PNG

    def test_get_file_data_uri(self, admin, driver_img):
        r = requests.get(f"{API}/files/{driver_img['id']}/data", headers=admin[0], timeout=60)
        assert r.status_code == 200
        uri = r.json()["data_uri"]
        assert uri.startswith("data:image/png;base64,") and base64.b64decode(uri.split(",", 1)[1]) == PNG

    def test_pdf_upload_and_data_null(self, driver):
        r = upload(driver[0], "TEST_doc.pdf", "application/pdf", PDF, scope="incident")
        assert r.status_code == 200 and r.json()["scope"] == "incident"
        fid = r.json()["id"]
        g = requests.get(f"{API}/files/{fid}", headers=driver[0], timeout=60)
        assert g.status_code == 200 and g.content == PDF and g.headers["content-type"].startswith("application/pdf")
        d = requests.get(f"{API}/files/{fid}/data", headers=driver[0], timeout=60)
        assert d.status_code == 200 and d.json()["data_uri"] is None

    def test_other_driver_forbidden(self, other_driver, driver_img):
        assert requests.get(f"{API}/files/{driver_img['id']}", headers=other_driver[0], timeout=30).status_code == 403
        assert requests.get(f"{API}/files/{driver_img['id']}/data", headers=other_driver[0], timeout=30).status_code == 403

    def test_no_auth_401_and_missing_404(self, driver, driver_img):
        assert requests.get(f"{API}/files/{driver_img['id']}", timeout=30).status_code == 401
        assert requests.get(f"{API}/files/nonexistent-id", headers=driver[0], timeout=30).status_code == 404

    def test_reject_bad_mime(self, driver):
        r = upload(driver[0], "TEST_x.txt", "text/plain", b"hello")
        assert r.status_code == 415

    def test_soft_delete_then_404(self, admin, driver):
        fid = upload(driver[0]).json()["id"]
        assert requests.delete(f"{API}/files/{fid}", headers=driver[0], timeout=30).status_code == 403
        assert requests.delete(f"{API}/files/{fid}", headers=admin[0], timeout=30).status_code == 200
        assert requests.get(f"{API}/files/{fid}", headers=admin[0], timeout=30).status_code == 404


class TestTruckDocs:
    def test_admin_upload_truck_doc_and_driver_view(self, admin, driver):
        t = db.trucks.find_one({"active": True}, sort=[("plate", 1)])
        r = requests.post(f"{API}/trucks/{t['id']}/documents", files={"file": ("TEST_itv.pdf", io.BytesIO(PDF), "application/pdf")},
                          data={"kind": "itv"}, headers=admin[0], timeout=120)
        assert r.status_code == 200, r.text
        doc = r.json()
        assert doc["scope"] == "truck" and doc["kind"] == "itv" and doc["truck_id"] == t["id"] and doc["storage_path"]
        g = requests.get(f"{API}/trucks/{t['id']}", headers=admin[0], timeout=30).json()
        assert any(d["id"] == doc["id"] for d in g["documents"])
        # truck docs are visible to any driver
        v = requests.get(f"{API}/files/{doc['id']}", headers=driver[0], timeout=60)
        assert v.status_code == 200 and v.content == PDF
        requests.delete(f"{API}/files/{doc['id']}", headers=admin[0], timeout=30)

    def test_driver_cannot_upload_truck_doc(self, driver):
        t = db.trucks.find_one({"active": True})
        r = requests.post(f"{API}/trucks/{t['id']}/documents", files={"file": ("TEST.pdf", io.BytesIO(PDF), "application/pdf")},
                          data={"kind": "itv"}, headers=driver[0], timeout=30)
        assert r.status_code == 403

    def test_truck_doc_unknown_truck_404(self, admin):
        r = requests.post(f"{API}/trucks/nope/documents", files={"file": ("TEST.pdf", io.BytesIO(PDF), "application/pdf")},
                          data={"kind": "itv"}, headers=admin[0], timeout=30)
        assert r.status_code == 404


class TestFlows:
    def test_refuel_incident_request_with_files(self, driver, admin, driver_img):
        h = driver[0]
        if requests.get(f"{API}/shifts/current", headers=h, timeout=30).json():
            pytest.skip("driver already has open shift")
        t = db.trucks.find_one({"active": True}, sort=[("plate", 1)])
        c = db.clients.find_one({"active": True})
        s = requests.post(f"{API}/shifts/start", json={"truck_id": t["id"], "start_km": t["km_current"], "client_id": c["id"] if c else None}, headers=h, timeout=30)
        assert s.status_code == 200, s.text
        f = requests.post(f"{API}/shifts/fuel", json={"euros": 33.5, "photo_ids": [driver_img["id"]]}, headers=h, timeout=30)
        assert f.status_code == 200 and f.json()["fuel_euros"] == 33.5 and f.json()["refuels"][-1]["photo_ids"] == [driver_img["id"]]
        # foreign photo id rejected
        bad = requests.post(f"{API}/shifts/fuel", json={"euros": 1, "photo_ids": ["fake"]}, headers=h, timeout=30)
        assert bad.status_code == 400
        inc_photo = upload(h, scope="incident").json()["id"]
        i = requests.post(f"{API}/incidents", json={"truck_id": t["id"], "description": "TEST_ rayón puerta", "photo_ids": [inc_photo]}, headers=h, timeout=30)
        assert i.status_code == 200 and i.json()["photo_ids"] == [inc_photo]
        assert requests.get(f"{API}/files/{inc_photo}", headers=admin[0], timeout=60).status_code == 200
        e = requests.post(f"{API}/shifts/end", json={"end_km": t["km_current"] + 10, "highway": False}, headers=h, timeout=30)
        assert e.status_code == 200
        att = upload(h, "TEST_just.pdf", "application/pdf", PDF).json()["id"]
        rq = requests.post(f"{API}/requests", json={"type": "vacaciones", "start_date": "2026-12-01", "end_date": "2026-12-02",
                                                    "reason": "TEST_", "attachment_ids": [att]}, headers=h, timeout=30)
        assert rq.status_code == 200 and rq.json()["attachment_ids"] == [att]
        assert requests.get(f"{API}/files/{att}", headers=admin[0], timeout=60).content == PDF


class TestNoDrive:
    @pytest.mark.parametrize("path", ["/drive/status", "/drive/connect", "/drive/callback", "/drive/disconnect"])
    def test_drive_endpoints_gone(self, admin, path):
        assert requests.get(f"{API}{path}", headers=admin[0], timeout=30).status_code == 404
        assert requests.post(f"{API}{path}", headers=admin[0], timeout=30).status_code == 404

    def test_legacy_files_migrated(self, admin):
        for f in db.files.find({"deleted": False}, {"_id": 0}).limit(5):
            assert f.get("storage_path"), f
        f = db.files.find_one({"deleted": False, "drive_id": {"$exists": True}}, {"_id": 0})
        if f:
            r = requests.get(f"{API}/files/{f['id']}", headers=admin[0], timeout=60)
            assert r.status_code == 200 and len(r.content) > 0
