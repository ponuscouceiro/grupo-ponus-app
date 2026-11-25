import React from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { useApi } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Card, Empty, Icon, Loader, Pill } from "@/src/components/ui";
import { makeStyles, useTheme } from "@/src/theme";

/** `mine`: in the driver section only the truck of the open shift is listed (also for admins clocking in).
 *  `onlyAlert`: only trucks that need a review. */
export function TruckList({ mine, onlyAlert }: { mine?: boolean; onlyAlert?: boolean }) {
  const s = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const q = useApi<any[]>(mine ? "/trucks?mine=true" : "/trucks");
  if (q.loading && !q.data) return <Loader />;
  const list = onlyAlert ? (q.data ?? []).filter((t) => !t.all_ok) : (q.data ?? []);
  const jacks = !onlyAlert && (
    <Card testID="jacks-entry-card" onPress={() => router.push("/jacks")} style={s.card}>
      <View style={[s.icon, { backgroundColor: colors.brandPrimary }]}>
        <Icon name="dolly" size={28} color={colors.onBrandPrimary} />
      </View>
      <Text style={[s.plate, { flex: 1, fontSize: 18 }]}>Transpaletas</Text>
      <Icon name="chevron-right" size={26} color={colors.onSurface} />
    </Card>
  );
  const tyres = !onlyAlert && user?.role === "admin" && (
    <Card testID="tyres-entry-card" onPress={() => router.push("/tyres")} style={s.card}>
      <View style={[s.icon, { backgroundColor: colors.brandPrimary }]}>
        <Icon name="tire" size={28} color={colors.onBrandPrimary} />
      </View>
      <Text style={[s.plate, { flex: 1, fontSize: 18 }]}>Neumáticos</Text>
      <Icon name="chevron-right" size={26} color={colors.onSurface} />
    </Card>
  );
  if (!list.length)
    return (
      <View style={{ gap: 12 }}>
        {jacks}
        {tyres}
        <Empty icon="truck-outline" text={onlyAlert ? "Ningún camión necesita revisión" : "Todavía no hay camiones"} testID="trucks-empty" />
      </View>
    );
  return (
    <View style={{ gap: 12 }}>
      {jacks}
      {tyres}
      {list.map((t) => (
        <Card key={t.id} testID={`truck-card-${t.plate}`} onPress={() => router.push(`/truck/${t.id}`)} style={s.card}>
          <View style={[s.icon, { backgroundColor: t.all_ok ? colors.success : colors.error }]}>
            <Icon name="truck" size={28} color={colors.onSuccess} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.plate}>{t.plate}</Text>
            <Text style={s.sub}>
              {[t.brand, t.model].filter(Boolean).join(" ") || "Sin modelo"} · {Number(t.km_current).toLocaleString("es-ES")} km
            </Text>
          </View>
          <Pill label={t.all_ok ? "En regla" : "Revisar"} color={t.all_ok ? colors.success : colors.error} />
        </Card>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: { flexDirection: "row", alignItems: "center", gap: 12 },
  icon: { width: 52, height: 52, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  plate: { color: c.onSurface, fontSize: 20, fontWeight: "900", letterSpacing: 1 },
  sub: { color: c.muted, fontSize: 14, marginTop: 2 },
}));
