import React, { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, useApi } from "@/src/api";
import { Btn, Chip, ChipRow, Field, Gradient, Header, SectionTitle, useToast } from "@/src/components/ui";
import { AttachmentPicker, Att } from "@/src/components/Attachments";
import { dmyToIso, fmtDate, todayISO } from "@/src/constants";

export default function IncidentNew() {
  const { truckId } = useLocalSearchParams<{ truckId?: string }>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const trucks = useApi<any[]>("/trucks?mine=true");
  const [tid, setTid] = useState(truckId ?? "");
  const [date, setDate] = useState(fmtDate(todayISO()));
  const [desc, setDesc] = useState("");
  const [atts, setAtts] = useState<Att[]>([]);
  const [busy, setBusy] = useState(false);
  // During an open shift the driver only receives his current truck: select it automatically
  const only = trucks.data?.length === 1 ? trucks.data[0].id : "";
  useEffect(() => {
    if (only) setTid(only);
  }, [only]);

  const submit = async () => {
    if (!tid) return toast("Selecciona el camión", "error");
    if (desc.trim().length < 3) return toast("Describe la incidencia", "error");
    const iso = dmyToIso(date);
    if (!iso) return toast("Fecha con formato DD/MM/AAAA", "error");
    setBusy(true);
    try {
      await api("/incidents", { method: "POST", body: { truck_id: tid, description: desc.trim(), date: iso, photo_ids: atts.map((a) => a.id) } });
      toast("Incidencia enviada al administrador");
      if (router.canGoBack()) router.back();
      else router.replace("/");
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Gradient testID="incident-new-screen">
      <Header title="Notificar incidencia" />
      <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <SectionTitle>Camión</SectionTitle>
        <ChipRow>
          {trucks.data?.map((t) => (
            <Chip key={t.id} testID={`incident-truck-${t.plate}`} label={t.plate} selected={tid === t.id} onPress={() => setTid(t.id)} />
          ))}
        </ChipRow>
        <Field label="Fecha (DD/MM/AAAA)" testID="incident-date-input" value={date} onChangeText={setDate} keyboardType="numbers-and-punctuation" />
        <Field label="¿Qué ha pasado?" testID="incident-description-input" value={desc} onChangeText={setDesc} multiline placeholder="Describe el daño o problema" />
        <SectionTitle>Fotos o archivos (opcional)</SectionTitle>
        <AttachmentPicker testID="incident-attachments" value={atts} onChange={setAtts} scope="incident" />
        <Btn testID="incident-submit-button" title="Enviar incidencia" icon="send" variant="danger" onPress={submit} loading={busy} big style={{ marginTop: 20 }} />
      </KeyboardAwareScrollView>
    </Gradient>
  );
}
