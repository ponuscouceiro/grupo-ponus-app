# Iteration 17: calendar day range edit (PUT /calendar end_date, DELETE /calendar end=)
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
YEAR = 2032  # isolated year with no real data


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}, r.json()["user"]


@pytest.fixture(scope="module")
def admin():
    return login("grupoponus", "0000")[0]


@pytest.fixture(scope="module")
def drv():
    return login("alejandro", "1234")


@pytest.fixture(scope="module", autouse=True)
def cleanup(drv):
    q = {"user_id": drv[1]["id"], "date": {"$regex": f"^{YEAR}"}}
    assert db.day_entries.count_documents(q) == 0
    yield
    db.day_entries.delete_many(q)


def month_entries(admin, uid, month):
    r = requests.get(f"{API}/calendar", params={"month": month, "user_id": uid}, headers=admin)
    assert r.status_code == 200
    return {e["date"]: e for e in r.json()["entries"]}


# PUT range
class TestPutRange:
    def test_range_creates_all_days(self, admin, drv):
        uid = drv[1]["id"]
        r = requests.put(f"{API}/calendar", headers=admin, json={"user_id": uid, "date": f"{YEAR}-03-10", "end_date": f"{YEAR}-03-13",
                                                                  "type": "baja", "reason": "TEST_range"})
        assert r.status_code == 200, r.text
        assert r.json() == {"ok": True, "days": 4}
        ents = month_entries(admin, uid, f"{YEAR}-03")
        for d in range(10, 14):
            e = ents[f"{YEAR}-03-{d}"]
            assert e["type"] == "baja" and e["reason"] == "TEST_range"
        assert f"{YEAR}-03-09" not in ents and f"{YEAR}-03-14" not in ents

    def test_range_updates_existing_no_duplicates(self, admin, drv):
        uid = drv[1]["id"]
        r = requests.put(f"{API}/calendar", headers=admin, json={"user_id": uid, "date": f"{YEAR}-03-12", "end_date": f"{YEAR}-03-15",
                                                                  "type": "vacaciones", "reason": "TEST_upd"})
        assert r.status_code == 200 and r.json()["days"] == 4
        ents = month_entries(admin, uid, f"{YEAR}-03")
        assert ents[f"{YEAR}-03-11"]["type"] == "baja"
        for d in range(12, 16):
            assert ents[f"{YEAR}-03-{d}"]["type"] == "vacaciones"
        assert db.day_entries.count_documents({"user_id": uid, "date": f"{YEAR}-03-12"}) == 1

    def test_single_day_without_end(self, admin, drv):
        uid = drv[1]["id"]
        r = requests.put(f"{API}/calendar", headers=admin, json={"user_id": uid, "date": f"{YEAR}-03-20", "type": "otros", "reason": "TEST_one"})
        assert r.status_code == 200 and r.json() == {"ok": True, "days": 1}
        ents = month_entries(admin, uid, f"{YEAR}-03")
        assert ents[f"{YEAR}-03-20"]["type"] == "otros"
        assert f"{YEAR}-03-21" not in ents

    def test_end_null_and_same_day(self, admin, drv):
        uid = drv[1]["id"]
        r = requests.put(f"{API}/calendar", headers=admin, json={"user_id": uid, "date": f"{YEAR}-03-22", "end_date": None, "type": "otros"})
        assert r.status_code == 200 and r.json()["days"] == 1
        r = requests.put(f"{API}/calendar", headers=admin, json={"user_id": uid, "date": f"{YEAR}-03-23", "end_date": f"{YEAR}-03-23", "type": "otros"})
        assert r.status_code == 200 and r.json()["days"] == 1

    def test_cross_month_range(self, admin, drv):
        uid = drv[1]["id"]
        r = requests.put(f"{API}/calendar", headers=admin, json={"user_id": uid, "date": f"{YEAR}-04-29", "end_date": f"{YEAR}-05-02", "type": "baja"})
        assert r.status_code == 200 and r.json()["days"] == 4
        assert f"{YEAR}-05-02" in month_entries(admin, uid, f"{YEAR}-05")

    def test_end_before_start_400(self, admin, drv):
        r = requests.put(f"{API}/calendar", headers=admin, json={"user_id": drv[1]["id"], "date": f"{YEAR}-03-10", "end_date": f"{YEAR}-03-05", "type": "baja"})
        assert r.status_code == 400 and "anterior" in r.json()["detail"]

    def test_more_than_366_400(self, admin, drv):
        r = requests.put(f"{API}/calendar", headers=admin, json={"user_id": drv[1]["id"], "date": f"{YEAR}-01-01", "end_date": f"{YEAR+1}-01-03", "type": "baja"})
        assert r.status_code == 400
        assert db.day_entries.count_documents({"user_id": drv[1]["id"], "date": f"{YEAR}-01-01"}) == 0

    def test_exactly_367_days_boundary(self, admin, drv):
        # 366 day diff (367 days inclusive) is allowed by backend; 367 diff rejected
        r = requests.put(f"{API}/calendar", headers=admin, json={"user_id": drv[1]["id"], "date": f"{YEAR}-01-01", "end_date": f"{YEAR+1}-01-02", "type": "baja"})
        assert r.status_code == 400

    @pytest.mark.parametrize("d,e", [("2032-13-01", None), ("bad", None), (f"{YEAR}-03-01", "2032-02-30"), (f"{YEAR}-03-01", "xx")])
    def test_invalid_date_400(self, admin, drv, d, e):
        r = requests.put(f"{API}/calendar", headers=admin, json={"user_id": drv[1]["id"], "date": d, "end_date": e, "type": "baja"})
        assert r.status_code == 400

    def test_invalid_type_400(self, admin, drv):
        r = requests.put(f"{API}/calendar", headers=admin, json={"user_id": drv[1]["id"], "date": f"{YEAR}-03-01", "type": "nope"})
        assert r.status_code == 400

    def test_driver_forbidden(self, drv):
        h, u = drv
        r = requests.put(f"{API}/calendar", headers=h, json={"user_id": u["id"], "date": f"{YEAR}-03-01", "end_date": f"{YEAR}-03-03", "type": "baja"})
        assert r.status_code == 403
        r = requests.delete(f"{API}/calendar", headers=h, params={"user_id": u["id"], "date": f"{YEAR}-03-10", "end": f"{YEAR}-03-13"})
        assert r.status_code == 403


# DELETE range
class TestDeleteRange:
    def test_delete_range(self, admin, drv):
        uid = drv[1]["id"]
        r = requests.delete(f"{API}/calendar", headers=admin, params={"user_id": uid, "date": f"{YEAR}-03-10", "end": f"{YEAR}-03-13"})
        assert r.status_code == 200 and r.json() == {"ok": True, "deleted": 4}
        ents = month_entries(admin, uid, f"{YEAR}-03")
        assert not any(f"{YEAR}-03-{d}" in ents for d in range(10, 14))
        assert f"{YEAR}-03-14" in ents

    def test_delete_single(self, admin, drv):
        uid = drv[1]["id"]
        r = requests.delete(f"{API}/calendar", headers=admin, params={"user_id": uid, "date": f"{YEAR}-03-20"})
        assert r.status_code == 200 and r.json()["deleted"] == 1
        assert f"{YEAR}-03-20" not in month_entries(admin, uid, f"{YEAR}-03")

    def test_delete_invalid(self, admin, drv):
        uid = drv[1]["id"]
        assert requests.delete(f"{API}/calendar", headers=admin, params={"user_id": uid, "date": f"{YEAR}-03-10", "end": f"{YEAR}-03-01"}).status_code == 400
        assert requests.delete(f"{API}/calendar", headers=admin, params={"user_id": uid, "date": "bad"}).status_code == 400

    def test_year_summary_reflects(self, admin, drv):
        uid = drv[1]["id"]
        r = requests.get(f"{API}/calendar/year-summary", headers=admin, params={"year": YEAR, "user_id": uid})
        assert r.status_code == 200
        c = r.json()["counts"]
        # remaining: 14,15 vacaciones; 22,23 otros; 04-29..05-02 baja
        assert c["vacaciones"] == 2 and c["otros"] == 2 and c["baja"] == 4
