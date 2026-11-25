# Iteration 32 edge probe: duplicate manual shifts, calendar delete vs manual shift, euros without liters
import os, uuid, requests
from datetime import date, timedelta
API = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/") + "/api"
S = uuid.uuid4().hex[:6]
adm = {"Authorization": "Bearer " + requests.post(f"{API}/auth/login", json={"username": "grupoponus", "pin": "0000"}).json()["token"]}
print("clients:", len(requests.get(f"{API}/clients", headers=adm).json()))
u = requests.post(f"{API}/users", headers=adm, json={"username": f"test_e_{S}", "name": "TEST_E", "pin": "9876"}).json()
t = requests.post(f"{API}/trucks", headers=adm, json={"plate": f"TSE{S}".upper(), "km_current": 5000}).json()
d = (date.today() - timedelta(days=2)).isoformat()
b = {"user_id": u["id"], "date": d, "truck_id": t["id"], "start_km": 5000, "end_km": 5100, "route": "TEST r", "highway": False}
try:
    r1 = requests.post(f"{API}/shifts/manual", headers=adm, json=b); r2 = requests.post(f"{API}/shifts/manual", headers=adm, json=b)
    print("dup manual same day:", r1.status_code, r2.status_code)
    r3 = requests.post(f"{API}/shifts/manual", headers=adm, json={**b, "date": (date.today() - timedelta(days=4)).isoformat(), "fuel_liters": 0, "fuel_euros": 50})
    print("euros w/o liters:", r3.status_code, r3.json().get("fuel_euros"), r3.json().get("refuels"))
    rv = requests.put(f"{API}/calendar", headers=adm, json={"user_id": u["id"], "date": (date.today() - timedelta(days=5)).isoformat(), "type": "vacaciones"})
    r4 = requests.post(f"{API}/shifts/manual", headers=adm, json={**b, "date": (date.today() - timedelta(days=5)).isoformat()})
    cal = requests.get(f"{API}/calendar?month={(date.today() - timedelta(days=5)).isoformat()[:7]}&user_id={u['id']}", headers=adm).json()
    e = [x for x in cal["entries"] if x["date"] == (date.today() - timedelta(days=5)).isoformat()]
    print("vacation day -> manual shift:", r4.status_code, e[0]["type"] if e else None, e[0]["reason"] if e else None)
    rd = requests.delete(f"{API}/calendar?user_id={u['id']}&date={d}", headers=adm)
    sh = requests.get(f"{API}/shifts?month={d[:7]}&user_id={u['id']}", headers=adm).json()["shifts"]
    print("after calendar DELETE day, shifts still on that day:", len([x for x in sh if x["date"] == d]))
    r5 = requests.post(f"{API}/shifts/manual", headers=adm, json={**b, "date": date.today().isoformat()})
    print("today allowed:", r5.status_code)
finally:
    print("del user", requests.delete(f"{API}/users/{u['id']}", headers=adm).status_code, "del truck", requests.delete(f"{API}/trucks/{t['id']}", headers=adm).status_code)
    print("leftover TEST users:", [x["username"] for x in requests.get(f"{API}/users", headers=adm).json() if x["username"].startswith("test_")])
    print("leftover TEST trucks:", [x["plate"] for x in requests.get(f"{API}/trucks", headers=adm).json() if x["plate"].startswith("TS")])
