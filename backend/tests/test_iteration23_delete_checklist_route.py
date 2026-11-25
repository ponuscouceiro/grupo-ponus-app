# Iteration 23: hard delete users/trucks, trucks?mine, shift end route/pallets, weekly checklist (validation, enforcement, admin endpoints)
import os
import uuid
import asyncio
import datetime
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
TODAY = datetime.date.today()
MONDAY = TODAY - datetime.timedelta(days=TODAY.weekday())
PREV_MONDAY = MONDAY - datetime.timedelta(days=7)
COLLS = ["shifts", "day_entries", "files", "notifications", "checklists", "users", "trucks", "incidents", "requests"]


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}, r.json()["user"]


def full_items(**over):
    tpl = requests.get(f"{API}/checklists/template", headers=ADMIN_H).json()
    items = {}
    for sec in tpl:
        for it in sec["items"]:
            items[it["key"]] = {"date": "2026-10-20"} if it.get("type") == "date" else {"ok": True, "note": ""}
    items.update(over)
    return items


ADMIN_H, ADMIN_U = login("grupoponus", "0000")


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    snap = {c: {d["id"] for d in db[c].find({}, {"id": 1})} for c in COLLS}
    trucks = {t["id"]: t.get("km_current") for t in db.trucks.find({}, {"id": 1, "km_current": 1})}
    since = db.settings.find_one({"key": "checklist_since"})
    yield
    purge_files(db, [d["id"] for d in db.files.find({"id": {"$nin": list(snap["files"])}}, {"id": 1})])
    for c, ids in snap.items():
        db[c].delete_many({"id": {"$nin": list(ids)}})
    for tid, km in trucks.items():
        db.trucks.update_one({"id": tid}, {"$set": {"km_current": km}})
    db.settings.update_one({"key": "checklist_since"}, {"$set": {"value": since["value"]}})


def make_user():
    uname = f"test_{uuid.uuid4().hex[:6]}"
    r = requests.post(f"{API}/users", json={"username": uname, "name": "TEST_Del", "pin": "4321", "phone": ""}, headers=ADMIN_H)
    assert r.status_code == 200, r.text
    return login(uname, "4321")


def make_truck():
    r = requests.post(f"{API}/trucks", json={"plate": f"TEST {uuid.uuid4().hex[:4].upper()}", "km_current": 1000}, headers=ADMIN_H)
    assert r.status_code == 200, r.text
    return r.json()


def start(h, tid, km=1000):
    c = db.clients.find_one({"active": True})
    return requests.post(f"{API}/shifts/start", json={"truck_id": tid, "start_km": km, "client_id": c["id"] if c else None}, headers=h)


# ---- Hard delete user ----
class TestDeleteUser:
    def test_delete_user_and_all_data(self):
        h, u = make_user()
        t = make_truck()
        assert start(h, t["id"]).status_code == 200
        f = upload_ticket(API, h)
        r = requests.post(f"{API}/requests", json={"type": "vacaciones", "start_date": "2026-12-01", "end_date": "2026-12-01", "reason": "TEST"}, headers=h)
        assert r.status_code == 200, r.text
        r = requests.post(f"{API}/incidents", json={"truck_id": t["id"], "description": "TEST incid", "photo_ids": []}, headers=h)
        assert r.status_code == 200, r.text
        r = requests.post(f"{API}/checklists", json={"week": MONDAY.isoformat(), "items": full_items()}, headers=h)
        assert r.status_code == 200, r.text
        uid = u["id"]
        assert db.shifts.count_documents({"user_id": uid}) and db.day_entries.count_documents({"user_id": uid})
        r = requests.delete(f"{API}/users/{uid}", headers=ADMIN_H)
        assert r.status_code == 200 and r.json()["ok"] is True
        for c in ["shifts", "day_entries", "requests", "incidents", "checklists"]:
            assert db[c].count_documents({"user_id": uid}) == 0, c
        assert db.files.count_documents({"id": f["id"]}) == 0
        assert db.notifications.count_documents({"target": uid}) == 0
        assert requests.get(f"{API}/users/{uid}", headers=ADMIN_H).status_code == 404
        assert requests.delete(f"{API}/trucks/{t['id']}", headers=ADMIN_H).status_code == 200

    def test_admin_cannot_delete_self(self):
        r = requests.delete(f"{API}/users/{ADMIN_U['id']}", headers=ADMIN_H)
        assert r.status_code == 400
        assert db.users.find_one({"id": ADMIN_U["id"]})

    def test_delete_unknown_404_and_driver_403(self):
        assert requests.delete(f"{API}/users/nope-xyz", headers=ADMIN_H).status_code == 404
        h, u = make_user()
        assert requests.delete(f"{API}/users/{ADMIN_U['id']}", headers=h).status_code == 403
        assert requests.delete(f"{API}/trucks/nope", headers=h).status_code == 403
        requests.delete(f"{API}/users/{u['id']}", headers=ADMIN_H)


# ---- Hard delete truck ----
class TestDeleteTruck:
    def test_delete_truck_keeps_shifts(self):
        h, u = make_user()
        t = make_truck()
        assert start(h, t["id"]).status_code == 200
        r = requests.post(f"{API}/incidents", json={"truck_id": t["id"], "description": "TEST incid", "photo_ids": []}, headers=h)
        assert r.status_code == 200
        r = requests.post(f"{API}/trucks/{t['id']}/documents", headers=ADMIN_H,
                          files={"file": ("TEST_doc.png", PNG, "image/png")}, data={"kind": "otro"})
        assert r.status_code == 200, r.text
        doc_id = r.json()["id"]
        r = requests.post(f"{API}/checklists", json={"week": MONDAY.isoformat(), "items": full_items()}, headers=h)
        assert r.status_code == 200
        # deleting is blocked while a driver has the shift open on this truck
        assert requests.delete(f"{API}/trucks/{t['id']}", headers=ADMIN_H).status_code == 400
        r = requests.post(f"{API}/shifts/end", json={"end_km": 1010, "highway": False, "route": "TEST ruta"}, headers=h)
        assert r.status_code == 200, r.text
        r = requests.delete(f"{API}/trucks/{t['id']}", headers=ADMIN_H)
        assert r.status_code == 200
        assert db.trucks.count_documents({"id": t["id"]}) == 0
        assert db.incidents.count_documents({"truck_id": t["id"]}) == 0
        assert db.checklists.count_documents({"truck_id": t["id"]}) == 0
        assert db.files.count_documents({"id": doc_id}) == 0
        sh = db.shifts.find_one({"user_id": u["id"], "truck_id": t["id"]})
        assert sh and sh["plate"] == t["plate"]
        assert requests.get(f"{API}/trucks/{t['id']}", headers=ADMIN_H).status_code == 404
        requests.delete(f"{API}/users/{u['id']}", headers=ADMIN_H)


# ---- trucks?mine ----
class TestTrucksMine:
    def test_driver_and_admin_filtered(self):
        h, u = make_user()
        all_t = requests.get(f"{API}/trucks", headers=h).json()
        assert len(all_t) >= 2
        tid = all_t[0]["id"]
        assert start(h, tid, all_t[0]["km_current"] or 0).status_code == 200
        r = requests.get(f"{API}/trucks", headers=h).json()
        assert [x["id"] for x in r] == [tid]
        open_admin = db.shifts.find_one({"user_id": ADMIN_U["id"], "status": "open"})
        a_all = requests.get(f"{API}/trucks", headers=ADMIN_H).json()
        assert len(a_all) >= 2
        a_mine = requests.get(f"{API}/trucks?mine=true", headers=ADMIN_H).json()
        if open_admin:
            assert [x["id"] for x in a_mine] == [open_admin["truck_id"]]
        else:
            assert len(a_mine) == len(a_all)
        requests.delete(f"{API}/users/{u['id']}", headers=ADMIN_H)


# ---- shift end route / pallets ----
class TestShiftEndRoute:
    def test_route_required_and_stored(self):
        h, u = make_user()
        t = requests.get(f"{API}/trucks", headers=h).json()[0]
        assert start(h, t["id"], t["km_current"] or 0).status_code == 200
        km = (t["km_current"] or 0) + 5
        assert requests.post(f"{API}/shifts/end", json={"end_km": km, "highway": False}, headers=h).status_code == 422
        assert requests.post(f"{API}/shifts/end", json={"end_km": km, "highway": False, "route": "a"}, headers=h).status_code == 422
        assert requests.post(f"{API}/shifts/end", json={"end_km": km, "highway": False, "route": "Madrid", "pallets": -1}, headers=h).status_code == 422
        r = requests.post(f"{API}/shifts/end", json={"end_km": km, "highway": True, "route": "  Madrid - Toledo  ", "pallets": 12}, headers=h)
        assert r.status_code == 200, r.text
        s = db.shifts.find_one({"id": r.json()["id"]})
        assert s["route"] == "Madrid - Toledo" and s["pallets"] == 12 and s["status"] == "closed"
        # pallets optional -> 0
        assert start(h, t["id"], km).status_code == 200
        r = requests.post(f"{API}/shifts/end", json={"end_km": km, "highway": False, "route": "Getafe"}, headers=h)
        assert r.status_code == 200 and db.shifts.find_one({"id": r.json()["id"]})["pallets"] == 0
        requests.delete(f"{API}/users/{u['id']}", headers=ADMIN_H)


# ---- checklist ----
class TestChecklist:
    def test_template(self):
        tpl = requests.get(f"{API}/checklists/template", headers=ADMIN_H).json()
        items = [i for s in tpl for i in s["items"]]
        assert len(tpl) == 6 and len(items) == 24
        assert [i for i in items if i.get("type") == "date"][0]["key"] == "lavado"

    def test_validation_duplicate_and_status(self):
        h, u = make_user()
        assert requests.get(f"{API}/checklists/status", headers=h).json()["pending"] is None
        assert requests.post(f"{API}/checklists", json={"week": MONDAY.isoformat(), "items": full_items()}, headers=h).status_code == 400  # no shifts
        t = requests.get(f"{API}/trucks", headers=h).json()[0]
        assert start(h, t["id"], t["km_current"] or 0).status_code == 200
        st = requests.get(f"{API}/checklists/status", headers=h).json()["pending"]
        assert st["week"] == MONDAY.isoformat() and st["overdue"] is False and st["plate"] == t["plate"]
        w = MONDAY.isoformat()
        items = full_items(); items.pop("frenos")
        assert requests.post(f"{API}/checklists", json={"week": w, "items": items}, headers=h).status_code == 400
        assert requests.post(f"{API}/checklists", json={"week": w, "items": full_items(frenos={"ok": False, "note": "ab"})}, headers=h).status_code == 400
        assert requests.post(f"{API}/checklists", json={"week": w, "items": full_items(lavado={"date": "20/10/2026"})}, headers=h).status_code == 400
        tue = (MONDAY + datetime.timedelta(days=1)).isoformat()
        assert requests.post(f"{API}/checklists", json={"week": tue, "items": full_items()}, headers=h).status_code == 400
        fut = (MONDAY + datetime.timedelta(days=7)).isoformat()
        assert requests.post(f"{API}/checklists", json={"week": fut, "items": full_items()}, headers=h).status_code == 400
        r = requests.post(f"{API}/checklists", json={"week": w, "items": full_items(frenos={"ok": False, "note": "Pastillas gastadas"}, luces={"ok": True, "note": "ignored"}), "observations": " TEST obs "}, headers=h)
        assert r.status_code == 200, r.text
        c = r.json()
        assert c["fails"] == 1 and c["items"]["frenos"]["note"] == "Pastillas gastadas" and c["items"]["luces"]["note"] == ""
        assert c["truck_id"] == t["id"] and c["observations"] == "TEST obs" and "_id" not in c
        assert requests.post(f"{API}/checklists", json={"week": w, "items": full_items()}, headers=h).status_code == 409
        assert requests.get(f"{API}/checklists/status", headers=h).json()["pending"] is None
        # admin endpoints
        lst = requests.get(f"{API}/checklists?month={MONDAY.strftime('%Y-%m')}&user_id={u['id']}", headers=ADMIN_H).json()
        assert [x["id"] for x in lst] == [c["id"]]
        assert requests.get(f"{API}/checklists/{c['id']}", headers=ADMIN_H).json()["plate"] == t["plate"]
        for path in [f"/checklists?month={MONDAY.strftime('%Y-%m')}", "/checklists/missing", f"/checklists/{c['id']}"]:
            assert requests.get(f"{API}{path}", headers=h).status_code == 403, path
        assert requests.delete(f"{API}/checklists/{c['id']}", headers=h).status_code == 403
        miss = requests.get(f"{API}/checklists/missing", headers=ADMIN_H).json()
        assert miss["week"] == MONDAY.isoformat() and u["id"] not in [m["user_id"] for m in miss["items"]]
        assert requests.delete(f"{API}/checklists/{c['id']}", headers=ADMIN_H).status_code == 200
        assert requests.get(f"{API}/checklists/{c['id']}", headers=ADMIN_H).status_code == 404
        miss = requests.get(f"{API}/checklists/missing", headers=ADMIN_H).json()
        assert u["id"] in [m["user_id"] for m in miss["items"]]
        assert requests.get(f"{API}/checklists?month=2026-13", headers=ADMIN_H).status_code == 400
        requests.delete(f"{API}/users/{u['id']}", headers=ADMIN_H)

    def test_overdue_blocks_start_and_truck_most_days(self):
        h, u = make_user()
        ts = requests.get(f"{API}/trucks", headers=h).json()
        a, b = ts[0], ts[1]
        db.settings.update_one({"key": "checklist_since"}, {"$set": {"value": PREV_MONDAY.isoformat()}})
        try:
            for i, tr in [(0, b), (1, b), (2, a)]:
                d = (PREV_MONDAY + datetime.timedelta(days=i)).isoformat()
                db.shifts.insert_one({"id": str(uuid.uuid4()), "user_id": u["id"], "user_name": "TEST_Del", "truck_id": tr["id"], "plate": tr["plate"],
                                      "date": d, "start_km": 1, "end_km": 2, "status": "closed", "fuel_euros": 0, "refuels": []})
            st = requests.get(f"{API}/checklists/status", headers=h).json()["pending"]
            assert st["overdue"] is True and st["week"] == PREV_MONDAY.isoformat() and st["truck_id"] == b["id"] and st["days"] == 2
            r = start(h, a["id"], a["km_current"] or 0)
            assert r.status_code == 409 and r.json()["detail"].startswith("CHECKLIST:")
            r = requests.post(f"{API}/checklists", json={"week": PREV_MONDAY.isoformat(), "items": full_items()}, headers=h)
            assert r.status_code == 200 and r.json()["truck_id"] == b["id"]
            assert start(h, a["id"], a["km_current"] or 0).status_code == 200
        finally:
            db.settings.update_one({"key": "checklist_since"}, {"$set": {"value": MONDAY.isoformat()}})
            requests.delete(f"{API}/users/{u['id']}", headers=ADMIN_H)


# ---- Friday enforcement on shift end (server date patched in-process) ----
class TestFridayEnforcement:
    def test_end_on_friday_requires_checklist(self):
        import sys
        sys.path.insert(0, '/app/backend')
        import server
        from fastapi import HTTPException

        fri = MONDAY + datetime.timedelta(days=4)

        class FakeDate(datetime.date):
            @classmethod
            def today(cls):
                return fri

        h, u = make_user()
        t = requests.get(f"{API}/trucks", headers=h).json()[0]
        assert start(h, t["id"], t["km_current"] or 0).status_code == 200
        user = db.users.find_one({"id": u["id"]}, {"_id": 0})
        orig = server.today_es
        server.today_es = lambda: fri

        async def run():
            from motor.motor_asyncio import AsyncIOMotorClient
            server.db = AsyncIOMotorClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
            body = server.ShiftEnd(end_km=(t["km_current"] or 0) + 1, highway=False, route="TEST ruta")
            try:
                await server.end_shift(body, user)
                return None
            except HTTPException as e:
                return e
        try:
            e = asyncio.run(run())
            assert e is not None and e.status_code == 409 and e.detail.startswith("CHECKLIST:")
        finally:
            server.today_es = orig
            requests.delete(f"{API}/users/{u['id']}", headers=ADMIN_H)
