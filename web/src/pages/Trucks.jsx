import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Truck, Plus, AlertTriangle, ChevronRight } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { PageHeader, Spinner, EmptyState } from "@/components/common";
import { Input } from "@/pages/Clients";
import { toast } from "sonner";

const EMPTY = { plate: "", brand: "", model: "", year: "", km_current: 0, itv_expiry: "", insurance_expiry: "", tachograph_expiry: "", extinguisher_expiry: "", tyre_size: "", maintenance_last_km: 0, maintenance_interval_km: 30000, maintenance_next_date: "", notes: "" };

export function TruckForm({ truck, onClose, onSaved }) {
  const [form, setForm] = useState(truck ? { ...EMPTY, ...truck } : EMPTY);
  const set = (k) => (v) => setForm({ ...form, [k]: v });
  const num = (k) => (v) => setForm({ ...form, [k]: v === "" ? "" : Number(v) });

  const save = async () => {
    if (!form.plate.trim()) return toast.error("La matrícula es obligatoria");
    const body = { ...form, year: form.year ? Number(form.year) : null, km_current: Number(form.km_current) || 0, maintenance_last_km: Number(form.maintenance_last_km) || 0, maintenance_interval_km: Number(form.maintenance_interval_km) || 0 };
    ["itv_expiry", "insurance_expiry", "tachograph_expiry", "extinguisher_expiry", "maintenance_next_date"].forEach((k) => { if (!body[k]) body[k] = null; });
    try {
      if (truck) await api(`/trucks/${truck.id}`, { method: "PUT", body });
      else await api("/trucks", { method: "POST", body });
      toast.success("Camión guardado");
      onSaved();
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <DialogContent className="max-h-[90vh] overflow-y-auto">
      <DialogHeader><DialogTitle>{truck ? "Editar camión" : "Nuevo camión"}</DialogTitle></DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Matrícula" value={form.plate} onChange={set("plate")} testId="truck-plate" />
        <Input label="Marca" value={form.brand} onChange={set("brand")} testId="truck-brand" />
        <Input label="Modelo" value={form.model} onChange={set("model")} testId="truck-model" />
        <Input label="Año" type="number" value={form.year} onChange={num("year")} testId="truck-year" />
        <Input label="Km actuales" type="number" value={form.km_current} onChange={num("km_current")} testId="truck-km" />
        <Input label="Medida neumáticos" value={form.tyre_size} onChange={set("tyre_size")} testId="truck-tyre" />
        <Input label="ITV (caducidad)" type="date" value={form.itv_expiry || ""} onChange={set("itv_expiry")} testId="truck-itv" />
        <Input label="Seguro (caducidad)" type="date" value={form.insurance_expiry || ""} onChange={set("insurance_expiry")} testId="truck-insurance" />
        <Input label="Tacógrafo (caducidad)" type="date" value={form.tachograph_expiry || ""} onChange={set("tachograph_expiry")} testId="truck-tacho" />
        <Input label="Extintores (caducidad)" type="date" value={form.extinguisher_expiry || ""} onChange={set("extinguisher_expiry")} testId="truck-ext" />
        <Input label="Último mantenimiento (km)" type="number" value={form.maintenance_last_km} onChange={num("maintenance_last_km")} />
        <Input label="Intervalo mantenimiento (km)" type="number" value={form.maintenance_interval_km} onChange={num("maintenance_interval_km")} />
        <Input label="Próximo mantenimiento (fecha)" type="date" value={form.maintenance_next_date || ""} onChange={set("maintenance_next_date")} />
        <Input label="Notas" value={form.notes} onChange={set("notes")} />
      </div>
      <DialogFooter>
        <button onClick={onClose} className="rounded-xl border px-4 py-2 font-semibold hover:bg-slate-50">Cancelar</button>
        <button onClick={save} data-testid="save-truck-button" className="rounded-xl bg-ponus-navy2 px-5 py-2 font-bold text-white hover:brightness-110">Guardar</button>
      </DialogFooter>
    </DialogContent>
  );
}

export default function Trucks() {
  const navigate = useNavigate();
  const { data, loading, reload } = useApi("/trucks");
  const [adding, setAdding] = useState(false);

  if (loading) return <Spinner />;
  const items = data ?? [];

  return (
    <div data-testid="trucks-screen">
      <PageHeader title="Camiones" subtitle={`${items.length} vehículo(s) en la flota`}>
        <button onClick={() => setAdding(true)} data-testid="add-truck-button" className="flex items-center gap-1.5 rounded-xl bg-ponus-navy2 px-4 py-2.5 font-bold text-white hover:brightness-110">
          <Plus size={18} /> Nuevo camión
        </button>
      </PageHeader>

      {!items.length ? (
        <EmptyState icon={Truck} title="Sin camiones" hint="Añade los vehículos de la flota." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((t) => (
            <button key={t.id} data-testid={`truck-${t.id}`} onClick={() => navigate(`/trucks/${t.id}`)} className="flex items-center gap-3 rounded-2xl border bg-white p-5 text-left transition hover:-translate-y-0.5 hover:shadow-lg">
              <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${t.all_ok ? "bg-ponus-navy2/10 text-ponus-navy2" : "bg-red-100 text-red-600"}`}>
                <Truck size={24} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-black text-ponus-ink">{t.plate}</div>
                <div className="truncate text-sm text-muted-foreground">{[t.brand, t.model].filter(Boolean).join(" ") || "—"}</div>
                <div className="text-xs text-muted-foreground">{(t.km_current || 0).toLocaleString("es-ES")} km</div>
                {!t.all_ok && <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700"><AlertTriangle size={12} /> Revisar</span>}
              </div>
              <ChevronRight size={18} className="text-slate-300" />
            </button>
          ))}
        </div>
      )}

      <Dialog open={adding} onOpenChange={setAdding}>
        {adding && <TruckForm onClose={() => setAdding(false)} onSaved={() => { setAdding(false); reload(); }} />}
      </Dialog>
    </div>
  );
}
