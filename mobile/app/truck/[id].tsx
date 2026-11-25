import React, { useState } from "react";
import { Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { api, uploadFile, useApi } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Btn, Card, Chip, ChipRow, Empty, Gradient, Header, Icon, IconBtn, Loader, Pill, SectionTitle, Sheet, useToast } from "@/src/components/ui";
import { StackScroll } from "@/src/components/TabScreen";
import { AttachmentList } from "@/src/components/Attachments";
import { TruckDateProposals } from "@/src/components/TruckDateProposals";
import { DOC_KINDS, STATUS_LABEL, fmtDate, statusColor } from "@/src/constants";
import { pickFile } from "@/src/files";
import { exportIncidentsPdf } from "@/src/pdf";
import { makeStyles, useTheme } from "@/src/theme";

export default function TruckDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const { user } = useAuth();
  const admin = user?.role === "admin";
  const q = useApi<any>(`/trucks/${id}`);
  const year = new Date().getFullYear();
  const [repYear, setRepYear] = useState(year);
  const incs = useApi<any[]>(`/incidents?truck_id=${id}&truck_list=true`);
  const [docOpen, setDocOpen] = useState(false);
  const [kind, setKind] = useState("itv");
  const [busy, setBusy] = useState(false);
  const t = q.data;

  const upload = async (src: "camera" | "photo" | "document") => {
    const f = await pickFile(src);
    if (!f) return;
    setBusy(true);
    try {
      await uploadFile(`/trucks/${id}/documents`, f, { kind });
      toast("Documento subido a Google Drive");
      setDocOpen(false);
      q.reload();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const removeDoc = async (fid: string) => {
    try {
      await api(`/files/${fid}`, { method: "DELETE" });
      q.reload();
    } catch (e: any) {
      toast(e.message, "error");
    }
  };

  const [solveInc, setSolveInc] = useState<any>(null);
  const solve = async () => {
    if (busy || !solveInc) return;
    setBusy(true);
    try {
      await api(`/incidents/${solveInc.id}/solve`, { method: "POST" });
      toast("Incidencia solucionada y quitada de la lista");
      setSolveInc(null);
      incs.reload();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const report = async () => {
    try {
      const list = await api<any[]>(`/incidents?truck_id=${id}&year=${repYear}`);
      await exportIncidentsPdf(t, list, repYear);
    } catch (e: any) {
      toast(e.message, "error");
    }
  };

  return (
    <Gradient testID="truck-detail-screen">
      <Header title={t?.plate ?? "Camión"} right={admin ? <IconBtn testID="truck-edit-button" icon="pencil" onPress={() => router.push(`/truck-form?id=${id}`)} /> : undefined} />
      <StackScroll>
        {!t ? (
          <Loader />
        ) : (
          <>
            <Card style={s.hero}>
              <View style={[s.heroIcon, { backgroundColor: t.all_ok ? colors.success : colors.error }]}>
                <Icon name={t.all_ok ? "truck-check" : "truck-alert"} size={34} color={colors.onSuccess} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.plate}>{t.plate}</Text>
                <Text style={s.sub}>
                  {[t.brand, t.model, t.year].filter(Boolean).join(" · ") || "Sin datos de modelo"}
                </Text>
                <Text style={s.km} testID="truck-km">
                  {Number(t.km_current).toLocaleString("es-ES")} km
                </Text>
                {!!t.tyre_size && (
                  <Text style={s.sub} testID="truck-tyre-size">
                    Neumáticos: {t.tyre_size}
                  </Text>
                )}
              </View>
            </Card>

            <SectionTitle>Estado y vencimientos</SectionTitle>
            <Card style={{ gap: 10 }}>
              {t.checks.map((c: any) => (
                <View key={c.key} style={s.check} testID={`truck-check-${c.key}`}>
                  <View style={[s.checkIcon, { backgroundColor: c.ok ? colors.success : colors.error }]}>
                    <Icon name={c.ok ? "check-bold" : "alert"} size={18} color={colors.onSuccess} />
                  </View>
                  <Text style={s.checkLabel}>{c.label}</Text>
                  <Text style={[s.checkVal, { color: c.ok ? colors.success : colors.error }]}>{c.key === "maintenance_km" ? c.value : fmtDate(c.value) === "—" ? c.value : fmtDate(c.value)}</Text>
                </View>
              ))}
              {!!t.notes && <Text style={s.sub}>{t.notes}</Text>}
            </Card>
            <TruckDateProposals truckId={t.id} pending={t.pending_dates ?? []} admin={admin} onChange={q.reload} />

            <SectionTitle right={admin ? <IconBtn testID="truck-upload-doc-button" icon="upload" onPress={() => setDocOpen(true)} /> : undefined}>Documentos</SectionTitle>
            {!t.documents.length ? (
              <Empty icon="file-document-outline" text="Sin documentos (ITV, seguro, tacógrafo, extintores…)" />
            ) : (
              DOC_KINDS.filter((k) => t.documents.some((d: any) => d.kind === k.key)).map((k) => (
                <View key={k.key}>
                  <Text style={s.kind}>{k.label}</Text>
                  <AttachmentList items={t.documents.filter((d: any) => d.kind === k.key)} onRemove={admin ? removeDoc : undefined} />
                </View>
              ))
            )}

            <Btn testID="report-incident-button" title="Notificar incidencia / daño" icon="alert-plus" variant="danger" style={{ marginTop: 16 }} onPress={() => router.push(`/incident-new?truckId=${id}`)} />

            <SectionTitle>{admin ? "Incidencias del vehículo" : "Mis incidencias"}</SectionTitle>
            {admin && (
              <Card style={{ marginBottom: 12 }}>
                <Text style={s.kind}>Informe de daños por chófer</Text>
                <ChipRow>
                  {[year, year - 1, year - 2].map((y) => (
                    <Chip key={y} testID={`report-year-${y}`} label={String(y)} selected={repYear === y} onPress={() => setRepYear(y)} />
                  ))}
                </ChipRow>
                <Btn testID="truck-report-pdf-button" title="Descargar / imprimir PDF" icon="file-pdf-box" variant="secondary" onPress={report} />
              </Card>
            )}
            <View style={{ gap: 10 }}>
              {!incs.data?.length ? (
                <Empty icon="shield-check" text="Sin incidencias" />
              ) : (
                incs.data.map((i) => (
                  <Card key={i.id} testID={`truck-incident-${i.id}`} onPress={admin ? () => setSolveInc(i) : undefined}>
                    <View style={s.row}>
                      <Text style={s.incTitle}>
                        {fmtDate(i.date)} · {i.user_name}
                      </Text>
                      <Pill label={STATUS_LABEL[i.status]} color={statusColor(colors, i.status)} />
                    </View>
                    <Text style={s.body}>{i.description}</Text>
                    {!!i.responsibility && <Text style={s.resp}>Responsabilidad: {i.responsibility}</Text>}
                  </Card>
                ))
              )}
            </View>
          </>
        )}
      </StackScroll>

      <Sheet visible={!!solveInc} onClose={() => setSolveInc(null)} title="¿Incidencia solucionada?" testID="solve-incident-sheet">
        {solveInc && (
          <View>
            <Text style={s.incTitle}>
              {fmtDate(solveInc.date)} · {solveInc.user_name}
            </Text>
            <Text style={[s.body, { marginBottom: 12 }]}>{solveInc.description}</Text>
            <Text style={[s.sub, { marginBottom: 16 }]}>Si pulsas «Sí», se marcará como resuelta y desaparecerá de esta lista. Se conserva en el informe de daños y en el calendario de incidencias.</Text>
            <View style={s.row}>
              <Btn testID="solve-incident-no" title="No" icon="close" variant="ghost" style={{ flex: 1 }} onPress={() => setSolveInc(null)} />
              <Btn testID="solve-incident-yes" title="Sí" icon="check" variant="success" style={{ flex: 1 }} loading={busy} onPress={solve} />
            </View>
          </View>
        )}
      </Sheet>

      <Sheet visible={docOpen} onClose={() => setDocOpen(false)} title="Subir documento" testID="upload-doc-sheet">
        <Text style={s.kind}>Tipo de documento</Text>
        <ChipRow>
          {DOC_KINDS.map((k) => (
            <Chip key={k.key} testID={`doc-kind-${k.key}`} label={k.label} selected={kind === k.key} onPress={() => setKind(k.key)} />
          ))}
        </ChipRow>
        <View style={s.row}>
          <Btn testID="upload-doc-camera-button" title="Cámara" icon="camera-outline" variant="ghost" style={{ flex: 1 }} loading={busy} onPress={() => upload("camera")} />
          <Btn testID="upload-doc-photo-button" title="Galería" icon="image" variant="ghost" style={{ flex: 1 }} loading={busy} onPress={() => upload("photo")} />
          <Btn testID="upload-doc-file-button" title="Archivo" icon="file-upload" style={{ flex: 1 }} loading={busy} onPress={() => upload("document")} />
        </View>
      </Sheet>
    </Gradient>
  );
}

const useStyles = makeStyles((c) => ({
  hero: { flexDirection: "row", alignItems: "center", gap: 14 },
  heroIcon: { width: 64, height: 64, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  plate: { color: c.onSurface, fontSize: 26, fontWeight: "900", letterSpacing: 1 },
  sub: { color: c.muted, fontSize: 14, marginTop: 2 },
  km: { color: c.brandPrimary, fontSize: 18, fontWeight: "800", marginTop: 4 },
  check: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 36 },
  checkIcon: { width: 30, height: 30, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  checkLabel: { color: c.onSurface, fontSize: 15, fontWeight: "700", flex: 1 },
  checkVal: { fontSize: 14, fontWeight: "800" },
  kind: { color: c.onSurfaceTertiary, fontSize: 13, fontWeight: "800", textTransform: "uppercase", marginBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  incTitle: { color: c.onSurface, fontWeight: "800", fontSize: 15, flex: 1 },
  body: { color: c.onSurfaceSecondary, fontSize: 15, marginTop: 6 },
  resp: { color: c.brandPrimary, fontSize: 13, marginTop: 6, fontWeight: "700" },
}));
