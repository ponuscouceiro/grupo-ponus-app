import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Users, Plus, Pencil, Trash2, FileSignature, Phone, ShieldCheck, CalendarDays } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { api, authUrl } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { useAuth } from "@/context/AuthContext";
import { PageHeader, Spinner, EmptyState } from "@/components/common";
import { Input } from "@/pages/Clients";
import { fmtDateTime, fullName } from "@/lib/constants";
import { toast } from "sonner";

const EMPTY = { username: "", name: "", surname: "", phone: "", email: "", dni: "", position: "Chófer", role: "driver", can_clock: true, active: true, pin: "" };

export default function Drivers() {
  const { user: me } = useAuth();
  const navigate = useNavigate();
  const { data, loading, reload } = useApi("/users");
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [discFor, setDiscFor] = useState(null);

  const open = (u) => {
    setEditing(u || { new: true });
    setForm(u ? { ...EMPTY, ...u, pin: "" } : EMPTY);
  };
  const save = async () => {
    if (!form.username.trim() || !form.name.trim()) return toast.error("Usuario y nombre son obligatorios");
    if (editing.new && !/^\d{4,6}$/.test(form.pin)) return toast.error("El PIN es obligatorio (4-6 dígitos)");
    const body = { ...form };
    if (!body.pin) delete body.pin;
    try {
      if (editing.new) await api("/users", { method: "POST", body });
      else await api(`/users/${editing.id}`, { method: "PUT", body });
      toast.success("Empleado guardado");
      setEditing(null);
      reload();
    } catch (e) {
      toast.error(e.message);
    }
  };
  const del = async (u) => {
    if (!window.confirm(`¿Eliminar a ${fullName(u)} y todos sus datos? Esta acción no se puede deshacer.`)) return;
    try {
      await api(`/users/${u.id}`, { method: "DELETE" });
      reload();
    } catch (e) {
      toast.error(e.message);
    }
  };

  if (loading) return <Spinner />;
  const items = data ?? [];

  return (
    <div data-testid="drivers-screen">
      <PageHeader title="Empleados" subtitle={`${items.length} usuario(s)`}>
        <button onClick={() => open(null)} data-testid="add-user-button" className="flex items-center gap-1.5 rounded-xl bg-ponus-navy2 px-4 py-2.5 font-bold text-white hover:brightness-110">
          <Plus size={18} /> Nuevo empleado
        </button>
      </PageHeader>

      {!items.length ? (
        <EmptyState icon={Users} title="Sin empleados" />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {items.map((u) => (
            <div key={u.id} data-testid={`user-${u.id}`} className="rounded-2xl border bg-white p-5">
              <div className="flex items-start justify-between gap-3">
                <button type="button" onClick={() => navigate(`/calendar?user=${u.id}`)} data-testid={`user-calendar-${u.id}`} className="group min-w-0 text-left">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-ponus-ink group-hover:text-ponus-blue">{fullName(u)}</span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${u.role === "admin" ? "bg-ponus-gold/20 text-ponus-ink" : "bg-slate-100 text-slate-600"}`}>
                      {u.role === "admin" ? "Administración" : "Chófer"}
                    </span>
                    {!u.active && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700">Inactivo</span>}
                    {u.discipline_signed ? (
                      <span className="flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-700"><ShieldCheck size={12} /> Firmado</span>
                    ) : (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-700">Sin firmar</span>
                    )}
                  </div>
                  <div className="mt-1 space-y-0.5 text-sm text-muted-foreground">
                    <div>@{u.username} · {u.position}</div>
                    {u.phone && <div className="flex items-center gap-1"><Phone size={13} /> {u.phone}</div>}
                    {u.dni && <div>DNI: {u.dni}</div>}
                  </div>
                  <div className="mt-2 flex items-center gap-1 text-xs font-bold text-ponus-blue opacity-0 transition group-hover:opacity-100"><CalendarDays size={13} /> Ver calendario</div>
                </button>
                <div className="flex shrink-0 gap-1">
                  <button onClick={() => setDiscFor(u)} title="Firmas" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><FileSignature size={16} /></button>
                  <button onClick={() => open(u)} title="Editar" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><Pencil size={16} /></button>
                  {u.id !== me?.id && <button onClick={() => del(u)} title="Eliminar" className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-500"><Trash2 size={16} /></button>}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Edit / create dialog */}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editing?.new ? "Nuevo empleado" : "Editar empleado"}</DialogTitle></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Usuario" value={form.username} onChange={(v) => setForm({ ...form, username: v })} testId="user-username" />
            <Input label="Nombre" value={form.name} onChange={(v) => setForm({ ...form, name: v })} testId="user-name" />
            <Input label="Apellidos" value={form.surname} onChange={(v) => setForm({ ...form, surname: v })} testId="user-surname" />
            <Input label="Teléfono" value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} testId="user-phone" />
            <Input label="DNI" value={form.dni} onChange={(v) => setForm({ ...form, dni: v })} testId="user-dni" />
            <Input label="Email" value={form.email} onChange={(v) => setForm({ ...form, email: v })} testId="user-email" />
            <Input label="Puesto" value={form.position} onChange={(v) => setForm({ ...form, position: v })} testId="user-position" />
            <Input label={editing?.new ? "PIN (4-6 dígitos)" : "Nuevo PIN (opcional)"} type="password" value={form.pin} onChange={(v) => setForm({ ...form, pin: v.replace(/\D/g, "") })} testId="user-pin" />
            <div>
              <label className="mb-1 block text-sm font-semibold text-ponus-ink">Rol</label>
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} data-testid="user-role-select" className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5">
                <option value="driver">Chófer</option>
                <option value="admin">Administración</option>
              </select>
            </div>
            <div className="flex items-center gap-4 pt-7">
              <label className="flex items-center gap-2 text-sm font-semibold text-ponus-ink">
                <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="h-4 w-4 accent-ponus-navy2" /> Activo
              </label>
              {form.role === "admin" && (
                <label className="flex items-center gap-2 text-sm font-semibold text-ponus-ink">
                  <input type="checkbox" checked={form.can_clock} onChange={(e) => setForm({ ...form, can_clock: e.target.checked })} className="h-4 w-4 accent-ponus-navy2" /> Puede fichar
                </label>
              )}
            </div>
          </div>
          <DialogFooter>
            <button onClick={() => setEditing(null)} className="rounded-xl border px-4 py-2 font-semibold hover:bg-slate-50">Cancelar</button>
            <button onClick={save} data-testid="save-user-button" className="rounded-xl bg-ponus-navy2 px-5 py-2 font-bold text-white hover:brightness-110">Guardar</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Discipline signatures dialog */}
      <Dialog open={!!discFor} onOpenChange={(o) => !o && setDiscFor(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Firmas · {fullName(discFor)}</DialogTitle></DialogHeader>
          {discFor && <DisciplineList uid={discFor.id} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DisciplineList({ uid }) {
  const { data, loading } = useApi(`/users/${uid}/discipline`);
  if (loading) return <Spinner />;
  const sigs = data ?? [];
  if (!sigs.length) return <p className="py-4 text-sm text-muted-foreground">Este empleado aún no ha firmado el régimen disciplinario.</p>;
  return (
    <div className="space-y-2">
      {sigs.map((s) => (
        <a key={s.id} href={authUrl(`/discipline/${s.id}/pdf`)} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-xl border p-3 text-sm hover:bg-slate-50">
          <span><b>Versión {s.version}</b> · {fmtDateTime(s.signed_at)}</span>
          <span className="font-semibold text-ponus-blue">Ver PDF</span>
        </a>
      ))}
    </div>
  );
}
