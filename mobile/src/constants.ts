import type { ThemeColors } from "@/src/theme";

export const DAY_TYPES = ["asistencia", "baja", "baja_medica", "vacaciones", "vacaciones_ant", "asuntos_propios", "permisos", "otros"] as const;
export const DAY_LABEL: Record<string, string> = {
  asistencia: "Asistencia",
  baja: "Baja laboral",
  baja_medica: "Baja médica",
  vacaciones: "Vacaciones",
  vacaciones_ant: "Vacaciones año anterior",
  asuntos_propios: "Asuntos propios",
  permisos: "Permisos",
  otros: "Otros",
};
export function dayColors(c: ThemeColors, t: string) {
  const map: Record<string, { bg: string; fg: string }> = {
    asistencia: { bg: c.dayAsistencia, fg: c.onSuccess },
    baja: { bg: c.dayBaja, fg: c.onError },
    baja_medica: { bg: c.dayBajaMedica, fg: c.onError },
    vacaciones: { bg: c.dayVacaciones, fg: c.onBrand },
    vacaciones_ant: { bg: c.dayVacacionesAnt, fg: c.onDayLight },
    asuntos_propios: { bg: c.dayAsuntos, fg: c.onDayLight },
    permisos: { bg: c.dayPermisos, fg: c.onBrand },
    otros: { bg: c.dayOtros, fg: c.onBrand },
  };
  return map[t];
}
// Print colors for PDF (paper output, independent of the app theme)
export const PRINT_COLORS: Record<string, string> = {
  asistencia: "#22C55E",
  baja: "#EF4444",
  baja_medica: "#991B1B",
  vacaciones: "#1F3FD1",
  vacaciones_ant: "#7DD3FC",
  asuntos_propios: "#2DD4BF",
  permisos: "#EC4899",
  otros: "#A855F7",
};
export const PRINT_HALF_DAY = "#FACC15";
/** Attendance where a shift was closed as "1/2 jornada" is painted yellow instead of green. */
export const isHalfDay = (e: any) => e?.type === "asistencia" && (e.shifts ?? []).some((s: any) => s.half_day);

// Employees can only request these; the admin enters the rest manually in the calendar
export const REQ_TYPES = ["vacaciones", "vacaciones_ant", "asuntos_propios"];
export const REQ_LABEL: Record<string, string> = {
  vacaciones: "Vacaciones",
  vacaciones_ant: "Vacaciones año anterior",
  asuntos_propios: "Asuntos propios",
  permisos: "Permisos",
  dia_libre: "Día libre",
  baja: "Baja laboral",
  baja_medica: "Baja médica",
  otros: "Otros",
};
export const STATUS_LABEL: Record<string, string> = {
  pending: "Pendiente",
  approved: "Aprobada",
  rejected: "Rechazada",
  resolved: "Resuelta",
};
export const statusColor = (c: ThemeColors, s: string) =>
  ({ pending: c.warning, approved: c.success, rejected: c.error, resolved: c.info })[s] ?? c.muted;

export const DOC_KINDS = [
  { key: "itv", label: "ITV" },
  { key: "seguro", label: "Seguro" },
  { key: "tacografo", label: "Tacógrafo" },
  { key: "extintores", label: "Extintores" },
  { key: "mantenimiento", label: "Mantenimiento" },
  { key: "foto", label: "Foto" },
  { key: "otro", label: "Otro" },
];
export const RESPONSIBILITY = ["Chófer", "Terceros", "Desgaste / uso", "Empresa", "Sin determinar"];
export const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

const pad = (n: number) => String(n).padStart(2, "0");
export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const currentMonth = () => todayISO().slice(0, 7);
export const shiftMonth = (m: string, delta: number) => {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(y, mo - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};
export const monthTitle = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
export const fmtDate = (iso?: string | null) => (iso && iso.length >= 10 ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");
export const fullName = (u: { name?: string; surname?: string } | null | undefined) => `${u?.name ?? ""} ${u?.surname ?? ""}`.trim();

/** "1.234,56" / "12,5" / "12.5" -> number (NaN if empty or invalid) */
export const parseNum = (v: string) => {
  const t = v.trim();
  if (!t) return NaN;
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
};

/** "dd/mm/aaaa" -> "aaaa-mm-dd"; "" if empty or not a real date */
export const dmyToIso = (v: string) => {
  const m = v.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (!m) return "";
  const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = new Date(`${iso}T12:00:00`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : "";
};

/** ISO timestamp -> "dd/mm/aaaa hh:mm" */
export const fmtDateTime = (iso?: string | Date) =>
  // "dd/mm/aaaa, hh:mm" -> "dd/mm/aaaa hh:mm"
  new Date(iso ?? Date.now()).toLocaleString("es-ES", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "");
