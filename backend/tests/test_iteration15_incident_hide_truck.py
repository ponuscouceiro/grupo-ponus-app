# Iteration 15: admin hides resolved incidents from the truck list (hide-truck), year-summary year bounds
import os
import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('/app/frontend/.env')
load_dotenv('/app/backend/.env')
BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
INC_DATE = "2026-01-10"


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="module")
def admin():
    return login("grupoponus", "0000")


@pytest.fixture(scope="module")
def driver():
    return login("alejandro", "1234")


@pytest.fixture(scope="module")
def truck(admin):
    r = requests.get(f"{API}/trucks", headers=admin)
    assert r.status_code == 200
    return r.json()[0]["id"]


@pytest.fixture(scope="module")
def incidents(driver, admin, truck):
    """Creates one resolved + one pending TEST_ incident; deleted on teardown."""
    before = {n["id"] for n in db.notifications.find({}, {"id": 1})}
    ids = []
    for desc in ["TEST_resolved incident", "TEST_pending incident"]:
        r = requests.post(f"{API}/incidents", headers=driver, json={"truck_id": truck, "description": desc, "date": INC_DATE})
        assert r.status_code == 200, r.text
        ids.append(r.json()["id"])
    r = requests.put(f"{API}/incidents/{ids[0]}", headers=admin, json={"status": "resolved", "responsibility": "", "admin_notes": "TEST"})
    assert r.status_code == 200 and r.json()["status"] == "resolved"
    yield {"resolved": ids[0], "pending": ids[1]}
    db.incidents.delete_many({"id": {"$in": ids}})
    db.notifications.delete_many({"id": {"$nin": list(before)}, "ref": {"$in": ids}})


class TestHideTruck:
    def test_unknown_404(self, admin):
        r = requests.post(f"{API}/incidents/nope-xyz/hide-truck", headers=admin)
        assert r.status_code == 404

    def test_pending_400(self, admin, incidents):
        r = requests.post(f"{API}/incidents/{incidents['pending']}/hide-truck", headers=admin)
        assert r.status_code == 400

    def test_driver_403(self, driver, incidents):
        r = requests.post(f"{API}/incidents/{incidents['resolved']}/hide-truck", headers=driver)
        assert r.status_code == 403

    def test_visible_before_hide(self, admin, truck, incidents):
        r = requests.get(f"{API}/incidents", headers=admin, params={"truck_id": truck, "truck_list": "true"})
        assert incidents["resolved"] in [i["id"] for i in r.json()]

    def test_resolved_200_and_filters(self, admin, truck, incidents):
        iid = incidents["resolved"]
        r = requests.post(f"{API}/incidents/{iid}/hide-truck", headers=admin)
        assert r.status_code == 200 and r.json() == {"ok": True}
        lst = requests.get(f"{API}/incidents", headers=admin, params={"truck_id": truck, "truck_list": "true"}).json()
        assert iid not in [i["id"] for i in lst]
        assert incidents["pending"] in [i["id"] for i in lst]
        yr = requests.get(f"{API}/incidents", headers=admin, params={"truck_id": truck, "year": 2026}).json()
        assert iid in [i["id"] for i in yr]
        mo = requests.get(f"{API}/incidents", headers=admin, params={"month": "2026-01"}).json()
        assert iid in [i["id"] for i in mo]
        inbox = requests.get(f"{API}/incidents", headers=admin, params={"inbox": "true"}).json()
        assert iid not in [i["id"] for i in inbox]
        assert incidents["pending"] in [i["id"] for i in inbox]


class TestYearSummaryBounds:
    @pytest.mark.parametrize("year,code", [(0, 422), (1999, 422), (2101, 422), (2026, 200)])
    def test_bounds(self, driver, year, code):
        r = requests.get(f"{API}/calendar/year-summary", headers=driver, params={"year": year})
        assert r.status_code == code
