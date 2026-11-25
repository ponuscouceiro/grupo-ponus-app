import React from "react";
import { Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { api, useApi } from "@/src/api";
import { Btn, Card, Gradient, Header, Icon, Loader, useToast } from "@/src/components/ui";
import { StackScroll } from "@/src/components/TabScreen";
import { fmtDate, fmtDateTime } from "@/src/constants";
import { confirmAction } from "@/src/confirm";
import { makeStyles, useTheme } from "@/src/theme";

export default function ChecklistDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const q = useApi<any>(`/checklists/${id}`);
  const tpl = useApi<any[]>("/checklists/template");
  const c = q.data;

  const remove = async () => {
    if (!(await confirmAction("Borrar checklist", "El chófer tendrá que volver a cubrirlo si es de esta semana o la anterior."))) return;
    try {
      await api(`/checklists/${id}`, { method: "DELETE" });
      toast("Checklist borrado");
      router.back();
    } catch (e: any) {
      toast(e.message, "error");
    }
  };

  return (
    <Gradient testID="checklist-detail-screen">
      <Header title="Checklist" />
      {!c || !tpl.data ? (
        <Loader />
      ) : (
        <StackScroll>
          <Card>
            <Text style={s.plate}>{c.plate}</Text>
            <Text style={s.sub}>
              {c.user_name} · semana del {fmtDate(c.week)} · enviado {fmtDateTime(c.created_at)}
            </Text>
          </Card>
          {tpl.data.map((sec) => (
            <View key={sec.title}>
              <Text style={s.section}>{sec.title.toUpperCase()}</Text>
              <Card style={{ padding: 0 }}>
                {sec.items.map((it: any, i: number) => {
                  const v = c.items[it.key] ?? {};
                  const isDate = it.type === "date";
                  return (
                    <View key={it.key} style={[s.line, i > 0 && s.sep]} testID={`checklist-detail-${it.key}`}>
                      {isDate ? (
                        <Icon name="calendar" size={22} color={colors.brandPrimary} />
                      ) : v.ok === undefined ? (
                        <Icon name="minus-circle-outline" size={22} color={colors.muted} />
                      ) : (
                        <Icon name={v.ok ? "check-circle" : "close-circle"} size={22} color={v.ok ? colors.success : colors.error} />
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={s.label}>{it.label}</Text>
                        {isDate && <Text style={s.sub}>{v.date ? fmtDate(v.date) : "—"}</Text>}
                        {!isDate && !v.ok && !!v.note && <Text style={[s.sub, { color: colors.error }]}>{v.note}</Text>}
                      </View>
                    </View>
                  );
                })}
              </Card>
            </View>
          ))}
          {!!c.observations && (
            <Card style={{ marginTop: 16 }}>
              <Text style={s.label}>Observaciones / sugerencias</Text>
              <Text style={s.sub}>{c.observations}</Text>
            </Card>
          )}
          <Btn testID="checklist-delete-button" title="Borrar checklist" icon="delete-outline" variant="danger" onPress={remove} style={{ marginTop: 20 }} />
        </StackScroll>
      )}
    </Gradient>
  );
}

const useStyles = makeStyles((c) => ({
  plate: { color: c.onSurface, fontSize: 22, fontWeight: "900", letterSpacing: 1 },
  sub: { color: c.muted, fontSize: 14, marginTop: 2 },
  section: { color: c.onSurfaceTertiary, fontSize: 13, fontWeight: "800", marginTop: 20, marginBottom: 8, letterSpacing: 0.5 },
  line: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12 },
  sep: { borderTopWidth: 1, borderTopColor: c.border },
  label: { color: c.onSurface, fontSize: 15, fontWeight: "700" },
}));
