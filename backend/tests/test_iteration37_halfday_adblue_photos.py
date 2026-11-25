# Iteration 37: half-day calendar data, AdBlue-only refuel validation, incident photo file serving
import os, sys, requests, pytest
sys.path.insert(0, os.path.dirname(__file__))
import ui_state_it37 as H

API = H.API
REAL_PHOTO = "329bff89-e0bb-4eec-a466-2142b4cd9569"


@pytest.fixture(scope="module")
def ctx():
    try:
        st = H.setup()
    except Exception:
        H.cleanup()
        raise
    st["adm"] = H.login("grupoponus", "0000")
    st["drv"] = H.login(st["user"]["username"], "9876")
    yield st
    H.cleanup(st)


def shift(ctx):
    return H.db.shifts.find_one({"id": ctx["open"]}, {"_id": 0})


# Calendar: half_day shift is exposed in entries[].shifts so the UI/PDF can paint yellow
def test_calendar_half_day_flag(ctx):
    r = requests.get(f"{API}/calendar", headers=ctx["adm"], params={"month": ctx["half"][:7], "user_id": ctx["user"]["id"]}, timeout=30)
    assert r.status_code == 200
    em = {e["date"]: e for e in r.json()["entries"]}
    assert em[ctx["half"]]["type"] == "asistencia" and any(s["half_day"] for s in em[ctx["half"]]["shifts"])
    if ctx["full"][:7] == ctx["half"][:7]:
        assert em[ctx["full"]]["type"] == "asistencia" and not any(s.get("half_day") for s in em[ctx["full"]]["shifts"])


def test_driver_calendar_half_day_flag(ctx):
    r = requests.get(f"{API}/calendar", headers=ctx["drv"], params={"month": ctx["half"][:7]}, timeout=30)
    assert r.status_code == 200
    em = {e["date"]: e for e in r.json()["entries"]}
    assert any(s["half_day"] for s in em[ctx["half"]]["shifts"])


# Refuel validation
@pytest.mark.parametrize("body", [
    {"liters": 0, "euros": 0},
    {"liters": 0, "euros": 0, "adblue_liters": 0, "adblue_euros": 0},
    {"liters": 50, "euros": 0},
    {"liters": 0, "euros": 50},
    {"liters": 0, "euros": 0, "adblue_liters": 20},
    {"liters": 0, "euros": 0, "adblue_liters": 0, "adblue_euros": 15},
])
def test_refuel_invalid(ctx, body):
    before = shift(ctx)
    r = requests.post(f"{API}/shifts/fuel", headers=ctx["drv"], json={"km": 100010, **body}, timeout=30)
    assert r.status_code == 400, r.text
    after = shift(ctx)
    assert len(after.get("refuels") or []) == len(before.get("refuels") or [])


def test_refuel_adblue_only(ctx):
    before = shift(ctx)
    r = requests.post(f"{API}/shifts/fuel", headers=ctx["drv"], json={"km": 100020, "liters": 0, "euros": 0, "adblue_liters": 20, "adblue_euros": 15}, timeout=30)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["adblue_liters"] == pytest.approx((before.get("adblue_liters") or 0) + 20)
    assert d["adblue_euros"] == pytest.approx((before.get("adblue_euros") or 0) + 15)
    assert d["fuel_liters"] == pytest.approx(before.get("fuel_liters") or 0)
    assert d["fuel_euros"] == pytest.approx(before.get("fuel_euros") or 0)
    last = d["refuels"][-1]
    assert last["liters"] == 0 and last["adblue_liters"] == 20 and last["adblue_euros"] == 15
    assert shift(ctx)["adblue_liters"] == pytest.approx(d["adblue_liters"])  # persisted


def test_refuel_adblue_only_missing_body_fields(ctx):
    # diesel fields omitted entirely (defaults 0)
    r = requests.post(f"{API}/shifts/fuel", headers=ctx["drv"], json={"km": 100025, "adblue_liters": 5, "adblue_euros": 4}, timeout=30)
    assert r.status_code == 200, r.text


def test_refuel_diesel_and_both(ctx):
    r = requests.post(f"{API}/shifts/fuel", headers=ctx["drv"], json={"km": 100030, "liters": 100, "euros": 150}, timeout=30)
    assert r.status_code == 200 and r.json()["fuel_liters"] == pytest.approx(100)
    r = requests.post(f"{API}/shifts/fuel", headers=ctx["drv"], json={"km": 100040, "liters": 10, "euros": 15, "adblue_liters": 3, "adblue_euros": 2}, timeout=30)
    assert r.status_code == 200
    d = r.json()
    assert d["fuel_liters"] == pytest.approx(110) and d["adblue_liters"] == pytest.approx(28)


# Incident photos
def test_real_incident_photo_served_with_query_token(ctx):
    tok = ctx["adm"]["Authorization"][7:]
    r = requests.get(f"{API}/files/{REAL_PHOTO}", params={"token": tok}, timeout=60)
    assert r.status_code == 200, r.text[:200]
    assert r.headers["content-type"].startswith("image/") and len(r.content) > 1000


def test_temp_incident_photo(ctx):
    r = requests.get(f"{API}/incidents", headers=ctx["adm"], timeout=30)
    assert r.status_code == 200
    data = r.json()
    items = data if isinstance(data, list) else data.get("items", data.get("incidents", []))
    inc = next(i for i in items if i["id"] == ctx["incidents"][0])
    assert inc["photo_ids"] == ctx["files"]
    f = requests.get(f"{API}/files/{ctx['files'][0]}", params={"token": ctx["adm"]["Authorization"][7:]}, timeout=60)
    assert f.status_code == 200 and f.headers["content-type"] == "image/png" and f.content[:4] == b"\x89PNG"


def test_driver_cannot_read_foreign_photo(ctx):
    r = requests.get(f"{API}/files/{REAL_PHOTO}", headers=ctx["drv"], timeout=30)
    assert r.status_code == 403
