import React, { useState } from "react";
import { Building2, Plus, Pencil, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { PageHeader, Spinner, EmptyState } from "@/components/common";
import { toast } from "sonner";

export default function Clients() {
  const { data, loading, reload } = useApi("/clients");
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: "", cif: "", notes: "" });

  const open = (c) => {
    setEditing(c || { new: true });
    setForm({ name: c?.name || "", cif: c?.cif || "", notes: c?.notes || "" });
  };
  const save = async () => {
    if (!form.name.trim()) return toast.error("El nombre es obligatorio");
    try {
      if (editing.new) await api("/clients", { method: "POST", body: form });
      else await api(`/clients/${editing.id}`, { method: "PUT", body: form });
      toast.success("Empresa guardada");
      setEditing(null);
      reload();
    } catch (e) {
      toast.error(e.message);
    }
  };
  const del = async (c) => {
    if (!window.confirm(`¿Eliminar la empresa "${c.name}"?`)) return;
    try {
      await api(`/clients/${c.id}`, { method: "DELETE" });
      reload();
    } catch (e) {
      toast.error(e.message);
    }
  };

  if (loading) return <Spinner />;
  const items = data ?? [];

  return (
    <div data-testid="clients-screen">
      <PageHeader title="Empresas cliente" subtitle="Empresas a las que se da servicio">
        <button onClick={() => open(null)} data-testid="add-client-button" className="flex items-center gap-1.5 rounded-xl bg-ponus-navy2 px-4 py-2.5 font-bold text-white hover:brightness-110">
          <Plus size={18} /> Nueva empresa
        </button>
      </PageHeader>

      {!items.length ? (
        <EmptyState icon={Building2} title="Sin empresas" hint="Añade las empresas cliente para asignarlas en los fichajes." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((c) => (
            <div key={c.id} data-testid={`client-${c.id}`} className="rounded-2xl border bg-white p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-ponus-ink">{c.name}</div>
                  {c.cif && <div className="text-sm text-muted-foreground">CIF: {c.cif}</div>}
                </div>
                <div className="flex gap-1">
                  <button onClick={() => open(c)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><Pencil size={16} /></button>
                  <button onClick={() => del(c)} className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-500"><Trash2 size={16} /></button>
                </div>
              </div>
              {c.notes && <p className="mt-2 text-sm text-slate-600">{c.notes}</p>}
            </div>
          ))}
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing?.new ? "Nueva empresa" : "Editar empresa"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input label="Nombre" value={form.name} onChange={(v) => setForm({ ...form, name: v })} testId="client-name" />
            <Input label="CIF" value={form.cif} onChange={(v) => setForm({ ...form, cif: v })} testId="client-cif" />
            <Input label="Notas" value={form.notes} onChange={(v) => setForm({ ...form, notes: v })} testId="client-notes" />
          </div>
          <DialogFooter>
            <button onClick={() => setEditing(null)} className="rounded-xl border px-4 py-2 font-semibold hover:bg-slate-50">Cancelar</button>
            <button onClick={save} data-testid="save-client-button" className="rounded-xl bg-ponus-navy2 px-5 py-2 font-bold text-white hover:brightness-110">Guardar</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function Input({ label, value, onChange, testId, type = "text", placeholder }) {
  return (
    <div>
      <label className="mb-1 block text-sm font-semibold text-ponus-ink">{label}</label>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        data-testid={testId ? `${testId}-input` : undefined}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 outline-none focus:border-ponus-blue focus:ring-2 focus:ring-ponus-blue/30"
      />
    </div>
  );
}
