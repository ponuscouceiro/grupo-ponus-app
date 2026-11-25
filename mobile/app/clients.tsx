import React, { useState } from "react";
import { Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, useApi } from "@/src/api";
import { Btn, Card, Empty, Field, Gradient, Header, Icon, IconBtn, Loader, SectionTitle, useToast } from "@/src/components/ui";
import { makeStyles, useTheme } from "@/src/theme";

/** Admin: companies the fleet works for. Drivers pick one when starting a shift. */
export default function Clients() {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const q = useApi<any[]>("/clients");
  const [editId, setEditId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [cif, setCif] = useState("");
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setEditId(null);
    setName("");
    setCif("");
  };
  const save = async () => {
    if (!name.trim()) return toast("Escribe el nombre de la empresa", "error");
    setBusy(true);
    try {
      await api(editId ? `/clients/${editId}` : "/clients", { method: editId ? "PUT" : "POST", body: { name, cif } });
      toast(editId ? "Empresa actualizada" : "Empresa añadida");
      reset();
      q.reload();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const remove = async (id: string) => {
    try {
      await api(`/clients/${id}`, { method: "DELETE" });
      toast("Empresa eliminada de la lista");
      if (editId === id) reset();
      q.reload();
    } catch (e: any) {
      toast(e.message, "error");
    }
  };

  return (
    <Gradient testID="clients-screen">
      <Header title="Empresas cliente" />
      <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <Card>
          <Text style={s.title}>{editId ? "Editar empresa" : "Nueva empresa"}</Text>
          <Field label="Nombre de la empresa" testID="client-name-input" value={name} onChangeText={setName} placeholder="Ej. Transportes Pérez S.L." />
          <Field label="CIF (opcional)" testID="client-cif-input" value={cif} onChangeText={setCif} autoCapitalize="characters" />
          <Btn testID="client-save-button" title={editId ? "Guardar cambios" : "Añadir empresa"} icon="content-save" onPress={save} loading={busy} />
          {editId && <Btn testID="client-cancel-edit-button" title="Cancelar" variant="ghost" onPress={reset} style={{ marginTop: 8 }} />}
        </Card>
        <SectionTitle>Empresas ({q.data?.length ?? 0})</SectionTitle>
        {q.loading && !q.data ? (
          <Loader />
        ) : !q.data?.length ? (
          <Empty icon="domain" text="Sin empresas. Los chóferes podrán fichar sin elegir empresa." testID="clients-empty" />
        ) : (
          <View style={{ gap: 10 }}>
            {q.data.map((c) => (
              <Card key={c.id} testID={`client-card-${c.id}`} style={s.row}>
                <View style={s.icon}>
                  <Icon name="domain" size={22} color={colors.onBrandSecondary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.name}>{c.name}</Text>
                  {!!c.cif && <Text style={s.sub}>CIF {c.cif}</Text>}
                </View>
                <IconBtn
                  testID={`client-edit-${c.id}`}
                  icon="pencil"
                  onPress={() => {
                    setEditId(c.id);
                    setName(c.name);
                    setCif(c.cif ?? "");
                  }}
                />
                <IconBtn testID={`client-delete-${c.id}`} icon="trash-can-outline" onPress={() => remove(c.id)} />
              </Card>
            ))}
          </View>
        )}
      </KeyboardAwareScrollView>
    </Gradient>
  );
}

const useStyles = makeStyles((c) => ({
  title: { color: c.onSurface, fontSize: 17, fontWeight: "800", marginBottom: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12 },
  icon: { width: 44, height: 44, borderRadius: 14, backgroundColor: c.brandSecondary, alignItems: "center", justifyContent: "center" },
  name: { color: c.onSurface, fontSize: 16, fontWeight: "800" },
  sub: { color: c.muted, fontSize: 13, marginTop: 2 },
}));
