import React, { useState } from "react";
import { Linking, ScrollView, Text, View } from "react-native";
import { Redirect } from "expo-router";
import { api, authUrl, useApi } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Btn, Card, Chip, ChipRow, Empty, Field, Gradient, Header, Icon, IconBtn, Loader, Pill, SectionTitle, Sheet, useToast } from "@/src/components/ui";
import { StackScroll } from "@/src/components/TabScreen";
import { fmtDate, fullName } from "@/src/constants";
import { makeStyles, useTheme } from "@/src/theme";

export default function AdminAnnouncements() {
  const s = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const { user } = useAuth();
  const q = useApi<any[]>("/announcements");
  const usersQ = useApi<any[]>("/users");
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [scope, setScope] = useState<"all" | "users">("all");
  const [targetIds, setTargetIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  if (!user) return null;

  const toggleUser = (id: string) => setTargetIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const create = async () => {
    if (!title.trim() || !body.trim()) return toast("Rellena título y texto del comunicado", "error");
    if (scope === "users" && !targetIds.length) return toast("Selecciona al menos un usuario", "error");
    setBusy(true);
    try {
      await api("/announcements", {
        method: "POST",
        body: JSON.stringify({ title: title.trim(), body: body.trim(), target_all: scope === "all", target_user_ids: scope === "all" ? [] : targetIds }),
      });
      toast("Comunicado enviado (firma obligatoria al entrar)");
      setTitle("");
      setBody("");
      setTargetIds([]);
      setOpen(false);
      q.reload();
    } catch (e: any) {
      toast(e.message || "Error al crear comunicado", "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await api(`/announcements/${id}`, { method: "DELETE" });
      toast("Comunicado eliminado");
      q.reload();
    } catch (e: any) {
      toast(e.message, "error");
    }
  };

  const activeUsers = (usersQ.data ?? []).filter((u) => u.active !== false);

  return (
    <Gradient testID="admin-announcements-screen">
      <Header title="Comunicados" right={<IconBtn testID="new-announcement-button" icon="plus" onPress={() => setOpen(true)} />} />
      <StackScroll>
        <Btn testID="create-announcement-btn" title="Nuevo comunicado obligatorio" icon="bullhorn" onPress={() => setOpen(true)} style={{ marginBottom: 12 }} />
        {q.loading && !q.data ? <Loader /> : !q.data?.length ? <Empty icon="bullhorn-outline" text="Sin comunicados enviados" /> : (
          <View style={{ gap: 12 }}>
            {q.data.map((a) => {
              const sigs = a.signatures || [];
              const total = a.target_count ?? sigs.length;
              return (
                <Card key={a.id} style={{ gap: 8 }}>
                  <View style={s.row}>
                    <Text style={s.title}>{a.title}</Text>
                    <Pill label={a.target_all ? "General" : "Particular"} color={a.target_all ? colors.brandPrimary : colors.warning} fg={colors.onBrandPrimary} />
                    <IconBtn testID={`del-ann-${a.id}`} icon="delete" onPress={() => remove(a.id)} />
                  </View>
                  <Text style={s.meta}>{fmtDate(a.created_at?.slice(0, 10))} · Firmados: {sigs.length}/{total}</Text>
                  <Text style={s.body} numberOfLines={3}>{a.body}</Text>
                  {sigs.length > 0 && (
                    <View style={{ gap: 6, marginTop: 4 }}>
                      <Text style={s.subTitle}>Firmas recibidas (PDF en Drive)</Text>
                      {sigs.map((sig: any) => (
                        <View key={sig.user_id} style={s.sigRow}>
                          <Icon name="check-decagram" size={18} color={colors.success} />
                          <View style={{ flex: 1 }}><Text style={s.sigText}>{sig.full_name} ({sig.dni}) · <Text style={{ color: sig.conform === false ? colors.error : colors.success }}>{sig.conform === false ? "NO CONFORME" : "Conforme"}</Text></Text>{!!sig.notes && <Text style={{ color: colors.onSurfaceSecondary, fontSize: 13, marginTop: 2 }}>Obs: {sig.notes}</Text>}</View>
                          {!!sig.file_id && (
                            <Btn testID={`pdf-sig-${sig.user_id}`} title="PDF" icon="file-pdf-box" variant="secondary" onPress={() => Linking.openURL(authUrl(sig.file_id))} />
                          )}
                        </View>
                      ))}
                    </View>
                  )}
                </Card>
              );
            })}
          </View>
        )}
      </StackScroll>

      <Sheet visible={open} onClose={() => setOpen(false)} title="Nuevo comunicado" testID="new-announcement-sheet">
        <Field testID="ann-title-input" label="Título del comunicado" value={title} onChangeText={setTitle} placeholder="Ej: Normativa de uso de vehículos" />
        <Field testID="ann-body-input" label="Texto completo" value={body} onChangeText={setBody} multiline numberOfLines={5} placeholder="Escribe aquí el comunicado que deberán leer y firmar..." />
        <Text style={s.subTitle}>Destinatarios</Text>
        <ChipRow>
          <Chip testID="ann-scope-all" label="Todos los usuarios" selected={scope === "all"} onPress={() => setScope("all")} />
          <Chip testID="ann-scope-users" label="Usuarios concretos" selected={scope === "users"} onPress={() => setScope("users")} />
        </ChipRow>
        {scope === "users" && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingVertical: 6 }}>
            {activeUsers.map((u) => (
              <Chip key={u.id} testID={`ann-user-${u.id}`} label={fullName(u)} selected={targetIds.includes(u.id)} onPress={() => toggleUser(u.id)} />
            ))}
          </View>
        )}
        <Btn testID="ann-send-button" title="Enviar comunicado" icon="send" loading={busy} style={{ marginTop: 12 }} onPress={create} />
      </Sheet>
    </Gradient>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, color: c.onSurface, fontSize: 17, fontWeight: "800" },
  meta: { color: c.muted, fontSize: 13, fontWeight: "700" },
  body: { color: c.onSurfaceSecondary, fontSize: 14, lineHeight: 20 },
  subTitle: { color: c.onSurfaceTertiary, fontSize: 12, fontWeight: "800", textTransform: "uppercase", marginTop: 4 },
  sigRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  sigText: { flex: 1, color: c.onSurface, fontSize: 14, fontWeight: "700" },
}));
