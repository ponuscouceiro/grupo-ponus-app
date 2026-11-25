import React, { useState } from "react";
import { Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { api, useApi } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Btn, Card, Empty, Field, Gradient, Header, Loader, Pill, SectionTitle, Sheet, useToast } from "@/src/components/ui";
import { StackScroll } from "@/src/components/TabScreen";
import { fmtDateTime } from "@/src/constants";
import { confirmAction } from "@/src/confirm";
import { makeStyles, useTheme } from "@/src/theme";

export default function JackDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const { user } = useAuth();
  const admin = user?.role === "admin";
  const q = useApi<any>(`/jacks/${id}`);
  const [open, setOpen] = useState(false);
  const [desc, setDesc] = useState("");
  const [busy, setBusy] = useState(false);
  const j = q.data;

  const report = async () => {
    if (desc.trim().length < 3) return toast("Describe la incidencia", "error");
    setBusy(true);
    try {
      await api(`/jacks/${id}/incidents`, { method: "POST", body: { description: desc } });
      toast("Incidencia enviada");
      setOpen(false);
      setDesc("");
      q.reload();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const resolve = async (iid: string) => {
    try {
      await api(`/jack-incidents/${iid}/resolve`, { method: "POST" });
      toast("Incidencia solucionada");
      q.reload();
    } catch (e: any) {
      toast(e.message, "error");
    }
  };
  const remove = async () => {
    if (!(await confirmAction("Borrar transpaleta", "Se borrarán la transpaleta y todas sus incidencias."))) return;
    try {
      await api(`/jacks/${id}`, { method: "DELETE" });
      toast("Transpaleta borrada");
      router.back();
    } catch (e: any) {
      toast(e.message, "error");
    }
  };

  return (
    <Gradient testID="jack-detail-screen">
      <Header title={j ? `Transpaleta ${j.number}` : "Transpaleta"} />
      {!j ? (
        <Loader />
      ) : (
        <StackScroll>
          <Card style={{ borderColor: j.open_incidents ? colors.error : colors.success, borderWidth: 2 }}>
            <Text style={s.title}>{j.open_incidents ? `${j.open_incidents} incidencia(s) sin solucionar` : "Sin incidencias pendientes"}</Text>
            {!!j.notes && <Text style={s.sub}>{j.notes}</Text>}
          </Card>
          <Btn testID="jack-report-button" title="Notificar incidencia" icon="alert-plus" onPress={() => setOpen(true)} style={{ marginTop: 16 }} />
          <SectionTitle>{`Incidencias (${j.incidents.length})`}</SectionTitle>
          {!j.incidents.length ? (
            <Empty icon="check-circle-outline" text="Esta transpaleta no tiene incidencias" testID="jack-incidents-empty" />
          ) : (
            <View style={{ gap: 10 }}>
              {j.incidents.map((i: any) => (
                <Card key={i.id} testID={`jack-incident-${i.id}`}>
                  <View style={s.row}>
                    <Text style={s.date}>{fmtDateTime(i.created_at)}</Text>
                    <Pill label={i.resolved ? "Solucionada" : "Pendiente"} color={i.resolved ? colors.success : colors.error} />
                  </View>
                  <Text style={s.desc}>{i.description}</Text>
                  <Text style={s.sub}>
                    {i.user_name}
                    {i.resolved ? ` · solucionada el ${fmtDateTime(i.resolved_at)}` : ""}
                  </Text>
                  {admin && !i.resolved && <Btn testID={`jack-resolve-${i.id}`} title="Marcar como solucionada" icon="check" variant="secondary" onPress={() => resolve(i.id)} style={{ marginTop: 8 }} />}
                </Card>
              ))}
            </View>
          )}
          {admin && <Btn testID="jack-delete-button" title="Borrar transpaleta" icon="delete-outline" variant="danger" onPress={remove} style={{ marginTop: 20 }} />}
        </StackScroll>
      )}
      <Sheet visible={open} onClose={() => setOpen(false)} title="Nueva incidencia" testID="jack-incident-sheet">
        <Field label="¿Qué le pasa?" testID="jack-incident-input" value={desc} onChangeText={setDesc} multiline placeholder="Describe el problema" />
        <Btn testID="jack-incident-send" title="Enviar incidencia" icon="send" onPress={report} loading={busy} />
      </Sheet>
    </Gradient>
  );
}

const useStyles = makeStyles((c) => ({
  title: { color: c.onSurface, fontSize: 17, fontWeight: "800" },
  sub: { color: c.muted, fontSize: 14, marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  date: { color: c.onSurface, fontSize: 14, fontWeight: "700" },
  desc: { color: c.onSurface, fontSize: 15, marginTop: 6 },
}));
