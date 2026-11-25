import React from "react";
import { Clock, Truck } from "lucide-react";
import { useApi } from "@/lib/useApi";
import { PageHeader, Spinner, EmptyState } from "@/components/common";

export default function Today() {
  const { data, loading } = useApi("/shifts/today");
  if (loading) return <Spinner />;
  const items = data ?? [];

  return (
    <div data-testid="today-screen">
      <PageHeader title="Fichajes de hoy" subtitle={`${items.length} jornada(s) registradas hoy`} />
      {!items.length ? (
        <EmptyState icon={Clock} title="Sin fichajes hoy" hint="Todavía no hay ningún chófer que haya iniciado jornada." />
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Chófer</th>
                <th className="px-4 py-3">Camión</th>
                <th className="px-4 py-3">Empresa</th>
                <th className="px-4 py-3">Km inicio</th>
                <th className="px-4 py-3">Km final</th>
                <th className="px-4 py-3">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((s) => (
                <tr key={s.id} data-testid={`today-shift-${s.id}`} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-semibold text-ponus-ink">{s.user_name}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1.5"><Truck size={15} className="text-ponus-navy2" /> {s.plate}</span>
                    {s.trailer_plate && <div className="text-xs text-muted-foreground">Rem. {s.trailer_plate}</div>}
                  </td>
                  <td className="px-4 py-3">{s.client_name || "—"}</td>
                  <td className="px-4 py-3">{s.start_km?.toLocaleString("es-ES")}</td>
                  <td className="px-4 py-3">{s.end_km != null ? s.end_km.toLocaleString("es-ES") : "—"}</td>
                  <td className="px-4 py-3">
                    {s.status === "open" ? (
                      <span className="inline-flex rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-bold text-green-800">En jornada</span>
                    ) : (
                      <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">Cerrada</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
