import React, { useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { Check, X, Bell, CheckCheck, Trash2, Package, Wrench } from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { PageHeader, Spinner, EmptyState, StatusBadge } from "@/components/common";
import { REQ_LABEL, STATUS_LABEL, RESPONSIBILITY, fmtDate, fmtDateTime, adminNotifRoute } from "@/lib/constants";
import { toast } from "sonner";

export default function Alerts() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") || "requests";

  return (
    <div data-testid="alerts-screen">
      <PageHeader title="Avisos" subtitle="Solicitudes, incidencias y notificaciones" />
      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v })}>
        <TabsList className="mb-5">
          <TabsTrigger value="requests" data-testid="tab-requests">Solicitudes</TabsTrigger>
          <TabsTrigger value="incidents" data-testid="tab-incidents">Incidencias</TabsTrigger>
          <TabsTrigger value="notifications" data-testid="tab-notifications">Notificaciones</TabsTrigger>
        </TabsList>
        <TabsContent value="requests"><RequestsTab /></TabsContent>
        <TabsContent value="incidents"><IncidentsTab /></TabsContent>
        <TabsContent value="notifications"><NotificationsTab /></TabsContent>
      </Tabs>
    </div>
  );
}

function RequestsTab() {
  const { data, loading, reload } = useApi("/requests?inbox=true");
  if (loading) return <Spinner />;
  const items = data ?? [];

  const decide = async (r, approve) => {
    const note = approve ? "" : window.prompt("Motivo del rechazo (opcional):") ?? "";
    try {
      await api(`/requests/${r.id}/decide`, { method: "POST", body: { approve, note } });
      toast.success(approve ? "Solicitud aprobada" : "Solicitud rechazada");
      reload();
    } catch (e) {
      toast.error(e.message);
    }
  };
  const hide = async (r) => {
    try {
      await api(`/requests/${r.id}/hide`, { method: "POST" });
      reload();
    } catch (e) {
      toast.error(e.message);
    }
  };

  if (!items.length) return <EmptyState icon={CheckCheck} title="Sin solicitudes" hint="No hay solicitudes de vacaciones o días libres pendientes." />;

  return (
    <div className="space-y-3">
      {items.map((r) => (
        <div key={r.id} data-testid={`request-${r.id}`} className="rounded-2xl border bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-ponus-ink">{r.user_name}</span>
                <StatusBadge status={r.status} label={STATUS_LABEL[r.status]} />
              </div>
              <div className="mt-1 text-sm text-slate-700">{REQ_LABEL[r.type]} · {fmtDate(r.start_date)} → {fmtDate(r.end_date)}</div>
              {r.reason && <div className="mt-1 text-sm text-muted-foreground">{r.reason}</div>}
              {r.note && <div className="mt-1 text-sm italic text-muted-foreground">Nota: {r.note}</div>}
            </div>
            <div className="flex gap-2">
              {r.status === "pending" ? (
                <>
                  <button onClick={() => decide(r, true)} data-testid={`request-approve-${r.id}`} className="flex items-center gap-1 rounded-xl bg-green-600 px-4 py-2 text-sm font-bold text-white hover:brightness-110">
                    <Check size={16} /> Aprobar
                  </button>
                  <button onClick={() => decide(r, false)} data-testid={`request-reject-${r.id}`} className="flex items-center gap-1 rounded-xl bg-red-500 px-4 py-2 text-sm font-bold text-white hover:brightness-110">
                    <X size={16} /> Rechazar
                  </button>
                </>
              ) : (
                <button onClick={() => hide(r)} className="rounded-xl border px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                  Quitar
                </button>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function IncidentsTab() {
  const inc = useApi("/incidents?inbox=true");
  const jacks = useApi("/jack-incidents");
  if (inc.loading || jacks.loading) return <Spinner />;
  const items = inc.data ?? [];
  const jackItems = jacks.data ?? [];

  const update = async (i, body) => {
    try {
      await api(`/incidents/${i.id}`, { method: "PUT", body: { status: i.status, responsibility: i.responsibility || "", admin_notes: i.admin_notes || "", ...body } });
      toast.success("Incidencia actualizada");
      inc.reload();
    } catch (e) {
      toast.error(e.message);
    }
  };
  const solve = async (i) => {
    try {
      await api(`/incidents/${i.id}/solve`, { method: "POST" });
      toast.success("Incidencia resuelta");
      inc.reload();
    } catch (e) {
      toast.error(e.message);
    }
  };
  const resolveJack = async (j) => {
    try {
      await api(`/jack-incidents/${j.id}/resolve`, { method: "POST" });
      toast.success("Incidencia de transpaleta resuelta");
      jacks.reload();
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h3 className="flex items-center gap-2 font-bold text-ponus-ink"><Wrench size={18} /> Incidencias de camiones</h3>
        {!items.length && <EmptyState icon={CheckCheck} title="Sin incidencias" hint="No hay incidencias de camiones pendientes." />}
        {items.map((i) => (
          <div key={i.id} data-testid={`incident-${i.id}`} className="rounded-2xl border bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-ponus-ink">{i.plate}</span>
                  <StatusBadge status={i.status} label={STATUS_LABEL[i.status]} />
                </div>
                <div className="mt-1 text-sm text-muted-foreground">{i.user_name} · {fmtDate(i.date)}</div>
                <p className="mt-2 text-sm text-slate-700">{i.description}</p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <select
                value={i.responsibility || ""}
                onChange={(e) => update(i, { responsibility: e.target.value })}
                className="rounded-lg border px-3 py-1.5 text-sm"
              >
                <option value="">Responsabilidad…</option>
                {RESPONSIBILITY.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              {i.status === "pending" && (
                <>
                  <button onClick={() => update(i, { status: "approved" })} className="rounded-xl bg-green-600 px-3 py-1.5 text-sm font-bold text-white hover:brightness-110">Aceptar</button>
                  <button onClick={() => update(i, { status: "rejected" })} className="rounded-xl bg-red-500 px-3 py-1.5 text-sm font-bold text-white hover:brightness-110">Rechazar</button>
                </>
              )}
              <button onClick={() => solve(i)} data-testid={`incident-solve-${i.id}`} className="rounded-xl bg-ponus-navy2 px-3 py-1.5 text-sm font-bold text-white hover:brightness-110">Marcar resuelta</button>
            </div>
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <h3 className="flex items-center gap-2 font-bold text-ponus-ink"><Package size={18} /> Incidencias de transpaletas</h3>
        {!jackItems.length && <EmptyState icon={CheckCheck} title="Sin incidencias" hint="No hay incidencias de transpaletas abiertas." />}
        {jackItems.map((j) => (
          <div key={j.id} data-testid={`jack-incident-${j.id}`} className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border bg-white p-5">
            <div>
              <div className="font-bold text-ponus-ink">Transpaleta {j.jack_number}</div>
              <div className="mt-1 text-sm text-muted-foreground">{j.user_name} · {fmtDate(j.created_at?.slice(0, 10))}</div>
              <p className="mt-2 text-sm text-slate-700">{j.description}</p>
            </div>
            <button onClick={() => resolveJack(j)} className="rounded-xl bg-ponus-navy2 px-4 py-2 text-sm font-bold text-white hover:brightness-110">Solucionar</button>
          </div>
        ))}
      </section>
    </div>
  );
}

function NotificationsTab() {
  const navigate = useNavigate();
  const { data, loading, reload } = useApi("/notifications");
  if (loading) return <Spinner />;
  const items = data?.items ?? [];

  const readAll = async () => {
    await api("/notifications/read-all", { method: "POST" });
    reload();
  };
  const clearRead = async () => {
    await api("/notifications", { method: "DELETE" });
    reload();
  };
  const del = async (e, n) => {
    e.stopPropagation();
    await api(`/notifications/${n.id}`, { method: "DELETE" });
    reload();
  };
  const go = async (n) => {
    const route = adminNotifRoute(n);
    if (!n.read) await api("/notifications/read-all", { method: "POST" }).catch(() => {});
    if (route) navigate(route);
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <button onClick={readAll} className="flex items-center gap-1 rounded-xl border px-3 py-1.5 text-sm font-semibold hover:bg-slate-50"><CheckCheck size={16} /> Marcar todo leído</button>
        <button onClick={clearRead} className="flex items-center gap-1 rounded-xl border px-3 py-1.5 text-sm font-semibold hover:bg-slate-50"><Trash2 size={16} /> Borrar leídas</button>
      </div>
      {!items.length && <EmptyState icon={Bell} title="Sin notificaciones" />}
      {items.map((n) => (
        <div
          key={n.id}
          data-testid={`notification-${n.id}`}
          onClick={() => go(n)}
          className={`flex cursor-pointer items-start justify-between gap-3 rounded-2xl border p-4 transition hover:border-ponus-blue/60 hover:shadow-sm ${n.read ? "bg-white" : "border-ponus-blue/40 bg-ponus-blue/5"}`}
        >
          <div>
            <div className="flex items-center gap-2 font-bold text-ponus-ink">
              {!n.read && <span className="h-2 w-2 rounded-full bg-ponus-blue" />}
              {n.title}
            </div>
            <p className="mt-0.5 text-sm text-slate-700">{n.body}</p>
            <p className="mt-1 text-xs text-muted-foreground">{fmtDateTime(n.created_at)}</p>
          </div>
          <button onClick={(e) => del(e, n)} className="text-slate-400 hover:text-red-500"><Trash2 size={18} /></button>
        </div>
      ))}
    </div>
  );
}
