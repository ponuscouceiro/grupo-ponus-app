import React, { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, useApi } from "@/src/api";
import { Btn, Card, Chip, Empty, Field, Gradient, Header, Loader, useToast } from "@/src/components/ui";
import { fmtDate } from "@/src/constants";
import { makeStyles } from "@/src/theme";

type Val = { ok?: boolean; note?: string; date?: string };
const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
/** Any common date format -> AAAA-MM-DD (or "" if not valid): 5/3/2026, 05-03-26, 5.3.26, 050326, 05032026, 2026-03-05 */
const toIso = (v: string) => {
  const t = v.trim();
  let m = t.match(/^(\d{4})[/.\-\s](\d{1,2})[/.\-\s](\d{1,2})$/);
  let y: string, mo: string, d: string;
  if (m) [y, mo, d] = [m[1], m[2], m[3]];
  else {
    m = t.match(/^(\d{1,2})[/.\-\s](\d{1,2})[/.\-\s](\d{2}|\d{4})$/) ?? t.match(/^(\d{2})(\d{2})(\d{2}|\d{4})$/);
    if (!m) return "";
    [d, mo, y] = [m[1], m[2], m[3].length === 2 ? `20${m[3]}` : m[3]];
  }
  const iso = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const dt = new Date(`${iso}T12:00:00`);
  // reject impossible (31/02) and future dates
  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  return !isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === iso && iso <= todayIso ? iso : "";
};

export default function ChecklistNew() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const status = useApi<{ pending: any; current: any }>("/checklists/status");
  const tpl = useApi<any[]>("/checklists/template");
  const [vals, setVals] = useState<Record<string, Val>>({});
  const [obs, setObs] = useState("");
  const [busy, setBusy] = useState(false);
  const loaded = useRef(false);
  const p = status.data?.pending;
  // Editing this week's checklist (allowed until the Friday shift is closed)
  const edit = !p && status.data?.current?.editable ? status.data.current : null;
  const target = p ?? edit;

  useEffect(() => {
    // load once: refetches on focus must not wipe what the driver is typing
    if (loaded.current || !status.data) return;
    loaded.current = true;
    if (p?.prefill) {
      // Start from the previous checklist of this truck: failed items (with their notes) and the last wash date come pre-filled
      const v: Record<string, Val> = {};
      Object.entries(p.prefill.items as Record<string, Val>).forEach(([k, it]) => (v[k] = it.date ? { date: fmtDate(it.date) } : it));
      setVals(v);
      setObs(p.prefill.observations ?? "");
    } else if (edit) {
      const v: Record<string, Val> = {};
      Object.entries(edit.items as Record<string, Val>).forEach(([k, it]) => (v[k] = it.date ? { date: fmtDate(it.date) } : it));
      setVals(v);
      setObs(edit.observations ?? "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.data]);

  const set = (k: string, v: Val) => setVals((o) => ({ ...o, [k]: { ...o[k], ...v } }));

  const save = async () => {
    const items: Record<string, Val> = {};
    for (const sec of tpl.data ?? [])
      for (const it of sec.items) {
        const v = vals[it.key] ?? {};
        if (it.type === "date") {
          const iso = toIso(v.date ?? "");
          if (!iso) return toast(`Revisa la fecha del último lavado (p. ej. 15/10/2026, 15-10-26 o 151026)`, "error");
          items[it.key] = { date: iso };
        } else {
          if (v.ok === undefined) return toast(`Marca Bien o Mal en: ${it.label}`, "error");
          if (!v.ok && (v.note ?? "").trim().length < 3) return toast(`Explica por qué está mal: ${it.label}`, "error");
          items[it.key] = { ok: v.ok, note: v.note ?? "" };
        }
      }
    setBusy(true);
    try {
      if (edit) await api(`/checklists/${edit.id}`, { method: "PUT", body: { week: edit.week, items, observations: obs } });
      else await api("/checklists", { method: "POST", body: { week: p.week, items, observations: obs } });
      toast(edit ? "Checklist modificado" : "Checklist enviado");
      router.back();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Gradient testID="checklist-new-screen">
      <Header title={edit ? "Modificar checklist" : "Checklist semanal"} />
      {status.loading || tpl.loading ? (
        <Loader />
      ) : !target ? (
        <Empty icon="clipboard-check" text="No tienes ningún checklist pendiente" testID="checklist-none" />
      ) : (
        <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
          <Card style={{ marginBottom: 8 }}>
            <Text style={s.plate} testID="checklist-plate">
              {target.plate}
            </Text>
            <Text style={s.sub}>
              Semana del {fmtDate(target.week)} al {fmtDate(addDays(target.week, 4))}
              {p ? ` · camión con el que más días has trabajado (${p.days})` : " · puedes modificarlo hasta cerrar la jornada del viernes"}
            </Text>
            {!!p?.prefill && (
              <Text style={s.prefill} testID="checklist-prefill-note">
                Los fallos del checklist anterior de este camión ({fmtDate(p.prefill.from_week)}) ya vienen marcados. Cámbialos si se han reparado.
              </Text>
            )}
          </Card>
          {tpl.data?.map((sec) => (
            <View key={sec.title}>
              <Text style={s.section}>{sec.title.toUpperCase()}</Text>
              {sec.items.map((it: any) => {
                const v = vals[it.key] ?? {};
                return (
                  <Card key={it.key} style={s.item} testID={`check-item-${it.key}`}>
                    <Text style={s.itemLabel}>{it.label}</Text>
                    {it.type === "date" ? (
                      <Field label="Fecha (cualquier formato)" testID={`check-date-${it.key}`} value={v.date ?? ""} onChangeText={(t) => set(it.key, { date: t })} placeholder="15/10/2026 · 15-10-26 · 151026" keyboardType="numbers-and-punctuation" />
                    ) : (
                      <>
                        <View style={s.row}>
                          <Chip testID={`check-ok-${it.key}`} label="✓ Bien" selected={v.ok === true} onPress={() => set(it.key, { ok: true })} />
                          <Chip testID={`check-ko-${it.key}`} label="✗ Mal" selected={v.ok === false} onPress={() => set(it.key, { ok: false })} />
                        </View>
                        {v.ok === false && (
                          <Field label="¿Por qué está mal?" testID={`check-note-${it.key}`} value={v.note ?? ""} onChangeText={(t) => set(it.key, { note: t })} placeholder="Describe el problema" multiline />
                        )}
                      </>
                    )}
                  </Card>
                );
              })}
            </View>
          ))}
          <Field label="Observaciones / sugerencias (opcional)" testID="check-observations" value={obs} onChangeText={setObs} multiline />
          <Btn testID="checklist-submit-button" title={edit ? "Guardar cambios" : "Enviar checklist"} icon="send" onPress={save} loading={busy} big />
        </KeyboardAwareScrollView>
      )}
    </Gradient>
  );
}

const useStyles = makeStyles((c) => ({
  plate: { color: c.onSurface, fontSize: 22, fontWeight: "900", letterSpacing: 1 },
  sub: { color: c.muted, fontSize: 14, marginTop: 4 },
  prefill: { color: c.warning, fontSize: 14, marginTop: 8, fontWeight: "700" },
  section: { color: c.onSurfaceTertiary, fontSize: 13, fontWeight: "800", marginTop: 20, marginBottom: 8, letterSpacing: 0.5 },
  item: { marginBottom: 8, padding: 12 },
  itemLabel: { color: c.onSurface, fontSize: 16, fontWeight: "700", marginBottom: 8 },
  row: { flexDirection: "row", gap: 8, marginBottom: 4 },
}));
