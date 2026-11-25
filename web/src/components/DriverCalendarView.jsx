import React, { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useApi } from "@/lib/useApi";
import { Spinner } from "@/components/common";
import { DAY_TYPES, DAY_LABEL, PRINT_COLORS, DAY_FG, HALF_DAY_COLOR, isHalfDay, currentMonth, monthTitle, shiftMonth } from "@/lib/constants";

const WD = ["L", "M", "X", "J", "V", "S", "D"];

/** Read-only month calendar of the logged-in driver (own `/calendar`). */
export function DriverCalendarView({ refreshKey }) {
  const [month, setMonth] = useState(currentMonth());
  const { data, loading } = useApi(`/calendar?month=${month}&_=${refreshKey ?? 0}`);

  const grid = useMemo(() => {
    if (!data) return null;
    const map = {};
    data.entries.forEach((e) => (map[e.date] = e));
    const hol = {};
    data.holidays.forEach((h) => (hol[h.date] = h.name));
    const [y, m] = month.split("-").map(Number);
    const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7;
    const days = new Date(y, m, 0).getDate();
    const cells = Array(offset).fill(null);
    for (let d = 1; d <= days; d++) {
      const iso = `${month}-${String(d).padStart(2, "0")}`;
      const wd = new Date(y, m - 1, d).getDay();
      const entry = map[iso];
      cells.push({ d, iso, entry, half: isHalfDay(entry), holiday: hol[iso], weekend: wd === 0 || wd === 6 });
    }
    return cells;
  }, [data, month]);

  return (
    <div className="rounded-2xl border bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <button onClick={() => setMonth(shiftMonth(month, -1))} className="rounded-lg p-1.5 hover:bg-slate-100"><ChevronLeft size={18} /></button>
        <span className="text-sm font-bold text-ponus-navy">{monthTitle(month)}</span>
        <button onClick={() => setMonth(shiftMonth(month, 1))} className="rounded-lg p-1.5 hover:bg-slate-100"><ChevronRight size={18} /></button>
      </div>
      {loading || !grid ? (
        <Spinner />
      ) : (
        <>
          <div className="mb-1.5 grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-muted-foreground">
            {WD.map((w) => <div key={w}>{w}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {grid.map((c, i) =>
              !c ? (
                <div key={i} />
              ) : (
                <div
                  key={c.iso}
                  data-testid={`driver-day-${c.iso}`}
                  style={c.entry ? { background: c.half ? HALF_DAY_COLOR : PRINT_COLORS[c.entry.type], color: c.half ? "#0A1F44" : DAY_FG[c.entry.type] || "#fff" } : {}}
                  className={`flex min-h-[50px] flex-col rounded-lg border p-1 text-[11px] ${c.entry ? "" : c.holiday || c.weekend ? "border-ponus-gold/70 bg-ponus-gold/5" : "bg-slate-50"}`}
                >
                  <span className="font-bold">{c.d}</span>
                  {c.entry && <span className="mt-0.5 line-clamp-2 text-[9px] font-semibold leading-tight">{c.half ? "Media jornada" : DAY_LABEL[c.entry.type]}</span>}
                  {c.holiday && <span className="mt-auto truncate text-[8px] text-amber-600">★</span>}
                </div>
              ),
            )}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <Stat label="Trabajados" value={data.summary.worked} />
            <Stat label="Ausencias" value={data.summary.absences} />
            <Stat label="Laborables" value={data.summary.working_days} />
            <Stat label="Km" value={data.summary.km?.toLocaleString("es-ES")} />
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
            {DAY_TYPES.map((t) => (
              <span key={t} className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded" style={{ background: PRINT_COLORS[t] }} /> {DAY_LABEL[t]}
              </span>
            ))}
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded" style={{ background: HALF_DAY_COLOR }} /> Media jornada
            </span>
          </div>
        </>
      )}
    </div>
  );
}

const Stat = ({ label, value }) => (
  <div className="rounded-xl bg-slate-50 px-3 py-2">
    <div className="text-xs text-muted-foreground">{label}</div>
    <div className="text-lg font-black text-ponus-navy">{value ?? 0}</div>
  </div>
);
