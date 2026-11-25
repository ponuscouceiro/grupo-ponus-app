import React, { useState } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { api, useApi } from "@/src/api";
import { Btn, Card, Empty, Icon, Loader, Pill, useToast } from "@/src/components/ui";
import { TabScreen } from "@/src/components/TabScreen";
import { MonthsSelectSheet } from "@/src/components/MonthsSelectSheet";
import { currentMonth, fullName } from "@/src/constants";
import { exportAllDriversPdf, exportAllRouteSheetsPdf, type RouteOpts } from "@/src/pdf";
import { makeStyles, useTheme } from "@/src/theme";

export default function AdminDrivers() {
  const s = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const q = useApi<any[]>("/users");
  const [allOpen, setAllOpen] = useState(false);
  const [allBusy, setAllBusy] = useState(false);
  const [routeOpen, setRouteOpen] = useState(false);

  const exportRoutes = async (months: string[], opts: RouteOpts) => {
    setAllBusy(true);
    try {
      const byMonth = await Promise.all(months.map(async (month) => ({ month, all: await api<any[]>(`/shifts/all?month=${month}`) })));
      await exportAllRouteSheetsPdf(byMonth, opts);
      setRouteOpen(false);
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setAllBusy(false);
    }
  };

  const exportAll = async (months: string[]) => {
    setAllBusy(true);
    try {
      const byMonth = await Promise.all(months.map(async (month) => ({ month, all: await api<any[]>(`/calendar/all?month=${month}`) })));
      await exportAllDriversPdf(byMonth);
      setAllOpen(false);
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setAllBusy(false);
    }
  };

  return (
    <TabScreen testID="admin-drivers-screen" subtitle="Personal" onRefresh={q.reload}>
      <Btn testID="add-user-button" title="Añadir usuario" icon="account-plus" onPress={() => router.push("/user-form")} style={{ marginBottom: 8 }} />
      <Btn
        testID="all-drivers-pdf-button"
        title="Fichajes generales (PDF)"
        icon="file-pdf-box"
        variant="secondary"
        onPress={() => setAllOpen(true)}
        style={{ marginBottom: 8 }}
      />
      <Btn testID="all-route-sheets-pdf-button" title="Hoja de ruta general (PDF)" icon="map-marker-path" variant="secondary" onPress={() => setRouteOpen(true)} style={{ marginBottom: 16 }} />
      <MonthsSelectSheet
        visible={routeOpen}
        onClose={() => setRouteOpen(false)}
        initial={currentMonth()}
        loading={allBusy}
        onConfirm={exportRoutes}
        fuelOption
        title="Hoja de ruta general"
        hint={(n) => (n ? `Resumen general + hoja de ruta de cada chófer (${n === 1 ? "1 mes" : `${n} meses`}) en un solo PDF` : "Ningún mes seleccionado")}
      />
      <MonthsSelectSheet
        visible={allOpen}
        onClose={() => setAllOpen(false)}
        initial={currentMonth()}
        loading={allBusy}
        onConfirm={exportAll}
        title="Fichajes generales"
        hint={(n) => (n ? `Resumen general + ${n === 1 ? "1 mes" : `${n} meses`} de cada chófer en un solo PDF` : "Ningún mes seleccionado")}
      />
      {q.loading && !q.data ? (
        <Loader />
      ) : !q.data?.length ? (
        <Empty icon="account-off" text="Sin usuarios" />
      ) : (
        <View style={{ gap: 10 }}>
          {q.data.map((u) => (
            <Card key={u.id} testID={`user-card-${u.username}`} style={s.row} onPress={() => router.push(`/employee/${u.id}`)}>
              <View style={s.avatar}>
                <Icon name={u.role === "admin" ? "shield-account" : "account-hard-hat"} size={24} color={colors.onBrandSecondary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.name}>{fullName(u)}</Text>
                <Text style={s.sub}>
                  @{u.username} · {u.phone || "sin teléfono"}
                </Text>
              </View>
              {!u.active ? <Pill label="Inactivo" color={colors.muted} /> : u.role === "admin" ? <Pill label="Admin" color={colors.brandPrimary} fg={colors.onBrandPrimary} /> : null}
              <Icon name="chevron-right" size={22} color={colors.muted} />
            </Card>
          ))}
        </View>
      )}
    </TabScreen>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: { width: 48, height: 48, borderRadius: 16, backgroundColor: c.brandSecondary, alignItems: "center", justifyContent: "center" },
  name: { color: c.onSurface, fontSize: 17, fontWeight: "800" },
  sub: { color: c.muted, fontSize: 14, marginTop: 2 },
}));
