# Iteration 38: create an extra TEST_ incident for the temp driver (stale-list race probe); id appended to state for cleanup
import json, requests
from ui_state_it38 import API, STATE, login
st = json.load(open(STATE))
drv = login(st["user"]["username"], "9876")
i = requests.post(f"{API}/incidents", headers=drv, json={"truck_id": st["truck"]["id"], "description": "TEST_ it38 incidencia NUEVA"}, timeout=30)
assert i.status_code == 200, i.text
st.setdefault("extra_incidents", []).append(i.json()["id"])
json.dump(st, open(STATE, "w"))
print(i.json()["id"])
