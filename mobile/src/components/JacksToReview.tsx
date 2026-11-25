import React from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { useApi } from "@/src/api";
import { Card, Icon, Pill } from "@/src/components/ui";
import { makeStyles, useTheme } from "@/src/theme";

/** Pallet jacks with unresolved incidents; they stay listed until repaired. */
export function JacksToReview() {
  const s = useStyles();
  const { colors } = useTheme();
  const q = useApi<any[]>("/jacks");
  const list = (q.data ?? []).filter((j) => j.open_incidents);
  if (!list.length) return null;
  return (
    <View style={{ gap: 12, marginTop: 24 }} testID="jacks-review-section">
      <Text style={s.h}>Transpaletas a reparar</Text>
      {list.map((j) => (
        <Card key={j.id} testID={`jack-review-${j.number}`} onPress={() => router.push(`/jack/${j.id}`)} style={s.card}>
          <View style={[s.icon, { backgroundColor: colors.error }]}>
            <Icon name="dolly" size={28} color={colors.onSuccess} />
          </View>
          <Text style={s.title}>Transpaleta {j.number}</Text>
          <Pill label={`${j.open_incidents} incidencia(s)`} color={colors.error} />
        </Card>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  h: { color: c.onSurface, fontSize: 18, fontWeight: "900" },
  card: { flexDirection: "row", alignItems: "center", gap: 12 },
  icon: { width: 52, height: 52, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  title: { color: c.onSurface, fontSize: 18, fontWeight: "900", flex: 1 },
}));
