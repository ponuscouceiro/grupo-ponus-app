import React, { useEffect, useState } from "react";
import { Image, Linking, Pressable, Text, View } from "react-native";
import { Redirect, router } from "expo-router";
import { api, authUrl, uploadFile, useApi } from "@/src/api";
import { useAuth } from "@/src/auth";
import { BRAND_PALETTES, type BrandPaletteKey, type CompanySettings, type ImageQualityKey, useCompany } from "@/src/company";
import { Btn, Card, Chip, ChipRow, Field, Gradient, Header, Icon, SectionTitle, useToast } from "@/src/components/ui";
import { StackScroll } from "@/src/components/TabScreen";
import { pickFile } from "@/src/files";
import { makeStyles, useTheme } from "@/src/theme";

export default function CompanySettingsScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const { user } = useAuth();
  const { company, setCompanyLocal, reloadCompany } = useCompany();
  const driveQ = useApi<any>("/drive/status");
  const [form, setForm] = useState<CompanySettings>(company);
  const [busy, setBusy] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [driveBusy, setDriveBusy] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);

  useEffect(function() { setForm(company); }, [company]);
  if (!user) return null;

  function update<K extends keyof CompanySettings>(key: K, val: CompanySettings[K]) { setForm(function(prev) { return { ...prev, [key]: val }; }); }

  async function pickLogo(src: "photo" | "document") {
    const f = await pickFile(src); if (!f) return; setLogoBusy(true);
    try { const res = await uploadFile("/company-settings/logo", f); const nextUrl = res?.logo_url ?? ""; update("logo_url", nextUrl); setCompanyLocal({ ...form, logo_url: nextUrl }); toast("Logotipo actualizado"); } catch (e: any) { toast(e.message || "Error", "error"); } finally { setLogoBusy(false); }
  }

  async function connectDrive() {
    setDriveBusy(true);
    try { const r = await api<{ url: string }>(`/drive/auth-url?redirect=${encodeURIComponent(process.env.EXPO_PUBLIC_BACKEND_URL ?? "")}`); await Linking.openURL(r.url); } catch (e: any) { toast(e.message || "Error", "error"); } finally { setDriveBusy(false); }
  }

  async function disconnectDrive() {
    setDriveBusy(true);
    try { await api("/drive/disconnect", { method: "POST" }); toast("Google Drive desconectado"); driveQ.reload(); } catch (e: any) { toast(e.message || "Error", "error"); } finally { setDriveBusy(false); }
  }

  const exportBackup = function() { Linking.openURL(authUrl("/admin/export-backup")); };

  async function importBackup() {
    const f = await pickFile("document"); if (!f) return; setBackupBusy(true);
    try { await uploadFile("/admin/import-backup", f); toast("Copia de seguridad restaurada"); } catch (e: any) { toast(e.message || "Error", "error"); } finally { setBackupBusy(false); }
  }

  async function save() {
    if (!form.company_name.trim()) return toast("El nombre de la empresa es obligatorio", "error"); setBusy(true);
    try {
      const payload: CompanySettings = { ...form, company_name: form.company_name.trim(), tagline: form.tagline.trim(), cif: form.cif.trim(), address: form.address.trim(), phone: form.phone.trim(), email: form.email.trim(), footer_note: form.footer_note.trim() };
      const saved = await api<CompanySettings>("/company-settings", { method: "PUT", body: JSON.stringify(payload) });
      const finalData = saved && typeof saved === "object" ? { ...payload, ...saved } : payload;
      setCompanyLocal(finalData); await reloadCompany(); toast("Configuración guardada"); router.back();
    } catch (e: any) { toast(e.message || "Error", "error"); } finally { setBusy(false); }
  }

  const logoSrc = form.logo_url ? { uri: form.logo_url.startsWith("http") || form.logo_url.startsWith("data:") ? form.logo_url : authUrl(form.logo_url) } : require("@/assets/images/logo.png");
  const driveConnected = !!driveQ.data?.connected;

  return (
    <Gradient testID="company-settings-screen">
      <Header title="Configuración de empresa" />
      <StackScroll>
        <SectionTitle>Identidad y logotipo</SectionTitle>
        <Card style={{ gap: 12 }}>
          <View style={s.logoRow}>
            <Image source={logoSrc} style={s.logoPreview} resizeMode="contain" />
            <View style={{ flex: 1, gap: 8 }}>
              <Text style={s.help}>Logotipo de inicio de sesión</Text>
              <View style={s.row}>
                <Btn testID="company-logo-gallery" title="Galería" icon="image" variant="secondary" style={{ flex: 1 }} loading={logoBusy} onPress={function() { pickLogo("photo"); }} />
                <Btn testID="company-logo-file" title="Archivo" icon="file-upload" variant="ghost" style={{ flex: 1 }} loading={logoBusy} onPress={function() { pickLogo("document"); }} />
              </View>
              {!!form.logo_url && <Btn testID="company-logo-reset" title="Restaurar logo original" icon="restore" variant="ghost" onPress={function() { update("logo_url", ""); }} />}
            </View>
          </View>
          <Field testID="company-name-input" label="Nombre de la empresa" value={form.company_name} onChangeText={function(v) { update("company_name", v); }} placeholder="Ej: GRUPO PONUS" />
          <Field testID="company-tagline-input" label="Subtítulo de bienvenida" value={form.tagline} onChangeText={function(v) { update("tagline", v); }} placeholder="Gestión de flota y personal" />
        </Card>
        <SectionTitle>Color corporativo</SectionTitle>
        <Card style={{ gap: 10 }}>
          {(Object.keys(BRAND_PALETTES) as BrandPaletteKey[]).map(function(key) {
            const p = BRAND_PALETTES[key]; const selected = form.palette === key;
            return (
              <Pressable key={key} onPress={function() { update("palette", key); }} style={[s.paletteRow, { backgroundColor: colors.surfaceTertiary }, selected && { borderWidth: 2, borderColor: p.brandPrimary }]}>
                <View style={[s.swatch, { backgroundColor: p.gradientMid }]}><View style={[s.swatchDot, { backgroundColor: p.brandPrimary }]} /></View>
                <Text style={s.paletteLabel}>{p.label}</Text>
                {selected && <Icon name="check-circle" size={22} color={p.brandPrimary} />}
              </Pressable>
            );
          })}
        </Card>
        <SectionTitle>Calidad de imágenes al subir</SectionTitle>
        <Card style={{ gap: 8 }}>
          <Text style={s.help}>Ajusta el peso y nitidez de las fotos subidas por cámara o galería</Text>
          <ChipRow>
            <Chip testID="img-quality-low" label="Ligera (ahorro)" selected={form.image_quality === "low"} onPress={function() { update("image_quality", "low"); }} />
            <Chip testID="img-quality-medium" label="Equilibrada" selected={form.image_quality === "medium"} onPress={function() { update("image_quality", "medium"); }} />
            <Chip testID="img-quality-high" label="Alta calidad" selected={form.image_quality === "high"} onPress={function() { update("image_quality", "high"); }} />
          </ChipRow>
        </Card>
        <SectionTitle>Datos fiscales y contacto</SectionTitle>
        <Card style={{ gap: 4 }}>
          <Field testID="company-cif-input" label="CIF / NIF" value={form.cif} onChangeText={function(v) { update("cif", v); }} placeholder="B12345678" autoCapitalize="characters" />
          <Field testID="company-address-input" label="Dirección" value={form.address} onChangeText={function(v) { update("address", v); }} placeholder="Polígono Industrial..." />
          <Field testID="company-phone-input" label="Teléfono" value={form.phone} onChangeText={function(v) { update("phone", v); }} keyboardType="phone-pad" placeholder="600 000 000" />
          <Field testID="company-email-input" label="Correo electrónico" value={form.email} onChangeText={function(v) { update("email", v); }} keyboardType="email-address" autoCapitalize="none" placeholder="admin@empresa.com" />
          <Field testID="company-footer-input" label="Nota al pie (opcional)" value={form.footer_note} onChangeText={function(v) { update("footer_note", v); }} placeholder="Texto adicional" />
        </Card>
        <SectionTitle>Google Drive y copias de seguridad</SectionTitle>
        <Card style={{ gap: 10 }}>
          <View style={s.row}><Icon name="cloud-check" size={24} color={driveConnected ? colors.success : colors.muted} /><Text style={s.paletteLabel}>{driveConnected ? "Google Drive Conectado" : "Google Drive Desconectado"}</Text></View>
          <View style={s.row}>
            <Btn testID="settings-drive-connect" title="Conectar Drive" icon="link" variant="secondary" style={{ flex: 1 }} loading={driveBusy} onPress={connectDrive} />
            {driveConnected && <Btn testID="settings-drive-disconnect" title="Desconectar" icon="link-off" variant="danger" style={{ flex: 1 }} loading={driveBusy} onPress={disconnectDrive} />}
          </View>
          <Btn testID="settings-backup-export" title="Exportar copia completa (JSON)" icon="download" onPress={exportBackup} />
          <Btn testID="settings-backup-import" title="Importar copia completa (JSON)" icon="upload" variant="secondary" loading={backupBusy} onPress={importBackup} />
        </Card>
        <Btn testID="save-company-settings-button" title="Guardar configuración" icon="content-save" loading={busy} style={{ marginTop: 18 }} onPress={save} />
      </StackScroll>
    </Gradient>
  );
}

const useStyles = makeStyles(function(c) { return {
  logoRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  logoPreview: { width: 92, height: 92, borderRadius: 20, backgroundColor: c.surfaceTertiary },
  help: { color: c.onSurfaceSecondary, fontSize: 13, fontWeight: "700" },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  paletteRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 14 },
  swatch: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  swatchDot: { width: 14, height: 14, borderRadius: 7 },
  paletteLabel: { flex: 1, color: c.onSurface, fontSize: 15, fontWeight: "700" },
}; });
