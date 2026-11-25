import React, { useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { api, useApi } from "@/src/api";
import { Btn, Card, Chip, ChipRow, Field, Icon, IconBtn, Loader, Sheet, useToast } from "@/src/components/ui";
import { MonthCalendar } from "@/src/components/MonthCalendar";
import { AttachmentList } from "@/src/components/Attachments";
import { RouteOptions } from "@/src/components/RouteOptions";
import { ShiftEditSheet } from "@/src/components/ShiftEditSheet";
import { confirmAction } from "@/src/confirm";
import { ShiftFields, emptyShiftForm, fmtMinutes, shiftFormBody, type ShiftForm } from "@/src/components/ShiftFields";
import { MonthsSelectSheet } from "@/src/components/MonthsSelectSheet";
import { DAY_LABEL, DAY_TYPES, MONTHS, currentMonth, dayColors, fmtDate, fullName, isHalfDay, monthTitle, shiftMonth } from "@/src/constants";
import { NO_EXTRAS, exportCalendarMonthsPdf, exportCalendarPdf, exportRouteSheetPdf, type RouteOpts } from "@/src/pdf";
import { makeStyles, useTheme } from "@/src/theme";
import { ANDROID_FONT } from "@/src/components/MonthCalendar";

export function CalendarView({ userId, admin, refreshKey = 0 }: { userId?: string; admin?: boolean; refreshKey?: number }) {
  const s = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const [month, setMonth] = useState(currentMonth());
  const [picker, setPicker] = useState(false);
  const [pickYear, setPickYear] = useState(Number(currentMonth().slice(0, 4)));
  const [day, setDay] = useState<string | null>(null);
  const [editType, setEditType] = useState("asistencia");
  const [editReason, setEditReason] = useState("");
  const [editUntil, setEditUntil] = useState("");
  /** "dd/mm/aaaa", "dd/mm" (same year) or "dd" (same month) → ISO; "" → null; invalid → undefined */
  const parseUntil = (v: string, from: string): string | null | undefined => {
    const t = v.trim();
    if (!t) return null;
    const p = t.split(/[/.-]/).map((x) => x.trim());
    const [d, m, y] = [p[0], p[1] ?? from.slice(5, 7), p[2] ?? from.slice(0, 4)];
    const yy = y.length === 2 ? `20${y}` : y;
    const iso = `${yy}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    const dt = new Date(`${iso}T00:00:00`);
    return /^\d{4}-\d{2}-\d{2}$/.test(iso) && !isNaN(dt.getTime()) && dt.getDate() === Number(d) ? iso : undefined;
  };
  const [busy, setBusy] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [routeOpen, setRouteOpen] = useState(false);
  const [routeOpts, setRouteOpts] = useState<RouteOpts>(NO_EXTRAS);
  const [editShift, setEditShift] = useState<any>(null);
  const [addShift, setAddShift] = useState(false);
  const [newShift, setNewShift] = useState<ShiftForm>(emptyShiftForm);

  const doPrint = async (keys: string[]) => {
    if (!data) return;
    setPrinting(true);
    try {
      const list = await Promise.all(keys.map(async (k) => ({ month: k, data: await api(`/calendar?month=${k}&user_id=${data.user.id}`) })));
      if (list.length === 1) await exportCalendarPdf(list[0].data, list[0].month);
      else await exportCalendarMonthsPdf(list);
      setPrintOpen(false);
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setPrinting(false);
    }
  };
  const q = useApi<any>(`/calendar?month=${month}${userId ? `&user_id=${userId}` : ""}`);
  const data = q.data;
  const { reload } = q;
  const ysQ = useApi<any>(`/calendar/year-summary?year=${month.slice(0, 4)}${userId ? `&user_id=${userId}` : ""}`);
  const ys = ysQ.data;
  const reloadYs = ysQ.reload;
  useEffect(() => {
    if (refreshKey) {
      reload();
      reloadYs();
    }
  }, [refreshKey, reload, reloadYs]);

  const { marks, hols, entryMap } = useMemo(() => {
    const marks: Record<string, any> = {};
    const entryMap: Record<string, any> = {};
    const hols: Record<string, string> = {};
    data?.entries?.forEach((e: any) => {
      marks[e.date] = isHalfDay(e) ? { bg: colors.dayHalf, fg: colors.onDayLight } : dayColors(colors, e.type);
      entryMap[e.date] = e;
    });
    data?.holidays?.forEach((h: any) => (hols[h.date] = `${h.name} (${h.scope === "galicia" ? "Galicia" : "Nacional"})`));
    return { marks, hols, entryMap };
  }, [data, colors]);

  const openDay = (d: string) => {
    setDay(d);
    setEditType(entryMap[d]?.type ?? "asistencia");
    setEditReason(entryMap[d]?.reason ?? "");
    setEditUntil("");
    setAddShift(false);
    setNewShift(emptyShiftForm);
  };

  const save = async () => {
    if (!day || !data) return;
    if (addShift && editType === "asistencia") {
      const body = shiftFormBody(newShift, true, false);
      if (typeof body === "string") return toast(body, "error");
      setBusy(true);
      try {
        await api("/shifts/manual", { method: "POST", body: { ...body, user_id: data.user.id, date: day, reason: editReason } });
        toast("Jornada registrada");
        setDay(null);
        q.reload();
        reloadYs();
      } catch (e: any) {
        toast(e.message, "error");
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    try {
      const until = parseUntil(editUntil, day);
      if (until === undefined) throw new Error("Fecha 'hasta' no válida (dd/mm/aaaa)");
      if (editType !== "asistencia" && (entryMap[day]?.shifts?.length ?? 0) > 0 &&
        !(await confirmAction("Cambiar día", "Las jornadas de ese día se borrarán también de la hoja de ruta."))) {
        setBusy(false);
        return;
      }
      const r = await api("/calendar", {
        method: "PUT",
        body: { user_id: data.user.id, date: day, end_date: until, type: editType, reason: editReason, attachment_ids: entryMap[day]?.attachment_ids ?? [] },
      });
      toast((r.days > 1 ? `${r.days} días actualizados` : "Día actualizado") + (r.shifts_deleted ? ` · ${r.shifts_deleted} jornada(s) borrada(s)` : ""));
      setDay(null);
      q.reload();
      reloadYs();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const removeShift = async (sid: string) => {
    if (!(await confirmAction("Borrar jornada", "Se quitará también de la hoja de ruta."))) return;
    setBusy(true);
    try {
      await api(`/shifts/${sid}`, { method: "DELETE" });
      toast("Jornada borrada");
      setDay(null);
      q.reload();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!day || !data) return;
    setBusy(true);
    try {
      const until = parseUntil(editUntil, day);
      if (until === undefined) throw new Error("Fecha 'hasta' no válida (dd/mm/aaaa)");
      const r = await api(`/calendar?user_id=${data.user.id}&date=${day}${until ? `&end=${until}` : ""}`, { method: "DELETE" });
      toast(until ? `${r.deleted} día(s) borrados` : "Día borrado");
      setDay(null);
      q.reload();
      reloadYs();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const entry = day ? entryMap[day] : null;
  const sm = data?.summary;

  return (
    <View>
      <View style={s.nav}>
        <IconBtn testID="calendar-prev-month" icon="chevron-left" onPress={() => setMonth(shiftMonth(month, -1))} />
        <Pressable testID="calendar-month-dropdown" style={s.monthBtn} onPress={() => admin && setPicker(true)} disabled={!admin}>
          <Text style={s.monthText}>{monthTitle(month)}</Text>
          {admin && <Icon name="chevron-down" size={22} color={colors.onSurface} />}
        </Pressable>
        <IconBtn testID="calendar-next-month" icon="chevron-right" onPress={() => setMonth(shiftMonth(month, 1))} />
      </View>

      <Card>
        {q.loading && !data ? <Loader /> : <MonthCalendar month={month} marks={marks} holidays={hols} onDayPress={openDay} />}
        <View style={s.legend}>
          {DAY_TYPES.map((t) => (
            <View key={t} style={s.legendItem}>
              <View style={[s.dot, { backgroundColor: dayColors(colors, t).bg }]} />
              <Text style={s.legendText}>{DAY_LABEL[t]}</Text>
            </View>
          ))}
          <View style={s.legendItem}>
            <View style={[s.dot, { backgroundColor: colors.dayHalf }]} />
            <Text style={s.legendText}>1/2 jornada</Text>
          </View>
          <View style={s.legendItem}>
            <View style={[s.dot, { borderWidth: 2, borderColor: colors.holiday }]} />
            <Text style={s.legendText}>Festivo / fin de semana</Text>
          </View>
        </View>
      </Card>

      {sm && (
        <Card style={{ marginTop: 16 }} testID="calendar-summary">
          <Text style={s.sumName}>{fullName(data.user)}</Text>
          <Text style={s.sumYear} testID="summary-year-title">
            Resumen anual {ys?.year ?? month.slice(0, 4)}
          </Text>
          <View style={s.countRow}>
            <Icon name="calendar-check" size={16} color={colors.dayAsistencia} />
            <Text style={s.countLabel}>Días trabajados</Text>
            <Text style={s.countVal} testID="summary-worked">
              {ys?.worked ?? 0}
            </Text>
          </View>
          {DAY_TYPES.filter((t) => t !== "asistencia").map((t) => (
            <View key={t} style={s.countRow}>
              <View style={[s.dot, { backgroundColor: dayColors(colors, t).bg }]} />
              <Text style={s.countLabel}>{DAY_LABEL[t]}</Text>
              <Text style={s.countVal} testID={`summary-count-${t}`}>
                {ys?.counts[t] ?? 0} {(ys?.counts[t] ?? 0) === 1 ? "día" : "días"}
              </Text>
            </View>
          ))}
          <View style={s.countRow}>
            <Icon name="calendar-range" size={16} color={colors.info} />
            <Text style={s.countLabel}>Días laborables del año</Text>
            <Text style={s.countVal} testID="summary-working">
              {ys?.working_days ?? 0}
            </Text>
          </View>
          <Text style={s.note}>Las vacaciones no cuentan como ausencias.</Text>
          {data.holidays.length > 0 && <Text style={s.hol}>Festivos del mes: {data.holidays.map((h: any) => `${Number(h.date.slice(8))} ${h.name}`).join(" · ")}</Text>}
          {admin && (
            <Btn
              testID="calendar-export-pdf-button"
              title="Descargar / imprimir PDF"
              icon="file-pdf-box"
              variant="secondary"
              style={{ marginTop: 16 }}
              onPress={() => setPrintOpen(true)}
            />
          )}
          <Btn
            testID="route-sheet-pdf-button"
            title={`Hoja de ruta ${monthTitle(month)}`}
            icon="map-marker-path"
            variant="ghost"
            style={{ marginTop: 8 }}
            onPress={() => {
              setRouteOpts(NO_EXTRAS);
              setRouteOpen(true);
            }}
          />
        </Card>
      )}

      <Sheet visible={!!day} onClose={() => setDay(null)} title={fmtDate(day)} testID="day-detail-sheet">
        {day && hols[day] && (
          <View style={s.holBox}>
            <Icon name="star-circle" size={20} color={colors.holiday} />
            <Text style={s.holText}>{hols[day]}</Text>
          </View>
        )}
        {entry ? (
          <View style={{ marginBottom: 12 }}>
            <View style={s.countRow}>
              <View style={[s.dot, { backgroundColor: isHalfDay(entry) ? colors.dayHalf : dayColors(colors, entry.type).bg }]} />
              <Text style={s.entryType} testID="day-detail-type">
                {DAY_LABEL[entry.type]}
              </Text>
            </View>
            <Text style={s.reason} testID="day-detail-reason">
              Motivo: {entry.reason || "—"}
            </Text>
            {!!entry.shifts?.length && (
              <Text style={[s.reason, { fontWeight: "800" }]} testID="day-detail-total-km">
                Km totales del día: {entry.shifts.reduce((n: number, sh: any) => n + (sh.end_km != null ? sh.end_km - sh.start_km : 0), 0).toLocaleString("es-ES")} km
              </Text>
            )}
            {entry.shifts?.map((sh: any) => (
              <View key={sh.id} style={{ marginTop: 6 }}>
                <Text style={s.reason}>
                  Camión {sh.plate}
                  {sh.trailer_plate ? ` + remolque ${sh.trailer_plate}` : ""} · {sh.start_km.toLocaleString("es-ES")} → {sh.end_km != null ? sh.end_km.toLocaleString("es-ES") : "en curso"} km
                  {sh.end_km != null ? ` · Total ${(sh.end_km - sh.start_km).toLocaleString("es-ES")} km` : ""}
                  {sh.start_time ? ` · ${sh.start_time}–${sh.end_time ?? "…"}` : ""}
                  {sh.worked_minutes != null ? ` (${fmtMinutes(sh.worked_minutes)}${sh.pause_minutes ? `, pausa ${fmtMinutes(sh.pause_minutes)}` : ""})` : ""}
                  {sh.client_name ? ` · ${sh.client_name}` : ""}
                  {sh.fuel_euros ? ` · Gasoil ${(sh.fuel_liters ?? 0).toLocaleString("es-ES")} L / ${sh.fuel_euros.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €` : ""}
                  {sh.highway ? ` · Autopista${sh.toll_euros ? ` ${sh.toll_euros.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €` : ""}` : ""}
                  {sh.pallets ? ` · ${sh.pallets} palets` : ""}
                  {sh.half_day ? " · 1/2 día" : ""}
                  {sh.route ? `\nRuta: ${sh.route}` : ""}
                </Text>
                {(sh.status === "closed" || admin) && (
                  <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
                    {sh.status === "closed" && (
                    <Btn
                      testID={`shift-edit-button-${sh.id}`}
                      title="Modificar jornada"
                      icon="pencil"
                      variant="ghost"
                      onPress={() => {
                        // close the day sheet first: iOS can't show two modals at once
                        setDay(null);
                        setTimeout(() => setEditShift(sh), 400);
                      }}
                      style={{ flex: 1 }}
                    />
                    )}
                    {admin && (
                      <Btn testID={`shift-delete-button-${sh.id}`} title="Borrar" icon="delete-outline" variant="danger" loading={busy} onPress={() => removeShift(sh.id)} style={{ flex: 1 }} />
                    )}
                  </View>
                )}
              </View>
            ))}
            <AttachmentList items={(entry.attachment_ids ?? []).map((id: string) => ({ id, name: "Justificante" }))} />
          </View>
        ) : (
          <Text style={[s.reason, { marginBottom: 12 }]}>Sin registros este día.</Text>
        )}
        {admin && (
          <View>
            <Text style={s.editTitle}>Modificar día</Text>
            <ChipRow>
              {DAY_TYPES.map((t) => (
                <Chip key={t} testID={`day-type-chip-${t}`} label={DAY_LABEL[t]} color={dayColors(colors, t).bg} selected={editType === t} onPress={() => setEditType(t)} />
              ))}
            </ChipRow>
            <Field label="Motivo" testID="day-reason-input" value={editReason} onChangeText={setEditReason} placeholder="Especifica el motivo" />
            {editType === "asistencia" && (
              <>
                <Text style={s.rangeLabel}>DATOS DE LA JORNADA</Text>
                <ChipRow>
                  <Chip testID="day-add-shift-no" label="Solo marcar asistencia" selected={!addShift} onPress={() => setAddShift(false)} />
                  <Chip testID="day-add-shift-yes" label="Añadir jornada completa" selected={addShift} onPress={() => setAddShift(true)} />
                </ChipRow>
                {addShift && <ShiftFields value={newShift} onChange={setNewShift} withTruck />}
              </>
            )}
            {!(addShift && editType === "asistencia") && (
            <View style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={s.rangeLabel}>DESDE</Text>
                <Text style={s.rangeFrom} testID="day-range-from">
                  {fmtDate(day)}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Field label="Hasta (opcional)" testID="day-range-until-input" value={editUntil} onChangeText={setEditUntil} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" />
              </View>
            </View>
            )}
            <Btn testID="day-save-button" title={addShift && editType === "asistencia" ? "Guardar jornada" : editUntil.trim() ? "Guardar periodo" : "Guardar día"} icon="content-save" onPress={save} loading={busy} />
            {(entry || !!editUntil.trim()) && (
              <Btn testID="day-delete-button" title={editUntil.trim() ? "Quitar registros del periodo" : "Quitar registro"} icon="delete-outline" variant="danger" onPress={remove} style={{ marginTop: 8 }} />
            )}
          </View>
        )}
      </Sheet>

      <ShiftEditSheet shift={editShift} onClose={() => setEditShift(null)} onSaved={() => reload()} />
      <Sheet visible={routeOpen} onClose={() => setRouteOpen(false)} title={`Hoja de ruta ${monthTitle(month)}`} testID="route-sheet-options">
        <RouteOptions value={routeOpts} onChange={setRouteOpts} />
        <Btn
          testID="route-sheet-generate-button"
          title="Generar PDF"
          icon="file-pdf-box"
          loading={printing}
          onPress={async () => {
            if (!data) return;
            setPrinting(true);
            try {
              await exportRouteSheetPdf(await api(`/shifts?month=${month}&user_id=${data.user.id}`), month, routeOpts);
              setRouteOpen(false);
            } catch (e: any) {
              toast(e.message, "error");
            } finally {
              setPrinting(false);
            }
          }}
        />
      </Sheet>
      <MonthsSelectSheet visible={printOpen} onClose={() => setPrintOpen(false)} initial={month} loading={printing} onConfirm={doPrint} />

      <Sheet visible={picker} onClose={() => setPicker(false)} title="Seleccionar mes" testID="month-picker-sheet">
        <View style={s.nav}>
          <IconBtn testID="picker-prev-year" icon="chevron-left" onPress={() => setPickYear(pickYear - 1)} />
          <Text style={s.monthText}>{pickYear}</Text>
          <IconBtn testID="picker-next-year" icon="chevron-right" onPress={() => setPickYear(pickYear + 1)} />
        </View>
        <View style={s.monthGrid}>
          {MONTHS.map((name, i) => {
            const key = `${pickYear}-${String(i + 1).padStart(2, "0")}`;
            return (
              <Pressable
                key={key}
                testID={`picker-month-${i + 1}`}
                onPress={() => {
                  setMonth(key);
                  setPicker(false);
                }}
                style={[s.monthCell, key === month && { backgroundColor: colors.brandPrimary }]}
              >
                <Text style={[s.monthCellText, key === month && { color: colors.onBrandPrimary }]}>{name}</Text>
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  monthBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, minHeight: 44 },
  monthText: { color: c.onSurface, fontSize: 20, fontWeight: "800" },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 12 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendText: { color: c.onSurfaceSecondary, fontSize: 12, fontWeight: "600", ...ANDROID_FONT },
  dot: { width: 14, height: 14, borderRadius: 5 },
  sumName: { color: c.onSurface, fontSize: 18, fontWeight: "800" },
  sumYear: { color: c.brandPrimary, fontSize: 14, fontWeight: "800", marginTop: 2, marginBottom: 8 },
  note: { color: c.muted, fontSize: 12, marginTop: 6 },
  rangeLabel: { color: c.onSurfaceTertiary, fontSize: 13, fontWeight: "700", marginBottom: 6, letterSpacing: 0.5 },
  rangeFrom: { color: c.onSurface, fontSize: 17, fontWeight: "800", minHeight: 50, paddingVertical: 12 },
  sumRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  stat: { flex: 1, backgroundColor: c.surfaceTertiary, borderRadius: 14, paddingVertical: 10, alignItems: "center" },
  statVal: { fontSize: 22, fontWeight: "900" },
  statLabel: { color: c.onSurfaceTertiary, fontSize: 11, fontWeight: "700" },
  countRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  countLabel: { color: c.onSurfaceSecondary, flex: 1, fontSize: 15 },
  countVal: { color: c.onSurface, fontWeight: "800", fontSize: 15 },
  hol: { color: c.holiday, fontSize: 13, marginTop: 10, fontWeight: "600" },
  holBox: { flexDirection: "row", gap: 8, alignItems: "center", backgroundColor: c.surfaceTertiary, padding: 12, borderRadius: 14, marginBottom: 12 },
  holText: { color: c.onSurface, fontWeight: "700", flex: 1 },
  entryType: { color: c.onSurface, fontSize: 18, fontWeight: "800" },
  reason: { color: c.onSurfaceSecondary, fontSize: 15, marginTop: 6 },
  editTitle: { color: c.onSurface, fontWeight: "800", fontSize: 16, marginTop: 8 },
  monthGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  monthCell: { width: "31%", minHeight: 48, borderRadius: 14, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  monthCellText: { color: c.onSurface, fontWeight: "700" },
}));
