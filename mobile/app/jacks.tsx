import React, { useState } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { api, useApi } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Btn, Card, Empty, Field, Gradient, Header, Icon, Loader, Pill, Sheet, useToast } from "@/src/components/ui";
import { StackScroll } from "@/src/components/TabScreen";
import { makeStyles, useTheme } from "@/src/theme";

/** Pallet jacks: red when they have unresolved incidents, green otherwise. Admins can add them. */
export default function Jacks() {
  const s = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const { user } = useAuth();
  const q = useApi<any[]>("/jacks");
  const [open, setOpen] = useState(false);
  const [number, setNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const add = async () => {
    if (!number.trim()) return toast("Indica el número de la transpaleta", "error");
    setBusy(true);
    try {
      await api("/jacks", { method: "POST", body: { number, notes } });
      toast("Transpaleta añadida");
      setOpen(false);
      setNumber("");
      setNotes("");
      q.reload();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Gradient testID="jacks-screen">
      <Header title="Transpaletas" />
      <StackScroll>
        {user?.role === "admin" && <Btn testID="add-jack-button" title="Añadir transpaleta" icon="plus" onPress={() => setOpen(true)} style={{ marginBottom: 16 }} />}
        {q.loading && !q.data ? (
          <Loader />
        ) : !q.data?.length ? (
          <Empty icon="dolly" text="Todavía no hay transpaletas" testID="jacks-empty" />
        ) : (
          <View style={{ gap: 12 }}>
            {q.data.map((j) => {
              const ok = !j.open_incidents;
              return (
                <Card key={j.id} testID={`jack-card-${j.number}`} onPress={() => router.push(`/jack/${j.id}`)} style={s.card}>
                  <View style={[s.icon, { backgroundColor: ok ? colors.success : colors.error }]}>
                    <Icon name="dolly" size={28} color={colors.onSuccess} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.title}>Transpaleta {j.number}</Text>
                    {!!j.notes && <Text style={s.sub}>{j.notes}</Text>}
                  </View>
                  <Pill label={ok ? "Sin incidencias" : `${j.open_incidents} incidencia(s)`} color={ok ? colors.success : colors.error} />
                </Card>
              );
            })}
          </View>
        )}
      </StackScroll>
      <Sheet visible={open} onClose={() => setOpen(false)} title="Nueva transpaleta" testID="jack-new-sheet">
        <Field label="Número" testID="jack-number-input" value={number} onChangeText={setNumber} placeholder="Ej. 3" />
        <Field label="Notas (opcional)" testID="jack-notes-input" value={notes} onChangeText={setNotes} placeholder="Marca, modelo…" />
        <Btn testID="jack-save-button" title="Guardar" icon="content-save" onPress={add} loading={busy} />
      </Sheet>
    </Gradient>
  );
}

const useStyles = makeStyles((c) => ({
  card: { flexDirection: "row", alignItems: "center", gap: 12 },
  icon: { width: 52, height: 52, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  title: { color: c.onSurface, fontSize: 18, fontWeight: "900" },
  sub: { color: c.muted, fontSize: 14, marginTop: 2 },
}));
