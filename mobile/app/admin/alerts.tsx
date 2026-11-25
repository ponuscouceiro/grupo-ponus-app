import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { api, useApi } from "@/src/api";
import { Btn, Card, Chip, ChipRow, Empty, Field, IconBtn, Loader, Pill, Sheet, useToast } from "@/src/components/ui";
import { TabScreen } from "@/src/components/TabScreen";
import { NotificationsList } from "@/src/components/Notifications";
import { AttachmentList } from "@/src/components/Attachments";
import { REQ_LABEL, RESPONSIBILITY, STATUS_LABEL, fmtDate, fmtDateTime, statusColor } from "@/src/constants";
import { makeStyles, useTheme } from "@/src/theme";

type Tab = "requests" | "incidents" | "notifs";

export default function AdminAlerts() {
  const s = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const params = useLocalSearchParams<{ tab?: Tab; open?: string }>();
  const [tab, setTab] = useState<Tab>("requests");
  const reqs = useApi<any[]>("/requests?inbox=true");
  const incs = useApi<any[]>("/incidents?inbox=true");
  const jackIncs = useApi<any[]>("/jack-incidents");
  const notifs = useApi<{ items: any[]; unread: number }>("/notifications");
  const [note, setNote] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [inc, setInc] = useState<any>(null);
  // opened from a tapped notification: jump to its tab and open the incident
  useEffect(() => {
    if (params.tab) setTab(params.tab);
  }, [params.tab]);
  useEffect(() => {
    if (!params.open || !incs.data) return;
    const id = params.open;
    router.setParams({ open: undefined });
    const found = incs.data.find((x) => x.id === id);
    if (found) return setInc({ ...found });
    // the incident may be newer than the loaded list: fetch it again before opening
    api<any[]>("/incidents?inbox=true")
      .then((list) => {
        incs.reload();
        const i = list.find((x) => x.id === id);
        if (i) setInc({ ...i });
        else toast("Esta incidencia ya no está pendiente", "error");
      })
      .catch(() => {});
  }, [params.open, incs.data]);

  const decide = async (id: string, approve: boolean) => {
    setBusy(id + approve);
    try {
      await api(`/requests/${id}/decide`, { method: "POST", body: { approve, note: note[id] ?? "" } });
      toast(approve ? "Solicitud aprobada y anotada en el calendario" : "Solicitud rechazada");
      reqs.reload();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy("");
    }
  };

  const saveInc = async () => {
    setBusy("inc");
    try {
      await api(`/incidents/${inc.id}`, { method: "PUT", body: { status: inc.status, responsibility: inc.responsibility, admin_notes: inc.admin_notes } });
      toast("Incidencia actualizada");
      setInc(null);
      incs.reload();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy("");
    }
  };

  const resolveJack = async (id: string) => {
    setBusy("jack" + id);
    try {
      await api(`/jack-incidents/${id}/resolve`, { method: "POST" });
      toast("Transpaleta marcada como reparada");
      jackIncs.reload();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy("");
    }
  };

  const hide = async (kind: "requests" | "incidents", id: string) => {
    if (busy) return;
    setBusy("hide" + id);
    try {
      await api(`/${kind}/${id}/hide`, { method: "POST" });
      toast("Quitada de la lista (se conserva en calendario e informes)");
      (kind === "requests" ? reqs : incs).reload();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy("");
    }
  };

  const switchTab = (t: Tab) => {
    setTab(t);
    router.setParams({ tab: t }); // so a later notification tap with the same tab still switches
    if (t === "notifs") api("/notifications/read-all", { method: "POST" }).catch(() => {});
  };
  const pendingR = (reqs.data?.filter((r) => r.status === "pending").length ?? 0) + (jackIncs.data?.length ?? 0);
  const pendingI = incs.data?.filter((r) => r.status === "pending").length ?? 0;

  return (
    <TabScreen
      testID="admin-alerts-screen"
      subtitle="Avisos y aprobaciones"
      onRefresh={() => {
        reqs.reload();
        incs.reload();
        jackIncs.reload();
        notifs.reload();
      }}
    >
      <ChipRow>
        <Chip testID="alerts-tab-requests" label={`Solicitudes (${pendingR})`} selected={tab === "requests"} onPress={() => switchTab("requests")} />
        <Chip testID="alerts-tab-incidents" label={`Incidencias (${pendingI})`} selected={tab === "incidents"} onPress={() => switchTab("incidents")} />
        <Chip testID="alerts-tab-notifs" label={`Avisos (${notifs.data?.unread ?? 0})`} selected={tab === "notifs"} onPress={() => switchTab("notifs")} />
      </ChipRow>
      <View style={{ gap: 12, marginTop: 8 }}>
        {tab === "requests" &&
          jackIncs.data?.map((j) => (
            <Card key={j.id} testID={`jack-request-card-${j.id}`}>
              <View style={s.row}>
                <Text style={s.title}>Transpaleta {j.jack_number}</Text>
                <Pill label="Pendiente de reparar" color={colors.error} />
              </View>
              <Text style={s.sub}>
                {fmtDateTime(j.created_at)} · {j.user_name}
              </Text>
              <Text style={s.body}>{j.description}</Text>
              <Btn testID={`jack-request-resolve-${j.id}`} title="Marcar como reparada" icon="check" variant="success" loading={busy === "jack" + j.id} onPress={() => resolveJack(j.id)} style={{ marginTop: 8 }} />
            </Card>
          ))}
        {tab === "requests" &&
          (reqs.loading && !reqs.data ? (
            <Loader />
          ) : !reqs.data?.length ? (
            jackIncs.data?.length ? null :
            <Empty icon="calendar-check" text="Sin solicitudes" />
          ) : (
            reqs.data.map((r) => (
              <Card key={r.id} testID={`request-card-${r.id}`}>
                <View style={s.row}>
                  <Text style={s.title}>{r.user_name}</Text>
                  <Pill label={STATUS_LABEL[r.status]} color={statusColor(colors, r.status)} />
                  {r.status !== "pending" && <IconBtn testID={`request-hide-${r.id}`} icon="trash-can-outline" onPress={() => hide("requests", r.id)} />}
                </View>
                <Text style={s.sub}>
                  {REQ_LABEL[r.type]} · {fmtDate(r.start_date)} → {fmtDate(r.end_date)}
                </Text>
                {!!r.reason && <Text style={s.body}>{r.reason}</Text>}
                <AttachmentList items={(r.attachment_ids ?? []).map((id: string, i: number) => ({ id, name: `Justificante ${i + 1}` }))} />
                {r.status === "pending" && (
                  <>
                    <Field label="Nota (opcional)" testID={`request-note-${r.id}`} value={note[r.id] ?? ""} onChangeText={(v) => setNote({ ...note, [r.id]: v })} />
                    <View style={s.btns}>
                      <Btn testID={`request-reject-${r.id}`} title="Rechazar" icon="close" variant="danger" style={{ flex: 1 }} loading={busy === r.id + false} onPress={() => decide(r.id, false)} />
                      <Btn testID={`request-approve-${r.id}`} title="Aprobar" icon="check" variant="success" style={{ flex: 1 }} loading={busy === r.id + true} onPress={() => decide(r.id, true)} />
                    </View>
                  </>
                )}
              </Card>
            ))
          ))}
        {tab === "incidents" &&
          (incs.loading && !incs.data ? (
            <Loader />
          ) : !incs.data?.length ? (
            <Empty icon="shield-check" text="Sin incidencias" />
          ) : (
            incs.data.map((i) => (
              <Card key={i.id} testID={`incident-card-${i.id}`} onPress={() => setInc({ ...i })}>
                <View style={s.row}>
                  <Text style={s.title}>{i.plate}</Text>
                  <Pill label={STATUS_LABEL[i.status]} color={statusColor(colors, i.status)} />
                  {i.status !== "pending" && <IconBtn testID={`incident-hide-${i.id}`} icon="trash-can-outline" onPress={() => hide("incidents", i.id)} />}
                </View>
                <Text style={s.sub}>
                  {fmtDate(i.date)} · {i.user_name}
                </Text>
                <Text style={s.body}>{i.description}</Text>
                <Text style={s.resp}>Responsabilidad: {i.responsibility || "sin asignar"}</Text>
              </Card>
            ))
          ))}
        {tab === "notifs" && <NotificationsList items={notifs.data?.items ?? []} onChanged={notifs.reload} />}
      </View>

      <Sheet visible={!!inc} onClose={() => setInc(null)} title={`Incidencia ${inc?.plate ?? ""}`} testID="incident-manage-sheet">
        {inc && (
          <View>
            <Text style={s.sub}>
              {fmtDate(inc.date)} · Notificada por {inc.user_name}
            </Text>
            <Text style={[s.body, { marginBottom: 8 }]}>{inc.description}</Text>
            <AttachmentList items={(inc.photo_ids ?? []).map((id: string, n: number) => ({ id, name: `Foto ${n + 1}`, mime: "image/jpeg" }))} />
            <Text style={s.label}>ESTADO</Text>
            <ChipRow>
              {["pending", "approved", "rejected", "resolved"].map((st) => (
                <Chip key={st} testID={`incident-status-${st}`} label={STATUS_LABEL[st]} selected={inc.status === st} onPress={() => setInc({ ...inc, status: st })} />
              ))}
            </ChipRow>
            <Text style={s.label}>RESPONSABILIDAD</Text>
            <ChipRow>
              {RESPONSIBILITY.map((r) => (
                <Chip key={r} testID={`incident-resp-${r}`} label={r} selected={inc.responsibility === r} onPress={() => setInc({ ...inc, responsibility: r })} />
              ))}
            </ChipRow>
            <Field label="Responsable / detalle" testID="incident-responsibility-input" value={inc.responsibility} onChangeText={(v) => setInc({ ...inc, responsibility: v })} />
            <Field label="Notas del administrador" testID="incident-notes-input" value={inc.admin_notes} onChangeText={(v) => setInc({ ...inc, admin_notes: v })} multiline />
            <Btn testID="incident-save-button" title="Guardar" icon="content-save" onPress={saveInc} loading={busy === "inc"} />
          </View>
        )}
      </Sheet>
    </TabScreen>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  title: { color: c.onSurface, fontSize: 17, fontWeight: "800", flex: 1 },
  sub: { color: c.muted, fontSize: 14, marginTop: 4 },
  body: { color: c.onSurfaceSecondary, fontSize: 15, marginTop: 8 },
  resp: { color: c.brandPrimary, fontSize: 13, marginTop: 8, fontWeight: "700" },
  btns: { flexDirection: "row", gap: 8 },
  label: { color: c.onSurfaceTertiary, fontSize: 13, fontWeight: "700", marginTop: 8 },
}));
