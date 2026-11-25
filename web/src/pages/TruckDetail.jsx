import React, { useRef, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, Pencil, Trash2, Check, X, Upload, FileText, CircleDot, AlertTriangle, Printer } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { api, uploadFile, fileUrl } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { PageHeader, Spinner } from "@/components/common";
import { TruckForm } from "@/pages/Trucks";
import { DOC_KINDS, STATUS_LABEL, fmtDate, fmtDateTime, currentMonth } from "@/lib/constants";
import { exportIncidentsPdf } from "@/lib/pdf";
import { toast } from "sonner";

export default function TruckDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: t, loading, reload } = useApi(`/trucks/${id}`);
  const inc = useApi(`/incidents?truck_id=${id}&truck_list=true`);
  const notes = useApi(`/tyres/${id}/notes`);
  const [editing, setEditing] = useState(false);
  const [kind, setKind] = useState("otro");
  const [note, setNote] = useState("");
  const fileRef = useRef(null);

  if (loading) return <Spinner />;
  if (!t) return <p className="text-muted-foreground">Camión no encontrado.</p>;

  const del = async () => {
    if (!window.confirm(`¿Eliminar el camión ${t.plate} y sus incidencias, documentos y checklists?`)) return;
    try {
      await api(`/trucks/${id}`, { method: "DELETE" });
      navigate("/trucks");
    } catch (e) {
      toast.error(e.message);
    }
  };
  const decideDate = async (r, approve) => {
    try {
      await api(`/truck-date-requests/${r.id}/decide`, { method: "POST", body: { approve } });
      reload();
    } catch (e) {
      toast.error(e.message);
    }
  };
  const upload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await uploadFile(`/trucks/${id}/documents`, file, { kind });
      toast.success("Documento subido");
      reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  const delDoc = async (f) => {
    if (!window.confirm("¿Eliminar este documento?")) return;
    await api(`/files/${f.id}`, { method: "DELETE" });
    reload();
  };
  const addNote = async () => {
    if (!note.trim()) return;
    try {
      await api(`/tyres/${id}/notes`, { method: "POST", body: { text: note } });
      setNote("");
      notes.reload();
    } catch (e) {
      toast.error(e.message);
    }
  };
  const exportIncidents = () => {
    const year = Number((inc.data?.[0]?.date || currentMonth()).slice(0, 4));
    exportIncidentsPdf(t, inc.data ?? [], year);
  };

  return (
    <div data-testid="truck-detail-screen">
      <button onClick={() => navigate("/trucks")} className="mb-3 flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-ponus-ink">
        <ArrowLeft size={16} /> Camiones
      </button>
      <PageHeader title={t.plate} subtitle={[t.brand, t.model, t.year].filter(Boolean).join(" ") + ` · ${(t.km_current || 0).toLocaleString("es-ES")} km`}>
        <button onClick={() => setEditing(true)} data-testid="edit-truck-button" className="flex items-center gap-1.5 rounded-xl border px-4 py-2.5 font-semibold hover:bg-slate-50"><Pencil size={16} /> Editar</button>
        <button onClick={del} className="flex items-center gap-1.5 rounded-xl border border-red-200 px-4 py-2.5 font-semibold text-red-600 hover:bg-red-50"><Trash2 size={16} /> Eliminar</button>
      </PageHeader>

      {/* Checks */}
      <section className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {t.checks.map((c) => (
          <div key={c.key} data-testid={`check-${c.key}`} className={`rounded-2xl border bg-white p-4 ${c.ok ? "" : "border-red-300 bg-red-50"}`}>
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-muted-foreground">{c.label}</span>
              {c.ok ? <Check size={16} className="text-green-600" /> : <AlertTriangle size={16} className="text-red-500" />}
            </div>
            <div className={`mt-1 font-bold ${c.ok ? "text-ponus-ink" : "text-red-600"}`}>{c.value?.length === 10 ? fmtDate(c.value) : c.value}</div>
          </div>
        ))}
      </section>

      {/* Pending date proposals */}
      {t.pending_dates?.length > 0 && (
        <section className="mb-6 space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <h3 className="font-bold text-ponus-ink">Fechas propuestas pendientes</h3>
          {t.pending_dates.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3 text-sm">
              <span>{r.label}: <b>{fmtDate(r.date)}</b> · {r.user_name}</span>
              <div className="flex gap-2">
                <button onClick={() => decideDate(r, true)} className="flex items-center gap-1 rounded-lg bg-green-600 px-3 py-1.5 text-xs font-bold text-white"><Check size={14} /> Aprobar</button>
                <button onClick={() => decideDate(r, false)} className="flex items-center gap-1 rounded-lg bg-red-500 px-3 py-1.5 text-xs font-bold text-white"><X size={14} /> Rechazar</button>
              </div>
            </div>
          ))}
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Documents */}
        <section className="rounded-2xl border bg-white p-5">
          <h3 className="mb-3 font-bold text-ponus-ink">Documentos</h3>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <select value={kind} onChange={(e) => setKind(e.target.value)} className="rounded-lg border px-3 py-2 text-sm">
              {DOC_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
            </select>
            <input ref={fileRef} type="file" onChange={upload} className="hidden" id="doc-upload" data-testid="doc-upload-input" />
            <label htmlFor="doc-upload" className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-ponus-navy2 px-3 py-2 text-sm font-bold text-white hover:brightness-110"><Upload size={15} /> Subir</label>
          </div>
          <div className="space-y-2">
            {!t.documents?.length && <p className="text-sm text-muted-foreground">Sin documentos.</p>}
            {t.documents?.map((f) => (
              <div key={f.id} className="flex items-center justify-between gap-2 rounded-xl border p-3 text-sm">
                <a href={fileUrl(f.id)} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-2 font-semibold text-ponus-blue hover:underline">
                  <FileText size={16} className="shrink-0" /> <span className="truncate">{f.name}</span>
                </a>
                <button onClick={() => delDoc(f)} className="text-slate-400 hover:text-red-500"><Trash2 size={16} /></button>
              </div>
            ))}
          </div>
        </section>

        {/* Tyre notes */}
        <section className="rounded-2xl border bg-white p-5">
          <h3 className="mb-3 flex items-center gap-2 font-bold text-ponus-ink"><CircleDot size={18} /> Neumáticos {t.tyre_size && <span className="text-sm font-normal text-muted-foreground">({t.tyre_size})</span>}</h3>
          <div className="mb-3 flex gap-2">
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Nueva observación…" data-testid="tyre-note-input" className="flex-1 rounded-lg border px-3 py-2 text-sm outline-none focus:border-ponus-blue" />
            <button onClick={addNote} className="rounded-lg bg-ponus-navy2 px-3 py-2 text-sm font-bold text-white hover:brightness-110">Añadir</button>
          </div>
          <div className="space-y-2">
            {notes.loading ? <p className="text-sm text-muted-foreground">Cargando…</p> : !notes.data?.length ? <p className="text-sm text-muted-foreground">Sin observaciones.</p> : notes.data.map((n) => (
              <div key={n.id} className="rounded-xl bg-slate-50 p-3 text-sm">
                <p className="text-slate-700">{n.text}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{n.user_name} · {fmtDateTime(n.created_at)}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Incidents */}
      <section className="mt-6 rounded-2xl border bg-white p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-bold text-ponus-ink">Incidencias</h3>
          <button onClick={exportIncidents} className="flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-semibold hover:bg-slate-50"><Printer size={15} /> Informe de daños</button>
        </div>
        <div className="space-y-2">
          {inc.loading ? <p className="text-sm text-muted-foreground">Cargando…</p> : !inc.data?.length ? <p className="text-sm text-muted-foreground">Sin incidencias.</p> : inc.data.map((i) => (
            <div key={i.id} className="rounded-xl border p-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-ponus-ink">{i.user_name} · {fmtDate(i.date)}</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">{STATUS_LABEL[i.status]}</span>
              </div>
              <p className="mt-1 text-slate-700">{i.description}</p>
              {i.responsibility && <p className="mt-0.5 text-xs text-muted-foreground">Responsabilidad: {i.responsibility}</p>}
            </div>
          ))}
        </div>
      </section>

      <Dialog open={editing} onOpenChange={setEditing}>
        {editing && <TruckForm truck={t} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); reload(); }} />}
      </Dialog>
    </div>
  );
}
