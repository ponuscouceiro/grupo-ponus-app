import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Fuel, Flag, Play, Pause, PlayCircle, Fingerprint, ClipboardCheck, ClipboardEdit, AlertTriangle, CalendarPlus, ChevronRight, Truck, CheckCircle2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { useAuth } from "@/context/AuthContext";
import { Spinner, EmptyState, StatusBadge } from "@/components/common";
import { Input } from "@/pages/Clients";
import { DriverCalendarView } from "@/components/DriverCalendarView";
import { TruckStatus } from "@/components/TruckStatus";
import { REQ_LABEL, STATUS_LABEL, fmtDate, parseNum } from "@/lib/constants";
import { toast } from "sonner";

const eur = (v) => (v ?? 0).toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (v) => (v ?? 0).toLocaleString("es-ES");

export default function DriverHome() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const shift = useApi("/shifts/current");
  const trucks = useApi("/trucks");
  const reqs = useApi("/requests/mine");
  const checklist = useApi("/checklists/status");
  const clients = useApi("/clients");
  const [calKey, setCalKey] = useState(0);
  const [startOpen, setStartOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [fuelOpen, setFuelOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // start form
  const [truckId, setTruckId] = useState("");
  const [km, setKm] = useState("");
  const [clientId, setClientId] = useState("");
  const [trailer, setTrailer] = useState(null);
  const [trailerPlate, setTrailerPlate] = useState("");
  const [trailerOpts, setTrailerOpts] = useState([]);
  // end form
  const [endKm, setEndKm] = useState("");
  const [route, setRoute] = useState("");
  const [pallets, setPallets] = useState("");
  const [highway, setHighway] = useState(null);
  const [halfDay, setHalfDay] = useState(false);
  const [toll, setToll] = useState("");
  // fuel form
  const [fuelKm, setFuelKm] = useState("");
  const [station, setStation] = useState("");
  const [fuelLit, setFuelLit] = useState("");
  const [fuelEur, setFuelEur] = useState("");
  const [adLit, setAdLit] = useState("");
  const [adEur, setAdEur] = useState("");

  const open = shift.data;
  const couceiro = /couceiro/i.test(open?.client_name || "");
  const refreshAll = () => { shift.reload(); checklist.reload(); setCalKey((k) => k + 1); };

  const onShiftError = (e, close) => {
    const msg = e.message ?? "";
    if (msg.startsWith("CHECKLIST:")) {
      toast.error(msg.replace("CHECKLIST:", "").trim());
      close();
      navigate("/conductor/checklist");
    } else toast.error(msg);
  };

  const openStart = async () => {
    setTruckId(""); setKm(""); setClientId(""); setTrailer(null); setTrailerPlate("");
    setStartOpen(true);
    try {
      const r = await api("/shifts/last-trailer");
      setTrailerOpts(r.trailers ?? []);
      setTrailer(!!r.trailer_plate || (r.truck_id ? false : null));
      if (r.trailer_plate) setTrailerPlate(r.trailer_plate);
      const t = (trucks.data ?? []).find((x) => x.id === r.truck_id);
      if (t) { setTruckId(t.id); setKm(String(t.km_current ?? "")); }
    } catch {}
  };

  const start = async () => {
    if (!truckId) return toast.error("Selecciona la matrícula");
    if (clients.data?.length && !clientId) return toast.error("Selecciona la empresa");
    if (!/^\d+$/.test(km)) return toast.error("Introduce los km de inicio");
    if (trailer === null) return toast.error("Indica si llevas remolque");
    if (trailer && trailerPlate.trim().length < 3) return toast.error("Escribe la matrícula del remolque");
    setBusy(true);
    try {
      await api("/shifts/start", { method: "POST", body: { truck_id: truckId, start_km: parseInt(km, 10), client_id: clientId || null, trailer_plate: trailer ? trailerPlate.trim() : null } });
      toast.success("Jornada iniciada · asistencia registrada");
      setStartOpen(false);
      refreshAll();
    } catch (e) {
      onShiftError(e, () => setStartOpen(false));
    } finally {
      setBusy(false);
    }
  };

  const end = async () => {
    if (!/^\d+$/.test(endKm)) return toast.error("Introduce los km finales");
    if (route.trim().length < 2) return toast.error("Indica la ruta realizada");
    if (pallets && !/^\d+$/.test(pallets)) return toast.error("El número de palets debe ser un número");
    if (highway === null) return toast.error("Indica si has cogido autopista");
    const tollEur = highway && toll.trim() ? parseNum(toll) : null;
    if (tollEur !== null && !(tollEur >= 0)) return toast.error("Revisa el precio de la autopista");
    setBusy(true);
    try {
      const r = await api("/shifts/end", { method: "POST", body: { end_km: parseInt(endKm, 10), highway, route: route.trim(), pallets: parseInt(pallets || "0", 10), toll_euros: tollEur, half_day: halfDay } });
      toast.success(`Jornada cerrada · ${r.end_km - r.start_km} km`);
      setEndOpen(false); setEndKm(""); setRoute(""); setPallets(""); setHighway(null); setHalfDay(false); setToll("");
      refreshAll();
    } catch (e) {
      onShiftError(e, () => setEndOpen(false));
    } finally {
      setBusy(false);
    }
  };

  const openFuel = async () => {
    setFuelKm(""); setFuelLit(""); setFuelEur(""); setAdLit(""); setAdEur("");
    setFuelOpen(true);
    api("/shifts/last-trailer").then((r) => setStation(r.station || "")).catch(() => {});
  };

  const refuel = async () => {
    const euros = parseNum(fuelEur);
    const liters = parseNum(fuelLit);
    if (!/^\d+$/.test(fuelKm)) return toast.error("Indica los km del camión al repostar");
    if (!(liters > 0)) return toast.error("Indica los litros repostados");
    if (!(euros > 0)) return toast.error("Indica el importe repostado en euros");
    const adL = adLit.trim() ? parseNum(adLit) : 0;
    const adE = adEur.trim() ? parseNum(adEur) : 0;
    if (!(adL >= 0) || !(adE >= 0) || (adL > 0) !== (adE > 0)) return toast.error("AdBlue: indica litros y euros (o deja los dos vacíos)");
    setBusy(true);
    try {
      await api("/shifts/fuel", { method: "POST", body: { km: parseInt(fuelKm, 10), liters, euros, station: station.trim(), adblue_liters: adL || null, adblue_euros: adE || null } });
      toast.success(`Repostaje de ${num(liters)} L · ${eur(euros)} € anotado`);
      setFuelOpen(false);
      shift.reload();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const togglePause = async () => {
    const paused = !!open?.paused;
    setBusy(true);
    try {
      await api(paused ? "/shifts/resume" : "/shifts/pause", { method: "POST" });
      toast.success(paused ? "Jornada reanudada" : "Jornada en pausa");
      shift.reload();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (shift.loading) return <Spinner />;
  const pend = checklist.data?.pending;
  const editable = !pend && checklist.data?.current?.editable ? checklist.data.current : null;

  return (
    <div data-testid="driver-home-screen" className="space-y-4">
      {/* Checklist cards */}
      {pend && (
        <Card onClick={() => navigate("/conductor/checklist")} testID="checklist-pending-card" border={pend.overdue ? "border-red-400" : "border-amber-400"} icon={<ClipboardCheck className={pend.overdue ? "text-red-500" : "text-amber-500"} size={30} />}
          title="Checklist semanal pendiente" sub={`${pend.plate} · ${pend.overdue ? "de la semana pasada, cúbrelo para poder fichar" : "obligatorio para cerrar la jornada del viernes"}`} />
      )}
      {!pend && editable && (
        <Card onClick={() => navigate("/conductor/checklist")} testID="checklist-edit-card" border="border-green-400" icon={<ClipboardEdit className="text-green-600" size={30} />}
          title="Checklist de esta semana cubierto" sub={`${editable.plate} · puedes revisarlo o modificarlo hasta cerrar la jornada del viernes`} />
      )}

      {/* Incident */}
      <Card onClick={() => navigate("/conductor/incidencia")} testID="driver-incident-card" border="border-red-400" icon={<AlertTriangle className="text-red-500" size={30} />}
        title="Incidencias del camión" sub="Notifica una avería o daño al administrador" />

      {/* Shift */}
      <div data-testid="shift-card" className="flex flex-col items-center rounded-2xl border bg-white p-6">
        <div className={`mb-3 flex h-24 w-24 items-center justify-center rounded-3xl border-4 ${open ? "border-green-500" : "border-ponus-navy2"}`}>
          <Truck size={46} className={open ? "text-green-500" : "text-ponus-navy2"} />
        </div>
        {open ? (
          <>
            <div className="text-2xl font-black tracking-wide text-ponus-ink" data-testid="shift-open-plate">{open.plate}</div>
            {open.trailer_plate && <div className="text-sm text-muted-foreground" data-testid="shift-open-trailer">Remolque: {open.trailer_plate}</div>}
            <div className="text-sm text-muted-foreground">Jornada en curso · inicio {num(open.start_km)} km{couceiro && open.start_time ? ` · ${open.start_time} h` : ""}</div>
            {open.paused && <div className="mt-1 text-sm font-bold text-amber-500" data-testid="shift-paused-label">En pausa desde las {open.pauses?.[open.pauses.length - 1]?.start}</div>}
            {open.client_name && <div className="text-sm text-muted-foreground" data-testid="shift-open-client">Empresa: {open.client_name}</div>}
            <div className="text-sm text-muted-foreground" data-testid="shift-open-fuel">
              Gasoil hoy: {num(open.fuel_liters)} L · {eur(open.fuel_euros)} €{open.adblue_liters ? ` · AdBlue ${num(open.adblue_liters)} L · ${eur(open.adblue_euros)} €` : ""}
            </div>
            <button onClick={openFuel} data-testid="add-refuel-button" className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border-2 border-ponus-navy2/20 py-3 font-bold text-ponus-navy2 hover:bg-slate-50">
              <Fuel size={18} /> Anotar repostaje
            </button>
            {couceiro && (
              <button onClick={togglePause} disabled={busy} data-testid={open.paused ? "resume-shift-button" : "pause-shift-button"} className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl border-2 border-ponus-navy2/20 py-3 font-bold text-ponus-navy2 hover:bg-slate-50">
                {open.paused ? <PlayCircle size={18} /> : <Pause size={18} />} {open.paused ? "Reanudar jornada" : "Pausar jornada (partida)"}
              </button>
            )}
            <button onClick={() => { setEndKm(""); setEndOpen(true); }} data-testid="end-shift-button" className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl bg-red-500 py-3.5 text-lg font-black text-white hover:brightness-110">
              <Flag size={20} /> Finalizar jornada
            </button>
          </>
        ) : (
          <>
            <div className="text-2xl font-black text-ponus-ink">Sin fichar</div>
            <div className="text-sm text-muted-foreground">Selecciona tu camión y anota los km de inicio</div>
            <button onClick={openStart} data-testid="start-shift-button" className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-ponus-gold py-3.5 text-lg font-black text-ponus-ink hover:brightness-105">
              <Fingerprint size={20} /> FICHAR · Iniciar jornada
            </button>
          </>
        )}
      </div>

      {/* Consumption */}
      {open && (
        <div data-testid="consumption-card" className="grid grid-cols-2 gap-4 rounded-2xl border-2 border-ponus-navy2 bg-white p-5">
          <div>
            <div className="text-xs font-black uppercase tracking-wide text-muted-foreground">Consumo medio · {open.plate}</div>
            <div className="text-2xl font-black text-ponus-navy" data-testid="shift-open-consumption">{open.consumption ? `${open.consumption.toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} L/100 km` : "Sin datos"}</div>
          </div>
          <div>
            <div className="text-xs font-black uppercase tracking-wide text-muted-foreground">Media km/día · mes</div>
            <div className="text-2xl font-black text-ponus-navy" data-testid="shift-open-month-avg-km">{open.month_avg_km != null ? `${num(open.month_avg_km)} km` : "—"}</div>
          </div>
        </div>
      )}

      {open && (
        <div className="rounded-2xl border bg-white p-5"><TruckStatus truckId={open.truck_id} /></div>
      )}

      {/* Calendar */}
      <h2 className="flex items-center gap-2 pt-2 text-lg font-black text-ponus-navy"><span className="h-5 w-1.5 rounded-full bg-ponus-gold" /> Mi calendario</h2>
      <DriverCalendarView refreshKey={calKey} />

      {/* Requests */}
      <h2 className="flex items-center gap-2 pt-2 text-lg font-black text-ponus-navy"><span className="h-5 w-1.5 rounded-full bg-ponus-gold" /> Vacaciones y días libres</h2>
      <button onClick={() => navigate("/conductor/solicitud")} data-testid="new-request-button" className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-ponus-navy2/20 py-3 font-bold text-ponus-navy2 hover:bg-slate-50">
        <CalendarPlus size={18} /> Solicitar vacaciones / días libres
      </button>
      {!reqs.data?.length ? (
        <EmptyState icon={CalendarPlus} title="No tienes solicitudes" />
      ) : (
        <div className="space-y-2">
          {reqs.data.map((r) => (
            <div key={r.id} data-testid={`my-request-${r.id}`} className="rounded-2xl border bg-white p-4">
              <div className="flex items-center justify-between">
                <span className="font-bold text-ponus-ink">{REQ_LABEL[r.type]}</span>
                <StatusBadge status={r.status} label={STATUS_LABEL[r.status]} />
              </div>
              <div className="mt-1 text-sm text-muted-foreground">{fmtDate(r.start_date)} → {fmtDate(r.end_date)}{r.reason ? ` · ${r.reason}` : ""}</div>
              {r.note && <div className="mt-1 text-sm italic text-muted-foreground">Admin: {r.note}</div>}
            </div>
          ))}
        </div>
      )}

      {/* ---- Start dialog ---- */}
      <Dialog open={startOpen} onOpenChange={setStartOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Iniciar jornada</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-sm font-bold text-ponus-ink">Matrícula del camión</label>
              <select value={truckId} data-testid="start-truck-select" onChange={(e) => { const t = trucks.data?.find((x) => x.id === e.target.value); setTruckId(e.target.value); if (t) setKm(String(t.km_current ?? "")); }} className="w-full rounded-xl border px-3.5 py-2.5">
                <option value="">Selecciona…</option>
                {(trucks.data ?? []).map((t) => <option key={t.id} value={t.id}>{t.plate} · {num(t.km_current)} km{t.all_ok ? "" : " ⚠"}</option>)}
              </select>
            </div>
            {!!clients.data?.length && (
              <div>
                <label className="mb-1 block text-sm font-bold text-ponus-ink">Empresa para la que trabajas hoy</label>
                <select value={clientId} data-testid="start-client-select" onChange={(e) => setClientId(e.target.value)} className="w-full rounded-xl border px-3.5 py-2.5">
                  <option value="">Seleccionar empresa</option>
                  {clients.data.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            )}
            <Input label="Km de inicio" type="number" value={km} onChange={setKm} testId="start-km" />
            <div>
              <label className="mb-1.5 block text-sm font-bold text-ponus-ink">¿Llevas remolque?</label>
              <div className="flex gap-2">
                <YN testID="start-trailer-no" active={trailer === false} onClick={() => setTrailer(false)}>No</YN>
                <YN testID="start-trailer-yes" active={trailer === true} onClick={() => setTrailer(true)}>Sí</YN>
              </div>
            </div>
            {trailer === true && (
              <div>
                <label className="mb-1 block text-sm font-bold text-ponus-ink">Matrícula del remolque</label>
                <input list="trailer-opts" value={trailerPlate} data-testid="start-trailer-input" onChange={(e) => setTrailerPlate(e.target.value.toUpperCase())} placeholder="Ej. R-1234-BCD" className="w-full rounded-xl border px-3.5 py-2.5 outline-none focus:border-ponus-blue" />
                <datalist id="trailer-opts">{trailerOpts.map((p) => <option key={p} value={p} />)}</datalist>
              </div>
            )}
            <button onClick={start} disabled={busy} data-testid="confirm-start-shift-button" className="flex w-full items-center justify-center gap-2 rounded-xl bg-ponus-navy2 py-3.5 font-black text-white hover:brightness-110 disabled:opacity-60"><Play size={18} /> Confirmar e iniciar</button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ---- End dialog ---- */}
      <Dialog open={endOpen} onOpenChange={setEndOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Finalizar jornada</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{open?.plate} · inicio {open?.start_km} km</p>
            <Input label="Km finales" type="number" value={endKm} onChange={setEndKm} testId="end-km" />
            <Input label="Ruta realizada" value={route} onChange={setRoute} testId="end-route" placeholder="Ej. Redondela – Vigo – Ourense" />
            <Input label="Nº de palets (opcional)" type="number" value={pallets} onChange={setPallets} testId="end-pallets" />
            <div>
              <label className="mb-1.5 block text-sm font-bold text-ponus-ink">¿Has cogido autopista?</label>
              <div className="flex gap-2">
                <YN testID="end-highway-no" active={highway === false} onClick={() => setHighway(false)}>No</YN>
                <YN testID="end-highway-yes" active={highway === true} onClick={() => setHighway(true)}>Sí</YN>
              </div>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-bold text-ponus-ink">Jornada</label>
              <div className="flex gap-2">
                <YN testID="end-fullday" active={!halfDay} onClick={() => setHalfDay(false)}>Día completo</YN>
                <YN testID="end-halfday" active={halfDay} onClick={() => setHalfDay(true)}>Medio día (1/2)</YN>
              </div>
            </div>
            {highway === true && <Input label="Precio de la autopista (€, opcional)" value={toll} onChange={setToll} testId="end-toll" placeholder="Ej. 12,40" />}
            <button onClick={end} disabled={busy} data-testid="confirm-end-shift-button" className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-500 py-3.5 font-black text-white hover:brightness-110 disabled:opacity-60"><Flag size={18} /> Cerrar jornada</button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ---- Fuel dialog ---- */}
      <Dialog open={fuelOpen} onOpenChange={setFuelOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Anotar repostaje</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{open?.plate} · llevas {num(open?.fuel_liters)} L · {eur(open?.fuel_euros)} € hoy</p>
            <Input label="Km del camión al repostar" type="number" value={fuelKm} onChange={setFuelKm} testId="refuel-km" />
            <Input label="Gasolinera (marca)" value={station} onChange={setStation} testId="refuel-station" placeholder="Ej. Repsol, Cepsa, Galp…" />
            <Input label="Litros repostados (llena el depósito)" value={fuelLit} onChange={setFuelLit} testId="refuel-liters" placeholder="Ej. 320,5" />
            <Input label="Euros repostados (€)" value={fuelEur} onChange={setFuelEur} testId="refuel-euros" placeholder="Ej. 485,50" />
            <div className="grid grid-cols-2 gap-3">
              <Input label="AdBlue (L)" value={adLit} onChange={setAdLit} testId="refuel-adblue-liters" placeholder="Opcional" />
              <Input label="AdBlue (€)" value={adEur} onChange={setAdEur} testId="refuel-adblue-euros" placeholder="Opcional" />
            </div>
            <button onClick={refuel} disabled={busy} data-testid="confirm-refuel-button" className="flex w-full items-center justify-center gap-2 rounded-xl bg-ponus-navy2 py-3.5 font-black text-white hover:brightness-110 disabled:opacity-60"><Fuel size={18} /> Guardar repostaje</button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Card({ onClick, testID, border, icon, title, sub }) {
  return (
    <button onClick={onClick} data-testid={testID} className={`flex w-full items-center gap-3 rounded-2xl border-2 bg-white p-4 text-left transition hover:shadow-md ${border}`}>
      {icon}
      <div className="min-w-0 flex-1">
        <div className="font-bold text-ponus-ink">{title}</div>
        <div className="text-sm text-muted-foreground">{sub}</div>
      </div>
      <ChevronRight size={22} className="text-slate-300" />
    </button>
  );
}

function YN({ active, onClick, children, testID }) {
  return (
    <button onClick={onClick} data-testid={testID} className={`flex flex-1 items-center justify-center gap-1 rounded-xl border-2 py-2.5 text-sm font-bold ${active ? "border-ponus-navy2 bg-ponus-navy2/10 text-ponus-navy2" : "border-slate-200 text-slate-500"}`}>
      {active && <CheckCircle2 size={15} />} {children}
    </button>
  );
}
