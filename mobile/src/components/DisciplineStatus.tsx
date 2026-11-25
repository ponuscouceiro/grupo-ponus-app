import React from "react";
import { Linking, Text, View } from "react-native";
import { authUrl, useApi } from "@/src/api";
import { Btn, Card, Pill, SectionTitle } from "@/src/components/ui";
import { fmtDateTime } from "@/src/constants";
import { makeStyles, useTheme } from "@/src/theme";

/** Employee profile: whether the disciplinary rules were signed, with the signed PDF. */
export function DisciplineStatus({ userId }: { userId: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  const q = useApi<any[]>(`/users/${userId}/discipline`);
  const last = q.data?.[0];
  return (
    <>
      <SectionTitle>Régimen disciplinario</SectionTitle>
      <Card testID="discipline-status-card">
        <View style={s.row}>
          <Text style={s.title}>{last ? `Firmado (${last.version})` : q.data ? "Sin firmar" : "…"}</Text>
          {!!q.data && <Pill label={last ? "Firmado" : "Pendiente"} color={last ? colors.success : colors.warning} />}
        </View>
        {last && (
          <>
            <Text style={s.sub}>
              {fmtDateTime(last.signed_at)} · DNI {last.dni}
            </Text>
            <Btn testID="discipline-open-pdf" title="Ver documento firmado" icon="file-pdf-box" variant="secondary" onPress={() => Linking.openURL(authUrl(`/discipline/${last.id}/pdf`))} style={{ marginTop: 8 }} />
          </>
        )}
      </Card>
    </>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  title: { color: c.onSurface, fontSize: 17, fontWeight: "800", flex: 1 },
  sub: { color: c.muted, fontSize: 14, marginTop: 4 },
}));
