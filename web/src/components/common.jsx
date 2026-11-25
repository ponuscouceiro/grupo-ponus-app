import React from "react";
import { Loader2 } from "lucide-react";

export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="flex items-center gap-3">
        <span className="h-9 w-1.5 shrink-0 rounded-full bg-ponus-gold" />
        <div>
          <h1 className="text-2xl font-black tracking-tight text-ponus-navy lg:text-3xl">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
        </div>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Spinner({ className = "" }) {
  return (
    <div className={`flex items-center justify-center py-16 ${className}`} data-testid="loading-spinner">
      <Loader2 className="animate-spin text-ponus-navy2" size={30} />
    </div>
  );
}

export function EmptyState({ icon: Icon, title, hint }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center">
      {Icon && <Icon className="mb-3 text-slate-300" size={42} />}
      <p className="font-semibold text-ponus-ink">{title}</p>
      {hint && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-center text-sm text-red-700">
      <p className="font-semibold">{message || "Ha ocurrido un error"}</p>
      {onRetry && (
        <button onClick={onRetry} className="mt-2 font-bold underline">
          Reintentar
        </button>
      )}
    </div>
  );
}

const TONE = {
  pending: "bg-amber-100 text-amber-800",
  approved: "bg-green-100 text-green-800",
  rejected: "bg-red-100 text-red-800",
  resolved: "bg-sky-100 text-sky-800",
};
export function StatusBadge({ status, label }) {
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${TONE[status] || "bg-slate-100 text-slate-700"}`}>{label}</span>;
}
