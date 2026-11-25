# Iteration 12: client companies CRUD (/api/clients) + client required on /api/shifts/start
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
def truck():
    t = db.trucks.find_one({"plate": TRUCK_PLATE, "active": True}, {"_id": 0})
    assert t
    yield t
    db.trucks.update_one({"id": t["id"]}, {"$set": {"km_current": t["km_current"]}})


@pytest.fixture(scope="module")
def created():
    ids = {"clients": [], "shifts": []}
    yield ids
    for cid in ids["clients"]:
        db.clients.delete_one({"id": cid})
    for sid in ids["shifts"]:
        db.shifts.delete_one({"id": sid})


def _start(h, truck, client_id=None, created=None):
    body = {"truck_id": truck["id"], "start_km": truck["km_current"]}
    if client_id is not None:
        body["client_id"] = client_id
    r = requests.post(f"{API}/shifts/start", json=body, headers=h)
    if r.status_code == 200 and created is not None:
        created["shifts"].append(r.json()["id"])
    return r


def _end(h, truck):
    return requests.post(f"{API}/shifts/end", json={"end_km": truck["km_current"]}, headers=h)


# --- Shift start without any active clients ---
def test_start_without_clients_ok(driver_h, truck, created):
    assert requests.get(f"{API}/clients", headers=driver_h).json() == [], "precondition: client list empty"
    r = _start(driver_h, truck, created=created)
    assert r.status_code == 200, r.text
    assert r.json()["client_id"] is None and r.json()["client_name"] == ""
    assert _end(driver_h, truck).status_code == 200


# --- Clients CRUD ---
class TestClientsCRUD:
    def test_requires_auth(self):
        assert requests.get(f"{API}/clients").status_code in (401, 403)

    def test_driver_forbidden(self, driver_h):
        assert requests.post(f"{API}/clients", json={"name": "TEST_X"}, headers=driver_h).status_code == 403
        assert requests.put(f"{API}/clients/abc", json={"name": "TEST_X"}, headers=driver_h).status_code == 403
        assert requests.delete(f"{API}/clients/abc", headers=driver_h).status_code == 403

    def test_name_required(self, admin_h):
        assert requests.post(f"{API}/clients", json={"cif": "B1"}, headers=admin_h).status_code == 422
        assert requests.post(f"{API}/clients", json={"name": ""}, headers=admin_h).status_code == 422

    def test_whitespace_name_rejected(self, admin_h, created):
        r = requests.post(f"{API}/clients", json={"name": "   "}, headers=admin_h)
        if r.status_code == 200:
            created["clients"].append(r.json()["id"])
            requests.delete(f"{API}/clients/{r.json()['id']}", headers=admin_h)
        assert r.status_code in (400, 422), f"whitespace-only name accepted: {r.text}"

    def test_create_get_update_delete(self, admin_h, driver_h, created):
        r = requests.post(f"{API}/clients", json={"name": "  TEST_Transportes Pérez  ", "cif": "B123"}, headers=admin_h)
        assert r.status_code == 200, r.text
        c = r.json()
        created["clients"].append(c["id"])
        assert c["name"] == "TEST_Transportes Pérez" and c["cif"] == "B123" and c["active"] is True and "_id" not in c
        lst = requests.get(f"{API}/clients", headers=driver_h).json()
        assert any(x["id"] == c["id"] for x in lst)
        r = requests.put(f"{API}/clients/{c['id']}", json={"name": "TEST_Pérez Edit", "cif": "B999"}, headers=admin_h)
        assert r.status_code == 200 and r.json()["name"] == "TEST_Pérez Edit" and r.json()["cif"] == "B999"
        assert requests.put(f"{API}/clients/nope", json={"name": "x"}, headers=admin_h).status_code == 404
        assert requests.delete(f"{API}/clients/{c['id']}", headers=admin_h).json() == {"ok": True}
        lst = requests.get(f"{API}/clients", headers=admin_h).json()
        assert not any(x["id"] == c["id"] for x in lst)
        assert db.clients.find_one({"id": c["id"]})["active"] is False


# --- Shift start with active clients ---
class TestShiftWithClient:
    def test_flow(self, admin_h, driver_h, truck, created):
        c = requests.post(f"{API}/clients", json={"name": "TEST_ShiftCo"}, headers=admin_h).json()
        created["clients"].append(c["id"])
        r = _start(driver_h, truck, created=created)
        assert r.status_code == 400 and "Selecciona la empresa" in r.json()["detail"]
        r = _start(driver_h, truck, client_id="invalid-id", created=created)
        assert r.status_code == 404
        r = _start(driver_h, truck, client_id=c["id"], created=created)
        assert r.status_code == 200, r.text
        assert r.json()["client_id"] == c["id"] and r.json()["client_name"] == "TEST_ShiftCo"
        cur = requests.get(f"{API}/shifts/current", headers=driver_h).json()
        assert cur["client_name"] == "TEST_ShiftCo"
        assert _end(driver_h, truck).status_code == 200
        month = cur["date"][:7]
        sh = requests.get(f"{API}/shifts", params={"month": month}, headers=driver_h).json()["shifts"]
        assert any(s["id"] == cur["id"] and s["client_name"] == "TEST_ShiftCo" for s in sh)
        allr = requests.get(f"{API}/shifts/all", params={"month": month}, headers=admin_h).json()
        assert any(s.get("client_name") == "TEST_ShiftCo" for u in allr for s in u["shifts"])
        # deleted client cannot be used
        requests.delete(f"{API}/clients/{c['id']}", headers=admin_h)
        r = _start(driver_h, truck, client_id=c["id"], created=created)
        assert r.status_code == 404
