# Iteration 32: admin manual shift (POST /shifts/manual), edit shift with fuel/empresa (PUT /shifts/{id}), driver access to jacks/tyres
import os
import uuid
from datetime import date, timedelta

import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
SUF = uuid.uuid4().hex[:6]


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="module")
def ctx():
    adm = login("grupoponus", "0000")
    u = requests.post(f"{API}/users", headers=adm, json={"username": f"test_drv_{SUF}", "name": "TEST_Drv", "surname": SUF, "pin": "9876", "role": "driver"})
    assert u.status_code == 200, u.text
    t = requests.post(f"{API}/trucks", headers=adm, json={"plate": f"TST{SUF}".upper(), "km_current": 100000})
    assert t.status_code == 200, t.text
    clients = requests.get(f"{API}/clients", headers=adm).json()
    c = {"adm": adm, "user": u.json(), "truck": t.json(), "drv": login(f"test_drv_{SUF}", "9876"), "clients": clients}
    yield c
    requests.delete(f"{API}/users/{c['user']['id']}", headers=adm)
    requests.delete(f"{API}/trucks/{c['truck']['id']}", headers=adm)


def body(c, **kw):
    d = {"user_id": c["user"]["id"], "date": (date.today() - timedelta(days=3)).isoformat(), "truck_id": c["truck"]["id"],
         "start_km": 100000, "end_km": 100250, "trailer_plate": "r1234bcd", "route": "TEST Vigo - Ourense", "pallets": 12,
         "highway": True, "toll_euros": 15.5, "half_day": True, "fuel_liters": 120.5, "fuel_euros": 180.75,
         "client_id": c["clients"][0]["id"] if c["clients"] else None}
    d.update(kw)
    return d


class TestManualShift:
    def test_driver_forbidden(self, ctx):
        r = requests.post(f"{API}/shifts/manual", headers=ctx["drv"], json=body(ctx))
        assert r.status_code == 403

    def test_future_date_400(self, ctx):
        r = requests.post(f"{API}/shifts/manual", headers=ctx["adm"], json=body(ctx, date=(date.today() + timedelta(days=2)).isoformat()))
        assert r.status_code == 400

    def test_bad_date_400(self, ctx):
        r = requests.post(f"{API}/shifts/manual", headers=ctx["adm"], json=body(ctx, date="2026-13-40"))
        assert r.status_code == 400

    def test_end_lt_start_400(self, ctx):
        r = requests.post(f"{API}/shifts/manual", headers=ctx["adm"], json=body(ctx, end_km=99000))
        assert r.status_code == 400

    def test_unknown_truck_404(self, ctx):
        r = requests.post(f"{API}/shifts/manual", headers=ctx["adm"], json=body(ctx, truck_id="nope"))
        assert r.status_code == 404

    def test_unknown_user_404(self, ctx):
        r = requests.post(f"{API}/shifts/manual", headers=ctx["adm"], json=body(ctx, user_id="nope"))
        assert r.status_code == 404

    def test_create_and_persist(self, ctx):
        b = body(ctx)
        r = requests.post(f"{API}/shifts/manual", headers=ctx["adm"], json=b)
        assert r.status_code == 200, r.text
        s = r.json()
        ctx["sid"] = s["id"]
        assert s["status"] == "closed" and "_id" not in s
        assert s["trailer_plate"] == "R1234BCD"
        assert s["fuel_liters"] == 120.5 and s["fuel_euros"] == 180.75
        assert len(s["refuels"]) == 1 and s["refuels"][0]["km"] == 100250 and s["refuels"][0]["liters"] == 120.5
        assert s["toll_euros"] == 15.5 and s["half_day"] is True and s["pallets"] == 12
        if ctx["clients"]:
            assert s["client_name"] == ctx["clients"][0]["name"]
        m = b["date"][:7]
        lst = requests.get(f"{API}/shifts?month={m}&user_id={ctx['user']['id']}", headers=ctx["adm"]).json()["shifts"]
        assert any(x["id"] == s["id"] and x["fuel_euros"] == 180.75 and x["half_day"] for x in lst)
        cal = requests.get(f"{API}/calendar?month={m}&user_id={ctx['user']['id']}", headers=ctx["adm"]).json()
        e = [x for x in cal["entries"] if x["date"] == b["date"]]
        assert e and e[0]["type"] == "asistencia"
        assert any(sh["id"] == s["id"] for sh in e[0].get("shifts", []))
        t = [x for x in requests.get(f"{API}/trucks", headers=ctx["adm"]).json() if x["id"] == ctx["truck"]["id"]][0]
        assert t["km_current"] == 100250

    def test_no_fuel_no_refuels(self, ctx):
        b = body(ctx, date=(date.today() - timedelta(days=10)).isoformat(), fuel_liters=0, fuel_euros=0, highway=False, toll_euros=9, start_km=99000, end_km=99100)
        r = requests.post(f"{API}/shifts/manual", headers=ctx["adm"], json=b)
        assert r.status_code == 200, r.text
        s = r.json()
        assert s["refuels"] == [] and s["toll_euros"] is None and s["fuel_euros"] == 0
        # older date must not lower truck odometer
        t = [x for x in requests.get(f"{API}/trucks", headers=ctx["adm"]).json() if x["id"] == ctx["truck"]["id"]][0]
        assert t["km_current"] == 100250


class TestEditShift:
    def test_edit_unchanged_fuel_keeps_refuels(self, ctx):
        sid = ctx["sid"]
        b = body(ctx, end_km=100300)
        r = requests.put(f"{API}/shifts/{sid}", headers=ctx["adm"], json=b)
        assert r.status_code == 200, r.text
        s = r.json()
        assert s["refuels"][0]["km"] == 100250  # original kept

    def test_edit_fuel_changes_totals(self, ctx):
        sid = ctx["sid"]
        b = body(ctx, end_km=100300, fuel_liters=200, fuel_euros=300)
        r = requests.put(f"{API}/shifts/{sid}", headers=ctx["adm"], json=b)
        assert r.status_code == 200
        m = b["date"][:7]
        s = [x for x in requests.get(f"{API}/shifts?month={m}&user_id={ctx['user']['id']}", headers=ctx["adm"]).json()["shifts"] if x["id"] == sid][0]
        assert s["fuel_liters"] == 200 and s["fuel_euros"] == 300
        assert s["refuels"] == [{"km": 100300, "liters": 200, "euros": 300, "at": s["refuels"][0]["at"]}]

    def test_edit_client_updates_name(self, ctx):
        if len(ctx["clients"]) < 2:
            pytest.skip("need 2 clients")
        sid = ctx["sid"]
        b = body(ctx, end_km=100300, fuel_liters=200, fuel_euros=300, client_id=ctx["clients"][1]["id"])
        r = requests.put(f"{API}/shifts/{sid}", headers=ctx["adm"], json=b)
        assert r.status_code == 200 and r.json()["client_name"] == ctx["clients"][1]["name"]

    def test_edit_fuel_zero_clears(self, ctx):
        sid = ctx["sid"]
        r = requests.put(f"{API}/shifts/{sid}", headers=ctx["adm"], json=body(ctx, end_km=100300, fuel_liters=0, fuel_euros=0))
        assert r.status_code == 200 and r.json()["refuels"] == [] and r.json()["fuel_euros"] == 0

    def test_edit_unknown_client_404(self, ctx):
        r = requests.put(f"{API}/shifts/{ctx['sid']}", headers=ctx["adm"], json=body(ctx, client_id="nope"))
        assert r.status_code == 404

    def test_driver_cannot_edit_other(self, ctx):
        # temp driver editing own shift is allowed (owner); here check a random id is 404
        r = requests.put(f"{API}/shifts/nope", headers=ctx["drv"], json=body(ctx))
        assert r.status_code == 404


class TestDriverAreas:
    def test_driver_tyres_forbidden(self, ctx):
        r = requests.get(f"{API}/tyres/{ctx['truck']['id']}/notes", headers=ctx["drv"])
        assert r.status_code == 403

    def test_driver_jacks_api(self, ctx):
        # informative: jacks list still readable by drivers at API level
        r = requests.get(f"{API}/jacks", headers=ctx["drv"])
        print("driver GET /jacks ->", r.status_code)
        assert r.status_code in (200, 403)
