# Iteration 24: checklist template (Baliza V16), status prefill from previous checklist of same truck, PUT edit + week lock
import os
import uuid
import datetime
import pytest
import requests
from zoneinfo import ZoneInfo
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('/app/backend/.env')
load_dotenv('/app/frontend/.env')
BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
TODAY = datetime.datetime.now(ZoneInfo("Europe/Madrid")).date()
MONDAY = TODAY - datetime.timedelta(days=TODAY.weekday())
PREV_MONDAY = MONDAY - datetime.timedelta(days=7)
COLLS = ["shifts", "day_entries", "notifications", "checklists", "users", "trucks"]


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}, r.json()["user"]


ADMIN_H, ADMIN_U = login("grupoponus", "0000")


def full_items(**over):
    tpl = requests.get(f"{API}/checklists/template", headers=ADMIN_H).json()
    items = {}
    for sec in tpl:
        for it in sec["items"]:
            items[it["key"]] = {"date": "2026-10-20"} if it.get("type") == "date" else {"ok": True, "note": ""}
    items.update(over)
    return items


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    snap = {c: {d["id"] for d in db[c].find({}, {"id": 1})} for c in COLLS}
    yield
    for c, ids in snap.items():
        db[c].delete_many({"id": {"$nin": list(ids)}})


def make_user():
    uname = f"test_{uuid.uuid4().hex[:6]}"
    r = requests.post(f"{API}/users", json={"username": uname, "name": "TEST_Chk", "pin": "4321", "phone": ""}, headers=ADMIN_H)
    assert r.status_code == 200, r.text
    return login(uname, "4321")


def make_truck():
    r = requests.post(f"{API}/trucks", json={"plate": f"TEST {uuid.uuid4().hex[:4].upper()}", "km_current": 1000}, headers=ADMIN_H)
    assert r.status_code == 200, r.text
    return r.json()


def start(h, tid, km=1000):
    c = db.clients.find_one({"active": True})
    return requests.post(f"{API}/shifts/start", json={"truck_id": tid, "start_km": km, "client_id": c["id"] if c else None}, headers=h)


def end(h, km=1001):
    return requests.post(f"{API}/shifts/end", json={"end_km": km, "highway": False, "route": "TEST ruta"}, headers=h)


# ---- Template ----
class TestTemplate:
    def test_baliza_v16_in_seguridad(self):
        tpl = requests.get(f"{API}/checklists/template", headers=ADMIN_H).json()
        items = [i for s in tpl for i in s["items"]]
        assert len(tpl) == 6 and len(items) == 24
        seg = [s for s in tpl if s["title"] == "Seguridad"][0]
        keys = [i["key"] for i in seg["items"]]
        assert "baliza_v16" in keys
        assert [i for i in seg["items"] if i["key"] == "baliza_v16"][0]["label"] == "Baliza V16"

    def test_missing_baliza_rejected(self):
        h, u = make_user()
        t = make_truck()
        assert start(h, t["id"]).status_code == 200
        items = full_items(); items.pop("baliza_v16")
        r = requests.post(f"{API}/checklists", json={"week": MONDAY.isoformat(), "items": items}, headers=h)
        assert r.status_code == 400 and "Baliza V16" in r.json()["detail"]
        assert end(h).status_code == 200
        requests.delete(f"{API}/users/{u['id']}", headers=ADMIN_H)
        requests.delete(f"{API}/trucks/{t['id']}", headers=ADMIN_H)


# ---- Status prefill ----
class TestPrefill:
    def test_prefill_only_failed_items_and_obs(self):
        h, u = make_user()
        t = make_truck()
        # previous checklist of this truck by someone else (older week)
        prev_items = {k: v for k, v in full_items().items()}
        prev_items["frenos"] = {"ok": False, "note": "Pastillas gastadas"}
        prev_items["luces"] = {"ok": False, "note": "Faro izq fundido"}
        older = {"id": str(uuid.uuid4()), "user_id": "other", "user_name": "TEST_Other", "week": (PREV_MONDAY - datetime.timedelta(days=7)).isoformat(),
                 "truck_id": t["id"], "plate": t["plate"], "items": {**full_items(), "aceite": {"ok": False, "note": "old"}}, "observations": "OLD",
                 "fails": 1, "created_at": "2026-01-01T00:00:00"}
        prev = {"id": str(uuid.uuid4()), "user_id": "other", "user_name": "TEST_Other", "week": PREV_MONDAY.isoformat(), "truck_id": t["id"],
                "plate": t["plate"], "items": prev_items, "observations": "TEST obs previa", "fails": 2, "created_at": "2026-01-02T00:00:00"}
        db.checklists.insert_many([older, prev])
        assert start(h, t["id"]).status_code == 200
        st = requests.get(f"{API}/checklists/status", headers=h).json()
        p = st["pending"]
        assert p["week"] == MONDAY.isoformat() and p["truck_id"] == t["id"]
        pf = p["prefill"]
        assert pf["from_week"] == PREV_MONDAY.isoformat()
        assert set(pf["items"].keys()) == {"frenos", "luces"}
        assert pf["items"]["frenos"]["note"] == "Pastillas gastadas" and pf["items"]["frenos"]["ok"] is False
        assert pf["observations"] == "TEST obs previa"
        assert st["current"] is None
        assert end(h).status_code == 200
        requests.delete(f"{API}/users/{u['id']}", headers=ADMIN_H)
        requests.delete(f"{API}/trucks/{t['id']}", headers=ADMIN_H)

    def test_no_previous_checklist_prefill_none(self):
        h, u = make_user()
        t = make_truck()
        assert start(h, t["id"]).status_code == 200
        p = requests.get(f"{API}/checklists/status", headers=h).json()["pending"]
        assert p and p["prefill"] is None
        assert end(h).status_code == 200
        requests.delete(f"{API}/users/{u['id']}", headers=ADMIN_H)
        requests.delete(f"{API}/trucks/{t['id']}", headers=ADMIN_H)


# ---- PUT edit + lock ----
class TestEdit:
    def test_edit_flow_and_lock(self):
        h, u = make_user()
        h2, u2 = make_user()
        t = make_truck()
        assert start(h, t["id"]).status_code == 200
        r = requests.post(f"{API}/checklists", json={"week": MONDAY.isoformat(), "items": full_items(), "observations": "v1"}, headers=h)
        assert r.status_code == 200, r.text
        cid = r.json()["id"]
        st = requests.get(f"{API}/checklists/status", headers=h).json()
        assert st["pending"] is None and st["current"]["id"] == cid and st["current"]["editable"] is True and "_id" not in st["current"]
        # other driver -> 404, admin (not owner) -> 404
        assert requests.put(f"{API}/checklists/{cid}", json={"week": MONDAY.isoformat(), "items": full_items()}, headers=h2).status_code == 404
        assert requests.put(f"{API}/checklists/{cid}", json={"week": MONDAY.isoformat(), "items": full_items()}, headers=ADMIN_H).status_code == 404
        assert requests.put(f"{API}/checklists/nope", json={"week": MONDAY.isoformat(), "items": full_items()}, headers=h).status_code == 404
        # validation same as POST
        items = full_items(); items.pop("baliza_v16")
        assert requests.put(f"{API}/checklists/{cid}", json={"week": MONDAY.isoformat(), "items": items}, headers=h).status_code == 400
        assert requests.put(f"{API}/checklists/{cid}", json={"week": MONDAY.isoformat(), "items": full_items(frenos={"ok": False, "note": "x"})}, headers=h).status_code == 400
        assert requests.put(f"{API}/checklists/{cid}", json={"week": MONDAY.isoformat(), "items": full_items(lavado={"date": "2099-01-01"})}, headers=h).status_code == 400
        # valid edit
        r = requests.put(f"{API}/checklists/{cid}", json={"week": MONDAY.isoformat(), "items": full_items(baliza_v16={"ok": False, "note": "Sin pilas"}), "observations": " v2 "}, headers=h)
        assert r.status_code == 200, r.text
        assert r.json()["fails"] == 1 and r.json()["observations"] == "v2"
        g = requests.get(f"{API}/checklists/{cid}", headers=ADMIN_H).json()
        assert g["items"]["baliza_v16"] == {"ok": False, "note": "Sin pilas"} and g["observations"] == "v2" and g["fails"] == 1 and g.get("updated_at")
        assert g["truck_id"] == t["id"] and g["week"] == MONDAY.isoformat()
        assert db.notifications.find_one({"target": "admin", "ref_id": cid, "title": {"$regex": "modificado"}}) or \
            db.notifications.find_one({"title": f"Checklist {t['plate']} modificado"})
        assert end(h).status_code == 200
        # a closed shift earlier in the week (Mon-Thu) does not lock; only Fri-Sun does
        st = requests.get(f"{API}/checklists/status", headers=h).json()
        if TODAY.weekday() < 4:
            assert st["current"]["editable"] is True
        fri = (MONDAY + datetime.timedelta(days=4)).isoformat()
        db.shifts.insert_one({"id": str(uuid.uuid4()), "user_id": u["id"], "user_name": "TEST_Chk", "truck_id": t["id"], "plate": t["plate"],
                              "date": fri, "start_km": 1001, "end_km": 1002, "status": "closed", "fuel_euros": 0, "refuels": []})
        st = requests.get(f"{API}/checklists/status", headers=h).json()
        assert st["current"]["editable"] is False
        r = requests.put(f"{API}/checklists/{cid}", json={"week": MONDAY.isoformat(), "items": full_items()}, headers=h)
        assert r.status_code == 400 and "cerrada" in r.json()["detail"]
        assert requests.get(f"{API}/checklists/{cid}", headers=ADMIN_H).json()["observations"] == "v2"
        requests.delete(f"{API}/users/{u['id']}", headers=ADMIN_H)
        requests.delete(f"{API}/users/{u2['id']}", headers=ADMIN_H)
        requests.delete(f"{API}/trucks/{t['id']}", headers=ADMIN_H)

    def test_open_friday_shift_does_not_lock(self):
        h, u = make_user()
        t = make_truck()
        assert start(h, t["id"]).status_code == 200
        r = requests.post(f"{API}/checklists", json={"week": MONDAY.isoformat(), "items": full_items()}, headers=h)
        cid = r.json()["id"]
        sat = (MONDAY + datetime.timedelta(days=5)).isoformat()
        db.shifts.insert_one({"id": str(uuid.uuid4()), "user_id": u["id"], "truck_id": t["id"], "plate": t["plate"], "date": sat, "status": "open"})
        assert requests.get(f"{API}/checklists/status", headers=h).json()["current"]["editable"] is True
        db.shifts.update_one({"user_id": u["id"], "date": sat}, {"$set": {"status": "closed"}})
        assert requests.get(f"{API}/checklists/status", headers=h).json()["current"]["editable"] is False
        assert requests.put(f"{API}/checklists/{cid}", json={"week": MONDAY.isoformat(), "items": full_items()}, headers=h).status_code == 400
        db.shifts.delete_many({"user_id": u["id"], "date": sat})
        end(h)
        requests.delete(f"{API}/users/{u['id']}", headers=ADMIN_H)
        requests.delete(f"{API}/trucks/{t['id']}", headers=ADMIN_H)

    def test_previous_week_checklist_not_editable(self):
        h, u = make_user()
        t = make_truck()
        cid = str(uuid.uuid4())
        db.checklists.insert_one({"id": cid, "user_id": u["id"], "user_name": "TEST_Chk", "week": PREV_MONDAY.isoformat(), "truck_id": t["id"],
                                  "plate": t["plate"], "items": full_items(), "observations": "", "fails": 0, "created_at": "2026-01-01T00:00:00"})
        r = requests.put(f"{API}/checklists/{cid}", json={"week": PREV_MONDAY.isoformat(), "items": full_items()}, headers=h)
        assert r.status_code == 400
        requests.delete(f"{API}/users/{u['id']}", headers=ADMIN_H)
        requests.delete(f"{API}/trucks/{t['id']}", headers=ADMIN_H)
