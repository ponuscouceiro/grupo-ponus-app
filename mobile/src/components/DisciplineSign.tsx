import React, { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, useApi } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Btn, Field, Gradient, Loader, useToast } from "@/src/components/ui";
import { SignaturePad, Strokes, padRatio } from "@/src/components/SignaturePad";
import { makeStyles } from "@/src/theme";

/** Blocks the whole app until the user reads and signs the disciplinary rules (once). */
export function DisciplineSign() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user, setUser, logout } = useAuth();
  const q = useApi<{ title: string; version: string; blocks: { kind: string; text: string }[] }>("/discipline");
  const [strokes, setStrokes] = useState<Strokes>([]);
  const [drawing, setDrawing] = useState(false);
  const [dni, setDni] = useState("");
  const [busy, setBusy] = useState(false);
  if (!user) return null;
  const fullName = `${user.name} ${user.surname || ""}`.trim();

  const sign = async () => {
    if (strokes.flat().length < 5) return toast("Dibuja tu firma en el recuadro", "error");
    if (!user.dni && !dni.trim()) return toast("Indica tu DNI", "error");
    setBusy(true);
    try {
      const u = await api<any>("/discipline/sign", { method: "POST", body: { strokes, ratio: padRatio, dni } });
      toast("Documento firmado");
      setUser(u);
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Gradient testID="discipline-screen">
      <ScrollView scrollEnabled={!drawing} contentContainerStyle={{ padding: 16, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }}>
        <Text style={s.h1}>{q.data ? `${q.data.title} ${q.data.version}` : "Régimen disciplinario"}</Text>
        <Text style={s.lead}>Antes de usar la app tienes que leer y firmar este documento.</Text>
        {!q.data ? (
          <Loader />
        ) : (
          <View style={s.doc} testID="discipline-text">
            {q.data.blocks.map((b, i) => (
              <Text key={i} style={b.kind === "h" ? s.h : s.p}>
                {b.text}
              </Text>
            ))}
          </View>
        )}
        <View style={s.who}>
          <Text style={s.label}>NOMBRE Y APELLIDOS</Text>
          <Text style={s.val} testID="discipline-name">
            {fullName}
          </Text>
          {user.dni ? (
            <>
              <Text style={s.label}>DNI</Text>
              <Text style={s.val} testID="discipline-dni">
                {user.dni}
              </Text>
            </>
          ) : (
            <Field label="DNI" testID="discipline-dni-input" value={dni} onChangeText={setDni} autoCapitalize="characters" placeholder="Tu DNI" />
          )}
        </View>
        <Text style={s.label}>FIRMA (con el dedo)</Text>
        <SignaturePad strokes={strokes} onChange={setStrokes} onActive={setDrawing} />
        <Btn testID="signature-clear-button" title="Borrar firma" icon="eraser" variant="ghost" onPress={() => setStrokes([])} style={{ marginTop: 8 }} />
        <Btn testID="discipline-sign-button" title="Firmar y continuar" icon="draw-pen" onPress={sign} loading={busy} big style={{ marginTop: 8 }} />
        <Btn testID="discipline-logout-button" title="Salir" icon="logout" variant="ghost" onPress={logout} style={{ marginTop: 8 }} />
      </ScrollView>
    </Gradient>
  );
}

const useStyles = makeStyles((c) => ({
  h1: { color: c.onSurface, fontSize: 24, fontWeight: "900" },
  lead: { color: c.muted, fontSize: 15, marginTop: 4, marginBottom: 12 },
  doc: { backgroundColor: c.surfaceSecondary, borderRadius: 16, padding: 16, gap: 6 },
  h: { color: c.brandPrimary, fontSize: 16, fontWeight: "800", marginTop: 8 },
  p: { color: c.onSurfaceSecondary, fontSize: 14, lineHeight: 20 },
  who: { marginTop: 16, marginBottom: 8 },
  label: { color: c.onSurfaceTertiary, fontSize: 13, fontWeight: "700", marginTop: 8, marginBottom: 4 },
  val: { color: c.onSurface, fontSize: 17, fontWeight: "800" },
}));
