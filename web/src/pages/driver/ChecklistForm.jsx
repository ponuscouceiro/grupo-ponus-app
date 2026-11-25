import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Send, Loader2, ClipboardCheck } from "lucide-react";
import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { Spinner, EmptyState } from "@/components/common";
import { fmtDate } from "@/lib/constants";
import { toast } from "sonner";

const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
const toIso = (v) => {
  const t = (v || "").trim();
  let m = t.match(/^(\d{4})[/.\-\s](\d{1,2})[/.\-\s](\d{1,2})$/);
  let y, mo, d;
  if (m) [, y, mo, d] = m;
  else {
    m = t.match(/^(\d{1,2})[/.\-\s](\d{1,2})[/.\-\s](\d{2}|\d{4})$/) ?? t.match(/^(\d{2})(\d{2})(\d{2}|\d{4})$/);
    if (!m) return "";
    [, d, mo, y] = m;
    if (y.length === 2) y = `20${y}`;
  }
  const iso = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const dt = new Date(`${iso}T12:00:00`);
  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  return !isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === iso && iso <= todayIso ? iso : "";
};

export default function ChecklistForm() {
  const navigate = useNavigate();
  const status = useApi("/checklists/status");
  const tpl = useApi("/checklists/template");
  const [vals, setVals] = useState({});
  const [obs, setObs] = useState("");
  const [busy, setBusy] = useState(false);
  const loaded = useRef(false);

  const p = status.data?.pending;
  const edit = !p && status.data?.current?.editable ? status.data.current : null;
  const target = p ?? edit;

  useEffect(() => {
    if (loaded.current || !status.data) return;
    loaded.current = true;
    const src = p?.prefill ?? edit;
    if (src) {
      const v = {};
      Object.entries(src.items || {}).forEach(([k, it]) => (v[k] = it.date ? { date: fmtDate(it.date) } : it));
      setVals(v);
      setObs(src.observations ?? "");
    }
  }, [status.data, p, edit]);

  const set = (k, v) => setVals((o) => ({ ...o, [k]: { ...o[k], ...v } }));

  const save = async () => {
    const items = {};
    for (const sec of tpl.data ?? [])
      for (const it of sec.items) {
        const v = vals[it.key] ?? {};
        if (it.type === "date") {
          const iso = toIso(v.date ?? "");
          if (!iso) return toast.error("Revisa la fecha del último lavado (p. ej. 15/10/2026, 15-10-26 o 151026)");
          items[it.key] = { date: iso };
        } else {
          if (v.ok === undefined) return toast.error(`Marca Bien o Mal en: ${it.label}`);
          if (!v.ok && (v.note ?? "").trim().length < 3) return toast.error(`Explica por qué está mal: ${it.label}`);
          items[it.key] = { ok: v.ok, note: v.note ?? "" };
        }
      }
    setBusy(true);
    try {
      if (edit) await api(`/checklists/${edit.id}`, { method: "PUT", body: { week: edit.week, items, observations: obs } });
      else await api("/checklists", { method: "POST", body: { week: p.week, items, observations: obs } });
      toast.success(edit ? "Checklist modificado" : "Checklist enviado");
      navigate(-1);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="checklist-new-screen">
      <button onClick={() => navigate(-1)} className="mb-3 flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-ponus-ink"><ArrowLeft size={16} /> Volver</button>
      <h1 className="mb-4 text-xl font-black text-ponus-navy">{edit ? "Modificar checklist" : "Checklist semanal"}</h1>

      {status.loading || tpl.loading ? (
        <Spinner />
      ) : !target ? (
        <EmptyState icon={ClipboardCheck} title="No tienes ningún checklist pendiente" />
      ) : (
        <div className="space-y-4">
          <div className="rounded-2xl border bg-white p-4">
            <div className="text-xl font-black tracking-wide text-ponus-ink" data-testid="checklist-plate">{target.plate}</div>
            <p className="mt-1 text-sm text-muted-foreground">
              Semana del {fmtDate(target.week)} al {fmtDate(addDays(target.week, 4))}
              {p ? ` · camión con el que más días has trabajado (${p.days})` : " · puedes modificarlo hasta cerrar la jornada del viernes"}
            </p>
            {!!p?.prefill && <p className="mt-2 text-sm font-semibold text-amber-600">Los fallos del checklist anterior de este camión ({fmtDate(p.prefill.from_week)}) ya vienen marcados. Cámbialos si se han reparado.</p>}
          </div>

          {tpl.data?.map((sec) => (
            <div key={sec.title}>
              <div className="mb-2 mt-4 text-xs font-bold uppercase tracking-wide text-ponus-navy2">{sec.title}</div>
              <div className="space-y-2">
                {sec.items.map((it) => {
                  const v = vals[it.key] ?? {};
                  return (
                    <div key={it.key} data-testid={`check-item-${it.key}`} className="rounded-2xl border bg-white p-3">
                      <div className="mb-2 font-semibold text-ponus-ink">{it.label}</div>
                      {it.type === "date" ? (
                        <input
                          data-testid={`check-date-${it.key}`}
                          value={v.date ?? ""}
                          onChange={(e) => set(it.key, { date: e.target.value })}
                          placeholder="15/10/2026 · 15-10-26 · 151026"
                          className="w-full rounded-xl border px-3 py-2 outline-none focus:border-ponus-blue"
                        />
                      ) : (
                        <>
                          <div className="flex gap-2">
                            <button data-testid={`check-ok-${it.key}`} onClick={() => set(it.key, { ok: true })} className={`flex-1 rounded-xl border-2 py-2 text-sm font-bold ${v.ok === true ? "border-green-600 bg-green-50 text-green-700" : "border-slate-200 text-slate-500"}`}>✓ Bien</button>
                            <button data-testid={`check-ko-${it.key}`} onClick={() => set(it.key, { ok: false })} className={`flex-1 rounded-xl border-2 py-2 text-sm font-bold ${v.ok === false ? "border-red-500 bg-red-50 text-red-600" : "border-slate-200 text-slate-500"}`}>✗ Mal</button>
                          </div>
                          {v.ok === false && (
                            <textarea data-testid={`check-note-${it.key}`} value={v.note ?? ""} onChange={(e) => set(it.key, { note: e.target.value })} placeholder="Describe el problema" className="mt-2 w-full rounded-xl border px-3 py-2 text-sm outline-none focus:border-ponus-blue" rows={2} />
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          <div>
            <label className="mb-1 block text-sm font-semibold text-ponus-ink">Observaciones / sugerencias (opcional)</label>
            <textarea data-testid="check-observations" value={obs} onChange={(e) => setObs(e.target.value)} rows={3} className="w-full rounded-xl border px-3 py-2 outline-none focus:border-ponus-blue" />
          </div>

          <button onClick={save} disabled={busy} data-testid="checklist-submit-button" className="flex w-full items-center justify-center gap-2 rounded-xl bg-ponus-navy2 py-3.5 font-black text-white hover:brightness-110 disabled:opacity-60">
            {busy ? <Loader2 className="animate-spin" size={20} /> : <Send size={20} />} {edit ? "Guardar cambios" : "Enviar checklist"}
          </button>
        </div>
      )}
    </div>
  );
}
