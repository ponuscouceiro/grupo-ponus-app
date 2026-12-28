import json
from fastapi import Request
from fastapi import Body
from fastapi import FastAPI, APIRouter, HTTPException, Depends, Request, UploadFile, File, Form, Query
from fastapi.responses import StreamingResponse
from fastapi.concurrency import run_in_threadpool
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field
from typing import List, Optional
from pathlib import Path
from datetime import datetime, timezone, date, timedelta
import os, io, re, uuid, base64, logging, calendar as pycal
import jwt
import asyncio
from zoneinfo import ZoneInfo
from pwdlib import PasswordHash
from discipline import DISCIPLINE_BLOCKS, DISCIPLINE_TITLE, DISCIPLINE_VERSION

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

client = AsyncIOMotorClient(os.environ['MONGO_URL'])
db = client[os.environ['DB_NAME']]
JWT_SECRET = os.environ['JWT_SECRET']
pw = PasswordHash.recommended()
DUMMY_HASH = pw.hash("000000")

app = FastAPI()
logger = logging.getLogger("ponus")
logging.basicConfig(level=logging.INFO)


@app.get("/health", include_in_schema=False)
@app.head("/health", include_in_schema=False)
async def health():
    return {"status": "ok"}

api = APIRouter(prefix="/api")

DAY_TYPES = ["asistencia", "baja", "baja_medica", "vacaciones", "vacaciones_ant", "asuntos_propios", "permisos", "otros"]
REQ_TYPES = ["vacaciones", "vacaciones_ant", "asuntos_propios"]  # employees may only request these; admin enters the rest manually
PIN_RE = r"^\d{4,6}$"
DAY_LABEL = {"asistencia": "Asistencia", "baja": "Baja laboral", "baja_medica": "Baja médica", "vacaciones": "Vacaciones",
             "vacaciones_ant": "Vacaciones año anterior", "asuntos_propios": "Asuntos propios", "permisos": "Permisos", "otros": "Otros"}


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def new_id():
    return str(uuid.uuid4())


def public_user(u):
    out = {k: u.get(k) for k in ["id", "username", "name", "surname", "phone", "email", "dni", "position", "role", "active", "created_at"]}
    out["can_clock"] = u.get("role") != "admin" or u.get("can_clock", True)
    out["discipline_signed"] = u.get("discipline_signed_version") == DISCIPLINE_VERSION
    return out


# ---------------- Auth ----------------
def make_token(user):
    n = datetime.now(timezone.utc)
    return jwt.encode({"sub": user["id"], "role": user["role"], "iat": n, "exp": n + timedelta(days=30)}, JWT_SECRET, algorithm="HS256")


async def current_user(request: Request, token: Optional[str] = Query(None)):
    h = request.headers.get("Authorization", "")
    tok = h[7:] if h.startswith("Bearer ") else token
    if not tok:
        raise HTTPException(401, "No autenticado")
    try:
        payload = jwt.decode(tok, JWT_SECRET, algorithms=["HS256"])
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Sesión caducada")
    u = await db.users.find_one({"id": payload["sub"]}, {"_id": 0})
    if not u or not u.get("active", True):
        raise HTTPException(401, "Usuario inactivo")
    return u


async def admin_only(u=Depends(current_user)):
    if u["role"] != "admin":
        raise HTTPException(403, "Solo administradores")
    return u


def resolve_user_id(u, user_id: Optional[str]):
    if not user_id or user_id == u["id"]:
        return u["id"]
    if u["role"] != "admin":
        raise HTTPException(403, "No puedes ver datos de otro chófer")
    return user_id


class LoginIn(BaseModel):
    username: str
    pin: str


class PinChange(BaseModel):
    current_pin: str
    new_pin: str = Field(pattern=PIN_RE)


@api.post("/auth/login")
async def login(body: LoginIn):
    uname = body.username.strip().lower()
    if not uname:
        raise HTTPException(401, "Usuario o PIN incorrecto")
    phone = body.username.strip()
    conds = [{"username": uname}] + ([{"phone": phone}] if phone else [])
    u = await db.users.find_one({"$or": conds}, {"_id": 0})
    ok = pw.verify(body.pin, u["pin_hash"] if u else DUMMY_HASH)
    if not u or not ok or not u.get("active", True):
        raise HTTPException(401, "Usuario o PIN incorrecto")
    return {"token": make_token(u), "user": public_user(u)}


@api.get("/auth/me")
async def me(u=Depends(current_user)):
    return public_user(u)


@api.put("/auth/pin")
async def change_pin(body: PinChange, u=Depends(current_user)):
    if not pw.verify(body.current_pin, u["pin_hash"]):
        raise HTTPException(400, "PIN actual incorrecto")
    await db.users.update_one({"id": u["id"]}, {"$set": {"pin_hash": pw.hash(body.new_pin)}})
    return {"ok": True}


# ---------------- Users ----------------
class UserIn(BaseModel):
    username: str
    name: str
    surname: str = ""
    phone: str = ""
    email: str = ""
    dni: str = ""
    position: str = "Chófer"
    role: str = Field(default="driver", pattern=r"^(driver|admin)$")
    can_clock: bool = True  # admins with False are office-only (no clock-in)
    pin: Optional[str] = Field(default=None, pattern=PIN_RE)
    active: bool = True


@api.get("/users")
async def list_users(_=Depends(admin_only)):
    us = await db.users.find({}, {"_id": 0}).sort("name", 1).to_list(1000)
    return [public_user(u) for u in us]


@api.get("/users/{uid}")
async def get_user(uid: str, _=Depends(admin_only)):
    u = await db.users.find_one({"id": uid}, {"_id": 0})
    if not u:
        raise HTTPException(404, "No encontrado")
    return public_user(u)


@api.post("/users")
async def create_user(body: UserIn, _=Depends(admin_only)):
    if not body.pin:
        raise HTTPException(400, "El PIN es obligatorio (4-6 dígitos)")
    uname = body.username.strip().lower()
    if await db.users.find_one({"username": uname}):
        raise HTTPException(409, "Ese usuario ya existe")
    doc = body.model_dump(exclude={"pin"})
    doc.update({"id": new_id(), "username": uname, "pin_hash": pw.hash(body.pin), "created_at": now_iso()})
    await db.users.insert_one(doc)
    return public_user(doc)


@api.put("/users/{uid}")
async def update_user(uid: str, body: UserIn, admin=Depends(admin_only)):
    u = await db.users.find_one({"id": uid})
    if not u:
        raise HTTPException(404, "No encontrado")
    uname = body.username.strip().lower()
    if await db.users.find_one({"username": uname, "id": {"$ne": uid}}):
        raise HTTPException(409, "Ese usuario ya existe")
    upd = body.model_dump(exclude={"pin"})
    upd["username"] = uname
    if uid == admin["id"]:
        upd["role"] = "admin"
        upd["active"] = True
    if body.pin:
        upd["pin_hash"] = pw.hash(body.pin)
    await db.users.update_one({"id": uid}, {"$set": upd})
    return public_user(await db.users.find_one({"id": uid}, {"_id": 0}))


@api.delete("/users/{uid}")
async def delete_user(uid: str, admin=Depends(admin_only)):
    """Permanently delete a person and everything about them (shifts, calendar, requests, incidents, checklists, files)."""
    if uid == admin["id"]:
        raise HTTPException(400, "No puedes borrar tu propio usuario")
    if not await db.users.find_one({"id": uid}):
        raise HTTPException(404, "No encontrado")
    incs = await db.incidents.find({"user_id": uid}, {"_id": 0, "id": 1, "photo_ids": 1}).to_list(10000)
    fids = [f for i in incs for f in i.get("photo_ids", [])]
    await purge_files({"$or": [{"owner_id": uid, "scope": {"$ne": "truck"}}, {"id": {"$in": fids}}]})
    refs = [i["id"] for i in incs] + await db.requests.distinct("id", {"user_id": uid}) + await db.checklists.distinct("id", {"user_id": uid})
    await db.notifications.delete_many({"$or": [{"target": uid}, {"ref": {"$in": refs}}]})
    for coll in (db.shifts, db.day_entries, db.requests, db.incidents, db.checklists):
        await coll.delete_many({"user_id": uid})
    await db.users.delete_one({"id": uid})
    return {"ok": True}


@api.get("/directory")
async def directory(_=Depends(current_user)):
    us = await db.users.find({"active": True}, {"_id": 0, "id": 1, "name": 1, "surname": 1, "phone": 1, "position": 1, "role": 1}).sort("name", 1).to_list(1000)
    return us


# ---------------- Google Drive storage ----------------
DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file"
DRIVE = {"refresh_token": os.environ.get("GOOGLE_REFRESH_TOKEN"), "folder_id": os.environ.get("GOOGLE_DRIVE_FOLDER_ID")}


async def load_drive_settings():
    s = await db.settings.find_one({"key": "drive"}, {"_id": 0})
    if s:
        DRIVE["refresh_token"] = DRIVE["refresh_token"] or s.get("refresh_token")
        DRIVE["folder_id"] = DRIVE["folder_id"] or s.get("folder_id")


def drive_service():
    from google.oauth2.credentials import Credentials
    from googleapiclient.discovery import build
    creds = Credentials(
        token=None,
        refresh_token=DRIVE["refresh_token"],
        token_uri="https://oauth2.googleapis.com/token",
        client_id=os.environ.get("GOOGLE_CLIENT_ID"),
        client_secret=os.environ.get("GOOGLE_CLIENT_SECRET"),
        scopes=[DRIVE_SCOPE],
    )
    return build("drive", "v3", credentials=creds, cache_discovery=False)


def drive_configured():
    return bool(os.environ.get("GOOGLE_CLIENT_ID") and os.environ.get("GOOGLE_CLIENT_SECRET") and DRIVE["refresh_token"])


def drive_create_folder():
    meta = {"name": "GRUPO PONUS - Documentos", "mimeType": "application/vnd.google-apps.folder"}
    return drive_service().files().create(body=meta, fields="id").execute()["id"]


@api.get("/drive/status")
async def drive_status(_=Depends(admin_only)):
    await load_drive_settings()
    return {"client_ready": bool(os.environ.get("GOOGLE_CLIENT_ID") and os.environ.get("GOOGLE_CLIENT_SECRET")),
            "connected": drive_configured(), "folder_id": DRIVE["folder_id"]}


@api.get("/drive/auth-url")
async def drive_auth_url(redirect: str, _=Depends(admin_only)):
    from urllib.parse import urlencode
    if not os.environ.get("GOOGLE_CLIENT_ID"):
        raise HTTPException(400, "Falta GOOGLE_CLIENT_ID")
    state = new_id()
    redirect_uri = redirect.rstrip("/") + "/api/drive/callback"
    await db.oauth_states.insert_one({"state": state, "redirect_uri": redirect_uri, "created_at": now_iso()})
    q = urlencode({"client_id": os.environ["GOOGLE_CLIENT_ID"], "redirect_uri": redirect_uri, "response_type": "code",
                   "scope": DRIVE_SCOPE, "access_type": "offline", "prompt": "consent", "state": state})
    return {"url": f"https://accounts.google.com/o/oauth2/v2/auth?{q}", "redirect_uri": redirect_uri}


@api.get("/drive/callback", include_in_schema=False)
async def drive_callback(code: str = "", state: str = "", error: str = ""):
    from fastapi.responses import HTMLResponse
    import requests as rq
    st = await db.oauth_states.find_one_and_delete({"state": state})
    page = lambda msg: HTMLResponse(f"<html><body style='font-family:sans-serif;background:#0F3A78;color:#fff;padding:40px;text-align:center'><h1>GRUPO PONUS</h1><h2>{msg}</h2><p>Ya puedes cerrar esta ventana y volver a la app.</p></body></html>")
    if error or not st or not code:
        return page(f"No se pudo conectar Google Drive {error}")
    r = await run_in_threadpool(lambda: rq.post("https://oauth2.googleapis.com/token", data={
        "code": code, "client_id": os.environ["GOOGLE_CLIENT_ID"], "client_secret": os.environ["GOOGLE_CLIENT_SECRET"],
        "redirect_uri": st["redirect_uri"], "grant_type": "authorization_code"}, timeout=30))
    tok = r.json()
    if "refresh_token" not in tok:
        logger.error("drive token exchange failed: %s", tok.get("error"))
        return page("Google no devolvió autorización. Inténtalo de nuevo.")
    DRIVE["refresh_token"] = tok["refresh_token"]
    if not DRIVE["folder_id"]:
        DRIVE["folder_id"] = await run_in_threadpool(drive_create_folder)
    await db.settings.update_one({"key": "drive"}, {"$set": {"key": "drive", "refresh_token": DRIVE["refresh_token"],
                                                             "folder_id": DRIVE["folder_id"], "updated_at": now_iso()}}, upsert=True)
    return page("Google Drive conectado correctamente")


def drive_upload(name, mime, data):
    from googleapiclient.http import MediaIoBaseUpload
    meta = {"name": name, "mimeType": mime}
    if DRIVE["folder_id"]:
        meta["parents"] = [DRIVE["folder_id"]]
    media = MediaIoBaseUpload(io.BytesIO(data), mimetype=mime, resumable=True)
    return drive_service().files().create(body=meta, media_body=media, fields="id", supportsAllDrives=True).execute()["id"]


def drive_download(fid):
    from googleapiclient.http import MediaIoBaseDownload
    req = drive_service().files().get_media(fileId=fid, supportsAllDrives=True)
    buf = io.BytesIO()
    dl = MediaIoBaseDownload(buf, req)
    done = False
    while not done:
        _, done = dl.next_chunk()
    buf.seek(0)
    return buf


def drive_delete(fid):
    try:
        drive_service().files().delete(fileId=fid, supportsAllDrives=True).execute()
    except Exception:
        logger.warning("could not delete drive file %s", fid)


async def purge_files(q):
    """Remove files from Google Drive and the database."""
    for f in await db.files.find(q, {"_id": 0, "id": 1, "drive_id": 1}).to_list(100000):
        if f.get("drive_id"):
            await run_in_threadpool(drive_delete, f["drive_id"])
    await db.files.delete_many(q)


ALLOWED_MIME = ("image/", "application/pdf")
MAX_BYTES = 20 * 1024 * 1024


async def store_file(u, file: UploadFile, scope: str, truck_id: Optional[str] = None, kind: str = "otro"):
    mime = file.content_type or "application/octet-stream"
    if not mime.startswith(ALLOWED_MIME):
        raise HTTPException(415, "Solo se permiten imágenes o PDF")
    data = await file.read()
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Archivo demasiado grande (máx 20 MB)")
    if not drive_configured():
        raise HTTPException(503, "Google Drive aún no está configurado")
    safe = re.sub(r"[^A-Za-z0-9._ -]", "_", Path(file.filename or "archivo").name)[:150] or "archivo"
    try:
        drive_id = await run_in_threadpool(drive_upload, f"PONUS_{scope}_{safe}", mime, data)
    except Exception as e:
        logger.exception("drive upload")
        raise HTTPException(502, f"Error subiendo a Google Drive: {e}")
    doc = {"id": new_id(), "drive_id": drive_id, "name": safe, "mime": mime, "size": len(data), "scope": scope,
           "truck_id": truck_id, "kind": kind, "owner_id": u["id"], "created_at": now_iso(), "deleted": False}
    await db.files.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.post("/files")
async def upload_file(file: UploadFile = File(...), scope: str = Form("private"), u=Depends(current_user)):
    scope = "incident" if scope == "incident" else "private"
    return await store_file(u, file, scope)


@api.get("/files/{fid}")
async def get_file(fid: str, u=Depends(current_user)):
    f = await db.files.find_one({"id": fid, "deleted": False}, {"_id": 0})
    if not f:
        raise HTTPException(404, "Archivo no encontrado")
    if f["scope"] != "truck" and u["role"] != "admin" and f["owner_id"] != u["id"]:
        raise HTTPException(403, "Sin acceso")
    buf = await run_in_threadpool(drive_download, f["drive_id"])
    return StreamingResponse(buf, media_type=f["mime"], headers={"Content-Disposition": f'inline; filename="{f["name"]}"'})


@api.get("/files/{fid}/data")
async def get_file_data(fid: str, u=Depends(current_user)):
    """File as base64 data URI, used to embed fuel ticket photos in printed PDFs."""
    f = await db.files.find_one({"id": fid, "deleted": False}, {"_id": 0})
    if not f:
        raise HTTPException(404, "Archivo no encontrado")
    if f["scope"] != "truck" and u["role"] != "admin" and f["owner_id"] != u["id"]:
        raise HTTPException(403, "Sin acceso")
    if not f["mime"].startswith("image/"):
        return {"id": fid, "mime": f["mime"], "name": f["name"], "data_uri": None}
    buf = await run_in_threadpool(drive_download, f["drive_id"])
    return {"id": fid, "mime": f["mime"], "name": f["name"], "data_uri": f"data:{f['mime']};base64,{base64.b64encode(buf.getvalue()).decode()}"}


# ---------------- Trucks ----------------
class TruckIn(BaseModel):
    plate: str
    brand: str = ""
    model: str = ""
    year: Optional[int] = None
    km_current: int = 0
    itv_expiry: Optional[str] = None
    insurance_expiry: Optional[str] = None
    tachograph_expiry: Optional[str] = None
    extinguisher_expiry: Optional[str] = None
    tyre_size: str = ""
    maintenance_last_km: int = 0
    maintenance_interval_km: int = 30000
    maintenance_next_date: Optional[str] = None
    notes: str = ""
    track_hours: bool = True
    track_hours: bool = True


def truck_checks(t):
    """Documents turn red 30 days before they expire (same moment the expiry notice is sent)."""
    today = today_es()
    limit = (today + timedelta(days=30)).isoformat()
    checks = []
    for key, label in [("itv_expiry", "ITV"), ("insurance_expiry", "Seguro"), ("tachograph_expiry", "Tacógrafo"),
                       ("extinguisher_expiry", "Extintores"), ("maintenance_next_date", "Mantenimiento (fecha)")]:
        v = t.get(key)
        ok = bool(v) and (v > limit if key != "maintenance_next_date" else v >= today.isoformat())
        checks.append({"key": key, "label": label, "value": v or "Sin fecha", "ok": ok})
    next_km = (t.get("maintenance_last_km") or 0) + (t.get("maintenance_interval_km") or 0)
    km = t.get("km_current") or 0
    checks.append({"key": "maintenance_km", "label": "Mantenimiento (km)",
                   "value": f"{km:,} / {next_km:,} km".replace(",", "."), "ok": km < next_km})
    return checks


def truck_out(t):
    t = {k: v for k, v in t.items() if k != "_id"}
    t["checks"] = truck_checks(t)
    # an expired insurance does not send the truck to "Camiones a revisar" (it still shows on the truck and sends the expiry notice)
    t["all_ok"] = all(c["ok"] for c in t["checks"] if c["key"] != "insurance_expiry")
    return t


@api.get("/trucks")
async def list_trucks(mine: bool = False, u=Depends(current_user)):
    q = {"active": True}
    if u["role"] != "admin" or mine:
        # During an open shift a driver only sees the truck he clocked in with (avoids reporting on the wrong truck)
        open_shift = await db.shifts.find_one({"user_id": u["id"], "status": "open"}, {"truck_id": 1})
        if open_shift:
            q["id"] = open_shift["truck_id"]
    ts = await db.trucks.find(q, {"_id": 0}).sort("plate", 1).to_list(1000)
    return [truck_out(t) for t in ts]


@api.get("/trucks/{tid}")
async def get_truck(tid: str, _=Depends(current_user)):
    t = await db.trucks.find_one({"id": tid}, {"_id": 0})
    if not t:
        raise HTTPException(404, "Camión no encontrado")
    out = truck_out(t)
    out["documents"] = await db.files.find({"truck_id": tid, "scope": "truck", "deleted": False}, {"_id": 0}).sort("created_at", -1).to_list(500)
    out["pending_dates"] = await db.truck_date_requests.find({"truck_id": tid, "status": "pending"}, {"_id": 0}).sort("created_at", 1).to_list(100)
    return out


EXPIRY_FIELDS = {"itv_expiry": "ITV", "insurance_expiry": "Seguro", "tachograph_expiry": "Tacógrafo",
                 "extinguisher_expiry": "Extintores", "maintenance_next_date": "Próximo mantenimiento"}


class DateProposalIn(BaseModel):
    field: str
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


@api.post("/trucks/{tid}/date-requests")
async def propose_truck_date(tid: str, body: DateProposalIn, u=Depends(current_user)):
    """Drivers propose an expiry date; it only applies once an admin approves it."""
    t = await db.trucks.find_one({"id": tid, "active": True})
    if not t:
        raise HTTPException(404, "Camión no encontrado")
    if body.field not in EXPIRY_FIELDS:
        raise HTTPException(400, "Tipo de fecha no válido")
    name = f'{u["name"]} {u.get("surname", "")}'.strip()
    doc = {"id": new_id(), "truck_id": tid, "plate": t["plate"], "field": body.field, "label": EXPIRY_FIELDS[body.field], "date": body.date,
           "user_id": u["id"], "user_name": name, "status": "pending", "created_at": now_iso()}
    await db.truck_date_requests.insert_one(doc)
    await notify("admin", f"Fecha propuesta · {t['plate']}", f"{name}: {doc['label']} {body.date[8:]}/{body.date[5:7]}/{body.date[:4]} (pendiente de aprobar)", "truck_date", tid)
    doc.pop("_id", None)
    return doc


class TruckDateDecide(BaseModel):
    approve: bool


@api.post("/truck-date-requests/{rid}/decide")
async def decide_truck_date(rid: str, body: TruckDateDecide, a=Depends(admin_only)):
    r = await db.truck_date_requests.find_one({"id": rid, "status": "pending"}, {"_id": 0})
    if not r:
        raise HTTPException(404, "Solicitud no encontrada")
    status = "approved" if body.approve else "rejected"
    await db.truck_date_requests.update_one({"id": rid}, {"$set": {"status": status, "decided_by": a["id"], "decided_at": now_iso()}})
    if body.approve:
        await db.trucks.update_one({"id": r["truck_id"]}, {"$set": {r["field"]: r["date"]}})
    await notify(r["user_id"], f"Fecha {'aprobada' if body.approve else 'rechazada'} · {r['plate']}", f"{r['label']}: {r['date'][8:]}/{r['date'][5:7]}/{r['date'][:4]}", "truck_date", r["truck_id"])
    return {"ok": True, "status": status}


@api.post("/trucks")
async def create_truck(body: TruckIn, _=Depends(admin_only)):
    plate = body.plate.strip().upper()
    if await db.trucks.find_one({"plate": plate, "active": True}):
        raise HTTPException(409, "Ya existe un camión con esa matrícula")
    doc = body.model_dump()
    doc.update({"id": new_id(), "plate": plate, "active": True, "created_at": now_iso()})
    await db.trucks.insert_one(doc)
    return truck_out(doc)


class TyreSizeIn(BaseModel):
    tyre_size: str = Field(default="", max_length=60)


@api.put("/trucks/{tid}/tyre-size")
async def update_tyre_size(tid: str, body: TyreSizeIn, _=Depends(admin_only)):
    r = await db.trucks.update_one({"id": tid, "active": True}, {"$set": {"tyre_size": body.tyre_size.strip().upper()}})
    if not r.matched_count:
        raise HTTPException(404, "Camión no encontrado")
    return {"ok": True, "tyre_size": body.tyre_size.strip().upper()}


@api.put("/trucks/{tid}")
async def update_truck(tid: str, body: TruckIn, _=Depends(admin_only)):
    upd = body.model_dump()
    upd["plate"] = body.plate.strip().upper()
    r = await db.trucks.update_one({"id": tid}, {"$set": upd})
    if not r.matched_count:
        raise HTTPException(404, "Camión no encontrado")
    return truck_out(await db.trucks.find_one({"id": tid}, {"_id": 0}))


@api.delete("/trucks/{tid}")
async def delete_truck(tid: str, _=Depends(admin_only)):
    """Permanently delete a truck with its incidents, documents and checklists. Shifts keep the plate for the route sheets."""
    if not await db.trucks.find_one({"id": tid}):
        raise HTTPException(404, "Camión no encontrado")
    if await db.shifts.find_one({"truck_id": tid, "status": "open"}):
        raise HTTPException(400, "Hay un chófer con la jornada abierta en este camión. Bórralo cuando la cierre.")
    incs = await db.incidents.find({"truck_id": tid}, {"_id": 0, "id": 1, "photo_ids": 1}).to_list(10000)
    fids = [f for i in incs for f in i.get("photo_ids", [])] + await db.files.distinct("id", {"truck_id": tid})
    await purge_files({"id": {"$in": fids}})
    await db.notifications.delete_many({"ref": {"$in": [i["id"] for i in incs] + [tid]}})
    await db.expiry_alerts.delete_many({"key": {"$regex": f"^{re.escape(tid)}:"}})
    await db.incidents.delete_many({"truck_id": tid})
    await db.checklists.delete_many({"truck_id": tid})
    await db.truck_date_requests.delete_many({"truck_id": tid})
    await db.trucks.delete_one({"id": tid})
    return {"ok": True}


@api.post("/trucks/{tid}/documents")
async def upload_truck_doc(tid: str, file: UploadFile = File(...), kind: str = Form("otro"), u=Depends(admin_only)):
    if not await db.trucks.find_one({"id": tid}):
        raise HTTPException(404, "Camión no encontrado")
    return await store_file(u, file, "truck", tid, kind)


@api.delete("/files/{fid}")
async def delete_file(fid: str, _=Depends(admin_only)):
    await db.files.update_one({"id": fid}, {"$set": {"deleted": True}})
    return {"ok": True}


# ---------------- Notifications ----------------
async def notify(target, title, body, kind="info", ref=None, link=None):
    """`link` = app screen opened when the notification is tapped."""
    await db.notifications.insert_one({"id": new_id(), "target": target, "title": title, "body": body, "kind": kind,
                                       "ref": ref, "link": link, "read": False, "created_at": now_iso()})


@api.post("/notifications/{nid}/read")
async def read_notification(nid: str, u=Depends(current_user)):
    n = await db.notifications.find_one({**notif_query(u), "id": nid})
    if n and n["target"] == "admin":
        await db.notifications.update_one({"id": nid}, {"$addToSet": {"read_by": u["id"]}})
    elif n:
        await db.notifications.update_one({"id": nid}, {"$set": {"read": True}})
    return {"ok": True}


def notif_query(u):
    """Shared "admin" notifications are read/deleted per admin (read_by / deleted_by), so one admin never clears them for others."""
    targets = [u["id"]] + (["admin"] if u["role"] == "admin" else [])
    return {"target": {"$in": targets}, "deleted_by": {"$ne": u["id"]}}


def unread_query(u):
    return {**notif_query(u), "read": False, "read_by": {"$ne": u["id"]}}


@api.get("/notifications")
async def list_notifications(u=Depends(current_user)):
    items = await db.notifications.find(notif_query(u), {"_id": 0}).sort("created_at", -1).to_list(200)
    for n in items:
        n["read"] = n.get("read") or u["id"] in n.pop("read_by", [])
        n.pop("deleted_by", None)
    unread = await db.notifications.count_documents(unread_query(u))
    return {"items": items, "unread": unread}


@api.post("/notifications/read-all")
async def read_all(u=Depends(current_user)):
    await db.notifications.update_many({**notif_query(u), "target": u["id"]}, {"$set": {"read": True}})
    await db.notifications.update_many({**notif_query(u), "target": "admin"} if u["role"] == "admin" else {"id": None}, {"$addToSet": {"read_by": u["id"]}})
    return {"ok": True}


@api.delete("/notifications/{nid}")
async def delete_notification(nid: str, u=Depends(current_user)):
    n = await db.notifications.find_one({**notif_query(u), "id": nid})
    if not n:
        raise HTTPException(404, "Notificación no encontrada")
    if n["target"] == "admin":
        await db.notifications.update_one({"id": nid}, {"$addToSet": {"deleted_by": u["id"]}})
    else:
        await db.notifications.delete_one({"id": nid})
    return {"ok": True}


@api.delete("/notifications")
async def delete_read_notifications(u=Depends(current_user)):
    r = await db.notifications.delete_many({**notif_query(u), "target": u["id"], "read": True})
    n = 0
    if u["role"] == "admin":
        n = (await db.notifications.update_many({**notif_query(u), "target": "admin", "$or": [{"read": True}, {"read_by": u["id"]}]},
                                                {"$addToSet": {"deleted_by": u["id"]}})).modified_count
    return {"ok": True, "deleted": r.deleted_count + n}


# ---------------- Calendar ----------------
def easter(y):
    a = y % 19; b = y // 100; c = y % 100; d = b // 4; e = b % 4; f = (b + 8) // 25; g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30; i = c // 4; k = c % 4; l_ = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l_) // 451; month = (h + l_ - 7 * m + 114) // 31; day = ((h + l_ - 7 * m + 114) % 31) + 1
    return date(y, month, day)


def holidays_for(y):
    e = easter(y)
    nat = [((1, 1), "Año Nuevo"), ((1, 6), "Epifanía del Señor"), ((5, 1), "Fiesta del Trabajo"), ((8, 15), "Asunción de la Virgen"),
           ((10, 12), "Fiesta Nacional de España"), ((11, 1), "Todos los Santos"), ((12, 6), "Día de la Constitución"),
           ((12, 8), "Inmaculada Concepción"), ((12, 25), "Navidad")]
    out = [{"date": date(y, m, d).isoformat(), "name": n, "scope": "nacional"} for (m, d), n in nat]
    out.append({"date": (e - timedelta(days=2)).isoformat(), "name": "Viernes Santo", "scope": "nacional"})
    out.append({"date": (e - timedelta(days=3)).isoformat(), "name": "Jueves Santo", "scope": "galicia"})
    out.append({"date": date(y, 5, 17).isoformat(), "name": "Día das Letras Galegas", "scope": "galicia"})
    out.append({"date": date(y, 7, 25).isoformat(), "name": "Día Nacional de Galicia", "scope": "galicia"})
    return sorted(out, key=lambda x: x["date"])


@api.get("/holidays")
async def get_holidays(year: int):
    return holidays_for(year)


def month_bounds(month: str):
    if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month or ""):
        raise HTTPException(400, "Mes no válido (AAAA-MM)")
    y, m = map(int, month.split("-"))
    last = pycal.monthrange(y, m)[1]
    return y, m, f"{month}-01", f"{month}-{last:02d}", last


def build_summary(entries, month):
    y, m, _, _, last = month_bounds(month)
    hol = {h["date"] for h in holidays_for(y)}
    counts = {t: 0 for t in DAY_TYPES}
    for e in entries:
        # Saturdays and Sundays don't count as working days (only real attendance on a weekend counts)
        pass
        counts[e["type"]] = counts.get(e["type"], 0) + 1
    working = sum(1 for d in range(1, last + 1) if date(y, m, d).weekday() < 5 and date(y, m, d).isoformat() not in hol)
    absences = counts["baja"] + counts["baja_medica"] + counts["otros"]  # vacations are not absences
    return {"counts": counts, "worked": counts["asistencia"], "absences": absences, "working_days": working,
            "km": 0}


async def calendar_for(uid: str, month: str):
    y, _, start, end, _ = month_bounds(month)
    entries = await db.day_entries.find({"user_id": uid, "date": {"$gte": start, "$lte": end}}, {"_id": 0}).to_list(100)
    shifts = with_times(await db.shifts.find({"user_id": uid, "date": {"$gte": start, "$lte": end}}, {"_id": 0}).sort("started_at", 1).to_list(500))
    smap = {}
    for s in shifts:
        smap.setdefault(s["date"], []).append(s)
    for e in entries:
        e["shifts"] = smap.get(e["date"], [])
    summary = build_summary(entries, month)
    summary["km"] = sum((s.get("end_km") or s["start_km"]) - s["start_km"] for s in shifts)
    user = await db.users.find_one({"id": uid}, {"_id": 0})
    hols = [h for h in holidays_for(y) if start <= h["date"] <= end]
    return {"user": public_user(user), "entries": entries, "holidays": hols, "summary": summary}


@api.get("/calendar/all")
async def get_calendar_all(month: str, _=Depends(admin_only)):
    month_bounds(month)
    users = await db.users.find({"active": True}, {"_id": 0, "id": 1}).sort("name", 1).to_list(1000)
    return [await calendar_for(u["id"], month) for u in users]


@api.get("/calendar/year-summary")
async def year_summary(year: int = Query(ge=2000, le=2100), user_id: Optional[str] = None, u=Depends(current_user)):
    uid = resolve_user_id(u, user_id)
    start, end = f"{year}-01-01", f"{year}-12-31"
    entries = await db.day_entries.find({"user_id": uid, "date": {"$gte": start, "$lte": end}}, {"_id": 0, "type": 1, "date": 1}).to_list(1000)
    shifts = await db.shifts.find({"user_id": uid, "date": {"$gte": start, "$lte": end}}, {"_id": 0, "start_km": 1, "end_km": 1, "fuel_euros": 1}).to_list(2000)
    counts = {t: 0 for t in DAY_TYPES}
    for e in entries:
        pass
        counts[e["type"]] = counts.get(e["type"], 0) + 1
    hol = {h["date"] for h in holidays_for(year)}
    d, working = date(year, 1, 1), 0
    while d.year == year:
        working += d.weekday() < 5 and d.isoformat() not in hol
        d += timedelta(days=1)
    return {"year": year, "counts": counts, "worked": counts["asistencia"], "absences": counts["baja"] + counts["baja_medica"] + counts["otros"],
            "working_days": working, "km": sum((s.get("end_km") or s["start_km"]) - s["start_km"] for s in shifts),
            "fuel_euros": round(sum(s.get("fuel_euros") or 0 for s in shifts), 2)}


@api.get("/calendar")
async def get_calendar(month: str, user_id: Optional[str] = None, u=Depends(current_user)):
    uid = resolve_user_id(u, user_id)
    return await calendar_for(uid, month)


class DayIn(BaseModel):
    user_id: str
    date: str
    end_date: Optional[str] = None
    type: str
    reason: str = ""
    attachment_ids: List[str] = []


def day_range(start: str, end: Optional[str]):
    try:
        d0 = date.fromisoformat(start)
        d1 = date.fromisoformat(end) if end else d0
    except ValueError:
        raise HTTPException(400, "Fecha no válida")
    if d1 < d0:
        raise HTTPException(400, "La fecha 'hasta' es anterior a 'desde'")
    if (d1 - d0).days > 366:
        raise HTTPException(400, "El periodo no puede superar un año")
    return [(d0 + timedelta(days=i)).isoformat() for i in range((d1 - d0).days + 1)]


@api.put("/calendar")
async def set_day(body: DayIn, admin=Depends(admin_only)):
    if body.type not in DAY_TYPES:
        raise HTTPException(400, "Tipo no válido")
    days = day_range(body.date, body.end_date)
    if body.end_date and body.end_date != body.date and body.type != "asistencia":  # periods (vacations, sick leave...) only cover Monday–Friday
        days = [d for d in days if date.fromisoformat(d).weekday() < 5]
        if not days:
            raise HTTPException(400, "Ese periodo solo tiene sábados y domingos")
    for d in days:
        await db.day_entries.update_one({"user_id": body.user_id, "date": d},
                                        {"$set": {"user_id": body.user_id, "date": d, "type": body.type, "reason": body.reason,
                                                  "attachment_ids": body.attachment_ids, "updated_by": admin["id"], "updated_at": now_iso()},
                                         "$setOnInsert": {"id": new_id()}}, upsert=True)
    removed = 0
    if body.type != "asistencia":  # a day that is no longer worked can't keep shifts on the route sheet
        q = {"user_id": body.user_id, "date": {"$in": days}, "status": "closed"}
        trucks = await db.shifts.distinct("truck_id", q)
        removed = (await db.shifts.delete_many(q)).deleted_count
        for tid in trucks:
            await sync_truck_km(tid)
    return {"ok": True, "days": len(days), "shifts_deleted": removed}


@api.delete("/calendar")
async def delete_day(user_id: str, date_: str = Query(..., alias="date"), end: Optional[str] = None, _=Depends(admin_only)):
    """Removing days also removes their closed shifts, so they disappear from the route sheet (explicit admin action)."""
    days = day_range(date_, end)
    r = await db.day_entries.delete_many({"user_id": user_id, "date": {"$in": days}})
    q = {"user_id": user_id, "date": {"$in": days}, "status": "closed"}
    trucks = await db.shifts.distinct("truck_id", q)
    sr = await db.shifts.delete_many(q)
    for tid in trucks:
        await sync_truck_km(tid)
    return {"ok": True, "deleted": r.deleted_count, "shifts_deleted": sr.deleted_count}


async def ensure_unique_shift(user_id, day, truck_id, client_id, exclude_id=None):
    """Same driver, day, truck and company can only appear once on the route sheet."""
    q = {"user_id": user_id, "date": day, "truck_id": truck_id, "client_id": client_id or None}
    if exclude_id:
        q["id"] = {"$ne": exclude_id}
    if await db.shifts.find_one(q):
        raise HTTPException(409, "Ya hay una jornada ese día con el mismo camión y empresa. Modifícala en vez de crear otra.")


@api.delete("/shifts/{sid}")
async def delete_shift(sid: str, _=Depends(admin_only)):
    s = await db.shifts.find_one({"id": sid})
    if not s:
        raise HTTPException(404, "Jornada no encontrada")
    await db.shifts.delete_one({"id": sid})
    await sync_truck_km(s["truck_id"])
    return {"ok": True}


# ---------------- Shifts ----------------
TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


def now_hhmm():
    return datetime.now(ZoneInfo("Europe/Madrid")).strftime("%H:%M")


def iso_hhmm(iso):
    try:
        return datetime.fromisoformat(iso).astimezone(ZoneInfo("Europe/Madrid")).strftime("%H:%M")
    except (TypeError, ValueError):
        return None


def _mins(a, b):
    """Minutes from a to b (HH:MM); past midnight wraps to the next day."""
    ha, ma = map(int, a.split(":"))
    hb, mb = map(int, b.split(":"))
    return ((hb * 60 + mb) - (ha * 60 + ma)) % 1440


def fmt_minutes(m):
    return f"{(m or 0) // 60}:{(m or 0) % 60:02d} h"


def shift_times(s):
    """Start/end time, pause minutes and worked minutes (end - start - pauses), only for Couceiro shifts (others: no hours)."""
    if not is_couceiro(s):
        return {"start_time": None, "end_time": None, "pause_minutes": 0, "worked_minutes": None, "pauses": []}
    manual = bool(s.get("created_by"))  # admin-entered shifts have no real clock-in timestamps
    start = s.get("start_time") or (None if manual else iso_hhmm(s.get("started_at")))
    end = s.get("end_time") or (iso_hhmm(s.get("ended_at")) if s.get("status") == "closed" and not manual else None)
    pause = sum(_mins(p["start"], p["end"]) for p in s.get("pauses") or [] if p.get("start") and p.get("end"))
    worked = max(_mins(start, end) - pause, 0) if start and end else None
    return {"start_time": start, "end_time": end, "pause_minutes": pause, "worked_minutes": worked}


def with_times(shifts):
    return [{**s, **shift_times(s)} for s in shifts]


def check_time(v, label):
    if v and not TIME_RE.match(v):
        raise HTTPException(400, f"{label}: usa el formato HH:MM")


def pause_fields(body):
    """pause_start/pause_end None = leave pauses as they are; both empty = no pause."""
    if body.pause_start is None and body.pause_end is None:
        return {}
    ps, pe = (body.pause_start or "").strip(), (body.pause_end or "").strip()
    if bool(ps) != bool(pe):
        raise HTTPException(400, "Indica el inicio y el fin de la pausa (o deja los dos vacíos)")
    check_time(ps, "Inicio de pausa")
    check_time(pe, "Fin de pausa")
    st, et = (body.start_time or "").strip(), (body.end_time or "").strip()
    if ps and st and et and TIME_RE.match(st) and TIME_RE.match(et) and not (st <= ps <= pe <= et):
        raise HTTPException(400, "La pausa debe estar entre la hora de inicio y la de fin")
    return {"pauses": [{"start": ps, "end": pe}] if ps else [], "paused": False}


def time_fields(body):
    st, et = (body.start_time or "").strip(), (body.end_time or "").strip()
    check_time(st, "Hora de inicio")
    check_time(et, "Hora de fin")
    out = {}
    if body.start_time is not None:
        out["start_time"] = st or None
    if body.end_time is not None:
        out["end_time"] = et or None
    return {**out, **pause_fields(body)}


class ShiftStart(BaseModel):
    truck_id: str
    start_km: int = Field(ge=0)
    client_id: Optional[str] = None
    trailer_plate: Optional[str] = Field(default=None, max_length=20)


# ---------------- Client companies (empresas a las que se da servicio) ----------------
class ClientIn(BaseModel):
    name: str = Field(min_length=1)
    cif: str = ""
    notes: str = ""
    track_hours: bool = True


@api.get("/clients")
async def list_clients(_=Depends(current_user)):
    return await db.clients.find({"active": True}, {"_id": 0}).sort("name", 1).to_list(1000)


@api.post("/clients")
async def create_client(req: Request, _=Depends(admin_only)):
    data = await _read_json(req)
    name = str(data.get("name") or "").strip()
    if not name:
        raise HTTPException(400, "El nombre es obligatorio")
    doc = {"name": name, "cif": str(data.get("cif") or "").strip().upper(), "notes": str(data.get("notes") or "").strip(), "track_hours": bool(data.get("track_hours", True)), "id": new_id(), "active": True, "created_at": now_iso()}
    await db.clients.insert_one(doc)
    doc.pop("_id", None)
    return doc

@api.put("/clients/{cid}")
async def update_client(cid: str, req: Request, _=Depends(admin_only)):
    data = await _read_json(req)
    name = str(data.get("name") or "").strip()
    if not name:
        raise HTTPException(400, "El nombre es obligatorio")
    r = await db.clients.update_one({"id": cid}, {"$set": {"name": name, "cif": str(data.get("cif") or "").strip().upper(), "notes": str(data.get("notes") or "").strip(), "track_hours": bool(data.get("track_hours", True))}})
    if not r.matched_count:
        raise HTTPException(404, "Empresa no encontrada")
    return {"ok": True}

@api.delete("/clients/{cid}")
async def delete_client(cid: str, _=Depends(admin_only)):
    r = await db.clients.update_one({"id": cid, "active": True}, {"$set": {"active": False}})
    if not r.matched_count:
        raise HTTPException(404, "Empresa no encontrada")
    return {"ok": True}


class ShiftEnd(BaseModel):
    end_km: int = Field(ge=0)
    highway: bool
    route: str = Field(min_length=2, max_length=300)
    pallets: int = Field(default=0, ge=0, le=1000)
    toll_euros: Optional[float] = Field(default=None, ge=0, le=2000)
    half_day: bool = False


class ShiftEdit(ShiftEnd):
    start_km: int = Field(ge=0)
    trailer_plate: Optional[str] = Field(default=None, max_length=20)
    client_id: Optional[str] = None
    fuel_liters: Optional[float] = Field(default=None, ge=0, le=5000)
    fuel_euros: Optional[float] = Field(default=None, ge=0, le=10000)
    adblue_liters: Optional[float] = Field(default=None, ge=0, le=500)
    adblue_euros: Optional[float] = Field(default=None, ge=0, le=1000)
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    pause_start: Optional[str] = None
    pause_end: Optional[str] = None


class ShiftManual(ShiftEdit):
    """Shift entered by an admin from the calendar, with the same data a driver records when clocking in and out."""
    user_id: str
    date: str
    truck_id: str
    reason: str = ""


async def shift_client_fields(client_id):
    if not client_id:
        return {"client_id": None, "client_name": ""}
    c = await db.clients.find_one({"id": client_id})
    if not c:
        raise HTTPException(404, "Empresa no encontrada")
    return {"client_id": c["id"], "client_name": c["name"]}


def shift_fuel_fields(s, body):
    """Fuel totals typed by hand replace the refuels with a single one at the end km (kept as-is when unchanged)."""
    if body.fuel_liters is None and body.fuel_euros is None:
        return {}
    liters, euros = round(body.fuel_liters or 0, 2), round(body.fuel_euros or 0, 2)
    if (liters > 0) != (euros > 0):
        raise HTTPException(400, "Indica litros y euros del gasoil (o deja los dos a 0)")
    if s and liters == round(s.get("fuel_liters") or 0, 2) and euros == round(s.get("fuel_euros") or 0, 2):
        return {}
    refuels = [{"km": body.end_km, "liters": liters, "euros": euros, "at": now_iso()}] if liters > 0 else []
    return {"fuel_liters": liters, "fuel_euros": euros, "refuels": refuels}


def adblue_fields(body):
    if body.adblue_liters is None and body.adblue_euros is None:
        return {}
    ad_l, ad_e = round(body.adblue_liters or 0, 2), round(body.adblue_euros or 0, 2)
    if (ad_l > 0) != (ad_e > 0):
        raise HTTPException(400, "Indica litros y euros del AdBlue (o deja los dos a 0)")
    return {"adblue_liters": ad_l, "adblue_euros": ad_e}


def is_couceiro(s):
    """Only shifts for the client Couceiro record working hours and pauses."""
    return "couceiro" in (s.get("client_name") or "").lower()


class RefuelIn(BaseModel):
    km: int = Field(ge=0)
    liters: float = Field(default=0, ge=0, le=2000)
    euros: float = Field(default=0, ge=0, le=5000)
    station: str = Field(default="", max_length=60)
    adblue_liters: Optional[float] = Field(default=None, ge=0, le=500)
    adblue_euros: Optional[float] = Field(default=None, ge=0, le=1000)


def truck_refuels(shifts):
    """All refuels (km, liters) of a set of shifts, sorted by odometer."""
    return sorted(({"km": r["km"], "liters": r["liters"]} for s in shifts for r in s.get("refuels") or [] if r.get("km") and r.get("liters")), key=lambda r: r["km"])


def full_tank_consumption(refuels):
    """Full-tank method: litres refuelled after the first fill divided by km driven between first and last fill (L/100 km)."""
    if len(refuels) < 2 or refuels[-1]["km"] <= refuels[0]["km"]:
        return None
    return round(sum(r["liters"] for r in refuels[1:]) / (refuels[-1]["km"] - refuels[0]["km"]) * 100, 2)


def consumption_by_truck(shifts):
    """Full-tank consumption over several trucks: each truck's own fills, then litres / km combined."""
    liters = km = 0
    for tid in {s["truck_id"] for s in shifts}:
        r = truck_refuels([s for s in shifts if s["truck_id"] == tid])
        if len(r) >= 2 and r[-1]["km"] > r[0]["km"]:
            liters += sum(x["liters"] for x in r[1:])
            km += r[-1]["km"] - r[0]["km"]
    return round(liters / km * 100, 2) if km else None


async def sync_truck_km(truck_id):
    """Truck odometer = km of its most recent shift (so edits to a shift also correct the truck)."""
    last = await db.shifts.find_one({"truck_id": truck_id}, {"_id": 0}, sort=[("date", -1), ("started_at", -1)])
    if last:
        km = max([last.get("end_km") or 0, last["start_km"], *[r.get("km") or 0 for r in last.get("refuels") or []]])
        await db.trucks.update_one({"id": truck_id}, {"$set": {"km_current": km}})


@api.get("/shifts")
async def list_shifts(month: str, user_id: Optional[str] = None, u=Depends(current_user)):
    uid = resolve_user_id(u, user_id)
    _, _, start, end, _ = month_bounds(month)
    shifts = await db.shifts.find({"user_id": uid, "date": {"$gte": start, "$lte": end}}, {"_id": 0}).sort("started_at", 1).to_list(500)
    user = await db.users.find_one({"id": uid}, {"_id": 0})
    return {"user": public_user(user), "shifts": with_times(shifts)}


@api.get("/shifts/all")
async def list_shifts_all(month: str, _=Depends(admin_only)):
    _, _, start, end, _ = month_bounds(month)
    users = await db.users.find({"active": True}, {"_id": 0}).sort("name", 1).to_list(1000)
    out = []
    for us in users:
        shifts = await db.shifts.find({"user_id": us["id"], "date": {"$gte": start, "$lte": end}}, {"_id": 0}).sort("started_at", 1).to_list(500)
        out.append({"user": public_user(us), "shifts": with_times(shifts)})
    return out


@api.get("/shifts/current")
async def current_shift(u=Depends(current_user)):
    s = await db.shifts.find_one({"user_id": u["id"], "status": "open"}, {"_id": 0})
    if s:
        recent = await db.shifts.find({"truck_id": s["truck_id"]}, {"_id": 0, "refuels": 1}).sort("date", -1).to_list(400)
        s["consumption"] = full_tank_consumption(truck_refuels(recent))
        month = s["date"][:7]
        done = await db.shifts.find({"user_id": u["id"], "status": "closed", "date": {"$gte": f"{month}-01", "$lte": f"{month}-31"}}, {"_id": 0, "date": 1, "start_km": 1, "end_km": 1}).to_list(500)
        days = {x["date"] for x in done}
        s["month_avg_km"] = round(sum(x["end_km"] - x["start_km"] for x in done) / len(days)) if days else None
        s.update(shift_times(s))
    return s


@api.get("/shifts/last-trailer")
async def last_trailer(u=Depends(current_user)):
    """Defaults for clocking in and refuelling: last truck, last trailer, trailers used before and last fuel station."""
    last = await db.shifts.find_one({"user_id": u["id"]}, {"_id": 0, "trailer_plate": 1, "truck_id": 1}, sort=[("started_at", -1)])
    trailers = [p for p in await db.shifts.distinct("trailer_plate", {"trailer_plate": {"$nin": [None, ""]}})]
    return {"trailer_plate": (last or {}).get("trailer_plate"), "truck_id": (last or {}).get("truck_id"),
            "trailers": sorted(trailers), "station": u.get("last_station") or ""}


@api.get("/shifts/today")
async def shifts_today(_=Depends(admin_only)):
    return with_times(await db.shifts.find({"date": today_es().isoformat()}, {"_id": 0}).sort("started_at", 1).to_list(1000))


@api.put("/shifts/{sid}")
async def edit_shift(sid: str, body: ShiftEdit, u=Depends(current_user)):
    """Driver (own shifts) or admin can correct a closed shift; the truck odometer follows the change."""
    s = await db.shifts.find_one({"id": sid}, {"_id": 0})
    if not s or (u["role"] != "admin" and s["user_id"] != u["id"]):
        raise HTTPException(404, "Jornada no encontrada")
    if s["status"] != "closed":
        raise HTTPException(400, "Cierra la jornada antes de modificarla")
    if body.end_km < body.start_km:
        raise HTTPException(400, "Los km finales no pueden ser menores que los iniciales")
    await ensure_unique_shift(s["user_id"], s["date"], s["truck_id"], body.client_id, sid)
    upd = {"start_km": body.start_km, "end_km": body.end_km, "highway": body.highway, "route": body.route.strip(), "pallets": body.pallets,
           "trailer_plate": (body.trailer_plate or "").strip().upper() or None,
           "toll_euros": body.toll_euros if body.highway else None, "half_day": body.half_day, "edited_at": now_iso(), "edited_by": u["id"],
           **(await shift_client_fields(body.client_id)), **shift_fuel_fields(s, body), **adblue_fields(body), **time_fields(body)}
    await db.shifts.update_one({"id": sid}, {"$set": upd})
    await sync_truck_km(s["truck_id"])
    out = {**s, **upd}
    return {**out, **shift_times(out)}


@api.post("/shifts/manual")
async def create_manual_shift(body: ShiftManual, admin=Depends(admin_only)):
    """Admin records a whole (closed) shift for a driver on a given day, so it shows on the route sheet."""
    try:
        d = date.fromisoformat(body.date)
    except ValueError:
        raise HTTPException(400, "Fecha no válida")
    if d > today_es():
        raise HTTPException(400, "No se pueden registrar jornadas de días futuros")
    if body.end_km < body.start_km:
        raise HTTPException(400, "Los km finales no pueden ser menores que los iniciales")
    us = await db.users.find_one({"id": body.user_id, "active": True})
    if not us:
        raise HTTPException(404, "Empleado no encontrado")
    t = await db.trucks.find_one({"id": body.truck_id, "active": True})
    if not t:
        raise HTTPException(404, "Camión no encontrado")
    await ensure_unique_shift(us["id"], body.date, t["id"], body.client_id)
    doc = {"id": new_id(), "user_id": us["id"], "user_name": f'{us["name"]} {us.get("surname", "")}'.strip(), "truck_id": t["id"], "plate": t["plate"],
           "trailer_plate": (body.trailer_plate or "").strip().upper() or None, "date": body.date, "start_km": body.start_km, "end_km": body.end_km,
           "status": "closed", "started_at": f"{body.date}T06:00:00+00:00", "ended_at": f"{body.date}T16:00:00+00:00",
           "highway": body.highway, "route": body.route.strip(), "pallets": body.pallets, "toll_euros": body.toll_euros if body.highway else None,
           "half_day": body.half_day, "fuel_liters": 0, "fuel_euros": 0, "refuels": [], "pauses": [], "created_by": admin["id"],
           **(await shift_client_fields(body.client_id)), **shift_fuel_fields(None, body), **adblue_fields(body), **time_fields(body)}
    await db.shifts.insert_one(doc)
    await db.day_entries.update_one({"user_id": us["id"], "date": body.date},
                                    {"$set": {"type": "asistencia", "reason": body.reason.strip() or "Jornada registrada por administración",
                                              "updated_by": admin["id"], "updated_at": now_iso()},
                                     "$setOnInsert": {"id": new_id(), "user_id": us["id"], "date": body.date, "attachment_ids": []}},
                                    upsert=True)
    await sync_truck_km(t["id"])
    doc.pop("_id", None)
    return doc


@api.post("/shifts/start")
async def start_shift(body: ShiftStart, u=Depends(current_user)):
    if await db.shifts.find_one({"user_id": u["id"], "status": "open"}):
        raise HTTPException(400, "Ya tienes una jornada abierta")
    if not public_user(u)["can_clock"]:
        raise HTTPException(403, "Tu usuario es solo de administración y no ficha")
    p = await pending_checklist(u["id"])
    if p and p["overdue"]:
        raise HTTPException(409, "CHECKLIST: Antes de empezar, cubre el checklist de la semana pasada")
    t = await db.trucks.find_one({"id": body.truck_id, "active": True})
    if not t:
        raise HTTPException(404, "Camión no encontrado")
    today = today_es().isoformat()
    client = None
    if body.client_id:
        client = await db.clients.find_one({"id": body.client_id, "active": True})
        if not client:
            raise HTTPException(404, "Empresa no encontrada")
    elif await db.clients.count_documents({"active": True}):
        raise HTTPException(400, "Selecciona la empresa para la que trabajas hoy")
    doc = {"id": new_id(), "user_id": u["id"], "user_name": f'{u["name"]} {u.get("surname", "")}'.strip(), "truck_id": t["id"],
           "client_id": client["id"] if client else None, "client_name": client["name"] if client else "",
           "plate": t["plate"], "trailer_plate": (body.trailer_plate or "").strip().upper() or None, "date": today, "start_km": body.start_km, "end_km": None, "status": "open", "started_at": now_iso(),
           "start_time": now_hhmm(), "pauses": [], "paused": False, "fuel_euros": 0, "refuels": []}
    await db.shifts.insert_one(doc)
    await db.day_entries.update_one({"user_id": u["id"], "date": today},
                                    {"$setOnInsert": {"id": new_id(), "user_id": u["id"], "date": today, "type": "asistencia",
                                                      "reason": "Jornada fichada", "attachment_ids": []}}, upsert=True)
    if body.start_km > (t.get("km_current") or 0):
        await db.trucks.update_one({"id": t["id"]}, {"$set": {"km_current": body.start_km}})
    doc.pop("_id", None)
    return doc


@api.post("/shifts/fuel")
async def add_refuel(body: RefuelIn, u=Depends(current_user)):
    """Add a refuel (km, litres, euros) to the open shift at any moment; totals accumulate in fuel_euros / fuel_liters."""
    s = await db.shifts.find_one({"user_id": u["id"], "status": "open"}, {"_id": 0})
    if not s:
        raise HTTPException(400, "Inicia la jornada para anotar un repostaje")
    if body.km < s["start_km"]:
        raise HTTPException(400, "Los km del repostaje no pueden ser menores que los km de inicio de la jornada")
    euros, liters = round(body.euros, 2), round(body.liters, 2)
    ad_l, ad_e = round(body.adblue_liters or 0, 2), round(body.adblue_euros or 0, 2)
    if (ad_l > 0) != (ad_e > 0):
        raise HTTPException(400, "Indica litros y euros del AdBlue (o deja los dos vacíos)")
    if (liters > 0) != (euros > 0):
        raise HTTPException(400, "Indica litros y euros del gasoil (o deja los dos vacíos)")
    if not liters and not ad_l:  # diesel, AdBlue or both
        raise HTTPException(400, "Indica el gasoil, el AdBlue o los dos")
    station = body.station.strip()
    refuel = {"km": body.km, "liters": liters, "euros": euros, "station": station or None, "at": now_iso(),
              **({"adblue_liters": ad_l, "adblue_euros": ad_e} if ad_l else {})}
    if station:  # remembered for the next refuel
        await db.users.update_one({"id": u["id"]}, {"$set": {"last_station": station}})
    out = await db.shifts.find_one_and_update({"id": s["id"]}, {"$inc": {"fuel_euros": euros, "fuel_liters": liters, "adblue_liters": ad_l, "adblue_euros": ad_e},
                                                                "$push": {"refuels": refuel}},
                                              projection={"_id": 0}, return_document=True)
    await db.trucks.update_one({"id": s["truck_id"], "km_current": {"$lt": body.km}}, {"$set": {"km_current": body.km}})
    return out


@api.post("/shifts/end")
async def end_shift(body: ShiftEnd, u=Depends(current_user)):
    s = await db.shifts.find_one({"user_id": u["id"], "status": "open"}, {"_id": 0})
    if not s:
        raise HTTPException(400, "No tienes jornada abierta")
    if body.end_km < s["start_km"]:
        raise HTTPException(400, "Los km finales no pueden ser menores que los iniciales")
    if today_es().weekday() >= 4:  # Friday (or weekend): this week's checklist is mandatory
        p = await pending_checklist(u["id"])
        if p:
            raise HTTPException(409, "CHECKLIST: Cubre el checklist semanal antes de cerrar la jornada")
    extra = {"fuel_euros": s.get("fuel_euros") or 0, "highway": body.highway, "route": body.route.strip(), "pallets": body.pallets,
             "toll_euros": body.toll_euros if body.highway else None, "half_day": body.half_day, "end_time": now_hhmm(), "paused": False}
    if s.get("paused"):  # ending while paused closes the pause now
        pauses = s.get("pauses") or []
        if pauses and not pauses[-1].get("end"):
            pauses[-1]["end"] = extra["end_time"]
        extra["pauses"] = pauses
    await db.shifts.update_one({"id": s["id"]}, {"$set": {"end_km": body.end_km, "status": "closed", "ended_at": now_iso(), **extra}})
    t = await db.trucks.find_one({"id": s["truck_id"]})
    if t and body.end_km > (t.get("km_current") or 0):
        await db.trucks.update_one({"id": t["id"]}, {"$set": {"km_current": body.end_km}})
    s.update({"end_km": body.end_km, "status": "closed", **extra})
    return {**s, **shift_times(s)}


@api.post("/shifts/pause")
async def pause_shift(u=Depends(current_user)):
    """Split shift: stop the clock (the pause is not counted as worked time)."""
    s = await db.shifts.find_one({"user_id": u["id"], "status": "open"}, {"_id": 0})
    if not s:
        raise HTTPException(400, "No tienes jornada abierta")
    if s.get("paused"):
        raise HTTPException(400, "La jornada ya está en pausa")
    if not is_couceiro(s):
        raise HTTPException(400, "La pausa de jornada solo está disponible para Couceiro")
    await db.shifts.update_one({"id": s["id"]}, {"$set": {"paused": True}, "$push": {"pauses": {"start": now_hhmm(), "end": None}}})
    return {"ok": True}


@api.post("/shifts/resume")
async def resume_shift(u=Depends(current_user)):
    s = await db.shifts.find_one({"user_id": u["id"], "status": "open"}, {"_id": 0})
    if not s or not s.get("paused"):
        raise HTTPException(400, "La jornada no está en pausa")
    pauses = s.get("pauses") or []
    if pauses and not pauses[-1].get("end"):
        pauses[-1]["end"] = now_hhmm()
        if pauses[-1]["end"] == pauses[-1]["start"]:  # paused by mistake: don't keep a 0-minute pause
            pauses.pop()
    await db.shifts.update_one({"id": s["id"]}, {"$set": {"paused": False, "pauses": pauses}})
    return {"ok": True}


# ---------------- Requests (vacaciones / días libres) ----------------
REQ_LABEL = {"vacaciones": "Vacaciones", "vacaciones_ant": "Vacaciones año anterior", "dia_libre": "Día libre",
             "asuntos_propios": "Asuntos propios", "permisos": "Permisos", "baja": "Baja laboral", "baja_medica": "Baja médica", "otros": "Otros"}


class RequestIn(BaseModel):
    type: str
    start_date: str
    end_date: str
    reason: str = ""
    attachment_ids: List[str] = []


class DecideIn(BaseModel):
    approve: bool
    note: str = ""


@api.post("/requests")
async def create_request(body: RequestIn, u=Depends(current_user)):
    if body.type not in REQ_TYPES:
        raise HTTPException(400, "Tipo no válido")
    try:
        date.fromisoformat(body.start_date)
        date.fromisoformat(body.end_date)
    except ValueError:
        raise HTTPException(400, "Fechas no válidas")
    if body.end_date < body.start_date:
        raise HTTPException(400, "La fecha final es anterior a la inicial")
    name = f'{u["name"]} {u.get("surname", "")}'.strip()
    doc = {**body.model_dump(), "id": new_id(), "user_id": u["id"], "user_name": name, "status": "pending",
           "created_at": now_iso(), "note": ""}
    await db.requests.insert_one(doc)
    await notify("admin", f"Nueva solicitud: {REQ_LABEL[body.type]}", f"{name} · {_fmt(body.start_date)} → {_fmt(body.end_date)}", "request", doc["id"])
    await notify(u["id"], "Solicitud enviada", f"{REQ_LABEL[body.type]} {_fmt(body.start_date)} → {_fmt(body.end_date)} pendiente de aprobación", "request", doc["id"])
    doc.pop("_id", None)
    return doc


@api.get("/requests")
async def list_requests(status: Optional[str] = None, inbox: bool = False, u=Depends(current_user)):
    q = {} if u["role"] == "admin" else {"user_id": u["id"]}
    if status:
        q["status"] = status
    if inbox:
        q["hidden_admin"] = {"$ne": True}
        q["hidden_by"] = {"$ne": u["id"]}
    return await db.requests.find(q, {"_id": 0}).sort("created_at", -1).to_list(500)


async def hide_from_inbox(coll, item_id: str, u):
    """Hides the item only from this admin's inbox; other admins still see it."""
    doc = await coll.find_one({"id": item_id})
    if not doc:
        raise HTTPException(404, "No encontrado")
    if doc["status"] == "pending":
        raise HTTPException(400, "Resuélvela antes de quitarla de la lista")
    await coll.update_one({"id": item_id}, {"$addToSet": {"hidden_by": u["id"]}})
    return {"ok": True}


@api.post("/requests/{rid}/hide")
async def hide_request(rid: str, u=Depends(admin_only)):
    return await hide_from_inbox(db.requests, rid, u)


@api.post("/incidents/{iid}/hide")
async def hide_incident(iid: str, u=Depends(admin_only)):
    return await hide_from_inbox(db.incidents, iid, u)


@api.post("/incidents/{iid}/solve")
async def solve_incident(iid: str, _=Depends(admin_only)):
    """Mark as solved and remove it from the truck list and the inbox (kept in reports and incidents calendar)."""
    i = await db.incidents.find_one({"id": iid})
    if not i:
        raise HTTPException(404, "Incidencia no encontrada")
    if i.get("hidden_truck") and i["status"] == "resolved":
        return {"ok": True}
    await db.incidents.update_one({"id": iid}, {"$set": {"status": "resolved", "hidden_truck": True, "hidden_admin": True, "updated_at": now_iso()}})
    await notify(i["user_id"], "Incidencia resuelta", f"{i['plate']}: {i['description'][:100]}", "incident", iid, f"/truck/{i['truck_id']}")
    return {"ok": True}


@api.post("/incidents/{iid}/hide-truck")
async def hide_incident_from_truck(iid: str, u=Depends(admin_only)):
    i = await db.incidents.find_one({"id": iid})
    if not i:
        raise HTTPException(404, "Incidencia no encontrada")
    if i["status"] != "resolved":
        raise HTTPException(400, "Solo se pueden borrar incidencias resueltas")
    await db.incidents.update_one({"id": iid}, {"$set": {"hidden_truck": True}, "$addToSet": {"hidden_by": u["id"]}})
    return {"ok": True}


@api.get("/requests/mine")
async def my_requests(u=Depends(current_user)):
    return await db.requests.find({"user_id": u["id"]}, {"_id": 0}).sort("created_at", -1).to_list(500)


@api.post("/requests/{rid}/decide")
async def decide_request(rid: str, body: DecideIn, admin=Depends(admin_only)):
    r = await db.requests.find_one({"id": rid}, {"_id": 0})
    if not r:
        raise HTTPException(404, "Solicitud no encontrada")
    if r["status"] != "pending":
        raise HTTPException(400, "Esta solicitud ya fue resuelta")
    status = "approved" if body.approve else "rejected"
    await db.requests.update_one({"id": rid}, {"$set": {"status": status, "note": body.note, "decided_at": now_iso()}})
    if body.approve:
        day_type = {"dia_libre": "otros"}.get(r["type"], r["type"])
        reason = r["reason"] or REQ_LABEL[r["type"]]
        if r["type"] == "dia_libre":
            reason = f"Día libre: {reason}" if r["reason"] else "Día libre"
        d = date.fromisoformat(r["start_date"])
        while d <= date.fromisoformat(r["end_date"]):
            if d.weekday() >= 5 and r["start_date"] != r["end_date"]:  # periods only mark Monday–Friday
                d += timedelta(days=1)
                continue
            await db.day_entries.update_one({"user_id": r["user_id"], "date": d.isoformat()},
                                            {"$set": {"user_id": r["user_id"], "date": d.isoformat(), "type": day_type, "reason": reason,
                                                      "attachment_ids": r.get("attachment_ids", []), "request_id": rid},
                                             "$setOnInsert": {"id": new_id()}}, upsert=True)
            d += timedelta(days=1)
    await notify(r["user_id"], f"Solicitud {'aprobada' if body.approve else 'rechazada'}",
                 f"{REQ_LABEL[r['type']]} {_fmt(r['start_date'])} → {_fmt(r['end_date'])}" + (f" · {body.note}" if body.note else ""), "request", rid)
    return {"ok": True, "status": status}


# ---------------- Incidents ----------------
class IncidentIn(BaseModel):
    truck_id: str
    description: str = Field(min_length=3)
    date: Optional[str] = None
    photo_ids: List[str] = []


class IncidentUpdate(BaseModel):
    status: str = Field(pattern=r"^(pending|approved|rejected|resolved)$")
    responsibility: str = ""
    admin_notes: str = ""


@api.post("/incidents")
async def create_incident(body: IncidentIn, u=Depends(current_user)):
    t = await db.trucks.find_one({"id": body.truck_id})
    if not t:
        raise HTTPException(404, "Camión no encontrado")
    if u["role"] != "admin":
        open_shift = await db.shifts.find_one({"user_id": u["id"], "status": "open"}, {"truck_id": 1})
        if open_shift and open_shift["truck_id"] != body.truck_id:
            raise HTTPException(400, "Solo puedes notificar incidencias del camión con el que has iniciado la jornada")
    name = f'{u["name"]} {u.get("surname", "")}'.strip()
    doc = {**body.model_dump(), "id": new_id(), "date": body.date or today_es().isoformat(), "plate": t["plate"],
           "user_id": u["id"], "user_name": name, "status": "pending", "responsibility": "", "admin_notes": "", "created_at": now_iso()}
    await db.incidents.insert_one(doc)
    await notify("admin", f"Incidencia en {t['plate']}", f"{name}: {body.description[:120]}", "incident", doc["id"], f"/admin/alerts?tab=incidents&open={doc['id']}")
    doc.pop("_id", None)
    return doc


@api.get("/incidents")
async def list_incidents(truck_id: Optional[str] = None, year: Optional[int] = None, month: Optional[str] = None,
                         status: Optional[str] = None, inbox: bool = False, truck_list: bool = False, u=Depends(current_user)):
    q = {} if u["role"] == "admin" else {"user_id": u["id"]}
    if inbox:
        q["hidden_admin"] = {"$ne": True}
        q["hidden_by"] = {"$ne": u["id"]}
    if truck_list:
        q["hidden_truck"] = {"$ne": True}
    if truck_id:
        q["truck_id"] = truck_id
    if status:
        q["status"] = status
    if month:
        _, _, s, e, _ = month_bounds(month)
        q["date"] = {"$gte": s, "$lte": e}
    elif year:
        q["date"] = {"$gte": f"{year}-01-01", "$lte": f"{year}-12-31"}
    return await db.incidents.find(q, {"_id": 0}).sort("date", -1).to_list(1000)


@api.put("/incidents/{iid}")
async def update_incident(iid: str, body: IncidentUpdate, _=Depends(admin_only)):
    i = await db.incidents.find_one({"id": iid})
    if not i:
        raise HTTPException(404, "Incidencia no encontrada")
    await db.incidents.update_one({"id": iid}, {"$set": {**body.model_dump(), "updated_at": now_iso()}})
    labels = {"approved": "aceptada", "rejected": "rechazada", "resolved": "resuelta", "pending": "pendiente"}
    await notify(i["user_id"], f"Incidencia {labels[body.status]}", f"{i['plate']}: {i['description'][:100]}", "incident", iid, f"/truck/{i['truck_id']}")
    return await db.incidents.find_one({"id": iid}, {"_id": 0})

@api.delete("/incidents/{iid}")
async def delete_incident(iid: str, _=Depends(admin_only)):
    i = await db.incidents.find_one({"id": iid})
    if not i:
        raise HTTPException(404, "Incidencia no encontrada")
    if i.get("photo_ids"):
        await purge_files({"id": {"$in": i["photo_ids"]}})
    await db.notifications.delete_many({"ref": iid})
    await db.incidents.delete_one({"id": iid})
    return {"ok": True}


# ---------------- Weekly checklist (Mon-Fri) ----------------
CHECKLIST_TEMPLATE = [
    {"title": "Verificación exterior", "items": [
        {"key": "carroceria", "label": "Inspección carrocería"},
        {"key": "neumaticos", "label": "Verificación de neumáticos"},
        {"key": "luces", "label": "Verificación de luces"},
        {"key": "fugas", "label": "Comprobación fugas vehículo y plataforma"},
        {"key": "lavado", "label": "Fecha del último lavado", "type": "date"}]},
    {"title": "Verificación interior", "items": [
        {"key": "limpieza", "label": "Limpieza general"},
        {"key": "indicadores", "label": "Funcionamiento indicadores - bocina"},
        {"key": "cuadro", "label": "Luces cuadro - anomalías cuadro"},
        {"key": "asientos", "label": "Asientos"}]},
    {"title": "Verificación de líquidos", "items": [
        {"key": "aceite", "label": "Nivel aceite motor"},
        {"key": "refrigerante", "label": "Nivel refrigerante"}]},
    {"title": "Verificación funcional", "items": [
        {"key": "arranque", "label": "Arranque"},
        {"key": "plataforma", "label": "Plataforma"},
        {"key": "frenos", "label": "Frenos"}]},
    {"title": "Seguridad", "items": [
        {"key": "cinchas", "label": "Verificación de cinchas y anclajes"},
        {"key": "extintores", "label": "Extintores"},
        {"key": "chaleco", "label": "Chaleco"},
        {"key": "triangulos", "label": "Triángulos"},
        {"key": "calzo", "label": "Calzo"},
        {"key": "baliza_v16", "label": "Baliza V16"},
        {"key": "placas_adr", "label": "Estado placas ADR"}]},
    {"title": "Transpaleta eléctrica", "items": [
        {"key": "tp_ruedas", "label": "Ruedas"},
        {"key": "tp_baterias", "label": "Baterías"},
        {"key": "tp_estado", "label": "Estado general"}]},
]
CHECK_ITEMS = [i for sec in CHECKLIST_TEMPLATE for i in sec["items"]]
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def week_monday(d: date) -> date:
    return d - timedelta(days=d.weekday())


def today_es() -> date:
    """Today in Spain (the checklist rules depend on the local weekday)."""
    return datetime.now(ZoneInfo("Europe/Madrid")).date()


async def week_truck(uid: str, monday: date):
    """Truck the driver used on most days of that Mon-Fri week (ties: the most recent one)."""
    friday = monday + timedelta(days=4)
    shifts = await db.shifts.find({"user_id": uid, "date": {"$gte": monday.isoformat(), "$lte": friday.isoformat()}},
                                  {"_id": 0, "truck_id": 1, "plate": 1, "date": 1}).to_list(100)
    per = {}
    for s in shifts:
        p = per.setdefault(s["truck_id"], {"truck_id": s["truck_id"], "plate": s["plate"], "days": set(), "last": ""})
        p["days"].add(s["date"])
        p["last"] = max(p["last"], s["date"])
    if not per:
        return None
    best = max(per.values(), key=lambda p: (len(p["days"]), p["last"]))
    return {"truck_id": best["truck_id"], "plate": best["plate"], "days": len(best["days"])}


async def current_week_truck(uid: str):
    """Truck the driver is using now: open shift, else the latest shift of this week."""
    monday = week_monday(today_es()).isoformat()
    s = await db.shifts.find_one({"user_id": uid, "status": "open"}, {"_id": 0}) or \
        await db.shifts.find_one({"user_id": uid, "date": {"$gte": monday}}, {"_id": 0}, sort=[("date", -1), ("started_at", -1)])
    return {"truck_id": s["truck_id"], "plate": s["plate"]} if s else None


async def pending_checklist(uid: str):
    """Week whose truck checklist the driver still has to fill in (last week = overdue), or None.
    The checklist belongs to the truck: if another driver already covered it this week, nothing is pending."""
    since = ((await db.settings.find_one({"key": "checklist_since"})) or {}).get("value", "9999-12-31")
    cur = week_monday(today_es())
    for monday, overdue in ((cur - timedelta(days=7), True), (cur, False)):
        if monday.isoformat() < since:
            continue
        t = await week_truck(uid, monday) if overdue else await current_week_truck(uid)
        if not t:
            continue
        if overdue and await db.checklists.find_one({"user_id": uid, "week": monday.isoformat()}):
            continue
        if await db.checklists.find_one({"truck_id": t["truck_id"], "week": monday.isoformat()}):
            continue
        return {"week": monday.isoformat(), "overdue": overdue, **t}
    return None


class ChecklistItem(BaseModel):
    ok: Optional[bool] = None
    note: str = ""
    date: Optional[str] = None


class ChecklistIn(BaseModel):
    week: str
    items: dict[str, ChecklistItem]
    observations: str = ""


@api.get("/checklists/template")
async def checklist_template(_=Depends(current_user)):
    return CHECKLIST_TEMPLATE


async def checklist_editable(c) -> bool:
    """A checklist can be changed during its own week until the driver closes a shift on Friday (or later that week)."""
    monday = date.fromisoformat(c["week"])
    if monday != week_monday(today_es()):
        return False
    friday = (monday + timedelta(days=4)).isoformat()
    sunday = (monday + timedelta(days=6)).isoformat()
    return not await db.shifts.find_one({"user_id": c["user_id"], "status": "closed", "date": {"$gte": friday, "$lte": sunday}})


async def checklist_prefill(truck_id: str, before_week: str):
    """Failed items (with their notes) and observations of the previous checklist of this truck."""
    prev = await db.checklists.find_one({"truck_id": truck_id, "week": {"$lt": before_week}}, {"_id": 0}, sort=[("week", -1), ("created_at", -1)])
    if not prev:
        return None
    items = {k: v for k, v in prev["items"].items() if v.get("ok") is False}
    # the last wash date stays until the driver changes it
    for it in CHECK_ITEMS:
        if it.get("type") == "date" and (prev["items"].get(it["key"]) or {}).get("date"):
            items[it["key"]] = {"date": prev["items"][it["key"]]["date"]}
    return {"from_week": prev["week"], "items": items, "observations": prev.get("observations", "")}


@api.get("/checklists/status")
async def checklist_status(u=Depends(current_user)):
    pending = await pending_checklist(u["id"])
    if pending:
        pending["prefill"] = await checklist_prefill(pending["truck_id"], pending["week"])
    # current = this week's checklist of the truck the driver is using (even if another driver filled it), to review or modify
    t = await current_week_truck(u["id"])
    cur = await db.checklists.find_one({"truck_id": t["truck_id"], "week": week_monday(today_es()).isoformat()}, {"_id": 0}) if t else None
    if cur:
        cur["editable"] = await checklist_editable(cur)
    return {"pending": pending, "current": cur}


def checklist_items(body: "ChecklistIn"):
    items = {}
    for it in CHECK_ITEMS:
        v = body.items.get(it["key"])
        if it.get("type") == "date":
            try:
                ok_date = bool(v and v.date and DATE_RE.match(v.date) and date.fromisoformat(v.date) <= today_es())
            except ValueError:
                ok_date = False
            if not ok_date:
                raise HTTPException(400, f"Indica una {it['label'].lower()} válida")
            items[it["key"]] = {"date": v.date}
        else:
            if not v or v.ok is None:
                raise HTTPException(400, f"Marca Bien o Mal en: {it['label']}")
            if not v.ok and len(v.note.strip()) < 3:
                raise HTTPException(400, f"Explica por qué está mal: {it['label']}")
            items[it["key"]] = {"ok": v.ok, "note": v.note.strip() if not v.ok else ""}
    return items, sum(1 for v in items.values() if v.get("ok") is False)


@api.post("/checklists")
async def create_checklist(body: ChecklistIn, u=Depends(current_user)):
    try:
        monday = date.fromisoformat(body.week)
    except ValueError:
        raise HTTPException(400, "Semana no válida")
    if monday.weekday() != 0 or monday > today_es():
        raise HTTPException(400, "Semana no válida")
    current = monday == week_monday(today_es())
    t = await current_week_truck(u["id"]) if current else await week_truck(u["id"], monday)
    if not t:
        raise HTTPException(400, "No tienes jornadas esa semana")
    if await db.checklists.find_one({"truck_id": t["truck_id"], "week": body.week}) or (not current and await db.checklists.find_one({"user_id": u["id"], "week": body.week})):
        raise HTTPException(409, f"El checklist de {t['plate']} de esta semana ya está cubierto")
    items, fails = checklist_items(body)
    name = f'{u["name"]} {u.get("surname", "")}'.strip()
    doc = {"id": new_id(), "user_id": u["id"], "user_name": name, "week": body.week, "truck_id": t["truck_id"], "plate": t["plate"],
           "items": items, "observations": body.observations.strip(), "fails": fails, "created_at": now_iso()}
    await db.checklists.insert_one(doc)
    await notify("admin", f"Checklist {t['plate']}", f"{name} · semana del {monday.strftime('%d/%m/%Y')} · {fails} fallo(s)", "checklist", doc["id"], f"/checklist/{doc['id']}")
    doc.pop("_id", None)
    return doc


@api.put("/checklists/{cid}")
async def update_checklist(cid: str, body: ChecklistIn, u=Depends(current_user)):
    c = await db.checklists.find_one({"id": cid}, {"_id": 0})
    if not c:
        raise HTTPException(404, "Checklist no encontrado")
    # the author or any driver using that truck this week can correct it
    t = await current_week_truck(u["id"])
    if c["user_id"] != u["id"] and not (t and t["truck_id"] == c["truck_id"]):
        raise HTTPException(404, "Checklist no encontrado")
    if not await checklist_editable(c):
        raise HTTPException(400, "Esta semana ya está cerrada; el checklist ya no se puede modificar")
    items, fails = checklist_items(body)
    name = f'{u["name"]} {u.get("surname", "")}'.strip()
    upd = {"items": items, "observations": body.observations.strip(), "fails": fails, "updated_at": now_iso(), "updated_by_name": name}
    await db.checklists.update_one({"id": cid}, {"$set": upd})
    await notify("admin", f"Checklist {c['plate']} modificado", f"{name} · {fails} fallo(s)", "checklist", cid, f"/checklist/{cid}")
    return {**c, **upd}


@api.get("/checklists")
async def list_checklists(month: Optional[str] = None, user_id: Optional[str] = None, week: Optional[str] = None, _=Depends(admin_only)):
    if week:
        q = {"week": week}
    else:
        _, _, s, e, _ = month_bounds(month)
        q = {"week": {"$gte": s, "$lte": e}}
    if user_id:
        q["user_id"] = user_id
    return await db.checklists.find(q, {"_id": 0}).sort("week", -1).to_list(1000)


@api.get("/checklists/missing")
async def missing_checklists(_=Depends(admin_only)):
    """Drivers who worked this week whose current truck still has no checklist."""
    monday = week_monday(today_es())
    uids = await db.shifts.distinct("user_id", {"date": {"$gte": monday.isoformat()}})
    done = set(await db.checklists.distinct("truck_id", {"week": monday.isoformat()}))
    out = []
    for uid in uids:
        us = await db.users.find_one({"id": uid, "active": True}, {"_id": 0})
        t = await current_week_truck(uid)
        if us and t and t["truck_id"] not in done:
            out.append({"user_id": uid, "user_name": f'{us["name"]} {us.get("surname", "")}'.strip(), "plate": t["plate"]})
    return {"week": monday.isoformat(), "items": out}


@api.get("/checklists/{cid}")
async def get_checklist(cid: str, _=Depends(admin_only)):
    c = await db.checklists.find_one({"id": cid}, {"_id": 0})
    if not c:
        raise HTTPException(404, "Checklist no encontrado")
    return c


@api.delete("/checklists/{cid}")
async def delete_checklist(cid: str, _=Depends(admin_only)):
    if not (await db.checklists.delete_one({"id": cid})).deleted_count:
        raise HTTPException(404, "Checklist no encontrado")
    return {"ok": True}


# ---------------- Admin summary ----------------
@api.get("/admin/summary")
async def admin_summary(u=Depends(admin_only)):
    trucks = [truck_out(t) for t in await db.trucks.find({"active": True}, {"_id": 0}).to_list(1000)]
    today = today_es().isoformat()
    return {
        # open pallet-jack incidents count as pending requests and as items to review until repaired
        "pending_requests": await db.requests.count_documents({"status": "pending"}) + await db.jack_incidents.count_documents({"resolved": False}),
        "pending_incidents": await db.incidents.count_documents({"status": "pending"}),
        "trucks_total": len(trucks),
        "trucks_alert": sum(1 for t in trucks if not t["all_ok"]) + len(await db.jack_incidents.distinct("jack_id", {"resolved": False})),
        "drivers": await db.users.count_documents({"active": True, "role": "driver"}),
        "working_today": len(await db.shifts.distinct("user_id", {"date": today})),
        "unread": await db.notifications.count_documents(unread_query(u)),
    }


# ---------------- Public legal pages (required by Google OAuth branding) ----------------
LEGAL_STYLE = "font-family:Helvetica,Arial,sans-serif;max-width:760px;margin:0 auto;padding:32px;line-height:1.6;color:#0A1F44"
LEGAL = {
    "home": ("GRUPO PONUS", "<p>App interna de GRUPO PONUS para la gestión de la flota de camiones y del personal: fichajes con kilometraje, "
             "calendario de asistencias, vacaciones y bajas, incidencias de vehículos y documentación (ITV, seguro, tacógrafo, extintores).</p>"
             "<p>Uso exclusivo para empleados y administradores de la empresa. Contacto: grupoponus@gmail.com</p>"),
    "privacy": ("Política de privacidad", "<p>Responsable: GRUPO PONUS (grupoponus@gmail.com).</p>"
                "<p><b>Datos tratados:</b> nombre, apellidos, DNI, teléfono, correo, puesto, asistencias, kilometraje, solicitudes de vacaciones o días libres, "
                "justificantes adjuntos e incidencias de vehículos.</p>"
                "<p><b>Finalidad:</b> gestión laboral interna y control de la flota. Base legal: relación laboral (art. 6.1.b RGPD) y obligaciones legales.</p>"
                "<p><b>Google Drive:</b> la app solo accede a los archivos que ella misma crea en el Drive de la empresa (permiso drive.file) para guardar "
                "documentos de vehículos y justificantes. No lee ni modifica otros archivos y no comparte datos con terceros.</p>"
                "<p><b>Acceso:</b> cada empleado accede solo a sus datos mediante PIN personal; los administradores acceden a todos.</p>"
                "<p><b>Derechos:</b> acceso, rectificación, supresión, oposición y limitación escribiendo a grupoponus@gmail.com. "
                "Puede reclamar ante la Agencia Española de Protección de Datos (aepd.es).</p>"
                "<p><b>Conservación:</b> mientras dure la relación laboral y los plazos legales aplicables.</p>"),
    "terms": ("Condiciones del servicio", "<p>La app GRUPO PONUS es una herramienta interna de uso exclusivo para el personal autorizado de la empresa.</p>"
              "<p>Cada usuario es responsable de custodiar su PIN y de introducir datos veraces (kilómetros, incidencias, solicitudes).</p>"
              "<p>La empresa puede modificar o retirar el acceso en cualquier momento. Contacto: grupoponus@gmail.com</p>"),
}


@api.api_route("/legal/{page}", methods=["GET", "HEAD"], include_in_schema=False)
async def legal(page: str):
    from fastapi.responses import HTMLResponse
    page = page.lower()
    if page not in LEGAL:
        raise HTTPException(404, "No encontrado")
    title, body = LEGAL[page]
    return HTMLResponse(f"<html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width'><title>{title}</title></head>"
                        f"<body style='{LEGAL_STYLE}'><h1 style='letter-spacing:4px;color:#0F3A78'>GRUPO PONUS</h1><h2>{title}</h2>{body}</body></html>")


# ---------------- Full JSON backup (admins only) ----------------
def _backup_key(doc):
    """Identity used to detect a record that already exists, so imports never duplicate."""
    for k in ("id", "key", "username"):
        if doc.get(k) is not None:
            return {k: doc[k]}
    return {"_id": doc["_id"]} if "_id" in doc else None


@api.get("/admin/export-backup")
async def export_backup(u=Depends(admin_only)):
    from bson import json_util
    data = {}
    for name in sorted(await db.list_collection_names()):
        if name.startswith("system."):
            continue
        data[name] = await db[name].find({}).to_list(None)
    body = json_util.dumps({"app": "grupo-ponus", "exported_at": now_iso(), "collections": data}, ensure_ascii=False)
    fname = f"copia_ponus_{today_es().isoformat()}.json"
    return StreamingResponse(io.BytesIO(body.encode("utf-8")), media_type="application/json",
                             headers={"Content-Disposition": f'attachment; filename="{fname}"'})


@api.post("/admin/import-backup")
async def import_backup(file: UploadFile = File(...), u=Depends(admin_only)):
    from bson import json_util
    try:
        payload = json_util.loads((await file.read()).decode("utf-8"))
        cols = payload["collections"]
        assert isinstance(cols, dict)
    except Exception:
        raise HTTPException(400, "El archivo no es una copia de seguridad válida")
    added, skipped = 0, 0
    for name, docs in cols.items():
        if not isinstance(name, str) or name.startswith("system.") or not isinstance(docs, list):
            continue
        coll = db[name]
        for doc in docs:
            if not isinstance(doc, dict):
                continue
            key = _backup_key(doc)
            if key and await coll.find_one(key, {"_id": 1}):
                skipped += 1
                continue
            try:
                await coll.insert_one(doc)
                added += 1
            except Exception:  # duplicate on a unique index → keep the current record
                skipped += 1
    return {"added": added, "skipped": skipped}


app.add_middleware(CORSMiddleware, allow_credentials=True, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@app.on_event("startup")
async def startup():
    await db.users.create_index("username", unique=True)
    uname = os.environ["ADMIN_USERNAME"].lower()
    await db.users.update_one({"username": uname}, {"$setOnInsert": {
        "id": new_id(), "username": uname, "name": os.environ.get("ADMIN_NAME", "Grupo Ponus"), "surname": "", "phone": "",
        "email": "", "dni": "", "position": "Administración", "role": "admin", "active": True,
        "pin_hash": pw.hash(os.environ["ADMIN_PIN"]), "created_at": now_iso()}}, upsert=True)
    await load_drive_settings()
    # Weekly checklists are only required from the week this feature went live
    await db.settings.update_one({"key": "checklist_since"}, {"$setOnInsert": {"key": "checklist_since", "value": week_monday(today_es()).isoformat()}}, upsert=True)


@app.on_event("startup")
async def start_daily_reports():
    asyncio.create_task(daily_report_loop())
    asyncio.create_task(expiry_alert_loop())


EXPIRY_KEYS = [("itv_expiry", "ITV"), ("insurance_expiry", "Seguro"), ("tachograph_expiry", "Tacógrafo"), ("extinguisher_expiry", "Extintores")]


async def check_expiries():
    """Notify admins once per truck/document/date when it expires within 30 days (or is already expired)."""
    today = today_es()
    limit = (today + timedelta(days=30)).isoformat()
    for t in await db.trucks.find({"active": True}, {"_id": 0}).to_list(1000):
        for key, label in EXPIRY_KEYS:
            v = t.get(key)
            if not v or v > limit:
                continue
            r = await db.expiry_alerts.update_one({"key": f'{t["id"]}:{key}:{v}'}, {"$setOnInsert": {"created_at": now_iso()}}, upsert=True)
            if not r.upserted_id:
                continue
            days = (date.fromisoformat(v) - today).days
            when = f"caduca el {_fmt(v)}" if days >= 0 else f"caducó el {_fmt(v)}"
            await notify("admin", f"{label} {t['plate']} {when}", "Renueva el documento y actualiza la fecha en Editar camión.", "expiry", t["id"])


async def expiry_alert_loop():
    await db.expiry_alerts.create_index("key", unique=True)
    while True:
        try:
            await check_expiries()
        except Exception:
            logger.exception("expiry check failed")
        await asyncio.sleep(6 * 3600)


# ---------------- Automatic daily report to Google Drive (23:00 Madrid) ----------------
COMPANY_HEAD = ("<table class='h'><tr><td><b style='font-size:18px;color:#0F3A78'>GRUPO PONUS</b></td><td style='text-align:right;font-size:8px'>"
                "grupoponus@gmail.com<br/>Lugar Cabeiro, Subida Vixiador 2<br/>36800 Redondela (Pontevedra)<br/>NIF: B02984920</td></tr></table>")


def _fmt(d):
    return f"{d[8:10]}/{d[5:7]}/{d[:4]}" if d else "—"


def _n2(v):
    return f"{(v or 0):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


async def build_daily_report_html(today: date):
    from html import escape as esc
    start, end = (today - timedelta(days=59)).isoformat(), today.isoformat()  # last 60 days
    users = await db.users.find({"active": True}, {"_id": 0}).sort("name", 1).to_list(1000)
    route_parts, att_parts = [], []
    for us in users:
        if not public_user(us)["can_clock"]:
            continue
        name = esc(f'{us["name"]} {us.get("surname", "")}'.strip())
        shifts = await db.shifts.find({"user_id": us["id"], "date": {"$gte": start, "$lte": end}}, {"_id": 0}).sort("started_at", 1).to_list(500)
        tot_km = tot_l = tot_e = tot_toll = tot_min = tot_al = tot_ae = 0
        show_h = any(is_couceiro(s) for s in shifts)  # hours only for Couceiro shifts
        rows = ""
        for s in shifts:
            km = (s["end_km"] - s["start_km"]) if s.get("end_km") is not None else 0
            tot_km += km
            tot_l += s.get("fuel_liters") or 0
            tot_e += s.get("fuel_euros") or 0
            tot_al += s.get("adblue_liters") or 0
            tot_ae += s.get("adblue_euros") or 0
            tot_toll += s.get("toll_euros") or 0
            tm = shift_times(s)
            tot_min += tm["worked_minutes"] or 0
            hw = ("Sí" + (f" ({_n2(s['toll_euros'])} €)" if s.get("toll_euros") else "")) if s.get("highway") else "No"
            hcells = (f"<td>{tm['start_time'] or '—'}</td><td>{tm['end_time'] or '—'}</td><td>{fmt_minutes(tm['pause_minutes']) if tm['pause_minutes'] else '—'}</td>"
                      f"<td>{fmt_minutes(tm['worked_minutes']) if tm['worked_minutes'] is not None else '—'}</td>") if show_h else ""
            rows += (f"<tr><td>{_fmt(s['date'])}</td><td>{esc(s['plate'])}{('<br/>Rem. ' + esc(s['trailer_plate'])) if s.get('trailer_plate') else ''}</td><td>{esc(s.get('client_name') or '—')}</td><td>{esc(s.get('route') or '—')}</td>"
                     f"{hcells}"
                     f"<td>{s['start_km']}</td><td>{s['end_km'] if s.get('end_km') is not None else 'En curso'}</td><td>{km}</td><td>{esc(', '.join(dict.fromkeys(r['station'] for r in s.get('refuels') or [] if r.get('station')))) or '—'}</td><td>{s.get('pallets') or 0}</td>"
                     f"<td>{_n2(s.get('fuel_liters'))}</td><td>{_n2(s.get('fuel_euros'))}</td><td>{_n2(s.get('adblue_liters'))}</td><td>{_n2(s.get('adblue_euros'))}</td><td>{hw}</td><td>{'1/2 jornada' if s.get('half_day') else 'Jornada completa'}</td></tr>")
        cons = consumption_by_truck(shifts)
        hhead = "<th>Inicio</th><th>Fin</th><th>Pausa</th><th>Horas</th>" if show_h else ""
        htot = f"<td colspan=3></td><td>{fmt_minutes(tot_min)}</td>" if show_h else ""
        route_parts.append(
            f"<h3>{name}</h3><table><tr><th>Fecha</th><th>Matrícula</th><th>Empresa</th><th>Ruta</th>{hhead}<th>Km inicio</th><th>Km final</th><th>Km</th><th>Gasolinera</th><th>Palets</th>"
            f"<th>Litros</th><th>Gasoil €</th><th>AdBlue L</th><th>AdBlue €</th><th>Autopista</th><th>Jornada</th></tr>{rows or '<tr><td colspan=19>Sin jornadas</td></tr>'}"
            f"<tr class='t'><td colspan=4>TOTAL · {len(shifts)} jornada(s)</td>{htot}<td colspan=2></td><td>{tot_km}</td><td></td><td></td><td>{_n2(tot_l)}</td><td>{_n2(tot_e)}</td><td>{_n2(tot_al)}</td><td>{_n2(tot_ae)}</td><td>{_n2(tot_toll)} €</td><td></td></tr></table>"
            f"<p>Consumo medio: {(_n2(cons) + ' L/100 km') if cons else '—'}</p>")
        entries = await db.day_entries.find({"user_id": us["id"], "date": {"$gte": start, "$lte": end}}, {"_id": 0}).sort("date", 1).to_list(200)
        summary = {}
        for e in entries:
            summary[e["type"]] = summary.get(e["type"], 0) + 1
        days = ", ".join(f"{_fmt(e['date'])} {DAY_LABEL.get(e['type'], e['type'])}" for e in entries) or "Sin registros"
        att_parts.append(f"<h3>{name}</h3><p>{' · '.join(f'{DAY_LABEL.get(k, k)}: {v}' for k, v in summary.items() if v) or 'Sin registros'}</p><p style='font-size:8px'>{esc(days)}</p>")
    route_parts = [f"<div style='page-break-before:always'>{p}</div>" if i else p for i, p in enumerate(route_parts)]  # one page per driver
    period = f"del {_fmt(start)} al {_fmt(end)} (últimos 60 días)"
    css = ("<style>@page{size:a4 landscape;margin:1cm}body{font-family:Helvetica;font-size:9px}table{width:100%;border-collapse:collapse;margin-bottom:6px}"
           "th,td{border:1px solid #c9d6ea;padding:3px}th{background:#0F3A78;color:#fff}.t td{background:#E8EEF8;font-weight:bold}.h td{border:0}h3{color:#0F3A78;margin:8px 0 2px}</style>")
    doc = lambda title, parts: f"<html><head><meta charset='utf-8'/>{css}</head><body>{COMPANY_HEAD}<h2>{title} · {period}</h2>{''.join(parts)}</body></html>"
    return {"hoja_de_ruta_general": doc("HOJA DE RUTA GENERAL", route_parts), "fichajes_generales": doc("FICHAJES GENERALES", att_parts)}


def html_to_pdf(html):
    from xhtml2pdf import pisa
    out = io.BytesIO()
    pisa.CreatePDF(html, dest=out, encoding="utf-8")
    return out.getvalue()


def drive_reports_folder():
    meta = {"name": "Informes diarios", "mimeType": "application/vnd.google-apps.folder", **({"parents": [DRIVE["folder_id"]]} if DRIVE["folder_id"] else {})}
    return drive_service().files().create(body=meta, fields="id", supportsAllDrives=True).execute()["id"]


async def run_daily_report():
    """Generate today's PDF, upload it to Drive/Informes diarios and delete the previous one."""
    if not drive_configured():
        logger.warning("daily report skipped: Drive not connected")
        return None
    await upload_pending_signatures()
    today = today_es()
    docs = await build_daily_report_html(today)
    st = await db.settings.find_one({"key": "daily_report"}) or {}
    folder = st.get("folder_id") or await run_in_threadpool(drive_reports_folder)

    def upload(name, pdf):
        from googleapiclient.http import MediaIoBaseUpload
        meta = {"name": f"PONUS_{name}_{today.isoformat()}.pdf", "mimeType": "application/pdf", "parents": [folder]}
        return drive_service().files().create(body=meta, media_body=MediaIoBaseUpload(io.BytesIO(pdf), mimetype="application/pdf"),
                                              fields="id", supportsAllDrives=True).execute()["id"]
    fids = []
    for name, html in docs.items():
        fids.append(await run_in_threadpool(upload, name, await run_in_threadpool(html_to_pdf, html)))
    for old in st.get("file_ids", []):
        await run_in_threadpool(drive_delete, old)
    await db.settings.update_one({"key": "daily_report"}, {"$set": {"key": "daily_report", "folder_id": folder, "file_ids": fids,
                                                                    "last_run": today.isoformat(), "updated_at": now_iso()}}, upsert=True)
    logger.info("daily reports uploaded %s", fids)
    return fids


async def daily_report_loop():
    tz = ZoneInfo("Europe/Madrid")
    while True:
        now = datetime.now(tz)
        target = now.replace(hour=23, minute=0, second=0, microsecond=0)
        if now >= target:
            target += timedelta(days=1)
        await asyncio.sleep((target - now).total_seconds())
        try:
            day = today_es().isoformat()
            await db.settings.update_one({"key": "daily_report_lock"}, {"$setOnInsert": {"day": ""}}, upsert=True)
            r = await db.settings.update_one({"key": "daily_report_lock", "day": {"$ne": day}}, {"$set": {"day": day}})
            if r.modified_count:  # several workers/instances: only one run per day
                await run_daily_report()
        except Exception:
            logger.exception("daily report failed")
        await asyncio.sleep(60)


@api.post("/reports/daily/run")
async def run_daily_report_now(_=Depends(admin_only)):
    fid = await run_daily_report()
    if not fid:
        raise HTTPException(400, "Google Drive no está conectado")
    return {"ok": True, "file_ids": fid}


# ---------------- Pallet jacks (transpaletas) ----------------
class JackIn(BaseModel):
    number: str = Field(min_length=1, max_length=30)
    notes: str = ""


class JackIncidentIn(BaseModel):
    description: str = Field(min_length=3, max_length=2000)


async def jack_out(j):
    j["open_incidents"] = await db.jack_incidents.count_documents({"jack_id": j["id"], "resolved": False})
    return j


@api.get("/jacks")
async def list_jacks(_=Depends(current_user)):
    jacks = await db.jacks.find({}, {"_id": 0}).to_list(1000)
    # natural order: 2 before 10
    jacks.sort(key=lambda j: [int(p) if p.isdigit() else p.lower() for p in re.split(r"(\d+)", j["number"])])
    return [await jack_out(j) for j in jacks]


@api.post("/jacks")
async def create_jack(body: JackIn, _=Depends(admin_only)):
    if await db.jacks.find_one({"number": body.number.strip()}):
        raise HTTPException(400, "Ya existe una transpaleta con ese número")
    doc = {"id": new_id(), "number": body.number.strip(), "notes": body.notes.strip(), "track_hours": bool(body.track_hours), "created_at": now_iso()}
    await db.jacks.insert_one(doc)
    doc.pop("_id", None)
    return await jack_out(doc)


@api.get("/jacks/{jid}")
async def get_jack(jid: str, _=Depends(current_user)):
    j = await db.jacks.find_one({"id": jid}, {"_id": 0})
    if not j:
        raise HTTPException(404, "Transpaleta no encontrada")
    j = await jack_out(j)
    j["incidents"] = await db.jack_incidents.find({"jack_id": jid}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return j


@api.delete("/jacks/{jid}")
async def delete_jack(jid: str, _=Depends(admin_only)):
    await db.jack_incidents.delete_many({"jack_id": jid})
    await db.notifications.delete_many({"kind": "jack", "ref": jid})
    if not (await db.jacks.delete_one({"id": jid})).deleted_count:
        raise HTTPException(404, "Transpaleta no encontrada")
    return {"ok": True}


@api.post("/jacks/{jid}/incidents")
async def create_jack_incident(jid: str, body: JackIncidentIn, u=Depends(current_user)):
    j = await db.jacks.find_one({"id": jid})
    if not j:
        raise HTTPException(404, "Transpaleta no encontrada")
    name = f'{u["name"]} {u.get("surname", "")}'.strip()
    doc = {"id": new_id(), "jack_id": jid, "jack_number": j["number"], "description": body.description.strip(), "user_id": u["id"],
           "user_name": name, "resolved": False, "resolved_at": None, "created_at": now_iso()}
    await db.jack_incidents.insert_one(doc)
    await notify("admin", f"Incidencia transpaleta {j['number']}", f"{name}: {doc['description'][:80]}", "jack", jid)
    doc.pop("_id", None)
    return doc


@api.get("/jack-incidents")
async def open_jack_incidents(_=Depends(admin_only)):
    return await db.jack_incidents.find({"resolved": False}, {"_id": 0}).sort("created_at", -1).to_list(500)


@api.post("/jack-incidents/{iid}/resolve")
async def resolve_jack_incident(iid: str, _=Depends(admin_only)):
    r = await db.jack_incidents.update_one({"id": iid, "resolved": False}, {"$set": {"resolved": True, "resolved_at": now_iso()}})
    if not r.modified_count:
        raise HTTPException(404, "Incidencia no encontrada o ya solucionada")
    return {"ok": True}


# ---------------- Neumáticos (observaciones por camión, solo admin) ----------------
class TyreNoteIn(BaseModel):
    text: str


@api.get("/tyres/{tid}/notes")
async def list_tyre_notes(tid: str, _=Depends(admin_only)):
    return await db.tyre_notes.find({"truck_id": tid}, {"_id": 0}).sort("created_at", -1).to_list(1000)


@api.post("/tyres/{tid}/notes")
async def add_tyre_note(tid: str, body: TyreNoteIn, u=Depends(admin_only)):
    if not body.text.strip():
        raise HTTPException(400, "Escribe una observación")
    t = await db.trucks.find_one({"id": tid, "active": True})
    if not t:
        raise HTTPException(404, "Camión no encontrado")
    doc = {"id": new_id(), "truck_id": tid, "plate": t["plate"], "text": body.text.strip(), "user_id": u["id"],
           "user_name": f'{u["name"]} {u.get("surname", "")}'.strip(), "created_at": now_iso()}
    await db.tyre_notes.insert_one(doc)
    doc.pop("_id", None)
    return doc


# ---------------- Régimen disciplinario (firma obligatoria la primera vez) ----------------
class SignIn(BaseModel):
    strokes: List[List[List[float]]]  # trazos con puntos normalizados 0..1
    ratio: float = 3.0  # ancho / alto del recuadro de firma
    dni: str = ""


def signature_png(strokes, ratio):
    from PIL import Image, ImageDraw
    w = 900
    h = max(150, int(w / max(ratio, 1)))
    img = Image.new("RGB", (w, h), "white")
    d = ImageDraw.Draw(img)
    for st in strokes:
        pts = [(min(max(p[0], 0), 1) * w, min(max(p[1], 0), 1) * h) for p in st if len(p) >= 2]
        if len(pts) == 1:
            x, y = pts[0]
            d.ellipse([x - 3, y - 3, x + 3, y + 3], fill="black")
        elif pts:
            d.line(pts, fill="black", width=6, joint="curve")
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()


def discipline_html(name, dni, signed_at, png):
    from html import escape as esc
    body = "".join(f"<h3>{esc(t)}</h3>" if k == "h" else f"<p>{esc(t)}</p>" for k, t in DISCIPLINE_BLOCKS)
    sig = base64.b64encode(png).decode()
    css = ("<style>@page{size:a4;margin:1.5cm}body{font-family:Helvetica;font-size:10px;color:#0A1F44}h3{font-size:12px;margin:10px 0 4px}"
           "p{margin:0 0 4px;text-align:justify}table{width:100%}table.h{border-bottom:2px solid #0F3A78;margin-bottom:10px}"
           ".s td{vertical-align:bottom;padding:4px;font-size:11px}</style>")
    return (f"<html><head><meta charset='utf-8'/>{css}</head><body>{COMPANY_HEAD}<h2>{esc(DISCIPLINE_TITLE)} {DISCIPLINE_VERSION}</h2>{body}"
            f"<p style='margin-top:16px'>{'El/la trabajador/a abajo firmante declara haber leído el presente comunicado y firma en estado: <b style="color:#15803d;">CONFORME</b>.' if conform else 'El/la trabajador/a abajo firmante declara haber leído el presente comunicado y firma en estado: <b style="color:#b91c1c;">NO CONFORME</b>.'}{f'<div style="margin-top:8px;padding:8px 10px;border:1px solid #cbd5e1;background:#f8fafc;border-radius:4px;"><b>Observaciones / Motivo del trabajador/a:</b> {esc(notes)}</div>' if notes else ''}</p>"
            f"<table class='s' style='margin-top:12px'><tr><td width='55%'><b>Nombre y apellidos:</b> {esc(name)}<br/><b>DNI:</b> {esc(dni or '—')}<br/>"
            f"<b>Fecha de firma:</b> {esc(signed_at)}</td><td width='45%'><b>Firma:</b><br/><img src='data:image/png;base64,{sig}' width='260'/></td></tr></table>"
            f"</body></html>")


def drive_subfolder(name):
    meta = {"name": name, "mimeType": "application/vnd.google-apps.folder", **({"parents": [DRIVE["folder_id"]]} if DRIVE["folder_id"] else {})}
    return drive_service().files().create(body=meta, fields="id", supportsAllDrives=True).execute()["id"]


async def upload_pending_signatures():
    """Sube a Drive/Régimen disciplinario las firmas que aún no se han subido (p. ej. si Drive falló)."""
    await load_drive_settings()
    if not drive_configured():
        return
    st = await db.settings.find_one({"key": "discipline_folder"}) or {}
    for sgn in await db.discipline_signatures.find({"drive_file_id": None}).to_list(200):
        try:
            folder = st.get("folder_id")
            if not folder:
                folder = await run_in_threadpool(drive_subfolder, "Régimen disciplinario")
                st = {"folder_id": folder}
                await db.settings.update_one({"key": "discipline_folder"}, {"$set": {"key": "discipline_folder", "folder_id": folder}}, upsert=True)

            def up():
                from googleapiclient.http import MediaIoBaseUpload
                fname = re.sub(r"[^\w\- ]", "", f'Regimen disciplinario {DISCIPLINE_VERSION} - {sgn["user_name"]} - {sgn.get("dni") or "sin DNI"}', flags=re.UNICODE)
                meta = {"name": fname + ".pdf", "mimeType": "application/pdf", "parents": [folder]}
                return drive_service().files().create(body=meta, media_body=MediaIoBaseUpload(io.BytesIO(sgn["pdf"]), mimetype="application/pdf"),
                                                      fields="id", supportsAllDrives=True).execute()["id"]
            fid = await run_in_threadpool(up)
            await db.discipline_signatures.update_one({"id": sgn["id"]}, {"$set": {"drive_file_id": fid}})
        except Exception as e:  # Drive caído: se reintenta en la próxima firma o en el informe diario
            logger.error("discipline upload failed: %s", e)
            return


@api.get("/discipline")
async def get_discipline(u=Depends(current_user)):
    return {"title": DISCIPLINE_TITLE, "version": DISCIPLINE_VERSION, "blocks": [{"kind": k, "text": t} for k, t in DISCIPLINE_BLOCKS],
            "signed": u.get("discipline_signed_version") == DISCIPLINE_VERSION}


@api.post("/discipline/sign")
async def sign_discipline(body: SignIn, u=Depends(current_user)):
    if u.get("discipline_signed_version") == DISCIPLINE_VERSION:
        return public_user(u)
    if sum(len(s) for s in body.strokes) < 5:
        raise HTTPException(400, "Dibuja tu firma en el recuadro")
    dni = (u.get("dni") or body.dni).strip().upper()
    if not dni:
        raise HTTPException(400, "Indica tu DNI")
    name = f'{u["name"]} {u.get("surname", "")}'.strip()
    signed_at = datetime.now(ZoneInfo("Europe/Madrid")).strftime("%d/%m/%Y %H:%M")
    png = await run_in_threadpool(signature_png, body.strokes, body.ratio)
    pdf = await run_in_threadpool(html_to_pdf, discipline_html(name, dni, signed_at, png))
    await db.discipline_signatures.insert_one({"id": new_id(), "user_id": u["id"], "user_name": name, "dni": dni, "version": DISCIPLINE_VERSION,
                                               "signed_at": now_iso(), "pdf": pdf, "drive_file_id": None})
    await db.users.update_one({"id": u["id"]}, {"$set": {"dni": dni, "discipline_signed_version": DISCIPLINE_VERSION, "discipline_signed_at": now_iso()}})
    asyncio.create_task(upload_pending_signatures())
    return public_user(await db.users.find_one({"id": u["id"]}, {"_id": 0}))


@api.get("/users/{uid}/discipline")
async def user_discipline(uid: str, _=Depends(admin_only)):
    sigs = await db.discipline_signatures.find({"user_id": uid}, {"_id": 0, "pdf": 0}).sort("signed_at", -1).to_list(50)
    return sigs


@api.get("/discipline/{sid}/pdf")
async def discipline_pdf(sid: str, _=Depends(admin_only)):
    s = await db.discipline_signatures.find_one({"id": sid})
    if not s:
        raise HTTPException(404, "Firma no encontrada")
    fname = re.sub(r"[^\w\- ]", "", f'Regimen disciplinario {s["version"]} {s["user_name"]}', flags=re.UNICODE)
    return StreamingResponse(io.BytesIO(s["pdf"]), media_type="application/pdf", headers={"Content-Disposition": f'inline; filename="{fname}.pdf"'})



import base64


async def _read_json(req: Request):
    raw = (await req.body()).decode("utf-8", "replace").strip()
    val = json.loads(raw) if raw else {}
    while isinstance(val, str):
        val = json.loads(val)
    return val if isinstance(val, dict) else {}

DEFAULT_COMPANY_SETTINGS = {"company_name": "GRUPO PONUS", "tagline": "Gestión de flota y personal", "logo_url": "", "cif": "", "address": "", "phone": "", "email": "", "palette": "ponus", "image_quality": "medium", "footer_note": ""}

@api.get("/company-settings")
async def get_company_settings():
    doc = await db.company_settings.find_one({"_id": "main"}, {"_id": 0})
    return {**DEFAULT_COMPANY_SETTINGS, **(doc or {})}

@api.put("/company-settings")
async def update_company_settings(req: Request, _=Depends(admin_only)):
    payload = await _read_json(req)
    clean = {k: v for k, v in payload.items() if k in DEFAULT_COMPANY_SETTINGS}
    await db.company_settings.update_one({"_id": "main"}, {"$set": clean}, upsert=True)
    doc = await db.company_settings.find_one({"_id": "main"}, {"_id": 0})
    return {**DEFAULT_COMPANY_SETTINGS, **(doc or {})}

@api.post("/company-settings/logo")
async def upload_company_logo(file: UploadFile = File(...), _=Depends(admin_only)):
    raw = await file.read()
    mime = file.content_type or "image/png"
    data_url = f"data:{mime};base64,{base64.b64encode(raw).decode('utf-8')}"
    await db.company_settings.update_one({"_id": "main"}, {"$set": {"logo_url": data_url}}, upsert=True)
    return {"logo_url": data_url}

@api.post("/drive/disconnect")
async def drive_disconnect(_=Depends(admin_only)):
    await db.drive_tokens.delete_many({})
    await db.settings.update_one({"_id": "drive"}, {"$set": {"connected": False}}, upsert=True)
    return {"ok": True}

@api.get("/announcements")
async def list_announcements(_=Depends(admin_only)):
    anns = await db.announcements.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)
    users = await db.users.find({"active": True}, {"_id": 0, "id": 1}).to_list(500)
    total_active = len(users)
    for a in anns:
        sigs = await db.announcement_signatures.find({"announcement_id": a["id"]}, {"_id": 0, "pdf": 0}).to_list(500)
        a["signatures"] = sigs
        a["target_count"] = total_active if a.get("target_all") else len(a.get("target_user_ids") or [])
    return anns

@api.post("/announcements")
async def create_announcement(req: Request, u=Depends(admin_only)):
    payload = await _read_json(req)
    title = (payload.get("title") or "").strip()
    body = (payload.get("body") or "").strip()
    if not title or not body:
        raise HTTPException(400, "Título y texto obligatorios")
    doc = {"id": str(uuid.uuid4()), "title": title, "body": body, "target_all": bool(payload.get("target_all", True)), "target_user_ids": payload.get("target_user_ids") or [], "created_by": u["id"], "created_at": datetime.now(timezone.utc).isoformat()}
    await db.announcements.insert_one({**doc})
    return doc

@api.delete("/announcements/{aid}")
async def delete_announcement(aid: str, _=Depends(admin_only)):
    await db.announcements.delete_one({"id": aid})
    await db.announcement_signatures.delete_many({"announcement_id": aid})
    return {"ok": True}

@api.get("/announcements/pending")
async def pending_announcements(u=Depends(current_user)):
    anns = await db.announcements.find({}, {"_id": 0}).sort("created_at", 1).to_list(200)
    signed = await db.announcement_signatures.find({"user_id": u["id"]}, {"_id": 0, "announcement_id": 1}).to_list(500)
    signed_ids = {x["announcement_id"] for x in signed}
    out = []
    for a in anns:
        if a["id"] in signed_ids:
            continue
        if a.get("target_all") or u["id"] in (a.get("target_user_ids") or []):
            out.append(a)
    return out



def announcement_html(company_name, title, body, full_name, dni, signed_at, png_bytes, conform=True, notes=""):
    from html import escape as esc
    paragraphs = "".join(f"<p>{esc(p)}</p>" for p in str(body or "").split("\n") if p.strip())
    sig = base64.b64encode(png_bytes).decode()
    if conform:
        status_html = 'El/la trabajador/a abajo firmante declara haber leído el presente comunicado y firma en estado: <b style="color:#15803d;">CONFORME</b>.'
    else:
        status_html = 'El/la trabajador/a abajo firmante declara haber leído el presente comunicado y firma en estado: <b style="color:#b91c1c;">NO CONFORME</b>.'
    notes_html = f'<div style="margin-top:8px;padding:8px 10px;border:1px solid #cbd5e1;background:#f8fafc;border-radius:4px;"><b>Observaciones / Motivo del trabajador/a:</b> {esc(notes)}</div>' if str(notes or "").strip() else ""
    css = "body{font-family:Helvetica,Arial,sans-serif;color:#10192b;font-size:12px;margin:16px 0}p{margin:6px 0;text-align:justify}table.head{width:100%;border-bottom:2px solid #0f3a7d;margin-bottom:10px}td{vertical-align:bottom;padding:0}table.sign{margin-top:18px;width:100%}table.sign td{vertical-align:top}"
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>{css}</style></head><body><table class="head"><tr><td>{COMPANY_HEAD}</td><td style="text-align:right;font-size:11px;color:#475569">{esc(title)}</td></tr></table><h2 style="font-size:15px;margin:10px 0 12px;color:#0f3a7d">{esc(title)}</h2>{paragraphs}<p style="margin-top:18px">{status_html}</p>{notes_html}<table class="sign"><tr><td style="width:50%"><b>Nombre y apellidos:</b> {esc(full_name)}<br/><b>DNI:</b> {esc(dni)}<br/><b>Fecha de firma:</b> {esc(signed_at)}</td><td style="width:50%"><b>Firma:</b><br/><img src="data:image/png;base64,{sig}" width="260" /></td></tr></table></body></html>"""

async def upload_announcement_to_drive(pdf_bytes, title, full_name, dni):
    await load_drive_settings()
    if not drive_configured():
        return None
    st = await db.settings.find_one({"key": "announcements_folder"}) or {}
    folder = st.get("folder_id")
    if not folder:
        folder = await run_in_threadpool(drive_subfolder, "Comunicados Firmados")
        await db.settings.update_one({"key": "announcements_folder"}, {"$set": {"key": "announcements_folder", "folder_id": folder}}, upsert=True)
    def up():
        from googleapiclient.http import MediaIoBaseUpload
        fname = re.sub(r"[\w\- ]", "", f"Comunicado {title} - {full_name} {dni}", flags=re.UNICODE)
        meta = {"name": fname + ".pdf", "mimeType": "application/pdf", "parents": [folder]}
        return drive_service().files().create(body=meta, media_body=MediaIoBaseUpload(io.BytesIO(pdf_bytes), mimetype="application/pdf"), fields="id", supportsAllDrives=True).execute()["id"]
    return await run_in_threadpool(up)

@api.post("/announcements/{aid}/sign")
async def sign_announcement(aid: str, req: Request, u=Depends(current_user)):
    payload = await _read_json(req)
    ann = await db.announcements.find_one({"id": aid}, {"_id": 0})
    if not ann:
        raise HTTPException(404, "Comunicado no encontrado")
    dni = (payload.get("dni") or u.get("dni") or "").strip().upper()
    full_name = (payload.get("full_name") or f"{u.get('name','')} {u.get('surname','')}").strip()
    if dni and not u.get("dni"):
        await db.users.update_one({"id": u["id"]}, {"$set": {"dni": dni}})
    comp = await db.company_settings.find_one({"_id": "main"}, {"_id": 0}) or {}
    signed_at = datetime.now(ZoneInfo("Europe/Madrid")).strftime("%d/%m/%Y %H:%M")
    conform = bool(payload.get("conform", True))
    notes = (payload.get("notes") or "").strip()
    png = await run_in_threadpool(signature_png, payload.get("strokes") or [], float(payload.get("ratio") or 2.2))
    pdf_bytes = await run_in_threadpool(html_to_pdf, announcement_html(comp.get("company_name", "GRUPO PONUS"), ann["title"], ann["body"], full_name, dni, signed_at, png, conform, notes))
    drive_id = None
    try:
        drive_id = await upload_announcement_to_drive(pdf_bytes, ann["title"], full_name, dni)
    except Exception as e:
        logger.error("announcement drive upload failed: %s", e)
    file_id = f"/announcements/{aid}/pdf/{u['id']}"
    sig_doc = {"announcement_id": aid, "announcement_title": ann["title"], "user_id": u["id"], "full_name": full_name, "dni": dni, "signed_at": signed_at, "conform": conform, "notes": notes, "file_id": file_id, "drive_file_id": drive_id, "pdf": pdf_bytes}
    await db.announcement_signatures.update_one({"announcement_id": aid, "user_id": u["id"]}, {"$set": sig_doc}, upsert=True)
    return {"ok": True, "file_id": file_id, "drive_file_id": drive_id}

@api.get("/announcements/{aid}/pdf/{uid}")
async def get_announcement_pdf(aid: str, uid: str, u=Depends(current_user)):
    if u.get("role") != "admin" and u.get("id") != uid:
        raise HTTPException(403, "Sin permiso")
    doc = await db.announcement_signatures.find_one({"announcement_id": aid, "user_id": uid})
    if not doc or not doc.get("pdf"):
        raise HTTPException(404, "PDF firmado no encontrado")
    fname = re.sub(r"[\w\- ]", "", f"Comunicado_{doc.get('full_name','usuario')}_{doc.get('dni','')}")
    return StreamingResponse(io.BytesIO(doc["pdf"]), media_type="application/pdf", headers={"Content-Disposition": f'inline; filename="{fname}.pdf"'})

@api.get("/users/{uid}/announcements")
async def user_announcements_signed(uid: str, u=Depends(current_user)):
    if u.get("role") != "admin" and u.get("id") != uid:
        raise HTTPException(403, "Sin permiso")
    return await db.announcement_signatures.find({"user_id": uid}, {"_id": 0, "pdf": 0}).sort("signed_at", -1).to_list(100)

app.include_router(api)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
