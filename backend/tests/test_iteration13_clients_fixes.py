# Iteration 13: retest of /api/clients validation fixes + shift start/end regression with a company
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


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="module")
def admin_h():
    return login("grupoponus", "0000")


@pytest.fixture(scope="module")
def driver_h():
    return login("alejandro", "1234")


@pytest.fixture(scope="module")
def created(admin_h):
    ids = []
    yield ids
    # Soft-delete every company created through the API
    for cid in ids:
        requests.delete(f"{API}/clients/{cid}", headers=admin_h)


@pytest.fixture(scope="module")
def truck():
    t = db.trucks.find_one({"plate": TRUCK_PLATE, "active": True}, {"_id": 0})
    assert t
    yield t
    db.trucks.update_one({"id": t["id"]}, {"$set": {"km_current": t["km_current"]}})


# --- Name validation ---
class TestClientNameValidation:
    @pytest.mark.parametrize("name", ["   ", "\t  "])
    def test_post_whitespace_name_400(self, admin_h, name):
        r = requests.post(f"{API}/clients", json={"name": name}, headers=admin_h)
        assert r.status_code == 400, r.text
        assert "nombre" in r.json()["detail"].lower()

    def test_post_empty_name_rejected(self, admin_h):
        r = requests.post(f"{API}/clients", json={"name": ""}, headers=admin_h)
        assert r.status_code in (400, 422), r.text

    def test_put_whitespace_name_400_and_unchanged(self, admin_h, created):
        r = requests.post(f"{API}/clients", json={"name": "TEST_IT13 Put"}, headers=admin_h)
        assert r.status_code == 200
        cid = r.json()["id"]
        created.append(cid)
        r = requests.put(f"{API}/clients/{cid}", json={"name": "   "}, headers=admin_h)
        assert r.status_code == 400, r.text
        doc = db.clients.find_one({"id": cid})
        assert doc["name"] == "TEST_IT13 Put"

    def test_put_unknown_404(self, admin_h):
        r = requests.put(f"{API}/clients/nonexistent-xyz", json={"name": "X"}, headers=admin_h)
        assert r.status_code == 404


# --- DELETE 404 ---
class TestClientDelete:
    def test_delete_unknown_404(self, admin_h):
        r = requests.delete(f"{API}/clients/nonexistent-xyz", headers=admin_h)
        assert r.status_code == 404, r.text

    def test_delete_twice_404(self, admin_h):
        r = requests.post(f"{API}/clients", json={"name": "TEST_IT13 Del"}, headers=admin_h)
        cid = r.json()["id"]
        r1 = requests.delete(f"{API}/clients/{cid}", headers=admin_h)
        assert r1.status_code == 200 and r1.json() == {"ok": True}
        r2 = requests.delete(f"{API}/clients/{cid}", headers=admin_h)
        assert r2.status_code == 404, r2.text
        lst = requests.get(f"{API}/clients", headers=admin_h).json()
        assert cid not in [c["id"] for c in lst]

    def test_driver_cannot_delete_403(self, driver_h):
        r = requests.delete(f"{API}/clients/nonexistent-xyz", headers=driver_h)
        assert r.status_code == 403


# --- CIF normalisation ---
class TestCif:
    def test_post_cif_trim_upper(self, admin_h, created):
        r = requests.post(f"{API}/clients", json={"name": "  TEST_IT13 Cif  ", "cif": "  b1234567x "}, headers=admin_h)
        assert r.status_code == 200
        d = r.json()
        created.append(d["id"])
        assert d["name"] == "TEST_IT13 Cif"
        assert d["cif"] == "B1234567X"
        lst = requests.get(f"{API}/clients", headers=admin_h).json()
        g = [c for c in lst if c["id"] == d["id"]][0]
        assert g["cif"] == "B1234567X" and g["name"] == "TEST_IT13 Cif"
        assert "_id" not in g

    def test_put_cif_trim_upper(self, admin_h, created):
        cid = created[-1]
        r = requests.put(f"{API}/clients/{cid}", json={"name": "TEST_IT13 Cif2 ", "cif": " a7654321 "}, headers=admin_h)
        assert r.status_code == 200
        assert r.json()["cif"] == "A7654321"
        assert r.json()["name"] == "TEST_IT13 Cif2"
        assert db.clients.find_one({"id": cid})["cif"] == "A7654321"


# --- Regression: start shift with a company, then end ---
class TestShiftRegression:
    def test_start_and_end_with_client(self, admin_h, driver_h, created, truck):
        assert requests.get(f"{API}/shifts/current", headers=driver_h).json() is None
        r = requests.post(f"{API}/clients", json={"name": "TEST_IT13 Shift"}, headers=admin_h)
        cid = r.json()["id"]
        created.append(cid)
        sid = None
        try:
            r = requests.post(f"{API}/shifts/start", json={"truck_id": truck["id"], "start_km": truck["km_current"]}, headers=driver_h)
            assert r.status_code == 400
            r = requests.post(f"{API}/shifts/start", json={"truck_id": truck["id"], "start_km": truck["km_current"], "client_id": cid}, headers=driver_h)
            assert r.status_code == 200, r.text
            sid = r.json()["id"]
            assert r.json()["client_id"] == cid and r.json()["client_name"] == "TEST_IT13 Shift"
            cur = requests.get(f"{API}/shifts/current", headers=driver_h).json()
            assert cur["id"] == sid and cur["client_name"] == "TEST_IT13 Shift"
            r = requests.post(f"{API}/shifts/end", json={"end_km": truck["km_current"] + 50, "fuel_euros": 0, "highway": False}, headers=driver_h)
            assert r.status_code == 200, r.text
            assert r.json()["status"] == "closed" and r.json()["end_km"] - r.json()["start_km"] == 50
            assert db.shifts.find_one({"id": sid})["client_name"] == "TEST_IT13 Shift"
        finally:
            if sid:
                db.shifts.delete_one({"id": sid})
