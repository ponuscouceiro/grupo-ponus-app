import { Platform } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { DAY_LABEL, DAY_TYPES, PRINT_COLORS, PRINT_HALF_DAY, STATUS_LABEL, fmtDate, fmtDateTime, fullName, isHalfDay, monthTitle } from "@/src/constants";
import { PDF_LOGO } from "@/src/pdfLogo";

const HEAD = `<table style="width:100%;border:0;margin:0 0 6px"><tr><td style="border:0;padding:0;vertical-align:middle"><img src="${PDF_LOGO}" alt="Grupo Ponus" style="height:60px;display:block"/></td>
<td style="border:0;padding:0;vertical-align:middle;text-align:right;font-size:11px;line-height:1.5;color:#0A1F44">grupoponus@gmail.com<br/>Lugar Cabeiro, Subida Vixiador 2<br/>36800 Redondela (Pontevedra)<br/>NIF: B02984920</td></tr></table>`;
const esc = (s: any) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

const base = (title: string, body: string) => `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>
body{font-family:Helvetica,Arial,sans-serif;color:#0A1F44;padding:24px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
*{-webkit-print-color-adjust:exact !important;print-color-adjust:exact !important;color-adjust:exact !important}
h1{margin:0;font-size:26px;letter-spacing:4px;color:#0F3A78}h2{margin:4px 0 16px;font-size:18px}
table{width:100%;border-collapse:collapse;margin-top:12px;font-size:12px}td,th{border:1px solid #c9d6ea;padding:6px;text-align:left;vertical-align:top}
th{background:#0F3A78;color:#fff}.sum td{font-size:13px}.cell{height:56px;width:14.28%}.n{font-weight:bold}
.tag{display:inline-block;padding:2px 6px;border-radius:6px;color:#fff;font-size:10px;margin-top:2px}.legend span{margin-right:12px;font-size:12px}
</style></head><body>${HEAD}<h2>${esc(title)}</h2>${body}<p style="font-size:10px;color:#667">Generado el ${fmtDateTime()}</p></body></html>`;

async function output(html: string) {
  if (Platform.OS === "web") {
    // expo-print on web ignores html and prints the app screen; print the report from a hidden iframe instead.
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    document.body.appendChild(frame);
    const doc = frame.contentWindow!.document;
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      const w = frame.contentWindow!;
      w.addEventListener("afterprint", () => frame.remove());
      setTimeout(() => frame.isConnected && frame.remove(), 60000);
      w.focus();
      w.print();
    }, 300);
    return;
  }
  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" });
  else await Print.printAsync({ uri });
}

export async function exportCalendarPdf(data: any, month: string) {
  const u = data.user;
  const sm = data.summary;
  const map: Record<string, any> = {};
  data.entries.forEach((e: any) => (map[e.date] = e));
  const hol: Record<string, string> = {};
  data.holidays.forEach((h: any) => (hol[h.date] = h.name));
  const [y, m] = month.split("-").map(Number);
  const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const days = new Date(y, m, 0).getDate();
  const cells: string[] = Array(offset).fill('<td class="cell"></td>');
  for (let d = 1; d <= days; d++) {
    const iso = `${month}-${String(d).padStart(2, "0")}`;
    const e = map[iso];
    const light = e?.type === "vacaciones_ant" || isHalfDay(e);
    const wd = new Date(y, m - 1, d).getDay();
    const bg = isHalfDay(e) ? PRINT_HALF_DAY : PRINT_COLORS[e?.type];
    const style = e ? ` style="background:${bg};color:${light ? "#0A1F44" : "#fff"}"` : hol[iso] || wd === 0 || wd === 6 ? ` style="border:2px solid #FFB627"` : "";
    const trailers = [...new Set((e?.shifts ?? []).map((s: any) => s.trailer_plate).filter(Boolean))] as string[];
    const tag = e
      ? `<div style="font-size:10px;font-weight:bold">${esc(DAY_LABEL[e.type])}${isHalfDay(e) ? " · 1/2 jornada" : ""}</div><div style="font-size:9px">${esc(e.reason)}</div>${trailers.length ? `<div style="font-size:8px">Rem. ${trailers.map(esc).join(", ")}</div>` : ""}`
      : "";
    const h = hol[iso] ? `<div style="font-size:9px;${e ? "" : "color:#b7791f"}">★ ${esc(hol[iso])}</div>` : "";
    cells.push(`<td class="cell"${style}><span class="n">${d}</span>${tag}${h}</td>`);
  }
  while (cells.length % 7) cells.push('<td class="cell"></td>');
  let rows = "";
  for (let i = 0; i < cells.length; i += 7) rows += `<tr>${cells.slice(i, i + 7).join("")}</tr>`;
  const counts = DAY_TYPES.map((t) => `<td><span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${PRINT_COLORS[t]}"></span> <b>${DAY_LABEL[t]}</b><br/>${sm.counts[t] ?? 0} día(s)</td>`).join("") +
    `<td><span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${PRINT_HALF_DAY}"></span> <b>1/2 jornada</b><br/>${data.entries.filter(isHalfDay).length} día(s)</td>`;
  const absences = data.entries
    .filter((e: any) => e.type !== "asistencia")
    .map((e: any) => `<tr><td>${fmtDate(e.date)}</td><td>${esc(DAY_LABEL[e.type])}</td><td>${esc(e.reason)}</td></tr>`)
    .join("");
  const daily = [...data.entries]
    .sort((a: any, b: any) => a.date.localeCompare(b.date))
    .map((e: any) => {
      const clients = [...new Set((e.shifts ?? []).map((s: any) => s.client_name).filter(Boolean))].join(", ");
      const label = `${esc(DAY_LABEL[e.type])}${isHalfDay(e) ? " · 1/2 jornada" : ""}${e.reason ? ` (${esc(e.reason)})` : ""}`;
      return `<tr><td>${fmtDate(e.date)}</td><td>${label}</td><td>${esc(clients || "—")}</td></tr>`;
    })
    .join("");
  const body = `<style>@page{size:A4 portrait;margin:8mm}body{padding:0}h2{font-size:15px;margin:2px 0 8px}table{margin-top:6px;font-size:10px}td,th{padding:3px 5px}.sum td{font-size:10px}.cell{height:42px}h3{font-size:12px;margin:8px 0 4px}</style>
  <table class="sum"><tr><td><b>Nombre:</b> ${esc(fullName(u))}</td><td><b>DNI:</b> ${esc(u.dni || "—")}</td><td><b>Teléfono:</b> ${esc(u.phone || "—")}</td><td><b>Puesto:</b> ${esc(u.position || "—")}</td></tr></table>
  <table class="sum"><tr><td><b>Días trabajados</b><br/>${sm.worked}</td><td><b>Días de ausencia</b><br/>${sm.absences}</td><td><b>Días laborables del mes</b><br/>${sm.working_days}</td><td colspan="2"><b>Km recorridos</b><br/>${sm.km}</td></tr><tr>${counts}</tr></table>
  <table><tr><th>L</th><th>M</th><th>X</th><th>J</th><th>V</th><th>S</th><th>D</th></tr>${rows}</table>
  <h3>Detalle diario del mes</h3><table><tr><th>Fecha</th><th>Jornada / Estado</th><th>Empresa cliente</th></tr>${daily || '<tr><td colspan="3">Sin registros este mes</td></tr>'}</table>
  <h3>Detalle de ausencias</h3><table><tr><th>Fecha</th><th>Tipo</th><th>Motivo</th></tr>${absences || '<tr><td colspan="3">Sin ausencias</td></tr>'}</table>`;
  await output(base(`Calendario ${monthTitle(month)} · ${fullName(u)}`, body));
}

/** Several months on one sheet: compact coloured mini-calendars + per-month summary + absence detail. */
function monthsSection(list: { month: string; data: any }[]) {
  const u = list[0].data.user;
  const tot: Record<string, number> = { worked: 0, absences: 0, working_days: 0, km: 0 };
  const typeTot: Record<string, number> = {};
  DAY_TYPES.forEach((t) => (typeTot[t] = 0));
  const minis = list
    .map(({ month, data }) => {
      const sm = data.summary;
      ["worked", "absences", "working_days", "km"].forEach((k) => (tot[k] += sm[k] ?? 0));
      DAY_TYPES.forEach((t) => (typeTot[t] += sm.counts[t] ?? 0));
      const map: Record<string, any> = {};
      data.entries.forEach((e: any) => (map[e.date] = e));
      const hol = new Set(data.holidays.map((h: any) => h.date));
      const [y, m] = month.split("-").map(Number);
      const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7;
      const days = new Date(y, m, 0).getDate();
      const cells: string[] = Array(offset).fill("<td></td>");
      for (let d = 1; d <= days; d++) {
        const iso = `${month}-${String(d).padStart(2, "0")}`;
        const e = map[iso];
        const bg = e ? `background:${PRINT_COLORS[e.type]};color:${e.type === "vacaciones_ant" ? "#0A1F44" : "#fff"};` : "";
        const wd = new Date(y, m - 1, d).getDay();
        const bd = hol.has(iso) || wd === 0 || wd === 6 ? "outline:2px solid #FFB627;outline-offset:-2px;" : "";
        cells.push(`<td style="${bg}${bd}">${d}</td>`);
      }
      while (cells.length % 7) cells.push("<td></td>");
      let rows = "";
      for (let i = 0; i < cells.length; i += 7) rows += `<tr>${cells.slice(i, i + 7).join("")}</tr>`;
      return `<div class="mini"><div class="mt">${esc(monthTitle(month))}</div><table class="mc"><tr><th>L</th><th>M</th><th>X</th><th>J</th><th>V</th><th>S</th><th>D</th></tr>${rows}</table>
        <div class="ms">Trab. ${sm.worked} · Aus. ${sm.absences} · ${sm.km} km</div>${data.holidays.length ? `<div class="ms" style="color:#b7791f">★ ${data.holidays.map((h: any) => `${Number(h.date.slice(8))} ${esc(h.name)}`).join(" · ")}</div>` : ""}</div>`;
    })
    .join("");
  const absences = list
    .flatMap(({ data }) => data.entries.filter((e: any) => e.type !== "asistencia"))
    .sort((a: any, b: any) => a.date.localeCompare(b.date))
    .map((e: any) => `<div class="ab"><b>${fmtDate(e.date)}</b> <span style="color:${PRINT_COLORS[e.type]}">■</span> ${esc(DAY_LABEL[e.type])}${e.reason ? ` — ${esc(e.reason)}` : ""}</div>`)
    .join("");
  const legend = DAY_TYPES.map((t) => `<span><span style="color:${PRINT_COLORS[t]}">■</span> ${DAY_LABEL[t]}: <b>${typeTot[t]}</b></span>`).join("");
  const period = list.length === 12 ? `Año ${list[0].month.slice(0, 4)}` : list.map((l) => monthTitle(l.month).split(" ")[0]).join(", ") + ` ${list[0].month.slice(0, 4)}`;
  const body = `<style>@page{size:A4 landscape;margin:8mm}body{padding:0}h1{font-size:18px}h2{font-size:13px;margin:2px 0 6px}
  .grid{display:flex;flex-wrap:wrap;gap:6px}.mini{width:calc(25% - 6px);break-inside:avoid}.mt{font-weight:bold;font-size:11px;color:#0F3A78}
  table.mc{margin-top:2px;font-size:8px}table.mc td,table.mc th{padding:1px;text-align:center;height:11px;border:1px solid #dde5f2}table.mc th{font-size:7px}
  .ms{font-size:8px;color:#334}.sum td{font-size:10px;padding:3px}.legend{font-size:9px;margin:4px 0}.legend span{margin-right:10px}
  .abs{column-count:3;font-size:8px;margin-top:6px}.ab{break-inside:avoid}</style>
  <table class="sum"><tr><td><b>${esc(fullName(u))}</b></td><td>DNI: ${esc(u.dni || "—")}</td><td>Tel: ${esc(u.phone || "—")}</td><td>Puesto: ${esc(u.position || "—")}</td>
  <td>Trabajados: <b>${tot.worked}</b></td><td>Ausencias: <b>${tot.absences}</b></td><td>Laborables: <b>${tot.working_days}</b></td><td>Km: <b>${tot.km}</b></td></tr></table>
  <div class="legend">${legend}<span><span style="color:#FFB627">□</span> Festivo</span></div>
  <div class="grid">${minis}</div>
  <div style="font-size:10px;font-weight:bold;margin-top:6px">Detalle de ausencias</div><div class="abs">${absences || "Sin ausencias"}</div>`;
  return { body, period, tot, typeTot };
}

export async function exportCalendarMonthsPdf(list: { month: string; data: any }[]) {
  const { body, period } = monthsSection(list);
  await output(base(`Calendario ${period} · ${fullName(list[0].data.user)}`, body));
}

/** All drivers in one PDF: overview table first, then each driver's months on its own page. */
export async function exportAllDriversPdf(byMonth: { month: string; all: any[] }[]) {
  const ids: string[] = [];
  const perUser: Record<string, { month: string; data: any }[]> = {};
  byMonth.forEach(({ month, all }) =>
    all.forEach((data) => {
      if (!perUser[data.user.id]) {
        perUser[data.user.id] = [];
        ids.push(data.user.id);
      }
      perUser[data.user.id].push({ month, data });
    }),
  );
  const sections = ids.map((id) => ({ user: perUser[id][0].data.user, ...monthsSection(perUser[id]) }));
  const period = sections[0]?.period ?? "";
  const overview = sections
    .map(
      (s) =>
        `<tr><td><b>${esc(fullName(s.user))}</b><br/><span style="font-size:9px">${esc(s.user.dni || "")} ${esc(s.user.phone || "")}</span></td><td class="r">${s.tot.worked}</td><td class="r">${s.tot.absences}</td>${DAY_TYPES.filter((t) => t !== "asistencia")
          .map((t) => `<td class="r">${s.typeTot[t]}</td>`)
          .join("")}<td class="r">${s.tot.working_days}</td><td class="r">${s.tot.km.toLocaleString("es-ES")}</td></tr>`,
    )
    .join("");
  const head = DAY_TYPES.filter((t) => t !== "asistencia")
    .map((t) => `<th><span style="color:${PRINT_COLORS[t]}">■</span> ${DAY_LABEL[t]}</th>`)
    .join("");
  const body = `<style>@page{size:A4 landscape;margin:8mm}.r{text-align:right}.pb{page-break-before:always;break-before:page}</style>
  <h3>Resumen de toda la plantilla · ${sections.length} persona(s)</h3>
  <table><tr><th>Chófer</th><th>Trabajados</th><th>Ausencias</th>${head}<th>Laborables</th><th>Km</th></tr>${overview || '<tr><td colspan="10">Sin datos</td></tr>'}</table>
  ${sections.map((s) => `<div class="pb">${HEAD}<h2>Calendario ${esc(s.period)} · ${esc(fullName(s.user))}</h2>${s.body}</div>`).join("")}`;
  await output(base(`Fichajes generales · ${period}`, body));
}

const n2 = (v: number) => (v || 0).toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Full-tank method per truck: litres after the first fill / km between first and last fill (L/100 km). */
function consumption(shifts: any[]) {
  const byTruck: Record<string, { km: number; liters: number }[]> = {};
  shifts.forEach((s) => (s.refuels ?? []).forEach((r: any) => r.km && r.liters && (byTruck[s.plate] ??= []).push(r)));
  let liters = 0;
  let km = 0;
  Object.values(byTruck).forEach((list) => {
    list.sort((x, y) => x.km - y.km);
    if (list.length < 2 || list[list.length - 1].km <= list[0].km) return;
    liters += list.slice(1).reduce((n, r) => n + r.liters, 0);
    km += list[list.length - 1].km - list[0].km;
  });
  return km ? (liters / km) * 100 : null;
}

export type RouteOpts = { fuel: boolean; pallets: boolean; hours: boolean };
export const NO_EXTRAS: RouteOpts = { fuel: false, pallets: false, hours: true };
const hm = (m: number | null | undefined) => (m == null ? "—" : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")} h`);
/** Fuel stations where the shift refuelled (unique, in order). */
const stations = (s: any) => [...new Set((s.refuels ?? []).map((r: any) => r.station).filter(Boolean))].join(", ");

function routeSection(data: { user: any; shifts: any[] }, label: string, o: RouteOpts = NO_EXTRAS) {
  const u = data.user;
  const tot = { km: 0, euros: 0, liters: 0, adL: 0, adE: 0, toll: 0, highwayDays: 0, pallets: 0, minutes: 0, cons: consumption(data.shifts) };
  const days = new Set<string>();
  const hwDays = new Set<string>();
  // hours are only recorded for Couceiro shifts; other drivers' sheets never show hours
  const H = o.hours && data.shifts.some((s: any) => /couceiro/i.test(s.client_name || ""));
  const dayMin: Record<string, number> = {};
  data.shifts.forEach((s: any) => (dayMin[s.date] = (dayMin[s.date] ?? 0) + (s.worked_minutes ?? 0)));
  const perDay = (d: string) => data.shifts.filter((s: any) => s.date === d).length > 1;
  const rows = data.shifts
    .map((s: any) => {
      const km = s.end_km != null ? s.end_km - s.start_km : 0;
      tot.km += km;
      tot.euros += s.fuel_euros || 0;
      tot.liters += s.fuel_liters || 0;
      tot.adL += s.adblue_liters || 0;
      tot.adE += s.adblue_euros || 0;
      tot.toll += s.toll_euros || 0;
      tot.pallets += s.pallets || 0;
      tot.minutes += s.worked_minutes || 0;
      if (s.highway) hwDays.add(s.date);
      days.add(s.date);
      const pauses = (s.pauses ?? []).filter((p: any) => p.start).map((p: any) => `${p.start}–${p.end ?? "…"}`).join("<br/>");
      const hours = H
        ? `<td>${s.start_time ?? "—"}</td><td>${s.end_time ?? "—"}</td><td>${pauses || "—"}</td><td class="r"><b>${hm(s.worked_minutes)}</b>${perDay(s.date) && s.worked_minutes != null ? `<br/><span style="font-size:9px">Día: ${hm(dayMin[s.date])}</span>` : ""}</td>`
        : "";
      return `<tr><td>${fmtDate(s.date)}</td><td>${esc(s.plate)}${s.trailer_plate ? ` <span style="font-size:8px;color:#445">(Rem. ${esc(s.trailer_plate)})</span>` : ""}</td><td>${esc(s.client_name || "—")}</td><td>${esc(s.route || "—")}</td>${hours}<td class="r">${s.start_km.toLocaleString("es-ES")}</td><td class="r">${s.end_km != null ? s.end_km.toLocaleString("es-ES") : "En curso"}</td>
      <td class="r"><b>${km.toLocaleString("es-ES")}</b></td><td>${esc(stations(s)) || "—"}</td>${o.pallets ? `<td class="r">${s.pallets ?? 0}</td>` : ""}${o.fuel ? `<td class="r">${n2(s.fuel_liters)} L</td><td class="r">${s.fuel_euros != null ? n2(s.fuel_euros) + " €" : "—"}</td><td class="r">${s.adblue_liters ? n2(s.adblue_liters) + " L" : "—"}</td><td class="r">${s.adblue_euros ? n2(s.adblue_euros) + " €" : "—"}</td>` : ""}
      <td>${s.highway ? `Sí${s.toll_euros ? ` (${n2(s.toll_euros)} €)` : ""}` : "No"}</td><td>${s.half_day ? "1/2 jornada" : "Jornada completa"}</td></tr>`;
    })
    .join("");
  tot.highwayDays = hwDays.size;
  const cols = 10 + (o.pallets ? 1 : 0) + (o.fuel ? 4 : 0) + (H ? 4 : 0);
  const body = `<style>@page{size:A4 landscape;margin:7mm}body{padding:0}h2{font-size:14px;margin:2px 0 6px}table{margin-top:6px;font-size:9px}td,th{padding:2.5px 4px}.sum td{font-size:9.5px;padding:3px 5px}.r{text-align:right}tfoot td{background:#E8EEF8;font-weight:bold}</style>
  <table class="sum"><tr><td><b>Chófer:</b> ${esc(fullName(u))}</td><td><b>DNI:</b> ${esc(u.dni || "—")}</td><td><b>Teléfono:</b> ${esc(u.phone || "—")}</td><td><b>Puesto:</b> ${esc(u.position || "—")}</td></tr></table>
  <table><tr><th>Fecha</th><th>Matrícula</th><th>Empresa</th><th>Ruta</th>${H ? "<th>Inicio</th><th>Fin</th><th>Pausa</th><th>Horas</th>" : ""}<th>Km inicio</th><th>Km final</th><th>Km totales</th><th>Gasolinera</th>${o.pallets ? "<th>Palets</th>" : ""}${o.fuel ? "<th>Litros</th><th>Gasoil (€)</th><th>AdBlue (L)</th><th>AdBlue (€)</th>" : ""}<th>Autopista</th><th>Jornada</th></tr>
  ${rows || `<tr><td colspan="${cols}">Sin jornadas registradas</td></tr>`}
  <tfoot><tr><td colspan="${H ? 7 : 6}">TOTAL ${label} · ${days.size} día(s) trabajados · ${data.shifts.length} jornada(s)</td>${H ? `<td class="r">${hm(tot.minutes)}</td><td colspan="2"></td>` : ""}<td class="r">${tot.km.toLocaleString("es-ES")} km</td><td></td>${o.pallets ? `<td class="r">${tot.pallets}</td>` : ""}${o.fuel ? `<td class="r">${n2(tot.liters)} L</td><td class="r">${n2(tot.euros)} €</td><td class="r">${n2(tot.adL)} L</td><td class="r">${n2(tot.adE)} €</td>` : ""}<td>${tot.highwayDays} día(s)${tot.toll ? ` · ${n2(tot.toll)} €` : ""}</td><td></td></tr></tfoot></table>
  <table class="sum" style="margin-top:16px"><tr>${H ? `<td><b>Horas ${label.toLowerCase()}</b><br/>${hm(tot.minutes)}</td>` : ""}<td><b>Km totales ${label.toLowerCase()}</b><br/>${tot.km.toLocaleString("es-ES")} km</td>${o.pallets ? `<td><b>Palets ${label.toLowerCase()}</b><br/>${tot.pallets}</td>` : ""}${o.fuel ? `<td><b>Gasoil ${label.toLowerCase()}</b><br/>${n2(tot.liters)} L · ${n2(tot.euros)} €</td>${tot.adL ? `<td><b>AdBlue ${label.toLowerCase()}</b><br/>${n2(tot.adL)} L · ${n2(tot.adE)} €</td>` : ""}<td><b>Consumo medio</b><br/>${tot.cons != null ? n2(tot.cons) + " L/100 km" : "—"}</td>` : ""}
  <td><b>Días con autopista</b><br/>${tot.highwayDays}${tot.toll ? `<br/>Peajes: ${n2(tot.toll)} €` : ""}</td></tr></table>
  <p style="margin-top:40px;font-size:11px">Firma del chófer: ______________________ &nbsp;&nbsp;&nbsp; Firma de la empresa: ______________________</p>`;
  return { body, tot, days: days.size, count: data.shifts.length, H };
}

export async function exportRouteSheetPdf(data: { user: any; shifts: any[] }, month: string, o: RouteOpts = NO_EXTRAS) {
  await output(base(`Hoja de ruta ${monthTitle(month)} · ${fullName(data.user)}`, routeSection(data, "MES", o).body));
}

/** Route sheets of every active user in one PDF: overview first, then one page per person (all chosen months together). */
export async function exportAllRouteSheetsPdf(byMonth: { month: string; all: { user: any; shifts: any[] }[] }[], o: RouteOpts = NO_EXTRAS) {
  const ids: string[] = [];
  const per: Record<string, { user: any; shifts: any[] }> = {};
  byMonth.forEach(({ all }) =>
    all.forEach((d) => {
      if (!per[d.user.id]) {
        per[d.user.id] = { user: d.user, shifts: [] };
        ids.push(d.user.id);
      }
      per[d.user.id].shifts.push(...d.shifts);
    }),
  );
  const label = byMonth.length > 1 ? "PERIODO" : "MES";
  const period =
    byMonth.length === 12 ? `Año ${byMonth[0].month.slice(0, 4)}` : byMonth.length === 1 ? monthTitle(byMonth[0].month) : byMonth.map((b) => monthTitle(b.month).split(" ")[0]).join(", ") + ` ${byMonth[0].month.slice(0, 4)}`;
  const sections = ids.map((id) => ({ user: per[id].user, ...routeSection(per[id], label, o) }));
  const GH = sections.some((s) => s.H); // hours column only if someone worked for Couceiro
  const g = { km: 0, euros: 0, liters: 0, hw: 0, days: 0, count: 0, pallets: 0, minutes: 0 };
  const overview = sections
    .map((s) => {
      g.km += s.tot.km;
      g.euros += s.tot.euros;
      g.liters += s.tot.liters;
      g.hw += s.tot.highwayDays;
      g.days += s.days;
      g.count += s.count;
      g.pallets += s.tot.pallets;
      g.minutes += s.tot.minutes;
      return `<tr><td><b>${esc(fullName(s.user))}</b></td><td class="r">${s.days}</td><td class="r">${s.count}</td>${GH ? `<td class="r">${hm(s.tot.minutes)}</td>` : ""}<td class="r">${s.tot.km.toLocaleString("es-ES")} km</td>${o.pallets ? `<td class="r">${s.tot.pallets}</td>` : ""}${o.fuel ? `<td class="r">${n2(s.tot.liters)} L</td><td class="r">${n2(s.tot.euros)} €</td><td class="r">${s.tot.cons != null ? n2(s.tot.cons) : "—"}</td>` : ""}<td class="r">${s.tot.highwayDays}</td></tr>`;
    })
    .join("");
  const cols = 5 + (o.pallets ? 1 : 0) + (o.fuel ? 3 : 0) + (GH ? 1 : 0);
  const gCons = consumption(ids.flatMap((id) => per[id].shifts));
  const body = `<style>@page{size:A4 landscape;margin:7mm}body{padding:0}h2{font-size:14px;margin:2px 0 6px}h3{font-size:11px;margin:4px 0}table{margin-top:6px;font-size:9px}td,th{padding:2.5px 4px}.r{text-align:right}.pb{page-break-before:always;break-before:page}tfoot td{background:#E8EEF8;font-weight:bold}</style>
  <h3>Resumen de toda la plantilla · ${sections.length} persona(s)</h3>
  <table><tr><th>Chófer</th><th>Días trabajados</th><th>Jornadas</th>${GH ? "<th>Horas</th>" : ""}<th>Km totales</th>${o.pallets ? "<th>Palets</th>" : ""}${o.fuel ? "<th>Litros</th><th>Gasoil (€)</th><th>L/100 km</th>" : ""}<th>Días autopista</th></tr>${overview || `<tr><td colspan="${cols}">Sin datos</td></tr>`}
  <tfoot><tr><td>TOTAL</td><td class="r">${g.days}</td><td class="r">${g.count}</td>${GH ? `<td class="r">${hm(g.minutes)}</td>` : ""}<td class="r">${g.km.toLocaleString("es-ES")} km</td>${o.pallets ? `<td class="r">${g.pallets}</td>` : ""}${o.fuel ? `<td class="r">${n2(g.liters)} L</td><td class="r">${n2(g.euros)} €</td><td class="r">${gCons != null ? n2(gCons) : "—"}</td>` : ""}<td class="r">${g.hw}</td></tr></tfoot></table>
  ${sections.map((s) => `<div class="pb">${HEAD}<h2>Hoja de ruta ${esc(period)} · ${esc(fullName(s.user))}</h2>${s.body}</div>`).join("")}`;
  await output(base(`Hoja de ruta general · ${period}`, body));
}

/** Monthly report of a driver's weekly checklists: one column per week, like the paper sheet. */
export async function exportChecklistsPdf(user: any, month: string, list: any[], template: any[]) {
  const weeks = [...list].sort((a, b) => a.week.localeCompare(b.week));
  const headCols = weeks.map((c, i) => `<th style="text-align:center">S${i + 1}<br/><span style="font-weight:normal;font-size:10px">${fmtDate(c.week).slice(0, 5)} · ${esc(c.plate)}</span></th>`).join("");
  const rows = template
    .map(
      (sec) =>
        `<tr><td colspan="${weeks.length + 2}" style="background:#DDE5F2;font-weight:bold">${esc(sec.title.toUpperCase())}</td></tr>` +
        sec.items
          .map((it: any) => {
            const cells = weeks
              .map((c) => {
                const v = c.items[it.key] ?? {};
                if (it.type === "date") return `<td style="text-align:center">${v.date ? fmtDate(v.date).slice(0, 5) : "—"}</td>`;
                if (v.ok === undefined) return `<td style="text-align:center">—</td>`;
                return `<td style="text-align:center;font-weight:bold;color:${v.ok ? "#16A34A" : "#DC2626"}">${v.ok ? "✓" : "✗"}</td>`;
              })
              .join("");
            const notes = weeks
              .map((c, i) => (c.items[it.key]?.ok === false && c.items[it.key]?.note ? `S${i + 1}: ${esc(c.items[it.key].note)}` : ""))
              .filter(Boolean)
              .join("<br/>");
            return `<tr><td>${esc(it.label)}</td>${cells}<td style="font-size:11px">${notes}</td></tr>`;
          })
          .join(""),
    )
    .join("");
  const obs = weeks.filter((c) => c.observations).map((c) => `<li><b>Semana del ${fmtDate(c.week)}:</b> ${esc(c.observations)}</li>`).join("");
  const fails = weeks.reduce((n, c) => n + (c.fails || 0), 0);
  const body = `<table class="sum"><tr><td><b>Chófer:</b> ${esc(fullName(user))}</td><td><b>Mes y año:</b> ${esc(monthTitle(month))}</td><td><b>Checklists cubiertos:</b> ${weeks.length}</td><td><b>Puntos mal:</b> ${fails}</td></tr></table>
  ${weeks.length ? `<p style="font-size:11px">OK = ✓ / NO = ✗</p><table><tr><th>Punto revisado</th>${headCols}<th>Observaciones</th></tr>${rows}</table>${obs ? `<h3>Observaciones / sugerencias</h3><ul>${obs}</ul>` : ""}` : "<p>No ha cubierto ningún checklist este mes.</p>"}
  <p style="margin-top:40px;font-size:11px">Firma del chófer: ______________________ &nbsp;&nbsp;&nbsp; Firma de la empresa: ______________________</p>`;
  await output(base(`Checklist mensual ${monthTitle(month)} · ${fullName(user)}`, body));
}

export async function exportIncidentsPdf(truck: any, incidents: any[], year: number) {
  const groups: Record<string, any[]> = {};
  incidents.forEach((i) => (groups[i.user_name] = [...(groups[i.user_name] ?? []), i]));
  const sections = Object.entries(groups)
    .map(
      ([name, list]) => `<h3>${esc(name)} — ${list.length} incidencia(s)</h3>
      <table><tr><th>Fecha</th><th>Camión</th><th>Problema / daño</th><th>Estado</th><th>Responsabilidad</th><th>Notas admin.</th></tr>
      ${list.map((i) => `<tr><td>${fmtDate(i.date)}</td><td>${esc(i.plate)}</td><td>${esc(i.description)}</td><td>${esc(STATUS_LABEL[i.status])}</td><td>${esc(i.responsibility || "Sin asignar")}</td><td>${esc(i.admin_notes)}</td></tr>`).join("")}
      </table>`,
    )
    .join("");
  const body = `<table class="sum"><tr><td><b>Matrícula:</b> ${esc(truck.plate)}</td><td><b>Vehículo:</b> ${esc(`${truck.brand} ${truck.model}`)}</td><td><b>Km actuales:</b> ${esc(truck.km_current)}</td><td><b>Total incidencias ${year}:</b> ${incidents.length}</td></tr></table>${sections || "<p>Sin incidencias registradas en este año.</p>"}`;
  await output(base(`Informe de daños ${year} · ${truck.plate}`, body));
}

export async function exportIncidentsCalendarPdf(year: number, months: string[], incidents: any[], platesLabel?: string) {
  const list = incidents.filter((i) => months.some((m) => i.date.startsWith(m))).sort((a, b) => a.date.localeCompare(b.date));
  const minis = months
    .map((month) => {
      const [y, m] = month.split("-").map(Number);
      const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7;
      const days = new Date(y, m, 0).getDate();
      const byDay: Record<string, number> = {};
      list.filter((i) => i.date.startsWith(month)).forEach((i) => (byDay[i.date] = (byDay[i.date] || 0) + 1));
      const cells: string[] = Array(offset).fill("<td></td>");
      for (let d = 1; d <= days; d++) {
        const iso = `${month}-${String(d).padStart(2, "0")}`;
        const n = byDay[iso] || 0;
        const wd = new Date(y, m - 1, d).getDay();
        const bg = n ? "background:#DC2626;color:#fff;font-weight:bold;" : "";
        const bd = !n && (wd === 0 || wd === 6) ? "outline:1.5px solid #FFB627;outline-offset:-1.5px;" : "";
        cells.push(`<td style="${bg}${bd}">${d}</td>`);
      }
      while (cells.length % 7) cells.push("<td></td>");
      let rows = "";
      for (let i = 0; i < cells.length; i += 7) rows += `<tr>${cells.slice(i, i + 7).join("")}</tr>`;
      const count = list.filter((i) => i.date.startsWith(month)).length;
      return `<div class="mini"><div class="mt">${esc(monthTitle(month))}</div><table class="mc"><tr><th>L</th><th>M</th><th>X</th><th>J</th><th>V</th><th>S</th><th>D</th></tr>${rows}</table><div class="ms">${count} incidencia(s)</div></div>`;
    })
    .join("");
  const rows = list
    .map((i) => `<tr><td>${fmtDate(i.date)}</td><td><b>${esc(i.plate)}</b></td><td>${esc(i.user_name || "—")}</td><td>${esc(i.description || "—")}</td><td>${esc(i.responsibility || "Sin asignar")}</td><td>${esc(STATUS_LABEL[i.status] || i.status)}</td></tr>`)
    .join("");
  const period = months.length === 12 ? `Año ${year}` : months.map((m) => monthTitle(m).split(" ")[0]).join(", ") + ` ${year}`;
  const pending = list.filter((i) => i.status === "pending").length;
  const resolved = list.filter((i) => i.status === "resolved" || i.status === "approved").length;
  const rejected = list.filter((i) => i.status === "rejected").length;
  const body = `<style>@page{size:A4 landscape;margin:7mm}body{padding:0}h2{font-size:14px;margin:2px 0 6px}h3{font-size:11px;margin:8px 0 4px}table{margin-top:4px;font-size:9px}td,th{padding:2.5px 4px}.sum td{font-size:9.5px;padding:3px 5px}
  .grid{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}.mini{width:calc(25% - 6px);break-inside:avoid}.mt{font-weight:bold;font-size:10.5px;color:#0F3A78}
  table.mc{margin-top:2px;font-size:8px}table.mc td,table.mc th{padding:1px;text-align:center;height:11px;border:1px solid #dde5f2}table.mc th{font-size:7px}
  .ms{font-size:8px;color:#334;margin-top:2px}</style>
  <table class="sum"><tr><td><b>Periodo:</b> ${esc(period)}</td><td><b>Camión(es):</b> ${esc(platesLabel || "Todos")}</td><td><b>Total:</b> ${list.length}</td><td><b>Pendientes:</b> ${pending}</td><td><b>Aprobadas / Resueltas:</b> ${resolved}</td><td><b>Rechazadas:</b> ${rejected}</td></tr></table>
  <div style="font-size:9px;margin-top:4px"><span style="display:inline-block;width:10px;height:10px;background:#DC2626;border-radius:2px;vertical-align:middle"></span> Día con incidencia</div>
  <div class="grid">${minis}</div>
  <h3>Detalle de incidencias (${list.length})</h3>
  <table><tr><th>Fecha</th><th>Matrícula</th><th>Notificó</th><th>Descripción</th><th>Responsabilidad</th><th>Estado</th></tr>${rows || '<tr><td colspan="6">Sin incidencias en el periodo seleccionado</td></tr>'}</table>`;
  await output(base(`Informe de incidencias · ${period}${platesLabel && platesLabel !== "Todos" ? ` · ${platesLabel}` : ""}`, body));
}
