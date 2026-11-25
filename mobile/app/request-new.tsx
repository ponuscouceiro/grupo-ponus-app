import React, { useState } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, useApi } from "@/src/api";
import { Btn, Card, Chip, ChipRow, Field, Gradient, Header, IconBtn, SectionTitle, useToast } from "@/src/components/ui";
import { MonthCalendar } from "@/src/components/MonthCalendar";
import { AttachmentPicker, Att } from "@/src/components/Attachments";
import { REQ_LABEL, REQ_TYPES, currentMonth, fmtDate, monthTitle, shiftMonth } from "@/src/constants";
import { makeStyles } from "@/src/theme";

export default function RequestNew() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [type, setType] = useState("vacaciones");
  const [month, setMonth] = useState(currentMonth());
  const [start, setStart] = useState<string>();
  const [end, setEnd] = useState<string>();
  const [reason, setReason] = useState("");
  const [atts, setAtts] = useState<Att[]>([]);
  const [busy, setBusy] = useState(false);
  const hol = useApi<any[]>(`/holidays?year=${month.slice(0, 4)}`);
  const hols: Record<string, string> = {};
  hol.data?.forEach((h) => (hols[h.date] = h.name));

  const pick = (d: string) => {
    if (!start || end || d < start) {
      setStart(d);
      setEnd(undefined);
    } else setEnd(d);
  };

  const submit = async () => {
    if (!start) return toast("Selecciona las fechas en el calendario", "error");
    setBusy(true);
    try {
      await api("/requests", { method: "POST", body: { type, start_date: start, end_date: end ?? start, reason, attachment_ids: atts.map((a) => a.id) } });
      toast("Solicitud enviada al administrador");
      if (router.canGoBack()) router.back();
      else router.replace("/");
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Gradient testID="request-new-screen">
      <Header title="Nueva solicitud" />
      <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <ChipRow>
          {REQ_TYPES.map((t) => (
            <Chip key={t} testID={`request-type-${t}`} label={REQ_LABEL[t]} selected={type === t} onPress={() => setType(t)} />
          ))}
        </ChipRow>
        <Card>
          <View style={s.nav}>
            <IconBtn testID="request-prev-month" icon="chevron-left" onPress={() => setMonth(shiftMonth(month, -1))} />
            <Text style={s.month}>{monthTitle(month)}</Text>
            <IconBtn testID="request-next-month" icon="chevron-right" onPress={() => setMonth(shiftMonth(month, 1))} />
          </View>
          <MonthCalendar month={month} marks={{}} holidays={hols} onDayPress={pick} range={{ start, end }} testIDPrefix="request-cal" />
          <Text style={s.range} testID="request-range-text">
            {start ? `Del ${fmtDate(start)} al ${fmtDate(end ?? start)}` : "Toca el primer y el último día"}
          </Text>
        </Card>
        <SectionTitle>Motivo</SectionTitle>
        <Field label="Explica el motivo" testID="request-reason-input" value={reason} onChangeText={setReason} multiline placeholder="Ej. Asuntos propios, viaje familiar…" />
        <SectionTitle>Justificantes (opcional)</SectionTitle>
        <AttachmentPicker testID="request-attachments" value={atts} onChange={setAtts} />
        <Btn testID="request-submit-button" title="Enviar solicitud" icon="send" onPress={submit} loading={busy} big style={{ marginTop: 20 }} />
      </KeyboardAwareScrollView>
    </Gradient>
  );
}

const useStyles = makeStyles((c) => ({
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  month: { color: c.onSurface, fontSize: 18, fontWeight: "800" },
  range: { color: c.brandPrimary, fontWeight: "800", fontSize: 15, marginTop: 12, textAlign: "center" },
}));
