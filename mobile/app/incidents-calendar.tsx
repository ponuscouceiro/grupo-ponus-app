import React, { useMemo, useState } from "react";
import { Text, View } from "react-native";
import { api, useApi } from "@/src/api";
import { Btn, Card, Chip, ChipRow, Empty, Field, Gradient, Header, IconBtn, Pill, Sheet, useToast } from "@/src/components/ui";
import { StackScroll } from "@/src/components/TabScreen";
import { MonthCalendar } from "@/src/components/MonthCalendar";
import { AttachmentList } from "@/src/components/Attachments";
import { exportIncidentsCalendarPdf } from "@/src/pdf";
import { MONTHS, RESPONSIBILITY, STATUS_LABEL, currentMonth, fmtDate, monthTitle, shiftMonth, statusColor } from "@/src/constants";
import { makeStyles, useTheme } from "@/src/theme";

export default function IncidentsCalendar() {
  const s = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const [month, setMonth] = useState(currentMonth());
  const [day, setDay] = useState<string | null>(null);
  const [inc, setInc] = useState<any>(null);
  const [busy, setBusy] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);
  const [pdfOpen, setPdfOpen] = useState(false);
  const [pdfYear, setPdfYear] = useState(() => Number(currentMonth().slice(0, 4)));
  const [pdfMonths, setPdfMonths] = useState<string[]>(() => [currentMonth().slice(5, 7)]);
  const [pdfPlates, setPdfPlates] = useState<string[]>([]);
  const q = useApi<any[]>(`/incidents?month=${month}`);
  const trucks = useApi<any[]>("/trucks");
  const allPlates = useMemo(() => (trucks.data ?? []).map((t) => t.plate).filter(Boolean), [trucks.data]);

  const marks = useMemo(() => {
    const m: Record<string, any> = {};
    q.data?.forEach((i) => (m[i.date] = { bg: colors.error, fg: colors.onError }));
    return m;
  }, [q.data, colors]);
  const list = (q.data ?? []).filter((i) => !day || i.date === day);

  const saveInc = async () => {
    if (!inc || busy) return;
    setBusy("save");
    try {
      await api(`/incidents/${inc.id}`, { method: "PUT", body: { status: inc.status, responsibility: inc.responsibility, admin_notes: inc.admin_notes } });
      toast("Incidencia actualizada");
      setInc(null);
      q.reload();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy("");
    }
  };

  const delInc = async () => {
    if (!inc || busy) return;
    if (!confirmDel) { setConfirmDel(true); return; }
    setBusy("del");
    try {
      await api(`/incidents/${inc.id}`, { method: "DELETE" });
      toast("Incidencia eliminada");
      setInc(null);
      setConfirmDel(false);
      q.reload();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy("");
    }
  };

  const openPdfModal = () => {
    setPdfYear(Number(month.slice(0, 4)));
    setPdfMonths([month.slice(5, 7)]);
    setPdfPlates(allPlates);
    setPdfOpen(true);
  };

  const togglePdfMonth = (mm: string) => {
    setPdfMonths((prev) => (prev.includes(mm) ? prev.filter((x) => x !== mm) : [...prev, mm].sort()));
  };

  const togglePdfPlate = (plate: string) => {
    setPdfPlates((prev) => (prev.includes(plate) ? prev.filter((x) => x !== plate) : [...prev, plate]));
  };

  const generatePdf = async () => {
    if (!pdfMonths.length) return toast("Selecciona al menos un mes", "error");
    if (allPlates.length && !pdfPlates.length) return toast("Selecciona al menos un camión", "error");
    setBusy("pdf");
    try {
      const all = await api<any[]>(`/incidents?year=${pdfYear}`);
      const filtered = allPlates.length && pdfPlates.length < allPlates.length ? all.filter((i) => pdfPlates.includes(i.plate)) : all;
      const platesLabel = !allPlates.length || pdfPlates.length === allPlates.length ? "Todos" : pdfPlates.join(", ");
      const fullMonths = pdfMonths.map((mm) => `${pdfYear}-${mm}`);
      await exportIncidentsCalendarPdf(pdfYear, fullMonths, filtered, platesLabel);
      setPdfOpen(false);
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy("");
    }
  };

  return (
    <Gradient testID="incidents-calendar-screen">
      <Header title="Calendario de incidencias" />
      <StackScroll>
        <Card>
          <View style={s.nav}>
            <IconBtn testID="inc-prev-month" icon="chevron-left" onPress={() => { setMonth(shiftMonth(month, -1)); setDay(null); }} />
            <Text style={s.month}>{monthTitle(month)}</Text>
            <IconBtn testID="inc-next-month" icon="chevron-right" onPress={() => { setMonth(shiftMonth(month, 1)); setDay(null); }} />
          </View>
          <MonthCalendar month={month} marks={marks} holidays={{}} onDayPress={(d) => setDay(day === d ? null : d)} range={day ? { start: day } : undefined} testIDPrefix="inc-cal" />
        </Card>
        <Btn testID="inc-cal-pdf-open" title="Descargar / Imprimir PDF a medida" icon="file-pdf-box" onPress={openPdfModal} style={{ marginTop: 12 }} />
        <Text style={s.title}>{day ? `Incidencias del ${fmtDate(day)}` : `Todas las de ${monthTitle(month)} (${q.data?.length ?? 0})`}</Text>
        <View style={{ gap: 10 }}>
          {!list.length ? (
            <Empty icon="shield-check" text="Sin incidencias" />
          ) : (
            list.map((i) => (
              <Card key={i.id} testID={`inc-cal-item-${i.id}`} onPress={() => setInc({ ...i })}>
                <View style={s.row}>
                  <Text style={s.plate}>{i.plate}</Text>
                  <Pill label={STATUS_LABEL[i.status]} color={statusColor(colors, i.status)} />
                </View>
                <Text style={s.sub}>
                  {fmtDate(i.date)} · Notificó: {i.user_name}
                </Text>
                <Text style={s.body}>{i.description}</Text>
                <Text style={s.resp}>Responsabilidad: {i.responsibility || "sin asignar"}</Text>
              </Card>
            ))
          )}
        </View>
      </StackScroll>

      <Sheet visible={pdfOpen} onClose={() => setPdfOpen(false)} title="Informe de incidencias en PDF" testID="inc-cal-pdf-sheet">
        <View style={s.nav}>
          <IconBtn icon="chevron-left" onPress={() => setPdfYear((y) => y - 1)} />
          <Text style={s.month}>{pdfYear}</Text>
          <IconBtn icon="chevron-right" onPress={() => setPdfYear((y) => y + 1)} />
        </View>
        <Text style={s.label}>MESES</Text>
        <ChipRow>
          {MONTHS.map((name, idx) => {
            const mm = String(idx + 1).padStart(2, "0");
            return <Chip key={mm} label={name} selected={pdfMonths.includes(mm)} onPress={() => togglePdfMonth(mm)} />;
          })}
        </ChipRow>
        <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
          <Btn title="Todo el año" variant="secondary" style={{ flex: 1 }} onPress={() => setPdfMonths(MONTHS.map((_, i) => String(i + 1).padStart(2, "0")))} />
          <Btn title="Ninguno" variant="secondary" style={{ flex: 1 }} onPress={() => setPdfMonths([])} />
        </View>
        {!!allPlates.length && (
          <>
            <Text style={s.label}>CAMIONES</Text>
            <ChipRow>
              {allPlates.map((plate) => (
                <Chip key={plate} label={plate} selected={pdfPlates.includes(plate)} onPress={() => togglePdfPlate(plate)} />
              ))}
            </ChipRow>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
              <Btn title="Todos" variant="secondary" style={{ flex: 1 }} onPress={() => setPdfPlates(allPlates)} />
              <Btn title="Ninguno" variant="secondary" style={{ flex: 1 }} onPress={() => setPdfPlates([])} />
            </View>
          </>
        )}
        <Btn title="Generar PDF" icon="file-pdf-box" onPress={generatePdf} loading={busy === "pdf"} style={{ marginTop: 14 }} />
      </Sheet>

      <Sheet visible={!!inc} onClose={() => { setInc(null); setConfirmDel(false); }} title={`Incidencia ${inc?.plate ?? ""}`} testID="inc-cal-sheet">
        {inc && (
          <View>
            <Text style={s.sub}>
              {fmtDate(inc.date)} · Notificada por {inc.user_name}
            </Text>
            <Text style={[s.body, { marginBottom: 8 }]}>{inc.description}</Text>
            <AttachmentList items={(inc.photo_ids ?? []).map((id: string, n: number) => ({ id, name: `Foto ${n + 1}`, mime: "image/jpeg" }))} />
            <Text style={s.label}>ESTADO</Text>
            <ChipRow>
              {["pending", "approved", "rejected", "resolved"].map((st) => (
                <Chip key={st} testID={`inc-cal-status-${st}`} label={STATUS_LABEL[st]} selected={inc.status === st} onPress={() => setInc({ ...inc, status: st })} />
              ))}
            </ChipRow>
            <Text style={s.label}>RESPONSABILIDAD</Text>
            <ChipRow>
              {RESPONSIBILITY.map((r) => (
                <Chip key={r} testID={`inc-cal-resp-${r}`} label={r} selected={inc.responsibility === r} onPress={() => setInc({ ...inc, responsibility: r })} />
              ))}
            </ChipRow>
            <Field label="Responsable / detalle" testID="inc-cal-resp-input" value={inc.responsibility} onChangeText={(v) => setInc({ ...inc, responsibility: v })} />
            <Field label="Notas del administrador" testID="inc-cal-notes-input" value={inc.admin_notes} onChangeText={(v) => setInc({ ...inc, admin_notes: v })} multiline />
            <Btn testID="inc-cal-save" title="Guardar cambios" icon="content-save" onPress={saveInc} loading={busy === "save"} />
            <Btn testID="inc-cal-delete" title={confirmDel ? "¿Seguro? Pulsa otra vez para borrar" : "Eliminar incidencia"} icon="trash-can-outline" variant="danger" onPress={delInc} loading={busy === "del"} style={{ marginTop: 8 }} />
          </View>
        )}
      </Sheet>
    </Gradient>
  );
}

const useStyles = makeStyles((c) => ({
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  month: { color: c.onSurface, fontSize: 18, fontWeight: "800" },
  title: { color: c.onSurface, fontSize: 17, fontWeight: "800", marginTop: 20, marginBottom: 10 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  plate: { color: c.onSurface, fontSize: 18, fontWeight: "900" },
  sub: { color: c.muted, fontSize: 14, marginTop: 4 },
  body: { color: c.onSurfaceSecondary, fontSize: 15, marginTop: 6 },
  resp: { color: c.brandPrimary, fontSize: 13, marginTop: 6, fontWeight: "700" },
  label: { color: c.onSurfaceTertiary, fontSize: 13, fontWeight: "700", marginTop: 8 },
}));
