# Iteration 16: new day/request types (asuntos_propios, permisos) + POST /incidents/{id}/solve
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
YEAR = 2031  # isolated year with no real data
INC_DATE = "2026-01-12"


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
    before_notifs = {n["id"] for n in db.notifications.find({}, {"id": 1})}
    before_reqs = {r["id"] for r in db.requests.find({}, {"id": 1})}
    before_incs = {i["id"] for i in db.incidents.find({}, {"id": 1})}
    assert db.day_entries.count_documents({"user_id": drv[1]["id"], "date": {"$regex": f"^{YEAR}"}}) == 0
    yield
    db.day_entries.delete_many({"user_id": drv[1]["id"], "date": {"$regex": f"^{YEAR}"}})
    db.requests.delete_many({"id": {"$nin": list(before_reqs)}})
    db.incidents.delete_many({"id": {"$nin": list(before_incs)}})
    db.notifications.delete_many({"id": {"$nin": list(before_notifs)}})


# Calendar: PUT with new day types + year-summary counts
class TestDayTypes:
    @pytest.mark.parametrize("t,d", [("asuntos_propios", f"{YEAR}-02-03"), ("permisos", f"{YEAR}-02-04"), ("permisos", f"{YEAR}-02-05")])
    def test_put_new_types(self, admin, drv, t, d):
        r = requests.put(f"{API}/calendar", headers=admin, json={"user_id": drv[1]["id"], "date": d, "type": t, "reason": "TEST_"})
        assert r.status_code == 200, r.text
        assert r.json()["type"] == t and "_id" not in r.json()

    def test_invalid_type(self, admin, drv):
        r = requests.put(f"{API}/calendar", headers=admin, json={"user_id": drv[1]["id"], "date": f"{YEAR}-02-06", "type": "xx"})
        assert r.status_code == 400

    def test_month_calendar_and_summary(self, drv):
        r = requests.get(f"{API}/calendar", headers=drv[0], params={"month": f"{YEAR}-02"})
        assert r.status_code == 200
        c = r.json()["summary"]["counts"]
        assert c["asuntos_propios"] == 1 and c["permisos"] == 2

    def test_year_summary_counts(self, drv, admin):
        r = requests.get(f"{API}/calendar/year-summary", headers=drv[0], params={"year": YEAR})
        assert r.status_code == 200
        c = r.json()["counts"]
        assert c["asuntos_propios"] == 1 and c["permisos"] == 2
        assert r.json()["absences"] == 0  # new types don't count as absences
        r2 = requests.get(f"{API}/calendar/year-summary", headers=admin, params={"year": YEAR, "user_id": drv[1]["id"]})
        assert r2.json()["counts"] == c


# Requests with new types; approval creates day entries of the same type
class TestRequests:
    @pytest.mark.parametrize("t,s,e", [("asuntos_propios", f"{YEAR}-03-03", f"{YEAR}-03-03"), ("permisos", f"{YEAR}-03-10", f"{YEAR}-03-11")])
    def test_create_and_approve(self, admin, drv, t, s, e):
        r = requests.post(f"{API}/requests", headers=drv[0], json={"type": t, "start_date": s, "end_date": e, "reason": "TEST_"})
        assert r.status_code == 200, r.text
        rid = r.json()["id"]
        assert r.json()["type"] == t and r.json()["status"] == "pending"
        r = requests.post(f"{API}/requests/{rid}/decide", headers=admin, json={"approve": True})
        assert r.status_code == 200, r.text
        ents = list(db.day_entries.find({"request_id": rid}, {"_id": 0}))
        assert len(ents) == (1 if s == e else 2)
        assert all(x["type"] == t for x in ents)

    def test_year_summary_after_approval(self, drv):
        c = requests.get(f"{API}/calendar/year-summary", headers=drv[0], params={"year": YEAR}).json()["counts"]
        assert c["asuntos_propios"] == 2 and c["permisos"] == 4


# POST /incidents/{id}/solve
class TestSolve:
    @pytest.fixture(scope="class")
    def inc(self, drv, admin):
        truck = requests.get(f"{API}/trucks", headers=admin).json()[0]["id"]
        r = requests.post(f"{API}/incidents", headers=drv[0], json={"truck_id": truck, "description": "TEST_solve incident", "date": INC_DATE})
        assert r.status_code == 200, r.text
        return r.json()["id"], truck

    def test_unknown_404(self, admin):
        assert requests.post(f"{API}/incidents/nope-xyz/solve", headers=admin).status_code == 404

    def test_driver_403(self, drv, inc):
        assert requests.post(f"{API}/incidents/{inc[0]}/solve", headers=drv[0]).status_code == 403

    def test_solve(self, admin, drv, inc):
        r = requests.post(f"{API}/incidents/{inc[0]}/solve", headers=admin)
        assert r.status_code == 200 and r.json()["ok"] is True
        d = db.incidents.find_one({"id": inc[0]})
        assert d["status"] == "resolved" and d["hidden_truck"] is True and d["hidden_admin"] is True
        n = db.notifications.find_one({"ref": inc[0], "target": drv[1]["id"], "title": "Incidencia resuelta"})
        assert n is not None

    def test_lists_after_solve(self, admin, inc):
        ids = lambda p: [i["id"] for i in requests.get(f"{API}/incidents", headers=admin, params=p).json()]
        assert inc[0] not in ids({"truck_id": inc[1], "truck_list": "true"})
        assert inc[0] not in ids({"inbox": "true"})
        assert inc[0] in ids({"year": 2026})
        assert inc[0] in ids({"month": "2026-01"})
