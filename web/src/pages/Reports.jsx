import React, { useState } from "react";
import { Printer, CalendarRange, Route, HardDriveUpload, Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/common";
import { MONTHS, currentMonth } from "@/lib/constants";
import { exportAllDriversPdf, exportAllRouteSheetsPdf } from "@/lib/pdf";
import { toast } from "sonner";

export default function Reports() {
  const now = currentMonth();
  const [year, setYear] = useState(Number(now.slice(0, 4)));
  const [month, setMonth] = useState(now);
  const [opts, setOpts] = useState({ fuel: true, pallets: true, hours: true });
  const [busy, setBusy] = useState("");

  const years = [];
  for (let y = Number(now.slice(0, 4)); y >= Number(now.slice(0, 4)) - 5; y--) years.push(y);

  const monthsOfYear = () => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);

  const run = async (key, fn) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy("");
    }
  };

  const driversMonth = () => run("dm", async () => {
    const all = await api(`/calendar/all?month=${month}`);
    exportAllDriversPdf([{ month, all }]);
  });
  const routeMonth = () => run("rm", async () => {
    const all = await api(`/shifts/all?month=${month}`);
    exportAllRouteSheetsPdf([{ month, all }], opts);
  });
  const driversYear = () => run("dy", async () => {
    const byMonth = [];
    for (const m of monthsOfYear()) byMonth.push({ month: m, all: await api(`/calendar/all?month=${m}`) });
    exportAllDriversPdf(byMonth);
  });
  const routeYear = () => run("ry", async () => {
    const byMonth = [];
    for (const m of monthsOfYear()) byMonth.push({ month: m, all: await api(`/shifts/all?month=${m}`) });
    exportAllRouteSheetsPdf(byMonth, opts);
  });
  const dailyNow = () => run("daily", async () => {
    await api("/reports/daily/run", { method: "POST" });
    toast.success("Informe diario generado y subido a Google Drive");
  });

  const Btn = ({ id, icon: Icon, label, onClick }) => (
    <button onClick={onClick} disabled={!!busy} data-testid={`report-${id}`} className="flex items-center gap-2 rounded-xl bg-ponus-navy2 px-4 py-2.5 font-bold text-white transition hover:brightness-110 disabled:opacity-60">
      {busy === id ? <Loader2 className="animate-spin" size={18} /> : <Icon size={18} />} {label}
    </button>
  );

  return (
    <div data-testid="reports-screen">
      <PageHeader title="Informes" subtitle="Exporta los fichajes y hojas de ruta en PDF imprimible" />

      <div className="space-y-6">
        <section className="rounded-2xl border bg-white p-6">
          <h2 className="mb-4 flex items-center gap-2 font-bold text-ponus-ink"><CalendarRange size={18} /> Por mes</h2>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <select value={month} onChange={(e) => setMonth(e.target.value)} data-testid="report-month-select" className="rounded-xl border px-3 py-2.5 font-semibold">
              {MONTHS.map((mn, i) => {
                const mv = `${year}-${String(i + 1).padStart(2, "0")}`;
                return <option key={mv} value={mv}>{mn} {year}</option>;
              })}
            </select>
          </div>
          <div className="flex flex-wrap gap-3">
            <Btn id="dm" icon={Printer} label="Fichajes del mes (plantilla)" onClick={driversMonth} />
            <Btn id="rm" icon={Route} label="Hojas de ruta del mes" onClick={routeMonth} />
          </div>
        </section>

        <section className="rounded-2xl border bg-white p-6">
          <h2 className="mb-4 flex items-center gap-2 font-bold text-ponus-ink"><CalendarRange size={18} /> Por año</h2>
          <div className="mb-4">
            <select value={year} onChange={(e) => setYear(Number(e.target.value))} data-testid="report-year-select" className="rounded-xl border px-3 py-2.5 font-semibold">
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
          <div className="flex flex-wrap gap-3">
            <Btn id="dy" icon={Printer} label="Fichajes del año (plantilla)" onClick={driversYear} />
            <Btn id="ry" icon={Route} label="Hojas de ruta del año" onClick={routeYear} />
          </div>
        </section>

        <section className="rounded-2xl border bg-white p-6">
          <h2 className="mb-3 font-bold text-ponus-ink">Opciones de la hoja de ruta</h2>
          <div className="flex flex-wrap gap-5">
            {[["fuel", "Incluir gasoil / AdBlue"], ["pallets", "Incluir palets"], ["hours", "Incluir horas (Couceiro)"]].map(([k, label]) => (
              <label key={k} className="flex items-center gap-2 text-sm font-semibold text-ponus-ink">
                <input type="checkbox" checked={opts[k]} onChange={(e) => setOpts({ ...opts, [k]: e.target.checked })} className="h-4 w-4 accent-ponus-navy2" /> {label}
              </label>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border bg-white p-6">
          <h2 className="mb-3 flex items-center gap-2 font-bold text-ponus-ink"><HardDriveUpload size={18} /> Informe diario a Google Drive</h2>
          <p className="mb-4 text-sm text-muted-foreground">Genera ahora el informe diario y lo sube a Google Drive (requiere Drive conectado).</p>
          <Btn id="daily" icon={HardDriveUpload} label="Ejecutar ahora" onClick={dailyNow} />
        </section>
      </div>
    </div>
  );
}
