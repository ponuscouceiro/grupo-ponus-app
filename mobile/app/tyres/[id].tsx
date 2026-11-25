import React, { useState } from "react";
import { Text, View } from "react-native";
import { Redirect, useLocalSearchParams } from "expo-router";
import { useAuth } from "@/src/auth";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, useApi } from "@/src/api";
import { Btn, Card, Empty, Field, Gradient, Header, Loader, SectionTitle, useToast } from "@/src/components/ui";
import { fmtDateTime } from "@/src/constants";
import { makeStyles } from "@/src/theme";

/** Tyre observations of one truck: write new notes and see all previous ones. */
export default function TyreNotes() {
  const { id, plate } = useLocalSearchParams<{ id: string; plate?: string }>();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const q = useApi<any[]>(`/tyres/${id}/notes`);
  const truck = useApi<any>(`/trucks/${id}`);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [editSize, setEditSize] = useState<string | null>(null);
  const { user } = useAuth();

  const saveSize = async () => {
    setBusy(true);
    try {
      await api(`/trucks/${id}/tyre-size`, { method: "PUT", body: { tyre_size: editSize ?? "" } });
      toast("Medida guardada");
      setEditSize(null);
      truck.reload();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!text.trim()) return toast("Escribe una observación", "error");
    setBusy(true);
    try {
      await api(`/tyres/${id}/notes`, { method: "POST", body: { text } });
      toast("Observación guardada");
      setText("");
      q.reload();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  if (user && user.role !== "admin") return <Redirect href="/" />;
  return (
    <Gradient testID="tyre-notes-screen">
      <Header title={`Neumáticos ${plate ?? ""}`.trim()} />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }}>
        <Card testID="tyre-size-card" style={{ marginBottom: 12 }}>
          <Text style={s.sizeLabel}>MEDIDA DE LOS NEUMÁTICOS</Text>
          {editSize === null ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={[s.size, { flex: 1 }]} testID="tyre-size-value">
                {truck.data ? truck.data.tyre_size || "Sin indicar" : "…"}
              </Text>
              <Btn testID="tyre-size-edit" title="Modificar" icon="pencil" variant="ghost" onPress={() => setEditSize(truck.data?.tyre_size ?? "")} />
            </View>
          ) : (
            <View style={{ marginTop: 8 }}>
              <Field label="Nueva medida" testID="tyre-size-input" value={editSize} onChangeText={setEditSize} autoCapitalize="characters" placeholder="Ej. 315/70 R22.5" />
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Btn testID="tyre-size-cancel" title="Cancelar" variant="ghost" onPress={() => setEditSize(null)} style={{ flex: 1 }} />
                <Btn testID="tyre-size-save" title="Guardar" icon="content-save" loading={busy} onPress={saveSize} style={{ flex: 1 }} />
              </View>
            </View>
          )}
        </Card>
        <Field label="Nueva observación" testID="tyre-note-input" value={text} onChangeText={setText} multiline placeholder="Ej. cambiadas las 2 delanteras, presión revisada…" />
        <Btn testID="tyre-note-save" title="Guardar" icon="content-save" onPress={save} loading={busy} />
        <SectionTitle>{`Observaciones (${q.data?.length ?? 0})`}</SectionTitle>
        {q.loading && !q.data ? (
          <Loader />
        ) : !q.data?.length ? (
          <Empty icon="tire" text="Sin observaciones todavía" testID="tyre-notes-empty" />
        ) : (
          <View style={{ gap: 10 }}>
            {q.data.map((n) => (
              <Card key={n.id} testID={`tyre-note-${n.id}`}>
                <Text style={s.date}>{fmtDateTime(n.created_at)}</Text>
                <Text style={s.text}>{n.text}</Text>
                <Text style={s.sub}>{n.user_name}</Text>
              </Card>
            ))}
          </View>
        )}
      </KeyboardAwareScrollView>
    </Gradient>
  );
}

const useStyles = makeStyles((c) => ({
  date: { color: c.onSurface, fontSize: 14, fontWeight: "700" },
  text: { color: c.onSurface, fontSize: 15, marginTop: 6 },
  sub: { color: c.muted, fontSize: 13, marginTop: 4 },
  sizeLabel: { color: c.onSurfaceTertiary, fontSize: 13, fontWeight: "700" },
  size: { color: c.brandPrimary, fontSize: 22, fontWeight: "900", marginTop: 4 },
}));
