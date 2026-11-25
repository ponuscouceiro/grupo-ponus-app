# it28 helper: create 2 TEST requests as seeded driver (from /tmp/it27_state.json); prints their ids
import os, sys, json, requests
from dotenv import load_dotenv
load_dotenv('/app/frontend/.env')
API = os.environ['EXPO_PUBLIC_BACKEND_URL'].rstrip('/') + "/api"
st = json.load(open("/tmp/it27_state.json"))
tok = requests.post(f"{API}/auth/login", json={"username": st["driver"]["username"], "pin": "4321"}).json()["token"]
H = {"Authorization": f"Bearer {tok}"}
if sys.argv[1] == "create":
    ids = []
    for s, e in (("2026-12-21", "2026-12-23"), ("2027-01-11", "2027-01-11")):
        r = requests.post(f"{API}/requests", headers=H, json={"type": "vacaciones", "start_date": s, "end_date": e, "reason": "TEST it28"})
        print(r.status_code, r.text[:200]); ids.append(r.json()["id"])
    print("IDS", json.dumps(ids))
else:
    r = requests.get(f"{API}/notifications", headers=H)
    for n in (r.json() if isinstance(r.json(), list) else r.json().get("items", [])):
        print(n.get("title"), "|", n.get("body"), "|", n.get("created_at"))
