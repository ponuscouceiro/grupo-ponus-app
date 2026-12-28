import React, { useState } from "react";
import { Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, useApi } from "@/src/api";
import { Btn, Card, Chip, ChipRow, Empty, Field, Gradient, Header, Icon, IconBtn, Loader, SectionTitle, useToast } from "@/src/components/ui";
import { makeStyles, useTheme } from "@/src/theme";

export default function Clients() {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const q = useApi<any[]>("/clients");
  const [editId, setEditId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [cif, setCif] = useState("");
  const [trackHours, setTrackHours] = useState(true);
  const [busy, setBusy] = useState(false);

  const reset = function() { setEditId(null); setName(""); setCif(""); setTrackHours(true); };

  const save = async function() {
    if (!name.trim()) return toast("Escribe el nombre de la empresa", "error");
    setBusy(true);
    try {
      await api(editId ? `/clients/${editId}` : "/clients", { method: editId ? "PUT" : "POST", body: JSON.stringify({ name: name.trim(), cif: cif.trim(), track_hours: trackHours }) });
      toast(editId ? "Empresa actualizada" : "Empresa añadida");
      reset();
      q.reload();
    } catch (e: any) { toast(e.message, "error"); } finally { setBusy(false); }
  };

  const remove = async function(id: string) {
    try { await api(`/clients/${id}`, { method: "DELETE" }); toast("Empresa eliminada de la lista"); if (editId === id) reset(); q.reload(); } catch (e: any) { toast(e.message, "error"); }
  };

  return (
    <Gradient testID="clients-screen">
      <Header title="Empresas cliente" />
      <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <Card>
          <Text style={s.title}>{editId ? "Editar empresa" : "Nueva empresa"}</Text>
          <Field label="Nombre de la empresa" testID="client-name-input" value={name} onChangeText={setName} placeholder="Ej. Transportes Pérez S.L." />
          <Field label="CIF (opcional)" testID="client-cif-input" value={cif} onChangeText={setCif} autoCapitalize="characters" />
          <Text style={s.optLabel}>¿Guarda registro horario?</Text>
          <ChipRow>
            <Chip testID="client-track-yes" label="Sí, guarda horario" selected={trackHours} onPress={function() { setTrackHours(true); }} />
            <Chip testID="client-track-no" label="No guardar horario" selected={!trackHours} onPress={function() { setTrackHours(false); }} />
          </ChipRow>
          <Btn testID="client-save-button" title={editId ? "Guardar cambios" : "Añadir empresa"} icon="content-save" onPress={save} loading={busy} />
          {editId && <Btn testID="client-cancel-edit-button" title="Cancelar" variant="ghost" onPress={reset} style={{ marginTop: 8 }} />}
        </Card>
        <SectionTitle>{`Empresas (${q.data?.length ?? 0})`}</SectionTitle>
        {q.loading && !q.data ? <Loader /> : !q.data?.length ? (
          <Empty icon="domain" text="Sin empresas. Los chóferes podrán fichar sin elegir empresa." testID="clients-empty" />
        ) : (
          <View style={{ gap: 10 }}>
            {q.data.map(function(c) { return (
              <Card key={c.id} testID={`client-card-${c.id}`} style={s.row}>
                <View style={s.icon}><Icon name="domain" size={22} color={colors.onBrandSecondary} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.name}>{c.name}</Text>
                  <Text style={s.sub}>{[c.cif ? `CIF ${c.cif}` : "", c.track_hours === false ? "Sin registro horario" : "Guarda horario"].filter(Boolean).join(" · ")}</Text>
                </View>
                <IconBtn testID={`client-edit-${c.id}`} icon="pencil" onPress={function() { setEditId(c.id); setName(c.name); setCif(c.cif ?? ""); setTrackHours(c.track_hours !== false); }} />
                <IconBtn testID={`client-delete-${c.id}`} icon="trash-can-outline" onPress={function() { remove(c.id); }} />
              </Card>
            ); })}
          </View>
        )}
      </KeyboardAwareScrollView>
    </Gradient>
  );
}

const useStyles = makeStyles(function(c) { return {
  title: { color: c.onSurface, fontSize: 17, fontWeight: "800", marginBottom: 12 },
  optLabel: { color: c.onSurfaceTertiary, fontSize: 13, fontWeight: "800", textTransform: "uppercase", marginBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12 },
  icon: { width: 44, height: 44, borderRadius: 14, backgroundColor: c.brandSecondary, alignItems: "center", justifyContent: "center" },
  name: { color: c.onSurface, fontSize: 16, fontWeight: "800" },
  sub: { color: c.muted, fontSize: 13, marginTop: 2 },
}; });
