import React from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { useApi } from "@/src/api";
import { Btn, Card, Icon, Loader } from "@/src/components/ui";
import { AttachmentList } from "@/src/components/Attachments";
import { DOC_KINDS, fmtDate } from "@/src/constants";
import { makeStyles, useTheme } from "@/src/theme";

/** Expiry status + uploaded documents (ITV, seguro, tacógrafo, extintores…) for the truck in use. */
export function TruckStatusCard({ truckId }: { truckId: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  const q = useApi<any>(`/trucks/${truckId}`);
  const t = q.data;
  return (
    <Card testID="current-truck-status-card" style={{ marginTop: 16 }}>
      {!t ? (
        <Loader />
      ) : (
        <>
          <Text style={s.title}>Estado del camión {t.plate}</Text>
          <View style={{ gap: 8, marginTop: 8 }}>
            {t.checks.map((c: any) => (
              <View key={c.key} style={s.check} testID={`current-truck-check-${c.key}`}>
                <View style={[s.icon, { backgroundColor: c.ok ? colors.success : colors.error }]}>
                  <Icon name={c.ok ? "check-bold" : "alert"} size={16} color={colors.onSuccess} />
                </View>
                <Text style={s.label}>{c.label}</Text>
                <Text style={[s.val, { color: c.ok ? colors.success : colors.error }]}>
                  {c.key === "maintenance_km" ? c.value : fmtDate(c.value) === "—" ? c.value : fmtDate(c.value)}
                </Text>
              </View>
            ))}
          </View>
          <Text style={[s.title, { fontSize: 15, marginTop: 16, marginBottom: 8 }]}>Documentos</Text>
          {!t.documents.length ? (
            <Text style={s.muted}>Aún no hay documentos subidos.</Text>
          ) : (
            DOC_KINDS.filter((k) => t.documents.some((d: any) => d.kind === k.key)).map((k) => (
              <View key={k.key}>
                <Text style={s.kind}>{k.label}</Text>
                <AttachmentList items={t.documents.filter((d: any) => d.kind === k.key)} />
              </View>
            ))
          )}
          <Btn testID="current-truck-open-button" title="Ver ficha completa" icon="truck" variant="ghost" onPress={() => router.push(`/truck/${truckId}`)} />
        </>
      )}
    </Card>
  );
}

const useStyles = makeStyles((c) => ({
  title: { color: c.onSurface, fontSize: 17, fontWeight: "800" },
  check: { flexDirection: "row", alignItems: "center", gap: 10 },
  icon: { width: 26, height: 26, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  label: { color: c.onSurface, fontSize: 15, fontWeight: "700", flex: 1 },
  val: { fontSize: 14, fontWeight: "800" },
  kind: { color: c.onSurfaceTertiary, fontSize: 12, fontWeight: "800", textTransform: "uppercase", marginBottom: 4 },
  muted: { color: c.muted, fontSize: 14, marginBottom: 12 },
}));
