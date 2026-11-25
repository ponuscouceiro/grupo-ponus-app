# Iteration 38: editable tyre size (PUT /api/trucks/{id}/tyre-size, admin only) + notification links for tap navigation
import os
import uuid

import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('/app/backend/.env')
load_dotenv('/app/frontend/.env')
BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
SUF = uuid.uuid4().hex[:4]


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p}, timeout=30)
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="module")
def ctx():
    adm = login("grupoponus", "0000")
    u = requests.post(f"{API}/users", headers=adm, json={"username": f"test_it38_{SUF}", "name": "TEST_IT38", "surname": SUF, "pin": "9876",
                                                          "role": "driver", "dni": "00000000T"}, timeout=30).json()
    db.users.update_one({"id": u["id"]}, {"$set": {"discipline_signed_version": "2026"}})
    t = requests.post(f"{API}/trucks", headers=adm, json={"plate": f"8{SUF[:3]}8 TQZ".upper(), "km_current": 1000}, timeout=30).json()
    c = requests.post(f"{API}/clients", headers=adm, json={"name": f"TEST_Cli38 {SUF}"}, timeout=30).json()
    drv = login(u["username"], "9876")
    st = {"adm": adm, "drv": drv, "user": u, "truck": t, "client": c, "incidents": []}
    yield st
    tid, uid = t["id"], u["id"]
    db.notifications.delete_many({"ref": {"$in": st["incidents"] + [tid, uid]}})
    db.incidents.delete_many({"truck_id": tid})
    db.shifts.delete_many({"user_id": uid}); db.day_entries.delete_many({"user_id": uid})
    requests.delete(f"{API}/users/{uid}", headers=adm, timeout=30)
    requests.delete(f"{API}/trucks/{tid}", headers=adm, timeout=30)
    db.users.delete_one({"id": uid}); db.trucks.delete_one({"id": tid}); db.clients.delete_one({"id": c["id"]})


# Tyre size editing
class TestTyreSize:
    def test_admin_update_and_persist(self, ctx):
        tid = ctx["truck"]["id"]
        r = requests.put(f"{API}/trucks/{tid}/tyre-size", headers=ctx["adm"], json={"tyre_size": "  315/70 r22.5 "}, timeout=30)
        assert r.status_code == 200, r.text
        assert r.json() == {"ok": True, "tyre_size": "315/70 R22.5"}
        g = requests.get(f"{API}/trucks/{tid}", headers=ctx["adm"], timeout=30).json()
        assert g["tyre_size"] == "315/70 R22.5"

    def test_admin_clear(self, ctx):
        tid = ctx["truck"]["id"]
        r = requests.put(f"{API}/trucks/{tid}/tyre-size", headers=ctx["adm"], json={"tyre_size": ""}, timeout=30)
        assert r.status_code == 200 and r.json()["tyre_size"] == ""
        assert requests.get(f"{API}/trucks/{tid}", headers=ctx["adm"], timeout=30).json()["tyre_size"] == ""

    def test_driver_forbidden(self, ctx):
        r = requests.put(f"{API}/trucks/{ctx['truck']['id']}/tyre-size", headers=ctx["drv"], json={"tyre_size": "X"}, timeout=30)
        assert r.status_code == 403
        assert db.trucks.find_one({"id": ctx["truck"]["id"]})["tyre_size"] == ""

    def test_no_auth(self, ctx):
        r = requests.put(f"{API}/trucks/{ctx['truck']['id']}/tyre-size", json={"tyre_size": "X"}, timeout=30)
        assert r.status_code in (401, 403)

    def test_unknown_truck_404(self, ctx):
        r = requests.put(f"{API}/trucks/nope-{SUF}/tyre-size", headers=ctx["adm"], json={"tyre_size": "X"}, timeout=30)
        assert r.status_code == 404

    def test_too_long_422(self, ctx):
        r = requests.put(f"{API}/trucks/{ctx['truck']['id']}/tyre-size", headers=ctx["adm"], json={"tyre_size": "A" * 61}, timeout=30)
        assert r.status_code == 422

    def test_trucks_list_has_tyre_size(self, ctx):
        lst = requests.get(f"{API}/trucks", headers=ctx["adm"], timeout=30).json()
        mine = [t for t in lst if t["id"] == ctx["truck"]["id"]]
        assert mine and "tyre_size" in mine[0]


# Notification links (used by tap navigation)
class TestNotifLinks:
    def test_incident_admin_link(self, ctx):
        s = requests.post(f"{API}/shifts/start", headers=ctx["drv"], json={"truck_id": ctx["truck"]["id"], "start_km": 1000, "client_id": ctx["client"]["id"]}, timeout=30)
        assert s.status_code == 200, s.text
        i = requests.post(f"{API}/incidents", headers=ctx["drv"], json={"truck_id": ctx["truck"]["id"], "description": "TEST_ it38 incidencia"}, timeout=30)
        assert i.status_code == 200, i.text
        iid = i.json()["id"]; ctx["incidents"].append(iid)
        items = requests.get(f"{API}/notifications", headers=ctx["adm"], timeout=30).json()["items"]
        n = next(x for x in items if x.get("ref") == iid)
        assert n["kind"] == "incident" and n["link"] == f"/admin/alerts?tab=incidents&open={iid}"

    def test_incident_status_driver_link(self, ctx):
        iid = ctx["incidents"][0]
        r = requests.put(f"{API}/incidents/{iid}", headers=ctx["adm"], json={"status": "approved", "responsibility": "", "admin_notes": ""}, timeout=30)
        assert r.status_code == 200, r.text
        items = requests.get(f"{API}/notifications", headers=ctx["drv"], timeout=30).json()["items"]
        n = next(x for x in items if x.get("ref") == iid and x["target"] == ctx["user"]["id"])
        assert n["link"] == f"/truck/{ctx['truck']['id']}"

    def test_read_marks_read(self, ctx):
        items = requests.get(f"{API}/notifications", headers=ctx["drv"], timeout=30).json()["items"]
        n = next(x for x in items if x.get("ref") == ctx["incidents"][0])
        assert requests.post(f"{API}/notifications/{n['id']}/read", headers=ctx["drv"], timeout=30).status_code == 200
        items = requests.get(f"{API}/notifications", headers=ctx["drv"], timeout=30).json()["items"]
        assert next(x for x in items if x["id"] == n["id"])["read"] is True
