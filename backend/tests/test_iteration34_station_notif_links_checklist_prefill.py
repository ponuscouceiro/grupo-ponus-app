# Iteration 34: refuel station memory, last-trailer defaults, notification read + links, checklist week filter + wash-date prefill
import os
import uuid
from datetime import timedelta, datetime
from zoneinfo import ZoneInfo

import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('/app/backend/.env')
load_dotenv('/app/frontend/.env')
BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
SUF = uuid.uuid4().hex[:6]
TODAY = datetime.now(ZoneInfo("Europe/Madrid")).date()
MONDAY = TODAY - timedelta(days=TODAY.weekday())
PREV_MONDAY = MONDAY - timedelta(days=7)


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p}, timeout=30)
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def all_items(lavado):
    tpl = requests.get(f"{API}/checklists/template", headers=login("grupoponus", "0000"), timeout=30).json()
    out = {}
    for sec in tpl:
        for it in sec["items"]:
            out[it["key"]] = {"date": lavado} if it.get("type") == "date" else {"ok": True, "note": ""}
    return out


@pytest.fixture(scope="module")
def ctx():
    adm = login("grupoponus", "0000")
    u = requests.post(f"{API}/users", headers=adm, json={"username": f"test_drv_{SUF}", "name": "TEST_Drv", "surname": SUF,
                                                         "pin": "9876", "role": "driver", "dni": "00000000T"}, timeout=30)
    assert u.status_code == 200, u.text
    db.users.update_one({"id": u.json()["id"]}, {"$set": {"discipline_signed_version": "2026"}})
    t = requests.post(f"{API}/trucks", headers=adm, json={"plate": f"9{SUF[:3]}TST".upper(), "km_current": 100000}, timeout=30)
    assert t.status_code == 200, t.text
    clients = requests.get(f"{API}/clients", headers=adm, timeout=30).json()
    prev_cl_id = "TEST_prev_" + SUF
    # previous-week checklist of this truck by another (fake) driver, with a wash date
    db.checklists.insert_one({"id": prev_cl_id, "user_id": "TEST_other_" + SUF, "user_name": "TEST_other", "week": PREV_MONDAY.isoformat(),
                              "truck_id": t.json()["id"], "plate": t.json()["plate"], "items": all_items((PREV_MONDAY + timedelta(days=1)).isoformat()),
                              "observations": "TEST obs", "fails": 0, "created_at": datetime.utcnow().isoformat()})
    c = {"adm": adm, "user": u.json(), "truck": t.json(), "drv": login(f"test_drv_{SUF}", "9876"), "clients": clients}
    yield c
    db.notifications.delete_many({"ref": {"$in": c.get("refs", [])}})
    db.checklists.delete_many({"id": prev_cl_id})
    db.shifts.update_many({"user_id": c["user"]["id"], "status": "open"}, {"$set": {"status": "closed", "end_km": 100500}})
    requests.delete(f"{API}/users/{c['user']['id']}", headers=adm, timeout=60)
    requests.delete(f"{API}/trucks/{c['truck']['id']}", headers=adm, timeout=60)
    db.notifications.delete_many({"ref": c["truck"]["id"]})


def cid(c):
    return c["clients"][0]["id"] if c["clients"] else None


# Start shift + last-trailer defaults
class TestShiftDefaults:
    def test_last_trailer_empty(self, ctx):
        r = requests.get(f"{API}/shifts/last-trailer", headers=ctx["drv"], timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert d["trailer_plate"] is None and d["truck_id"] is None and isinstance(d["trailers"], list) and d["station"] == ""

    def test_start_and_last_trailer(self, ctx):
        r = requests.post(f"{API}/shifts/start", headers=ctx["drv"], json={"truck_id": ctx["truck"]["id"], "start_km": 100000,
                                                                          "client_id": cid(ctx), "trailer_plate": f"r{SUF}x"}, timeout=30)
        assert r.status_code == 200, r.text
        d = requests.get(f"{API}/shifts/last-trailer", headers=ctx["drv"], timeout=30).json()
        assert d["trailer_plate"] == f"R{SUF}X".upper()
        assert d["truck_id"] == ctx["truck"]["id"]
        assert f"R{SUF}X".upper() in d["trailers"]

    def test_refuel_station_saved(self, ctx):
        r = requests.post(f"{API}/shifts/fuel", headers=ctx["drv"], json={"km": 100100, "liters": 50, "euros": 80, "station": " Repsol "}, timeout=30)
        assert r.status_code == 200, r.text
        assert r.json()["refuels"][-1]["station"] == "Repsol"
        assert db.users.find_one({"id": ctx["user"]["id"]})["last_station"] == "Repsol"
        assert requests.get(f"{API}/shifts/last-trailer", headers=ctx["drv"], timeout=30).json()["station"] == "Repsol"

    def test_refuel_without_station_keeps_last(self, ctx):
        r = requests.post(f"{API}/shifts/fuel", headers=ctx["drv"], json={"km": 100150, "liters": 10, "euros": 15}, timeout=30)
        assert r.status_code == 200, r.text
        assert r.json()["refuels"][-1]["station"] is None
        assert requests.get(f"{API}/shifts/last-trailer", headers=ctx["drv"], timeout=30).json()["station"] == "Repsol"


# Checklist wash-date prefill, week filter, notif link
class TestChecklist:
    def test_status_prefill_lavado(self, ctx):
        # weekday shift this week (week_truck only counts Mon-Fri; test may run on weekends)
        wd = min(TODAY, MONDAY + timedelta(days=4))
        if wd != TODAY:
            m = requests.post(f"{API}/shifts/manual", headers=ctx["adm"], json={"user_id": ctx["user"]["id"], "date": wd.isoformat(), "truck_id": ctx["truck"]["id"],
                              "start_km": 99000, "end_km": 99100, "route": "TEST A - B", "highway": False, "client_id": cid(ctx)}, timeout=30)
            assert m.status_code == 200, m.text
        r = requests.get(f"{API}/checklists/status", headers=ctx["drv"], timeout=30)
        assert r.status_code == 200, r.text
        p = r.json()["pending"]
        assert p and p["week"] == MONDAY.isoformat(), p
        assert p["prefill"]["items"]["lavado"]["date"] == (PREV_MONDAY + timedelta(days=1)).isoformat()

    def test_create_checklist_notif_link(self, ctx):
        r = requests.post(f"{API}/checklists", headers=ctx["drv"], json={"week": MONDAY.isoformat(), "items": all_items(TODAY.isoformat())}, timeout=30)
        assert r.status_code == 200, r.text
        cl = r.json()
        ctx["cl"] = cl
        ctx.setdefault("refs", []).append(cl["id"])
        n = db.notifications.find_one({"ref": cl["id"]})
        assert n["link"] == f"/checklist/{cl['id']}" and n["target"] == "admin"

    def test_list_week_filter(self, ctx):
        r = requests.get(f"{API}/checklists", headers=ctx["adm"], params={"week": MONDAY.isoformat()}, timeout=30)
        assert r.status_code == 200
        lst = r.json()
        assert all(x["week"] == MONDAY.isoformat() for x in lst)
        assert ctx["cl"]["id"] in [x["id"] for x in lst]
        prev = requests.get(f"{API}/checklists", headers=ctx["adm"], params={"week": PREV_MONDAY.isoformat()}, timeout=30).json()
        assert ctx["cl"]["id"] not in [x["id"] for x in prev]

    def test_list_week_driver_forbidden(self, ctx):
        assert requests.get(f"{API}/checklists", headers=ctx["drv"], params={"week": MONDAY.isoformat()}, timeout=30).status_code == 403


# Incident notification link + per-admin read
class TestIncidentNotif:
    def test_incident_link_and_read(self, ctx):
        r = requests.post(f"{API}/incidents", headers=ctx["drv"], json={"truck_id": ctx["truck"]["id"], "description": "TEST_incidencia rueda"}, timeout=30)
        assert r.status_code == 200, r.text
        iid = r.json()["id"]
        ctx.setdefault("refs", []).append(iid)
        lst = requests.get(f"{API}/notifications", headers=ctx["adm"], timeout=30).json()
        n = next(x for x in lst["items"] if x.get("ref") == iid)
        assert n["link"] == f"/admin/alerts?tab=incidents&open={iid}" and n["read"] is False
        unread_before = lst["unread"]
        assert requests.post(f"{API}/notifications/{n['id']}/read", headers=ctx["adm"], timeout=30).status_code == 200
        lst2 = requests.get(f"{API}/notifications", headers=ctx["adm"], timeout=30).json()
        assert next(x for x in lst2["items"] if x["id"] == n["id"])["read"] is True
        assert lst2["unread"] == unread_before - 1
        raw = db.notifications.find_one({"id": n["id"]})
        assert raw["read"] is False and len(raw["read_by"]) == 1  # shared notif stays unread for other admins

    def test_driver_cannot_read_admin_notif(self, ctx):
        n = db.notifications.find_one({"ref": {"$in": ctx["refs"]}, "target": "admin"})
        assert requests.post(f"{API}/notifications/{n['id']}/read", headers=ctx["drv"], timeout=30).status_code == 200
        assert ctx["user"]["id"] not in db.notifications.find_one({"id": n["id"]}).get("read_by", [])
