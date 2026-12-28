import React from "react";
import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { useApi } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Btn, Card, Icon, Loader, Pill, SectionTitle } from "@/src/components/ui";
import { TabScreen } from "@/src/components/TabScreen";
import { makeStyles, useTheme } from "@/src/theme";

export default function AdminHome() {
  const s = useStyles();
  const { colors } = useTheme();
  const { user, logout } = useAuth();
  const q = useApi<any>("/admin/summary");
  const driveQ = useApi<any>("/drive/status");
  const d = q.data;
  const driveOk = !!driveQ.data?.connected;

  const actions = [
    { key: "user", label: "Añadir usuario", icon: "account-plus", go: "/user-form" },
    { key: "truck", label: "Añadir camión", icon: "truck-plus", go: "/truck-form" },
    { key: "clients", label: "Empresas cliente", icon: "domain", go: "/clients" },
    { key: "announcements", label: "Comunicados (firma)", icon: "bullhorn", go: "/announcements" },
    { key: "inccal", label: "Calendario de incidencias", icon: "calendar-alert", go: "/incidents-calendar" },
    { key: "phones", label: "Teléfonos", icon: "phone", go: "/phones" },
    { key: "account", label: "Mi cuenta / PIN", icon: "account-key", go: "/account" },
    { key: "company", label: "Configuración de empresa", icon: "cog", go: "/company-settings" },
  ] as const;

  return (
    <TabScreen testID="admin-home-screen" subtitle="Panel de administración" onRefresh={function() { q.reload(); driveQ.reload(); }} right={<View style={s.headerRight}><Pressable testID="drive-mini-badge" onPress={function() { router.push("/company-settings"); }} style={s.driveBadge}><Icon name="cloud-check" size={16} color={driveOk ? colors.success : colors.muted} /><View style={[s.driveDot, { backgroundColor: driveOk ? colors.success : colors.muted }]} /></Pressable><Pressable testID="admin-notif-button" onPress={function() { router.push("/admin/alerts"); }} style={s.iconBtn}><Icon name="bell-outline" size={21} color={colors.onSurface} />{!!d?.unread && <View style={s.notifDot} />}</Pressable><Pressable testID="admin-logout-button" onPress={logout} style={s.iconBtn}><Icon name="logout" size={21} color={colors.onSurface} /></Pressable></View>}>
      {!d ? <Loader /> : (
        <>
          <View style={s.grid}>
            <Card testID="stat-requests" style={s.tile} onPress={function() { router.push("/admin/alerts"); }}><View style={[s.badge, { backgroundColor: colors.warning }]}><Icon name="calendar-clock" size={22} color="#fff" /></View><Text style={s.tileVal}>{d.pending_requests ?? 0}</Text><Text style={s.tileLabel}>Solicitudes pendientes</Text></Card>
            <Card testID="stat-incidents" style={s.tile} onPress={function() { router.push("/admin/alerts"); }}><View style={[s.badge, { backgroundColor: colors.error }]}><Icon name="alert-circle" size={22} color="#fff" /></View><Text style={s.tileVal}>{d.pending_incidents ?? 0}</Text><Text style={s.tileLabel}>Incidencias pendientes</Text></Card>
            <Card testID="stat-alerts" style={s.tile} onPress={function() { router.push("/trucks-review"); }}><View style={[s.badge, { backgroundColor: colors.error }]}><Icon name="truck" size={22} color="#fff" /></View><Text style={s.tileVal}>{d.trucks_alert ?? 0}</Text><Text style={s.tileLabel}>Camiones a revisar</Text></Card>
            <Card testID="stat-working" style={s.tile} onPress={function() { router.push("/today"); }}><View style={[s.badge, { backgroundColor: colors.success }]}><Icon name="account" size={22} color="#fff" /></View><Text style={s.tileVal}>{d.working_today ?? 0}</Text><Text style={s.tileLabel}>Fichajes hoy</Text></Card>
          </View>
          {user?.can_clock !== false && <Btn testID="quick-driver-mode-button" title="Modo chófer (fichar)" icon="steering" style={{ marginTop: 12 }} onPress={function() { router.push("/driver"); }} />}
          <SectionTitle>Accesos rápidos</SectionTitle>
          <View style={s.list}>
            {actions.map(function(a) { return (
              <Card key={a.key} testID={`quick-${a.key}`} style={s.action} onPress={function() { router.push(a.go); }}>
                <Icon name={a.icon} size={24} color={colors.brandPrimary} />
                <Text style={s.actionLabel}>{a.label}</Text>
                <Icon name="chevron-right" size={22} color={colors.muted} />
              </Card>
            ); })}
          </View>
          <SectionTitle>En ruta ahora</SectionTitle>
          {!(d.open_shifts ?? []).length ? <Card><Text style={s.muted}>Ningún chófer en jornada activa</Text></Card> : (
            <View style={s.list}>
              {(d.open_shifts ?? []).map(function(sh: any) { return (
                <Card key={sh.id} style={s.action}>
                  <Icon name="steering" size={22} color={colors.success} />
                  <View style={{ flex: 1 }}><Text style={s.actionLabel}>{sh.user_name}</Text><Text style={s.muted}>{(sh.plate || "Sin vehículo")} · Desde {sh.start_time}</Text></View>
                  <Pill label="En ruta" color={colors.success} />
                </Card>
              ); })}
            </View>
          )}
        </>
      )}
    </TabScreen>
  );
}

const useStyles = makeStyles(function(c) { return {
  headerRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  driveBadge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 12, backgroundColor: c.surfaceTertiary },
  driveDot: { width: 7, height: 7, borderRadius: 4 },
  iconBtn: { width: 40, height: 40, borderRadius: 12, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  notifDot: { position: "absolute", top: 8, right: 8, width: 8, height: 8, borderRadius: 4, backgroundColor: c.error },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { width: "48%", alignItems: "flex-start", padding: 16, gap: 8 },
  badge: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  tileVal: { color: c.onSurface, fontSize: 28, fontWeight: "900" },
  tileLabel: { color: c.onSurfaceSecondary, fontSize: 14, fontWeight: "700" },
  list: { gap: 8, marginTop: 4 },
  action: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14 },
  actionLabel: { flex: 1, color: c.onSurface, fontSize: 16, fontWeight: "700" },
  muted: { color: c.muted, fontSize: 14 },
}; });
