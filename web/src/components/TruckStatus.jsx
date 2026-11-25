import React from "react";
import { Check, AlertTriangle, FileText, Truck } from "lucide-react";
import { useApi } from "@/lib/useApi";
import { fileUrl } from "@/lib/api";
import { DOC_KINDS, fmtDate } from "@/lib/constants";

/** Read-only status of a truck for drivers: document checks + uploaded files. */
export function TruckStatus({ truckId }) {
  const { data: t, loading } = useApi(`/trucks/${truckId}`);
  if (loading || !t) return <div className="py-4 text-sm text-muted-foreground">Cargando camión…</div>;

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <Truck size={20} className="text-ponus-navy2" />
        <span className="text-lg font-black text-ponus-navy">{t.plate}</span>
        <span className="text-sm text-muted-foreground">{[t.brand, t.model].filter(Boolean).join(" ")}</span>
      </div>
      <div className="space-y-2">
        {t.checks.map((c) => (
          <div key={c.key} data-testid={`truck-check-${c.key}`} className="flex items-center gap-2 text-sm">
            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-white ${c.ok ? "bg-green-600" : "bg-red-500"}`}>
              {c.ok ? <Check size={14} /> : <AlertTriangle size={14} />}
            </span>
            <span className="flex-1 font-semibold text-ponus-ink">{c.label}</span>
            <span className={`font-bold ${c.ok ? "text-green-600" : "text-red-600"}`}>{c.value?.length === 10 ? fmtDate(c.value) : c.value}</span>
          </div>
        ))}
      </div>
      <div className="mt-4 text-xs font-bold uppercase tracking-wide text-muted-foreground">Documentos</div>
      {!t.documents?.length ? (
        <p className="mt-1 text-sm text-muted-foreground">Aún no hay documentos subidos.</p>
      ) : (
        <div className="mt-2 space-y-3">
          {DOC_KINDS.filter((k) => t.documents.some((d) => d.kind === k.key)).map((k) => (
            <div key={k.key}>
              <div className="mb-1 text-xs font-bold text-ponus-navy2">{k.label}</div>
              {t.documents.filter((d) => d.kind === k.key).map((d) => (
                <a key={d.id} href={fileUrl(d.id)} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-lg border p-2 text-sm font-semibold text-ponus-blue hover:bg-slate-50">
                  <FileText size={15} /> {d.name}
                </a>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
