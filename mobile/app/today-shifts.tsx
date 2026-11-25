import React from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { useApi } from "@/src/api";
import { Card, Empty, Gradient, Header, Loader, Pill } from "@/src/components/ui";
import { StackScroll } from "@/src/components/TabScreen";
import { makeStyles, useTheme } from "@/src/theme";

/** Dashboard "Fichajes hoy": only people who clocked in today. */
export default function TodayShifts() {
  const s = useStyles();
  const { colors } = useTheme();
  const q = useApi<any[]>("/shifts/today");
  return (
    <Gradient testID="today-shifts-screen">
      <Header title="Fichajes de hoy" />
      <StackScroll>
        {q.loading && !q.data ? (
          <Loader />
        ) : !q.data?.length ? (
          <Empty icon="account-clock-outline" text="Hoy todavía no ha fichado nadie" testID="today-shifts-empty" />
        ) : (
          <View style={{ gap: 10 }}>
            {q.data.map((sh) => (
              <Card key={sh.id} testID={`today-shift-${sh.id}`} onPress={() => router.push(`/employee/${sh.user_id}`)}>
                <View style={s.row}>
                  <Text style={s.name}>{sh.user_name}</Text>
                  <Pill label={sh.status === "open" ? "En jornada" : "Cerrada"} color={sh.status === "open" ? colors.success : colors.muted} />
                </View>
                <Text style={s.sub}>
                  {sh.plate}
                  {sh.trailer_plate ? ` + ${sh.trailer_plate}` : ""} · {sh.start_km} → {sh.end_km ?? "…"} km
                  {sh.client_name ? ` · ${sh.client_name}` : ""}
                </Text>
              </Card>
            ))}
          </View>
        )}
      </StackScroll>
    </Gradient>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  name: { color: c.onSurface, fontSize: 17, fontWeight: "800", flex: 1 },
  sub: { color: c.muted, fontSize: 14, marginTop: 4 },
}));
