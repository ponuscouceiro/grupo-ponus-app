import React, { useEffect, useState } from "react";
import { Disc3, ChevronRight } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { PageHeader, Spinner, EmptyState } from "@/components/common";
import { fmtDateTime } from "@/lib/constants";
import { toast } from "sonner";

export default function Tyres() {
  const { data, loading } = useApi("/trucks");
  const [open, setOpen] = useState(null);
  if (loading) return <Spinner />;
  const items = data ?? [];

  return (
    <div data-testid="tyres-screen">
      <PageHeader title="Neumáticos" subtitle="Medida y observaciones de los neumáticos de cada camión" />
      {!items.length ? (
        <EmptyState icon={Disc3} title="Sin camiones" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((t) => (
            <button key={t.id} data-testid={`tyre-truck-${t.id}`} onClick={() => setOpen(t.id)} className="flex items-center gap-3 rounded-2xl border bg-white p-5 text-left transition hover:-translate-y-0.5 hover:shadow-lg">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-ponus-gold/20 text-ponus-ink"><Disc3 size={24} /></span>
              <div className="min-w-0 flex-1">
                <div className="font-black text-ponus-ink">{t.plate}</div>
                <div className="truncate text-sm text-muted-foreground">{t.tyre_size ? `Medida: ${t.tyre_size}` : "Sin medida registrada"}</div>
              </div>
              <ChevronRight size={18} className="text-slate-300" />
            </button>
          ))}
        </div>
      )}

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Neumáticos</DialogTitle></DialogHeader>
          {open && <TyreDetail truckId={open} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TyreDetail({ truckId }) {
  const truck = useApi(`/trucks/${truckId}`);
  const notes = useApi(`/tyres/${truckId}/notes`);
  const [size, setSize] = useState("");
  const [note, setNote] = useState("");
  const [savingSize, setSavingSize] = useState(false);

  useEffect(() => {
    if (truck.data) setSize(truck.data.tyre_size || "");
  }, [truck.data]);

  if (truck.loading || !truck.data) return <Spinner />;
  const t = truck.data;

  const saveSize = async () => {
    setSavingSize(true);
    try {
      await api(`/trucks/${truckId}`, {
        method: "PUT",
        body: {
          plate: t.plate, brand: t.brand, model: t.model, year: t.year ?? null, km_current: t.km_current ?? 0,
          itv_expiry: t.itv_expiry ?? null, insurance_expiry: t.insurance_expiry ?? null, tachograph_expiry: t.tachograph_expiry ?? null,
          extinguisher_expiry: t.extinguisher_expiry ?? null, tyre_size: size.trim(),
          maintenance_last_km: t.maintenance_last_km ?? 0, maintenance_interval_km: t.maintenance_interval_km ?? 0,
          maintenance_next_date: t.maintenance_next_date ?? null, notes: t.notes ?? "",
        },
      });
      toast.success("Medida guardada");
      truck.reload();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSavingSize(false);
    }
  };

  const addNote = async () => {
    if (!note.trim()) return;
    try {
      await api(`/tyres/${truckId}/notes`, { method: "POST", body: { text: note } });
      setNote("");
      notes.reload();
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="text-xl font-black tracking-wide text-ponus-ink">{t.plate}</div>
      <div>
        <label className="mb-1 block text-sm font-bold text-ponus-ink">Medida de los neumáticos</label>
        <div className="flex gap-2">
          <input value={size} data-testid="tyre-size-input" onChange={(e) => setSize(e.target.value)} placeholder="Ej. 315/70 R22.5" className="flex-1 rounded-xl border px-3 py-2.5 outline-none focus:border-ponus-blue" />
          <button onClick={saveSize} disabled={savingSize} data-testid="save-tyre-size-button" className="rounded-xl bg-ponus-navy2 px-4 py-2.5 font-bold text-white hover:brightness-110 disabled:opacity-60">Guardar</button>
        </div>
      </div>
      <div>
        <label className="mb-1 block text-sm font-bold text-ponus-ink">Nueva observación</label>
        <div className="flex gap-2">
          <input value={note} data-testid="tyre-note-input" onChange={(e) => setNote(e.target.value)} placeholder="Ej. Cambiados los dos delanteros" className="flex-1 rounded-xl border px-3 py-2.5 outline-none focus:border-ponus-blue" />
          <button onClick={addNote} data-testid="add-tyre-note-button" className="rounded-xl bg-ponus-navy2 px-4 py-2.5 font-bold text-white hover:brightness-110">Añadir</button>
        </div>
      </div>
      <div className="space-y-2">
        <div className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Historial de observaciones</div>
        {notes.loading ? <Spinner /> : !notes.data?.length ? (
          <p className="text-sm text-muted-foreground">Sin observaciones todavía.</p>
        ) : (
          notes.data.map((n) => (
            <div key={n.id} className="rounded-xl bg-slate-50 p-3 text-sm">
              <p className="text-slate-700">{n.text}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{n.user_name} · {fmtDateTime(n.created_at)}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
