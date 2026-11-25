import React, { useState } from "react";
import { ClipboardCheck, ChevronDown, ChevronLeft, ChevronRight, Printer, AlertTriangle } from "lucide-react";
import { useApi } from "@/lib/useApi";
import { PageHeader, Spinner, EmptyState } from "@/components/common";
import { currentMonth, monthTitle, shiftMonth, fmtDate } from "@/lib/constants";
import { exportChecklistsPdf } from "@/lib/pdf";

export default function Checklists() {
  const [month, setMonth] = useState(currentMonth());
  const tpl = useApi("/checklists/template");
  const list = useApi(`/checklists?month=${month}`);
  const missing = useApi("/checklists/missing");
  const [openId, setOpenId] = useState(null);

  const items = list.data ?? [];
  const byUser = {};
  items.forEach((c) => (byUser[c.user_id] = [...(byUser[c.user_id] || []), c]));

  const exportUser = (uid) => {
    const uItems = byUser[uid];
    exportChecklistsPdf({ name: uItems[0].user_name, surname: "" }, month, uItems, tpl.data || []);
  };

  return (
    <div data-testid="checklists-screen">
      <PageHeader title="Checklists" subtitle="Revisiones semanales de los camiones">
        <div className="flex items-center gap-2 rounded-xl border bg-white px-2 py-1">
          <button onClick={() => setMonth(shiftMonth(month, -1))} className="rounded-lg p-1.5 hover:bg-slate-100"><ChevronLeft size={18} /></button>
          <span className="min-w-[130px] text-center text-sm font-bold text-ponus-ink">{monthTitle(month)}</span>
          <button onClick={() => setMonth(shiftMonth(month, 1))} className="rounded-lg p-1.5 hover:bg-slate-100"><ChevronRight size={18} /></button>
        </div>
      </PageHeader>

      {missing.data?.items?.length > 0 && (
        <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 p-4" data-testid="missing-checklists">
          <div className="flex items-center gap-2 font-bold text-amber-800"><AlertTriangle size={18} /> Sin cubrir esta semana</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {missing.data.items.map((m) => (
              <span key={m.user_id} className="rounded-full bg-white px-3 py-1 text-sm font-semibold text-amber-800">{m.user_name} · {m.plate}</span>
            ))}
          </div>
        </div>
      )}

      {list.loading ? (
        <Spinner />
      ) : !items.length ? (
        <EmptyState icon={ClipboardCheck} title="Sin checklists" hint="No hay checklists cubiertos este mes." />
      ) : (
        <div className="space-y-5">
          {Object.entries(byUser).map(([uid, uItems]) => (
            <div key={uid}>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="font-bold text-ponus-ink">{uItems[0].user_name}</h3>
                <button onClick={() => exportUser(uid)} className="flex items-center gap-1.5 rounded-lg border bg-white px-3 py-1.5 text-sm font-semibold hover:bg-slate-50"><Printer size={15} /> PDF mensual</button>
              </div>
              <div className="space-y-2">
                {uItems.map((c) => (
                  <div key={c.id} data-testid={`checklist-${c.id}`} className="rounded-2xl border bg-white">
                    <button onClick={() => setOpenId(openId === c.id ? null : c.id)} className="flex w-full items-center gap-3 p-4 text-left">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-ponus-navy2/10 text-ponus-navy2"><ClipboardCheck size={20} /></span>
                      <div className="flex-1">
                        <div className="font-bold text-ponus-ink">{c.plate} · Semana del {fmtDate(c.week)}</div>
                        <div className="text-sm text-muted-foreground">{c.fails > 0 ? `${c.fails} punto(s) mal` : "Todo correcto"}</div>
                      </div>
                      {c.fails > 0 && <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-700">{c.fails}</span>}
                      <ChevronDown size={18} className={`text-slate-400 transition ${openId === c.id ? "rotate-180" : ""}`} />
                    </button>
                    {openId === c.id && <ChecklistItems checklist={c} template={tpl.data || []} />}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ChecklistItems({ checklist, template }) {
  return (
    <div className="space-y-4 border-t p-4">
      {template.map((sec) => (
        <div key={sec.title}>
          <div className="mb-1 text-sm font-bold uppercase tracking-wide text-ponus-navy2">{sec.title}</div>
          <div className="grid gap-1 sm:grid-cols-2">
            {sec.items.map((it) => {
              const v = checklist.items[it.key] || {};
              return (
                <div key={it.key} className="flex items-start justify-between gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-sm">
                  <span className="text-slate-700">{it.label}</span>
                  {it.type === "date" ? (
                    <span className="font-semibold">{v.date ? fmtDate(v.date) : "—"}</span>
                  ) : v.ok === undefined ? (
                    <span className="text-slate-400">—</span>
                  ) : (
                    <span className={`font-bold ${v.ok ? "text-green-600" : "text-red-600"}`} title={v.note}>{v.ok ? "Bien" : "Mal"}</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
      {checklist.observations && <div className="rounded-lg bg-slate-50 p-3 text-sm"><b>Observaciones:</b> {checklist.observations}</div>}
    </div>
  );
}
