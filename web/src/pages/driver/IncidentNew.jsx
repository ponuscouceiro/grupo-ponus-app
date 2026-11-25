import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Send, Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { AttachmentPicker } from "@/components/AttachmentPicker";
import { dmyToIso, fmtDate, todayISO } from "@/lib/constants";
import { toast } from "sonner";

export default function IncidentNew() {
  const navigate = useNavigate();
  const trucks = useApi("/trucks");
  const [tid, setTid] = useState("");
  const [date, setDate] = useState(fmtDate(todayISO()));
  const [desc, setDesc] = useState("");
  const [atts, setAtts] = useState([]);
  const [busy, setBusy] = useState(false);

  const list = useMemo(() => trucks.data ?? [], [trucks.data]);
  useEffect(() => {
    if (list.length === 1) setTid(list[0].id);
  }, [list]);

  const submit = async () => {
    if (!tid) return toast.error("Selecciona el camión");
    if (desc.trim().length < 3) return toast.error("Describe la incidencia");
    const iso = dmyToIso(date);
    if (!iso) return toast.error("Fecha con formato DD/MM/AAAA");
    setBusy(true);
    try {
      await api("/incidents", { method: "POST", body: { truck_id: tid, description: desc.trim(), date: iso, photo_ids: atts.map((a) => a.id) } });
      toast.success("Incidencia enviada al administrador");
      navigate(-1);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="incident-new-screen">
      <button onClick={() => navigate(-1)} className="mb-3 flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-ponus-ink"><ArrowLeft size={16} /> Volver</button>
      <h1 className="mb-4 text-xl font-black text-ponus-navy">Notificar incidencia</h1>

      <div className="space-y-4 rounded-2xl border bg-white p-5">
        <div>
          <label className="mb-2 block text-sm font-bold text-ponus-ink">Camión</label>
          <div className="flex flex-wrap gap-2">
            {list.map((t) => (
              <button key={t.id} data-testid={`incident-truck-${t.id}`} onClick={() => setTid(t.id)} className={`rounded-xl border-2 px-4 py-2 text-sm font-bold ${tid === t.id ? "border-ponus-navy2 bg-ponus-navy2/10 text-ponus-navy2" : "border-slate-200 text-slate-500"}`}>
                {t.plate}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="mb-1 block text-sm font-bold text-ponus-ink">Fecha (DD/MM/AAAA)</label>
          <input data-testid="incident-date-input" value={date} onChange={(e) => setDate(e.target.value)} className="w-full rounded-xl border px-3 py-2.5 outline-none focus:border-ponus-blue" />
        </div>
        <div>
          <label className="mb-1 block text-sm font-bold text-ponus-ink">¿Qué ha pasado?</label>
          <textarea data-testid="incident-description-input" value={desc} onChange={(e) => setDesc(e.target.value)} rows={4} placeholder="Describe el daño o problema" className="w-full rounded-xl border px-3 py-2.5 outline-none focus:border-ponus-blue" />
        </div>
        <div>
          <label className="mb-1 block text-sm font-bold text-ponus-ink">Fotos o archivos (opcional)</label>
          <AttachmentPicker value={atts} onChange={setAtts} scope="incident" testID="incident-attachments" />
        </div>
        <button onClick={submit} disabled={busy} data-testid="incident-submit-button" className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-500 py-3.5 font-black text-white hover:brightness-110 disabled:opacity-60">
          {busy ? <Loader2 className="animate-spin" size={20} /> : <Send size={20} />} Enviar incidencia
        </button>
      </div>
    </div>
  );
}
