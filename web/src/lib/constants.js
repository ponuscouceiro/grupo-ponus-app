export const DAY_TYPES = ["asistencia", "baja", "baja_medica", "vacaciones", "vacaciones_ant", "asuntos_propios", "permisos", "otros"];

export const DAY_LABEL = {
  asistencia: "Asistencia",
  baja: "Baja laboral",
  baja_medica: "Baja médica",
  vacaciones: "Vacaciones",
  vacaciones_ant: "Vacaciones año anterior",
  asuntos_propios: "Asuntos propios",
  permisos: "Permisos",
  otros: "Otros",
};

// Screen + print colours for day types (paper output is the same palette).
export const PRINT_COLORS = {
  asistencia: "#22C55E",
  baja: "#EF4444",
  baja_medica: "#991B1B",
  vacaciones: "#1F3FD1",
  vacaciones_ant: "#7DD3FC",
  asuntos_propios: "#2DD4BF",
  permisos: "#EC4899",
  otros: "#A855F7",
};
export const DAY_FG = { vacaciones_ant: "#0A1F44", asuntos_propios: "#0A1F44" };

// A worked day closed as half-day is highlighted in yellow/gold on the calendars.
export const HALF_DAY_COLOR = "#FFB627";
export const isHalfDay = (entry) =>
  !!entry && entry.type === "asistencia" && Array.isArray(entry.shifts) && entry.shifts.some((s) => s.half_day);

// Employees can only request these; the admin enters the rest manually in the calendar.
export const REQ_TYPES = ["vacaciones", "vacaciones_ant", "asuntos_propios"];
export const REQ_LABEL = {
  vacaciones: "Vacaciones",
  vacaciones_ant: "Vacaciones año anterior",
  asuntos_propios: "Asuntos propios",
  permisos: "Permisos",
  dia_libre: "Día libre",
  baja: "Baja laboral",
  baja_medica: "Baja médica",
  otros: "Otros",
};
export const STATUS_LABEL = { pending: "Pendiente", approved: "Aprobada", rejected: "Rechazada", resolved: "Resuelta" };
export const STATUS_COLOR = { pending: "#F59E0B", approved: "#22C55E", rejected: "#EF4444", resolved: "#38BDF8" };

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

const pad = (n) => String(n).padStart(2, "0");
export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const currentMonth = () => todayISO().slice(0, 7);
export const shiftMonth = (m, delta) => {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(y, mo - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};
export const monthTitle = (m) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
export const fmtDate = (iso) => (iso && iso.length >= 10 ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");
export const fullName = (u) => `${u?.name ?? ""} ${u?.surname ?? ""}`.trim();

export const parseNum = (v) => {
  const t = (v ?? "").trim();
  if (!t) return NaN;
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
};

export const dmyToIso = (v) => {
  const m = (v ?? "").trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (!m) return "";
  const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = new Date(`${iso}T12:00:00`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : "";
};

export const fmtDateTime = (iso) =>
  new Date(iso ?? Date.now()).toLocaleString("es-ES", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "");

// Where a notification should take the user, by kind (admin vs driver surfaces).
export const adminNotifRoute = (n) => {
  switch (n?.kind) {
    case "request": return "/alerts?tab=requests";
    case "incident":
    case "jack": return "/alerts?tab=incidents";
    case "checklist": return "/checklists";
    case "expiry":
    case "truck_date": return n.ref ? `/trucks/${n.ref}` : "/trucks";
    default: return null;
  }
};
export const driverNotifRoute = (n) => {
  switch (n?.kind) {
    case "incident": return "/conductor/camiones";
    case "checklist": return "/conductor/checklist";
    case "request": return "/conductor";
    default: return "/conductor";
  }
};
