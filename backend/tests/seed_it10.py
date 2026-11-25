# Helper: seed/cleanup TEST_it10 day entries for alejandro (usage: python seed_it10.py seed|clean)
import os, sys, requests
API = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/") + "/api"
tok = requests.post(f"{API}/auth/login", json={"username": "grupoponus", "pin": "0000"}).json()["token"]
H = {"Authorization": f"Bearer {tok}"}
uid = requests.post(f"{API}/auth/login", json={"username": "alejandro", "pin": "1234"}).json()["user"]["id"]
DAYS = [("2026-01-05", "asistencia"), ("2026-01-07", "vacaciones"), ("2026-01-08", "baja"), ("2026-01-09", "permiso")]
cal = requests.get(f"{API}/calendar", params={"month": "2026-01", "user_id": uid}, headers=H).json()
print("existing:", [(e["date"], e["type"], e.get("reason")) for e in cal["entries"]])
for d, t in DAYS:
    if sys.argv[1] == "seed":
        if not any(e["date"] == d for e in cal["entries"]):
            r = requests.put(f"{API}/calendar", json={"user_id": uid, "date": d, "type": t, "reason": "TEST_it10"}, headers=H)
            print(d, r.status_code, r.text[:80])
    else:
        if any(e["date"] == d and e.get("reason") == "TEST_it10" for e in cal["entries"]):
            print(d, requests.delete(f"{API}/calendar", params={"user_id": uid, "date": d}, headers=H).status_code)
print("users:", [(u["username"], u.get("active")) for u in requests.get(f"{API}/users", headers=H).json()])
