import React, { useState } from "react";
import { Linking, Text, View } from "react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import * as DocumentPicker from "expo-document-picker";
import { api, authUrl, uploadFile, useApi } from "@/src/api";
import { confirmAction as confirmAsk } from "@/src/confirm";
import { useAuth } from "@/src/auth";
import { Btn, Card, Icon, IconBtn, SectionTitle, useToast } from "@/src/components/ui";
import { TabScreen } from "@/src/components/TabScreen";
import { makeStyles, useTheme } from "@/src/theme";

export default function AdminHome() {
  const s = useStyles();
  const { colors } = useTheme();
  const { logout, user } = useAuth();
  const q = useApi<any>("/admin/summary");
  const d = q.data ?? {};
  const stats = [
    { key: "req", label: "Solicitudes pendientes", value: d.pending_requests, icon: "calendar-clock", color: colors.warning, go: "/admin/alerts" },
    { key: "inc", label: "Incidencias pendientes", value: d.pending_incidents, icon: "alert-octagon", color: colors.error, go: "/admin/alerts" },
    { key: "trk", label: "Camiones a revisar", value: d.trucks_alert, icon: "truck-alert", color: colors.error, go: "/trucks-review" },
    { key: "work", label: "Fichajes hoy", value: d.working_today, icon: "account-hard-hat", color: colors.success, go: "/today-shifts" },
  ] as const;
  const actions = [
    { key: "user", label: "Añadir usuario", icon: "account-plus", go: "/user-form" },
    { key: "truck", label: "Añadir camión", icon: "truck-plus", go: "/truck-form" },
    { key: "clients", label: "Empresas cliente", icon: "domain", go: "/clients" },
    { key: "inccal", label: "Calendario de incidencias", icon: "calendar-alert", go: "/incidents-calendar" },
    { key: "phones", label: "Teléfonos", icon: "phone", go: "/phones" },
    { key: "driver", label: "Modo chófer (fichar)", icon: "steering", go: "/driver" },
    { key: "account", label: "Mi cuenta / PIN", icon: "account-key", go: "/account" },
  ] as const;

  return (
    <TabScreen
      testID="admin-home-screen"
      subtitle="Panel de administración"
      onRefresh={q.reload}
      right={
        <>
          <IconBtn testID="admin-bell-button" icon="bell-outline" badge={d.unread} onPress={() => router.push("/admin/alerts")} />
          <IconBtn testID="admin-logout-button" icon="logout" onPress={logout} />
        </>
      }
    >
      <View style={s.grid}>
        {stats.map((st) => (
          <Card key={st.key} testID={`admin-stat-${st.key}`} style={s.stat} onPress={() => router.push(st.go)}>
            <View style={[s.statIcon, { backgroundColor: st.color }]}>
              <Icon name={st.icon} size={24} color={colors.onError} />
            </View>
            <Text style={s.statVal}>{st.value ?? "–"}</Text>
            <Text style={s.statLabel}>{st.label}</Text>
          </Card>
        ))}
      </View>
      <DriveCard />
      <BackupCard />
      <SectionTitle>Accesos rápidos</SectionTitle>
      <View style={{ gap: 10 }}>
        {actions.filter((a) => a.key !== "driver" || user?.can_clock !== false).map((a) => (
          <Card key={a.key} testID={`admin-action-${a.key}`} style={s.action} onPress={() => router.push(a.go)}>
            <View style={s.actionIcon}>
              <Icon name={a.icon} size={24} color={colors.onBrandPrimary} />
            </View>
            <Text style={s.actionText}>{a.label}</Text>
            <Icon name="chevron-right" size={24} color={colors.muted} />
          </Card>
        ))}
      </View>
    </TabScreen>
  );
}

function DriveCard() {
  const s = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const q = useApi<any>("/drive/status");
  if (!q.data) return null;
  const connect = async () => {
    try {
      const r = await api<{ url: string }>(`/drive/auth-url?redirect=${encodeURIComponent(process.env.EXPO_PUBLIC_BACKEND_URL ?? "")}`);
      await WebBrowser.openBrowserAsync(r.url);
      q.reload();
    } catch (e: any) {
      toast(e.message, "error");
    }
  };
  return (
    <Card testID="drive-status-card" style={[s.action, { marginTop: 16 }]}>
      <View style={[s.actionIcon, { backgroundColor: q.data.connected ? colors.success : colors.warning }]}>
        <Icon name="google-drive" size={24} color={colors.onSuccess} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.actionText}>Google Drive</Text>
        <Text style={s.statLabel} testID="drive-status-text">
          {q.data.connected ? "Conectado · los archivos se guardan en Drive" : "Sin conectar · necesario para subir archivos"}
        </Text>
        {!q.data.connected && (
          <>
            <Text style={[s.statLabel, { marginTop: 8 }]}>URI de redirección para Google Cloud (mantén pulsado para copiar):</Text>
            <Text selectable testID="drive-redirect-uri" style={[s.statLabel, { color: colors.brandPrimary }]}>
              {`${process.env.EXPO_PUBLIC_BACKEND_URL}/api/drive/callback`}
            </Text>
          </>
        )}
      </View>
      {!q.data.connected && q.data.client_ready && <Btn testID="drive-connect-button" title="Conectar" onPress={connect} style={{ minHeight: 44 }} />}
    </Card>
  );
}

function BackupCard() {
  const s = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const exportBackup = () => Linking.openURL(authUrl("/admin/export-backup"));
  const importBackup = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ["application/json", "*/*"], copyToCacheDirectory: true });
    if (r.canceled) return;
    const a = r.assets[0];
    if (!(await confirmAsk("Importar copia", `Se añadirán los datos de "${a.name}" que no existan. Los registros actuales no se modifican.`, "Importar"))) return;
    setBusy(true);
    try {
      const res = await uploadFile("/admin/import-backup", { uri: a.uri, name: a.name, mimeType: a.mimeType ?? "application/json" });
      toast(`Copia importada: ${res.added} registros añadidos, ${res.skipped} ya existían`, "success");
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card testID="backup-card" style={{ marginTop: 12, gap: 10 }}>
      <View style={s.action}>
        <View style={[s.actionIcon, { backgroundColor: colors.brandPrimary }]}>
          <Icon name="database-export" size={24} color={colors.onBrandPrimary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.actionText}>Copia de seguridad completa (JSON)</Text>
          <Text style={s.statLabel}>Usuarios, camiones, jornadas, hojas de ruta, clientes y configuración</Text>
        </View>
      </View>
      <Btn testID="backup-export-button" title="Exportar copia completa (JSON)" onPress={exportBackup} />
      <Btn testID="backup-import-button" title="Importar copia completa (JSON)" variant="secondary" loading={busy} onPress={importBackup} />
    </Card>
  );
}

const useStyles = makeStyles((c) => ({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  stat: { width: "47.5%", flexGrow: 1, gap: 6 },
  statIcon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  statVal: { color: c.onSurface, fontSize: 30, fontWeight: "900" },
  statLabel: { color: c.onSurfaceSecondary, fontSize: 13, fontWeight: "700" },
  action: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  actionIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  actionText: { color: c.onSurface, fontSize: 16, fontWeight: "800", flex: 1 },
}));
