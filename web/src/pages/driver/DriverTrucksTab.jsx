import React, { useState } from "react";
import { Truck, AlertTriangle, ChevronRight } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useApi } from "@/lib/useApi";
import { Spinner, EmptyState } from "@/components/common";
import { TruckStatus } from "@/components/TruckStatus";

export default function DriverTrucksTab() {
  const { data, loading } = useApi("/trucks");
  const [open, setOpen] = useState(null);
  if (loading) return <Spinner />;
  const items = data ?? [];

  return (
    <div data-testid="driver-trucks-screen">
      <h1 className="mb-4 flex items-center gap-2 text-xl font-black text-ponus-navy">
        <span className="h-6 w-1.5 rounded-full bg-ponus-gold" /> Camiones
      </h1>
      {!items.length ? (
        <EmptyState icon={Truck} title="Sin camiones" />
      ) : (
        <div className="space-y-2">
          {items.map((t) => (
            <button key={t.id} data-testid={`driver-truck-${t.id}`} onClick={() => setOpen(t.id)} className="flex w-full items-center gap-3 rounded-2xl border bg-white p-4 text-left transition hover:shadow-md">
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${t.all_ok ? "bg-ponus-navy2/10 text-ponus-navy2" : "bg-red-100 text-red-600"}`}>
                <Truck size={22} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-black text-ponus-ink">{t.plate}</div>
                <div className="truncate text-sm text-muted-foreground">{[t.brand, t.model].filter(Boolean).join(" ") || "—"} · {(t.km_current || 0).toLocaleString("es-ES")} km</div>
              </div>
              {!t.all_ok && <AlertTriangle size={18} className="text-red-500" />}
              <ChevronRight size={18} className="text-slate-300" />
            </button>
          ))}
        </div>
      )}

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Ficha del camión</DialogTitle></DialogHeader>
          {open && <TruckStatus truckId={open} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
