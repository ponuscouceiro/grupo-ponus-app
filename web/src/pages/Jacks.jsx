import React, { useState } from "react";
import { Package, Plus, Trash2, ChevronDown, AlertTriangle, Check } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { PageHeader, Spinner, EmptyState } from "@/components/common";
import { Input } from "@/pages/Clients";
import { fmtDateTime } from "@/lib/constants";
import { toast } from "sonner";

export default function Jacks() {
  const { data, loading, reload } = useApi("/jacks");
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ number: "", notes: "" });
  const [openId, setOpenId] = useState(null);

  const save = async () => {
    if (!form.number.trim()) return toast.error("Indica el número de la transpaleta");
    try {
      await api("/jacks", { method: "POST", body: form });
      toast.success("Transpaleta añadida");
      setAdding(false);
      setForm({ number: "", notes: "" });
      reload();
    } catch (e) {
      toast.error(e.message);
    }
  };
  const del = async (j) => {
    if (!window.confirm(`¿Eliminar la transpaleta ${j.number}?`)) return;
    try {
      await api(`/jacks/${j.id}`, { method: "DELETE" });
      reload();
    } catch (e) {
      toast.error(e.message);
    }
  };

  if (loading) return <Spinner />;
  const items = data ?? [];

  return (
    <div data-testid="jacks-screen">
      <PageHeader title="Transpaletas" subtitle="Transpaletas eléctricas y sus incidencias">
        <button onClick={() => setAdding(true)} data-testid="add-jack-button" className="flex items-center gap-1.5 rounded-xl bg-ponus-navy2 px-4 py-2.5 font-bold text-white hover:brightness-110">
          <Plus size={18} /> Nueva transpaleta
        </button>
      </PageHeader>

      {!items.length ? (
        <EmptyState icon={Package} title="Sin transpaletas" hint="Añade las transpaletas eléctricas de la flota." />
      ) : (
        <div className="space-y-3">
          {items.map((j) => (
            <div key={j.id} data-testid={`jack-${j.id}`} className="rounded-2xl border bg-white">
              <div className="flex items-center justify-between gap-3 p-5">
                <button onClick={() => setOpenId(openId === j.id ? null : j.id)} className="flex flex-1 items-center gap-3 text-left">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-ponus-navy2/10 text-ponus-navy2"><Package size={22} /></span>
                  <div>
                    <div className="font-bold text-ponus-ink">Transpaleta {j.number}</div>
                    {j.notes && <div className="text-sm text-muted-foreground">{j.notes}</div>}
                  </div>
                  {j.open_incidents > 0 && (
                    <span className="flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-700"><AlertTriangle size={13} /> {j.open_incidents}</span>
                  )}
                  <ChevronDown size={18} className={`ml-auto text-slate-400 transition ${openId === j.id ? "rotate-180" : ""}`} />
                </button>
                <button onClick={() => del(j)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-500"><Trash2 size={18} /></button>
              </div>
              {openId === j.id && <JackIncidents jackId={j.id} onChange={reload} />}
            </div>
          ))}
        </div>
      )}

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent>
          <DialogHeader><DialogTitle>Nueva transpaleta</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <Input label="Número" value={form.number} onChange={(v) => setForm({ ...form, number: v })} testId="jack-number" />
            <Input label="Notas" value={form.notes} onChange={(v) => setForm({ ...form, notes: v })} testId="jack-notes" />
          </div>
          <DialogFooter>
            <button onClick={() => setAdding(false)} className="rounded-xl border px-4 py-2 font-semibold hover:bg-slate-50">Cancelar</button>
            <button onClick={save} data-testid="save-jack-button" className="rounded-xl bg-ponus-navy2 px-5 py-2 font-bold text-white hover:brightness-110">Guardar</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function JackIncidents({ jackId, onChange }) {
  const { data, loading, reload } = useApi(`/jacks/${jackId}`);
  if (loading) return <div className="border-t px-5 py-4 text-sm text-muted-foreground">Cargando…</div>;
  const incidents = data?.incidents ?? [];

  const resolve = async (i) => {
    try {
      await api(`/jack-incidents/${i.id}/resolve`, { method: "POST" });
      toast.success("Incidencia resuelta");
      reload();
      onChange?.();
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <div className="space-y-2 border-t px-5 py-4">
      {!incidents.length && <p className="text-sm text-muted-foreground">Sin incidencias registradas.</p>}
      {incidents.map((i) => (
        <div key={i.id} className="flex items-start justify-between gap-3 rounded-xl bg-slate-50 p-3">
          <div>
            <p className="text-sm text-slate-700">{i.description}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{i.user_name} · {fmtDateTime(i.created_at)}</p>
          </div>
          {i.resolved ? (
            <span className="flex items-center gap-1 whitespace-nowrap rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-bold text-sky-700"><Check size={13} /> Resuelta</span>
          ) : (
            <button onClick={() => resolve(i)} className="whitespace-nowrap rounded-lg bg-ponus-navy2 px-3 py-1.5 text-xs font-bold text-white hover:brightness-110">Solucionar</button>
          )}
        </div>
      ))}
    </div>
  );
}
