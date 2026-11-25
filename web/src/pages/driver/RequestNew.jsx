import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Send, Loader2, ChevronLeft, ChevronRight } from "lucide-react";
import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { AttachmentPicker } from "@/components/AttachmentPicker";
import { REQ_TYPES, REQ_LABEL, currentMonth, monthTitle, shiftMonth, fmtDate } from "@/lib/constants";
import { toast } from "sonner";

const WD = ["L", "M", "X", "J", "V", "S", "D"];

export default function RequestNew() {
  const navigate = useNavigate();
  const [type, setType] = useState("vacaciones");
  const [month, setMonth] = useState(currentMonth());
  const [start, setStart] = useState();
  const [end, setEnd] = useState();
  const [reason, setReason] = useState("");
  const [atts, setAtts] = useState([]);
  const [busy, setBusy] = useState(false);
  const hol = useApi(`/holidays?year=${month.slice(0, 4)}`);
  const hols = {};
  hol.data?.forEach((h) => (hols[h.date] = h.name));

  const pick = (d) => {
    if (!start || end || d < start) {
      setStart(d);
      setEnd(undefined);
    } else setEnd(d);
  };

  const grid = useMemo(() => {
    const [y, m] = month.split("-").map(Number);
    const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7;
    const days = new Date(y, m, 0).getDate();
    const cells = Array(offset).fill(null);
    for (let d = 1; d <= days; d++) cells.push(`${month}-${String(d).padStart(2, "0")}`);
    return cells;
  }, [month]);

  const inRange = (iso) => start && ((end && iso >= start && iso <= end) || iso === start);

  const submit = async () => {
    if (!start) return toast.error("Selecciona las fechas en el calendario");
    setBusy(true);
    try {
      await api("/requests", { method: "POST", body: { type, start_date: start, end_date: end ?? start, reason, attachment_ids: atts.map((a) => a.id) } });
      toast.success("Solicitud enviada al administrador");
      navigate(-1);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="request-new-screen">
      <button onClick={() => navigate(-1)} className="mb-3 flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-ponus-ink"><ArrowLeft size={16} /> Volver</button>
      <h1 className="mb-4 text-xl font-black text-ponus-navy">Nueva solicitud</h1>

      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {REQ_TYPES.map((t) => (
            <button key={t} data-testid={`request-type-${t}`} onClick={() => setType(t)} className={`rounded-xl border-2 px-4 py-2 text-sm font-bold ${type === t ? "border-ponus-navy2 bg-ponus-navy2/10 text-ponus-navy2" : "border-slate-200 text-slate-500"}`}>
              {REQ_LABEL[t]}
            </button>
          ))}
        </div>

        <div className="rounded-2xl border bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <button data-testid="request-prev-month" onClick={() => setMonth(shiftMonth(month, -1))} className="rounded-lg p-1.5 hover:bg-slate-100"><ChevronLeft size={18} /></button>
            <span className="font-bold text-ponus-navy">{monthTitle(month)}</span>
            <button data-testid="request-next-month" onClick={() => setMonth(shiftMonth(month, 1))} className="rounded-lg p-1.5 hover:bg-slate-100"><ChevronRight size={18} /></button>
          </div>
          <div className="mb-1.5 grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-muted-foreground">
            {WD.map((w) => <div key={w}>{w}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {grid.map((iso, i) =>
              !iso ? (
                <div key={i} />
              ) : (
                <button
                  key={iso}
                  data-testid={`request-cal-${iso}`}
                  onClick={() => pick(iso)}
                  className={`flex min-h-[42px] flex-col items-center justify-center rounded-lg border text-sm font-semibold ${inRange(iso) ? "border-ponus-navy2 bg-ponus-navy2 text-white" : hols[iso] ? "border-ponus-gold/70 bg-ponus-gold/10" : "bg-slate-50"}`}
                >
                  {Number(iso.slice(8))}
                  {hols[iso] && <span className="text-[8px] leading-none text-amber-600">★</span>}
                </button>
              ),
            )}
          </div>
          <p data-testid="request-range-text" className="mt-3 text-center text-sm font-bold text-ponus-navy2">
            {start ? `Del ${fmtDate(start)} al ${fmtDate(end ?? start)}` : "Toca el primer y el último día"}
          </p>
        </div>

        <div>
          <label className="mb-1 block text-sm font-bold text-ponus-ink">Motivo</label>
          <textarea data-testid="request-reason-input" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="Ej. Asuntos propios, viaje familiar…" className="w-full rounded-xl border px-3 py-2.5 outline-none focus:border-ponus-blue" />
        </div>
        <div>
          <label className="mb-1 block text-sm font-bold text-ponus-ink">Justificantes (opcional)</label>
          <AttachmentPicker value={atts} onChange={setAtts} testID="request-attachments" />
        </div>

        <button onClick={submit} disabled={busy} data-testid="request-submit-button" className="flex w-full items-center justify-center gap-2 rounded-xl bg-ponus-navy2 py-3.5 font-black text-white hover:brightness-110 disabled:opacity-60">
          {busy ? <Loader2 className="animate-spin" size={20} /> : <Send size={20} />} Enviar solicitud
        </button>
      </div>
    </div>
  );
}
