import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, useApi } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Btn, Chip, ChipRow, Field, Gradient, Icon, Loader, useToast } from "@/src/components/ui";
import { SignaturePad, Strokes } from "@/src/components/SignaturePad";
import { makeStyles, useTheme } from "@/src/theme";

export function DisciplineSign({ onAllSigned, onDefer }: { onAllSigned?: () => void; onDefer?: () => void }) {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user, setUser, logout } = useAuth();
  const needDiscipline = !!user && !user.discipline_signed;
  const q = useApi<any>(needDiscipline ? "/discipline" : null);
  const [pending, setPending] = useState<any[] | null>(null);
  const [strokes, setStrokes] = useState<Strokes>([]);
  const [drawing, setDrawing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [conform, setConform] = useState(true);
  const [notes, setNotes] = useState("");
  const [dni, setDni] = useState(user?.dni || "");

  const loadPending = async () => {
    try {
      const list = await api<any[]>("/announcements/pending");
      setPending(Array.isArray(list) ? list : []);
    } catch { setPending([]); }
  };

  useEffect(() => {
    if (user && !needDiscipline) loadPending();
  }, [user?.id, needDiscipline]);

  if (!user) return null;
  const fullName = [user.name, user.surname].filter(Boolean).join(" ").trim();
  const activeAnn = !needDiscipline && pending?.length ? pending[0] : null;

  if (!needDiscipline && pending === null) return <Gradient><Loader /></Gradient>;
  if (!needDiscipline && !activeAnn) {
    if (onAllSigned) setTimeout(onAllSigned, 0);
    return null;
  }

  const signDiscipline = async () => {
    if (!strokes.length) return toast("Dibuja tu firma en el recuadro", "error");
    if (!(dni || user.dni).trim()) return toast("Indica tu DNI", "error");
    setBusy(true);
    try {
      const u = await api<any>("/discipline/sign", { method: "POST", body: JSON.stringify({ strokes, ratio: 2.2, dni: dni.trim().toUpperCase() }) });
      toast("Documento firmado");
      setStrokes([]); setAccepted(false); setUser(u);
    } catch (e: any) { toast(e.message, "error"); } finally { setBusy(false); }
  };

  const signAnnouncement = async () => {
    if (!activeAnn) return;
    if (!accepted) return toast("Marca la casilla de lectura", "error");
    if (!conform && !notes.trim()) return toast("Indica el motivo o tus observaciones al marcar No conforme", "error");
    if (!strokes.length) return toast("Dibuja tu firma en el recuadro", "error");
    const finalDni = (dni || user.dni).trim().toUpperCase();
    if (!finalDni) return toast("Indica tu DNI", "error");
    setBusy(true);
    try {
      await api("/announcements/" + activeAnn.id + "/sign", {
        method: "POST",
        body: JSON.stringify({ strokes, ratio: 2.2, dni: finalDni, full_name: fullName, conform, notes: notes.trim() })
      });
      toast("Comunicado firmado y archivado en Drive");
      setStrokes([]); setAccepted(false); setConform(true); setNotes("");
      if (finalDni && !user.dni) setUser({ ...user, dni: finalDni });
      const rest = (pending || []).slice(1);
      setPending(rest);
      if (!rest.length && onAllSigned) onAllSigned();
    } catch (e: any) { toast(e.message, "error"); } finally { setBusy(false); }
  };

  return (
    <Gradient testID="discipline-screen">
      <ScrollView scrollEnabled={!drawing} contentContainerStyle={{ padding: 16, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }}>
        <Text style={s.h1} testID="discipline-title">{needDiscipline ? q.data?.title : activeAnn.title}</Text>
        <Text style={s.sub}>{needDiscipline ? "Antes de usar la app tienes que leer y firmar este documento." : "Comunicado de empresa (" + pending!.length + " pendiente" + (pending!.length > 1 ? "s" : "") + "). Léelo y fírmalo o posponlo para revisarlo más tarde."}</Text>
        {needDiscipline && !q.data ? <Loader /> : (
          <View style={s.doc} testID="discipline-text">
            {(needDiscipline ? q.data.blocks : activeAnn.body.split(/\n+/).filter(Boolean).map((p: string) => ({ kind: "p", text: p }))).map((b: any, i: number) => (
              <Text key={i} style={b.kind === "h" ? s.h : s.p}>{b.text}</Text>
            ))}
          </View>
        )}
        <View style={s.who}>
          <Text style={s.label}>NOMBRE Y APELLIDOS</Text>
          <Text style={s.val} testID="discipline-name">{fullName}</Text>
          {user.dni ? (
            <><Text style={s.label}>DNI</Text><Text style={s.val} testID="discipline-dni">{user.dni}</Text></>
          ) : (
            <Field testID="discipline-dni-input" label="DNI" value={dni} onChangeText={setDni} autoCapitalize="characters" placeholder="Tu DNI" />
          )}
        </View>
        {!needDiscipline && (
          <>
            <Text style={s.label}>CONFORMIDAD CON EL COMUNICADO</Text>
            <ChipRow>
              <Chip label="Conforme" selected={conform} onPress={() => setConform(true)} />
              <Chip label="No conforme" selected={!conform} onPress={() => setConform(false)} />
            </ChipRow>
            <Field
              label={conform ? "OBSERVACIONES (OPCIONAL)" : "OBSERVACIONES / MOTIVO DE NO CONFORMIDAD (OBLIGATORIO)"}
              value={notes}
              onChangeText={setNotes}
              multiline
              numberOfLines={3}
              placeholder={conform ? "Añade una nota si lo deseas..." : "Explica el motivo por el que firmas no conforme..."}
            />
            <Pressable testID="announcement-accept-check" onPress={() => setAccepted((v) => !v)} style={s.checkRow}>
              <View style={[s.checkBox, accepted && { backgroundColor: colors.success, borderColor: colors.success }]}>
                {accepted && <Text style={{ color: "#fff", fontWeight: "900", fontSize: 16 }}>✓</Text>}
              </View>
              <Text style={s.checkText}>He leído el contenido de este comunicado</Text>
            </Pressable>
          </>
        )}
        <Text style={s.label}>FIRMA (con el dedo o ratón)</Text>
        <SignaturePad strokes={strokes} onChange={setStrokes} onDrawing={setDrawing} />
        <Btn testID="discipline-clear-button" title="Borrar firma" icon="eraser" variant="ghost" onPress={() => setStrokes([])} style={{ marginTop: 8 }} />
        <Btn testID="discipline-sign-button" title={needDiscipline ? "Aceptar, firmar y continuar" : (conform ? "Firmar conforme y enviar" : "Firmar NO conforme y enviar")} icon="draw-pen" loading={busy} onPress={needDiscipline ? signDiscipline : signAnnouncement} style={{ marginTop: 8 }} />
        {!needDiscipline && onDefer && (
          <Btn title="Posponer · Firmar más tarde" icon="clock-outline" variant="secondary" onPress={onDefer} style={{ marginTop: 10 }} />
        )}
        <Btn testID="discipline-logout-button" title="Salir" icon="logout" variant="ghost" onPress={logout} style={{ marginTop: 8 }} />
      </ScrollView>
    </Gradient>
  );
}

const useStyles = makeStyles((c) => ({
  h1: { color: c.onSurface, fontSize: 24, fontWeight: "900" },
  sub: { color: c.onSurfaceSecondary, fontSize: 15, marginTop: 6, marginBottom: 12 },
  doc: { backgroundColor: c.surfaceSecondary, borderRadius: 16, padding: 16, gap: 6 },
  h: { color: c.brandPrimary, fontSize: 16, fontWeight: "900", marginTop: 8 },
  p: { color: c.onSurfaceSecondary, fontSize: 14, lineHeight: 20 },
  label: { color: c.onSurfaceTertiary, fontSize: 13, fontWeight: "700", marginTop: 8, marginBottom: 4 },
  val: { color: c.onSurface, fontSize: 18, fontWeight: "800" },
  who: { backgroundColor: c.surfaceSecondary, borderRadius: 16, padding: 14, marginTop: 12, marginBottom: 4 },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, backgroundColor: c.surfaceSecondary, marginTop: 10 },
  checkBox: { width: 26, height: 26, borderRadius: 6, borderWidth: 2, borderColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  checkText: { flex: 1, color: c.onSurface, fontSize: 14, fontWeight: "700" },
}));
