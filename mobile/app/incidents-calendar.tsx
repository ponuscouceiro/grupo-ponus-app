import React, { useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useApi } from "@/src/api";
import { Card, Empty, Gradient, Header, IconBtn, Pill } from "@/src/components/ui";
import { StackScroll } from "@/src/components/TabScreen";
import { MonthCalendar } from "@/src/components/MonthCalendar";
import { STATUS_LABEL, currentMonth, fmtDate, monthTitle, shiftMonth, statusColor } from "@/src/constants";
import { makeStyles, useTheme } from "@/src/theme";

export default function IncidentsCalendar() {
  const s = useStyles();
  const { colors } = useTheme();
  const [month, setMonth] = useState(currentMonth());
  const [day, setDay] = useState<string | null>(null);
  const q = useApi<any[]>(`/incidents?month=${month}`);
  const marks = useMemo(() => {
    const m: Record<string, any> = {};
    q.data?.forEach((i) => (m[i.date] = { bg: colors.error, fg: colors.onError }));
    return m;
  }, [q.data, colors]);
  const list = (q.data ?? []).filter((i) => !day || i.date === day);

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
        <Text style={s.title}>{day ? `Incidencias del ${fmtDate(day)}` : `Todas las de ${monthTitle(month)} (${q.data?.length ?? 0})`}</Text>
        <View style={{ gap: 10 }}>
          {!list.length ? (
            <Empty icon="shield-check" text="Sin incidencias" />
          ) : (
            list.map((i) => (
              <Card key={i.id} testID={`inc-cal-item-${i.id}`}>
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
}));
