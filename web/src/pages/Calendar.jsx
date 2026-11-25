import React, { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Printer, Plus, Trash2, Pencil } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { PageHeader, Spinner } from "@/components/common";
import { Input } from "@/pages/Clients";
import { DAY_TYPES, DAY_LABEL, PRINT_COLORS, DAY_FG, HALF_DAY_COLOR, isHalfDay, currentMonth, monthTitle, shiftMonth, fmtDate, fullName, todayISO } from "@/lib/constants";
import { exportCalendarPdf, exportRouteSheetPdf } from "@/lib/pdf";
import { toast } from "sonner";

const WD = ["L", "M", "X", "J", "V", "S", "D"];

export default function Calendar() {
  const [params] = useSearchParams();
  const [month, setMonth] = useState(currentMonth());
  const [uid, setUid] = useState(params.get("user") || "");
  const users = useApi("/users");
  const activeUsers = (users.data ?? []).filter((u) => u.active);
  const selected = uid || activeUsers[0]?.id || "";
  const cal = useApi(selected ? `/calendar?month=${month}&user_id=${selected}` : null);
  const [dayFor, setDayFor] = useState(null);
  const [manual, setManual] = useState(false);

  const grid = useMemo(() => {
    if (!cal.data) return null;
    const map = {};
    cal.data.entries.forEach((e) => (map[e.date] = e));
    const hol = {};
    cal.data.holidays.forEach((h) => (hol[h.date] = h.name));
    const [y, m] = month.split("-").map(Number);
    const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7;
    const days = new Date(y, m, 0).getDate();
    const cells = Array(offset).fill(null);
    for (let d = 1; d <= days; d++) {
      const iso = `${month}-${String(d).padStart(2, "0")}`;
      const wd = new Date(y, m - 1, d).getDay();
      const entry = map[iso];
      cells.push({ d, iso, entry, half: isHalfDay(entry), holiday: hol[iso], weekend: wd === 0 || wd === 6 });
    }
    return cells;
  }, [cal.data, month]);

  const exportCal = () => cal.data && exportCalendarPdf(cal.data, month);
  const exportRoute = async () => {
    try {
      const data = await api(`/shifts?month=${month}&user_id=${selected}`);
      exportRouteSheetPdf(data, month);
    } catch (e) {
      toast.error(e.message);
    }
  };

  if (users.loading) return <Spinner />;

  return (
    <div data-testid="calendar-screen">
      <PageHeader title="Calendario" subtitle="Asistencias, vacaciones y ausencias por empleado">
        <button onClick={() => setManual(true)} data-testid="add-manual-shift-button" className="flex items-center gap-1.5 rounded-xl border bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50"><Plus size={16} /> Jornada manual</button>
        <button onClick={exportCal} className="flex items-center gap-1.5 rounded-xl border bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50"><Printer size={16} /> Calendario PDF</button>
        <button onClick={exportRoute} className="flex items-center gap-1.5 rounded-xl border bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50"><Printer size={16} /> Hoja de ruta PDF</button>
      </PageHeader>

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <select value={selected} onChange={(e) => setUid(e.target.value)} data-testid="calendar-user-select" className="rounded-xl border bg-white px-3 py-2.5 font-semibold text-ponus-ink">
          {activeUsers.map((u) => <option key={u.id} value={u.id}>{fullName(u)}</option>)}
        </select>
        <div className="flex items-center gap-2 rounded-xl border bg-white px-2 py-1">
          <button onClick={() => setMonth(shiftMonth(month, -1))} className="rounded-lg p-1.5 hover:bg-slate-100"><ChevronLeft size={18} /></button>
          <span className="min-w-[130px] text-center text-sm font-bold text-ponus-ink">{monthTitle(month)}</span>
          <button onClick={() => setMonth(shiftMonth(month, 1))} className="rounded-lg p-1.5 hover:bg-slate-100"><ChevronRight size={18} /></button>
        </div>
      </div>

      {cal.loading || !grid ? (
        <Spinner />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr,280px]">
          <div className="rounded-2xl border bg-white p-4">
            <div className="mb-2 grid grid-cols-7 gap-1.5 text-center text-xs font-bold text-muted-foreground">
              {WD.map((w) => <div key={w}>{w}</div>)}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {grid.map((c, i) =>
                !c ? (
                  <div key={i} />
                ) : (
                  <button
                    key={c.iso}
                    data-testid={`day-${c.iso}`}
                    onClick={() => setDayFor(c)}
                    style={c.entry ? { background: c.half ? HALF_DAY_COLOR : PRINT_COLORS[c.entry.type], color: c.half ? "#0A1F44" : DAY_FG[c.entry.type] || "#fff" } : {}}
                    className={`relative flex min-h-[64px] flex-col rounded-lg border p-1.5 text-left text-xs transition hover:ring-2 hover:ring-ponus-blue/40 ${c.entry ? "" : c.holiday || c.weekend ? "border-ponus-gold/70 bg-ponus-gold/5" : "bg-slate-50"}`}
                  >
                    <span className="font-bold">{c.d}</span>
                    {c.entry && <span className="mt-0.5 line-clamp-2 text-[10px] font-semibold leading-tight">{c.half ? "Media jornada" : DAY_LABEL[c.entry.type]}</span>}
                    {c.holiday && <span className="mt-auto truncate text-[9px] text-amber-600">★ {c.holiday}</span>}
                  </button>
                ),
              )}
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-2xl border bg-white p-4">
              <h3 className="mb-3 font-bold text-ponus-ink">Resumen de {monthTitle(month)}</h3>
              <dl className="space-y-1.5 text-sm">
                <Row label="Días trabajados" value={cal.data.summary.worked} />
                <Row label="Días de ausencia" value={cal.data.summary.absences} />
                <Row label="Días laborables" value={cal.data.summary.working_days} />
                <Row label="Km recorridos" value={cal.data.summary.km?.toLocaleString("es-ES")} />
              </dl>
            </div>
            <div className="rounded-2xl border bg-white p-4">
              <h3 className="mb-2 font-bold text-ponus-ink">Leyenda</h3>
              <div className="space-y-1.5 text-xs">
                {DAY_TYPES.map((t) => (
                  <div key={t} className="flex items-center gap-2">
                    <span className="h-3.5 w-3.5 rounded" style={{ background: PRINT_COLORS[t] }} />
                    <span>{DAY_LABEL[t]}: <b>{cal.data.summary.counts[t] ?? 0}</b></span>
                  </div>
                ))}
                <div className="flex items-center gap-2">
                  <span className="h-3.5 w-3.5 rounded" style={{ background: HALF_DAY_COLOR }} />
                  <span>Media jornada (1/2 día)</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {dayFor && <DayDialog day={dayFor} userId={selected} onClose={() => setDayFor(null)} onSaved={() => { setDayFor(null); cal.reload(); }} />}
      {manual && <ShiftFormDialog mode="create" userId={selected} date={todayISO()} onClose={() => setManual(false)} onSaved={() => { setManual(false); cal.reload(); }} />}
    </div>
  );
}

const Row = ({ label, value }) => (
  <div className="flex items-center justify-between">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="font-bold text-ponus-ink">{value ?? 0}</dd>
  </div>
);

const n2 = (v) => (v ?? 0).toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nkm = (v) => (v ?? 0).toLocaleString("es-ES");
const hhmm = (m) => (m == null ? null : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")} h`);

function ShiftLine({ s, onEdit, onDelete }) {
  const km = s.end_km != null ? s.end_km - s.start_km : null;
  const couceiro = /couceiro/i.test(s.client_name || "");
  const stations = [...new Set((s.refuels ?? []).map((r) => r.station).filter(Boolean))].join(", ");
  const field = (label, value) => (
    <div className="flex justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-semibold text-ponus-ink">{value}</span>
    </div>
  );
  const actionable = s.status !== "open" && (onEdit || onDelete);
  return (
    <div className="rounded-lg border bg-white p-3 text-sm">
      <div className="mb-1 flex items-center gap-2 font-black text-ponus-ink">
        {s.plate}{s.trailer_plate ? <span className="text-xs font-semibold text-muted-foreground">Rem. {s.trailer_plate}</span> : null}
        {s.status === "open" && <span className="rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-bold text-green-700">En curso</span>}
        {actionable && (
          <span className="ml-auto flex gap-1">
            {onEdit && <button onClick={() => onEdit(s)} data-testid={`edit-shift-${s.id}`} title="Modificar jornada" className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"><Pencil size={15} /></button>}
            {onDelete && <button onClick={() => onDelete(s)} data-testid={`delete-shift-${s.id}`} title="Borrar jornada" className="rounded-lg p-1 text-slate-500 hover:bg-red-50 hover:text-red-500"><Trash2 size={15} /></button>}
          </span>
        )}
      </div>
      <div className="space-y-0.5">
        {s.client_name && field("Empresa", s.client_name)}
        {field("Km", `${nkm(s.start_km)} → ${s.end_km != null ? nkm(s.end_km) : "—"}${km != null ? ` (${nkm(km)} km)` : ""}`)}
        {s.route && field("Ruta", s.route)}
        {couceiro && s.start_time && field("Horario", `${s.start_time} – ${s.end_time ?? "…"}${hhmm(s.worked_minutes) ? ` · ${hhmm(s.worked_minutes)}` : ""}`)}
        {(s.pallets ?? 0) > 0 && field("Palets", s.pallets)}
        {(s.fuel_liters || s.fuel_euros) ? field("Gasoil", `${n2(s.fuel_liters)} L · ${n2(s.fuel_euros)} €`) : null}
        {(s.adblue_liters || s.adblue_euros) ? field("AdBlue", `${n2(s.adblue_liters)} L · ${n2(s.adblue_euros)} €`) : null}
        {stations && field("Gasolinera", stations)}
        {field("Autopista", s.highway ? `Sí${s.toll_euros ? ` · ${n2(s.toll_euros)} €` : ""}` : "No")}
        {field("Jornada", s.half_day ? "Media jornada" : "Día completo")}
      </div>
    </div>
  );
}

function DayDialog({ day, userId, onClose, onSaved }) {
  const [type, setType] = useState(day.entry?.type || "asistencia");
  const [reason, setReason] = useState(day.entry?.reason || "");
  const [endDate, setEndDate] = useState("");
  const [editShift, setEditShift] = useState(null);

  const save = async () => {
    try {
      await api("/calendar", { method: "PUT", body: { user_id: userId, date: day.iso, end_date: endDate || null, type, reason } });
      toast.success("Día actualizado");
      onSaved();
    } catch (e) {
      toast.error(e.message);
    }
  };
  const clear = async () => {
    try {
      await api(`/calendar?user_id=${userId}&date=${day.iso}`, { method: "DELETE" });
      toast.success("Día borrado");
      onSaved();
    } catch (e) {
      toast.error(e.message);
    }
  };
  const delShift = async (s) => {
    if (!window.confirm(`¿Borrar la jornada de ${s.plate} del ${fmtDate(day.iso)}? Se recalcularán los km del camión.`)) return;
    try {
      await api(`/shifts/${s.id}`, { method: "DELETE" });
      toast.success("Jornada borrada");
      onSaved();
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <>
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{fmtDate(day.iso)}</DialogTitle></DialogHeader>
          {!!day.entry?.shifts?.length && (
            <div className="space-y-2 rounded-xl bg-slate-50 p-3" data-testid="day-shifts">
              <div className="text-xs font-bold uppercase tracking-wide text-ponus-navy2">Jornadas del día</div>
              {day.entry.shifts.map((s, i) => <ShiftLine key={s.id || i} s={s} onEdit={setEditShift} onDelete={delShift} />)}
            </div>
          )}
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-sm font-semibold text-ponus-ink">Tipo de día</label>
              <select value={type} onChange={(e) => setType(e.target.value)} data-testid="day-type-select" className="w-full rounded-xl border px-3.5 py-2.5">
                {DAY_TYPES.map((t) => <option key={t} value={t}>{DAY_LABEL[t]}</option>)}
              </select>
            </div>
            <Input label="Motivo / nota" value={reason} onChange={setReason} testId="day-reason" />
            {type !== "asistencia" && <Input label="Hasta (opcional, para periodos)" type="date" value={endDate} onChange={setEndDate} testId="day-end" />}
          </div>
          <DialogFooter>
            {day.entry && <button onClick={clear} data-testid="day-clear-button" className="mr-auto flex items-center gap-1 rounded-xl border border-red-200 px-4 py-2 font-semibold text-red-600 hover:bg-red-50"><Trash2 size={16} /> Borrar día</button>}
            <button onClick={onClose} className="rounded-xl border px-4 py-2 font-semibold hover:bg-slate-50">Cancelar</button>
            <button onClick={save} data-testid="day-save-button" className="rounded-xl bg-ponus-navy2 px-5 py-2 font-bold text-white hover:brightness-110">Guardar</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {editShift && <ShiftFormDialog mode="edit" shift={editShift} onClose={() => setEditShift(null)} onSaved={() => { setEditShift(null); onSaved(); }} />}
    </>
  );
}

function ShiftFormDialog({ mode, userId, date, shift, onClose, onSaved }) {
  const trucks = useApi(mode === "create" ? "/trucks" : null);
  const clients = useApi("/clients");
  const [f, setF] = useState(
    mode === "edit"
      ? {
          truck_id: shift.truck_id, client_id: shift.client_id || "", trailer_plate: shift.trailer_plate || "",
          start_km: String(shift.start_km ?? ""), end_km: shift.end_km != null ? String(shift.end_km) : "", route: shift.route || "",
          pallets: String(shift.pallets ?? ""), highway: !!shift.highway, toll_euros: shift.toll_euros != null ? String(shift.toll_euros) : "", half_day: !!shift.half_day,
          fuel_liters: shift.fuel_liters ? String(shift.fuel_liters) : "", fuel_euros: shift.fuel_euros ? String(shift.fuel_euros) : "",
          adblue_liters: shift.adblue_liters ? String(shift.adblue_liters) : "", adblue_euros: shift.adblue_euros ? String(shift.adblue_euros) : "",
          start_time: shift.start_time || "", end_time: shift.end_time || "", pause_start: shift.pauses?.[0]?.start || "", pause_end: shift.pauses?.[0]?.end || "",
        }
      : { date: date || todayISO(), truck_id: "", client_id: "", trailer_plate: "", start_km: "", end_km: "", route: "", pallets: "", highway: false, toll_euros: "", half_day: false, fuel_liters: "", fuel_euros: "", adblue_liters: "", adblue_euros: "", start_time: "", end_time: "", pause_start: "", pause_end: "" },
  );
  const set = (k) => (v) => setF((o) => ({ ...o, [k]: v }));
  const clientName = mode === "edit" && f.client_id === (shift.client_id || "") ? shift.client_name || "" : (clients.data ?? []).find((c) => c.id === f.client_id)?.name || "";
  const couceiro = /couceiro/i.test(clientName);

  const save = async () => {
    if (mode === "create" && !f.truck_id) return toast.error("Selecciona el camión");
    if (f.start_km === "" || f.end_km === "") return toast.error("Indica los km de inicio y fin");
    if ((f.route || "").trim().length < 2) return toast.error("Indica la ruta realizada");
    const n = (v) => (String(v).trim() === "" ? null : Number(String(v).replace(",", ".")));
    const common = {
      client_id: f.client_id || null, trailer_plate: f.trailer_plate || null,
      start_km: Number(f.start_km), end_km: Number(f.end_km), route: f.route.trim(), pallets: Number(f.pallets) || 0,
      highway: f.highway, toll_euros: f.highway ? n(f.toll_euros) : null, half_day: f.half_day,
      fuel_liters: n(f.fuel_liters), fuel_euros: n(f.fuel_euros), adblue_liters: n(f.adblue_liters), adblue_euros: n(f.adblue_euros),
      ...(couceiro ? { start_time: f.start_time || null, end_time: f.end_time || null, pause_start: f.pause_start || "", pause_end: f.pause_end || "" } : {}),
    };
    try {
      if (mode === "edit") await api(`/shifts/${shift.id}`, { method: "PUT", body: common });
      else await api("/shifts/manual", { method: "POST", body: { ...common, user_id: userId, date: f.date, truck_id: f.truck_id, reason: "" } });
      toast.success(mode === "edit" ? "Jornada modificada" : "Jornada registrada");
      onSaved();
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{mode === "edit" ? `Modificar jornada · ${shift.plate}` : "Registrar jornada"}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {mode === "create" ? (
            <>
              <Input label="Fecha" type="date" value={f.date} onChange={set("date")} testId="manual-date" />
              <div>
                <label className="mb-1 block text-sm font-semibold text-ponus-ink">Camión</label>
                <select value={f.truck_id} onChange={(e) => set("truck_id")(e.target.value)} data-testid="manual-truck-select" className="w-full rounded-xl border px-3.5 py-2.5">
                  <option value="">Selecciona…</option>
                  {(trucks.data ?? []).map((t) => <option key={t.id} value={t.id}>{t.plate}</option>)}
                </select>
              </div>
            </>
          ) : (
            <div className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-muted-foreground sm:col-span-2">Camión <b className="text-ponus-ink">{shift.plate}</b> · {fmtDate(shift.date)}</div>
          )}
          <div>
            <label className="mb-1 block text-sm font-semibold text-ponus-ink">Empresa</label>
            <select value={f.client_id} onChange={(e) => set("client_id")(e.target.value)} data-testid="shift-client-select" className="w-full rounded-xl border px-3.5 py-2.5">
              <option value="">Sin empresa</option>
              {(clients.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <Input label="Remolque" value={f.trailer_plate} onChange={set("trailer_plate")} testId="shift-trailer" />
          <Input label="Km inicio" type="number" value={f.start_km} onChange={set("start_km")} testId="shift-start-km" />
          <Input label="Km final" type="number" value={f.end_km} onChange={set("end_km")} testId="shift-end-km" />
          <Input label="Ruta" value={f.route} onChange={set("route")} testId="shift-route" />
          <Input label="Palets" type="number" value={f.pallets} onChange={set("pallets")} />
          <Input label="Gasoil (litros)" value={f.fuel_liters} onChange={set("fuel_liters")} />
          <Input label="Gasoil (euros)" value={f.fuel_euros} onChange={set("fuel_euros")} />
          <Input label="AdBlue (litros)" value={f.adblue_liters} onChange={set("adblue_liters")} />
          <Input label="AdBlue (euros)" value={f.adblue_euros} onChange={set("adblue_euros")} />
          {f.highway && <Input label="Peajes (euros)" value={f.toll_euros} onChange={set("toll_euros")} />}
          {couceiro && (
            <>
              <Input label="Hora inicio (HH:MM)" value={f.start_time} onChange={set("start_time")} testId="shift-start-time" placeholder="08:00" />
              <Input label="Hora fin (HH:MM)" value={f.end_time} onChange={set("end_time")} testId="shift-end-time" placeholder="18:00" />
              <Input label="Pausa inicio (HH:MM)" value={f.pause_start} onChange={set("pause_start")} placeholder="13:00" />
              <Input label="Pausa fin (HH:MM)" value={f.pause_end} onChange={set("pause_end")} placeholder="14:00" />
            </>
          )}
          <div className="flex items-center gap-4 pt-7 sm:col-span-2">
            <label className="flex items-center gap-2 text-sm font-semibold text-ponus-ink"><input type="checkbox" checked={f.highway} onChange={(e) => set("highway")(e.target.checked)} className="h-4 w-4 accent-ponus-navy2" /> Autopista</label>
            <label className="flex items-center gap-2 text-sm font-semibold text-ponus-ink"><input type="checkbox" checked={f.half_day} onChange={(e) => set("half_day")(e.target.checked)} className="h-4 w-4 accent-ponus-navy2" /> Media jornada</label>
          </div>
        </div>
        <DialogFooter>
          <button onClick={onClose} className="rounded-xl border px-4 py-2 font-semibold hover:bg-slate-50">Cancelar</button>
          <button onClick={save} data-testid={mode === "edit" ? "save-edit-shift-button" : "save-manual-shift-button"} className="rounded-xl bg-ponus-navy2 px-5 py-2 font-bold text-white hover:brightness-110">Guardar jornada</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
