import React from "react";
import { Text, View } from "react-native";
import { useApi } from "@/src/api";
import { Card, Empty, Gradient, Header, Icon, Loader, Pill } from "@/src/components/ui";
import { StackScroll } from "@/src/components/TabScreen";
import { currentMonth, fullName } from "@/src/constants";
import { useTheme } from "@/src/theme";

export default function TodayShifts() {
  const { colors } = useTheme();
  const today = new Date().toISOString().slice(0, 10);
  const q = useApi<any[]>(`/shifts/all?month=${currentMonth()}`);
  const rows = (q.data ?? []).flatMap(function(item) {
    const name = fullName(item.user || item);
    return (item.shifts ?? []).filter(function(sh: any) { return sh.date === today; }).map(function(sh: any) { return { ...sh, user_name: name }; });
  });
  return (
    <Gradient testID="today-shifts-screen">
      <Header title="Fichajes de hoy" />
      <StackScroll>
        {q.loading && !q.data ? <Loader /> : !rows.length ? <Empty icon="account-clock-outline" text="Nadie ha fichado hoy todavía" /> : (
          <View style={{ gap: 10 }}>
            {rows.map(function(sh: any, idx: number) {
              const closed = sh.status === "closed" || !!sh.end_time || sh.end_km != null;
              const vehicle = sh.plate ? sh.plate + (sh.trailer_plate ? " + " + sh.trailer_plate : "") : "Sin vehículo";
              const detail = sh.end_time
                ? `${sh.start_time} - ${sh.end_time}`
                : `${sh.start_km ?? 0} → ${sh.end_km ?? "…"} km`;
              return (
                <Card key={sh.id || idx} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <Icon name="steering" size={24} color={closed ? colors.brandPrimary : colors.success} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.onSurface, fontSize: 16, fontWeight: "800" }}>{sh.user_name}</Text>
                    <Text style={{ color: colors.muted, fontSize: 14 }}>{vehicle} · {detail}{sh.client_name ? ` · ${sh.client_name}` : ""}</Text>
                  </View>
                  <Pill label={closed ? "Finalizada" : "En ruta"} color={closed ? colors.brandPrimary : colors.success} />
                </Card>
              );
            })}
          </View>
        )}
      </StackScroll>
    </Gradient>
  );
}
