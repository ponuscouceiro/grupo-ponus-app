import React, { useState } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { api, useApi } from "@/src/api";
import { Btn, Card, Chip, ChipRow, Empty, IconBtn, Loader, Pill, SectionTitle, useToast } from "@/src/components/ui";
import { TabScreen } from "@/src/components/TabScreen";
import { currentMonth, fmtDate, fullName, monthTitle, shiftMonth } from "@/src/constants";
import { exportChecklistsPdf } from "@/src/pdf";
import { makeStyles, useTheme } from "@/src/theme";

export default function AdminChecklists() {
  const s = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const [month, setMonth] = useState(currentMonth());
  const [uid, setUid] = useState("");
  const [printing, setPrinting] = useState(false);
  const users = useApi<any[]>("/users");
  const missing = useApi<{ week: string; items: any[] }>("/checklists/missing");
  // "Cubiertos" only lists the current week (filtered by driver if one is chosen)
  const list = useApi<any[]>(missing.data ? `/checklists?week=${missing.data.week}${uid ? `&user_id=${uid}` : ""}` : null);
  const tpl = useApi<any[]>("/checklists/template");

  const report = async () => {
    if (!uid) return toast("Elige un chófer para sacar su informe", "error");
    setPrinting(true);
    try {
      const user = users.data?.find((u) => u.id === uid);
      await exportChecklistsPdf(user, month, await api(`/checklists?month=${month}&user_id=${uid}`), tpl.data ?? []);
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setPrinting(false);
    }
  };

  return (
    <TabScreen
      testID="admin-checklists-screen"
      subtitle="Checklists semanales"
      onRefresh={() => {
        list.reload();
        missing.reload();
      }}
    >
      {!!missing.data?.items.length && (
        <Card testID="checklists-missing-card" style={{ borderColor: colors.warning, borderWidth: 2 }}>
          <Text style={s.title}>Sin cubrir esta semana ({missing.data.items.length})</Text>
          {missing.data.items.map((m) => (
            <Text key={m.user_id} style={s.sub}>
              • {m.user_name} · {m.plate}
            </Text>
          ))}
        </Card>
      )}
      <View style={s.nav}>
        <IconBtn testID="checklists-prev-month" icon="chevron-left" onPress={() => setMonth(shiftMonth(month, -1))} />
        <Text style={s.month}>{monthTitle(month)}</Text>
        <IconBtn testID="checklists-next-month" icon="chevron-right" onPress={() => setMonth(shiftMonth(month, 1))} />
      </View>
      <ChipRow>
        <Chip testID="checklists-filter-all" label="Todos" selected={!uid} onPress={() => setUid("")} />
        {users.data?.map((u) => (
          <Chip key={u.id} testID={`checklists-filter-${u.username}`} label={fullName(u)} selected={uid === u.id} onPress={() => setUid(u.id)} />
        ))}
      </ChipRow>
      <Btn testID="checklists-report-button" title={uid ? "Informe mensual del chófer (PDF)" : "Elige un chófer para el informe"} icon="file-pdf-box" variant="secondary" onPress={report} loading={printing} disabled={!uid} style={{ marginTop: 8 }} />
      <SectionTitle>{`Cubiertos esta semana (${list.data?.length ?? 0})`}</SectionTitle>
      {list.loading && !list.data ? (
        <Loader />
      ) : !list.data?.length ? (
        <Empty icon="clipboard-text-outline" text="Nadie ha cubierto el checklist esta semana" testID="checklists-empty" />
      ) : (
        <View style={{ gap: 10 }}>
          {list.data.map((c) => (
            <Card key={c.id} testID={`checklist-item-${c.id}`} onPress={() => router.push(`/checklist/${c.id}`)}>
              <View style={s.row}>
                <Text style={s.plate}>{c.plate}</Text>
                <Pill label={c.fails ? `${c.fails} mal` : "Todo bien"} color={c.fails ? colors.error : colors.success} />
              </View>
              <Text style={s.sub}>
                {c.user_name} · semana del {fmtDate(c.week)}
              </Text>
            </Card>
          ))}
        </View>
      )}
    </TabScreen>
  );
}

const useStyles = makeStyles((c) => ({
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 16, marginBottom: 8 },
  month: { color: c.onSurface, fontSize: 18, fontWeight: "800" },
  title: { color: c.onSurface, fontSize: 16, fontWeight: "800", marginBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  plate: { color: c.onSurface, fontSize: 18, fontWeight: "900" },
  sub: { color: c.muted, fontSize: 14, marginTop: 4 },
}));
