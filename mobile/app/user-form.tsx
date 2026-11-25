import React, { useEffect, useState } from "react";
import { Switch, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/src/api";
import { Btn, Chip, Field, Gradient, Header, Loader, useToast } from "@/src/components/ui";
import { useAuth } from "@/src/auth";
import { confirmAction } from "@/src/confirm";
import { makeStyles, useTheme } from "@/src/theme";

const EMPTY = { username: "", name: "", surname: "", phone: "", email: "", dni: "", position: "Chófer", role: "driver", pin: "" };

export default function UserForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [f, setF] = useState<Record<string, string>>(EMPTY);
  const [active, setActive] = useState(true);
  const [canClock, setCanClock] = useState(true);
  const [loading, setLoading] = useState(!!id);
  const [busy, setBusy] = useState(false);
  const { user: me } = useAuth();

  const remove = async () => {
    const name = `${f.name} ${f.surname}`.trim();
    if (!(await confirmAction("Borrar usuario", `Se borrarán para siempre ${name}, su teléfono, jornadas, calendario, solicitudes, incidencias, checklists y archivos. No se puede deshacer.`))) return;
    setBusy(true);
    try {
      await api(`/users/${id}`, { method: "DELETE" });
      toast("Usuario borrado con todos sus datos");
      router.replace("/admin/drivers");
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (!id) return;
    api(`/users/${id}`).then((u) => {
      setF({ ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, u[k] ?? ""])), pin: "" });
      setActive(u.active);
      setCanClock(u.can_clock !== false);
      setLoading(false);
    });
  }, [id]);

  const set = (k: string) => (v: string) => setF({ ...f, [k]: v });
  const save = async () => {
    if (!f.username.trim() || !f.name.trim()) return toast("Usuario y nombre son obligatorios", "error");
    if ((!id || f.pin) && !/^\d{4,6}$/.test(f.pin)) return toast("El PIN debe tener 4 a 6 dígitos", "error");
    setBusy(true);
    try {
      await api(id ? `/users/${id}` : "/users", { method: id ? "PUT" : "POST", body: { ...f, pin: f.pin || null, active, can_clock: f.role !== "admin" || canClock } });
      toast(id ? "Usuario actualizado" : `Usuario creado. PIN: ${f.pin}`);
      if (router.canGoBack()) router.back();
      else router.replace("/admin/drivers");
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Gradient testID="user-form-screen">
      <Header title={id ? "Editar usuario" : "Nuevo usuario"} />
      {loading ? (
        <Loader />
      ) : (
        <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
          <Text style={s.label}>ROL</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
            <Chip testID="user-role-driver" label="Chófer" selected={f.role === "driver"} onPress={() => setF({ ...f, role: "driver" })} />
            <Chip
              testID="user-role-admin"
              label="Administrador (también puede fichar)"
              selected={f.role === "admin" && canClock}
              onPress={() => {
                setF({ ...f, role: "admin" });
                setCanClock(true);
              }}
            />
            <Chip
              testID="user-role-office"
              label="Solo administrador (no ficha)"
              selected={f.role === "admin" && !canClock}
              onPress={() => {
                setF({ ...f, role: "admin" });
                setCanClock(false);
              }}
            />
          </View>
          <Field label="Usuario de acceso" testID="user-username-input" value={f.username} onChangeText={set("username")} autoCapitalize="none" placeholder="alejandro" />
          <Field label="Nombre" testID="user-name-input" value={f.name} onChangeText={set("name")} />
          <Field label="Apellidos" testID="user-surname-input" value={f.surname} onChangeText={set("surname")} />
          <Field label="Teléfono (aparece en la lista)" testID="user-phone-input" value={f.phone} onChangeText={set("phone")} keyboardType="phone-pad" />
          <Field label="Email" testID="user-email-input" value={f.email} onChangeText={set("email")} keyboardType="email-address" autoCapitalize="none" />
          <Field label="DNI" testID="user-dni-input" value={f.dni} onChangeText={set("dni")} autoCapitalize="characters" />
          <Field label="Puesto" testID="user-position-input" value={f.position} onChangeText={set("position")} />
          <Field
            label={id ? "Nuevo PIN (dejar vacío para mantener)" : "PIN personal (4-6 dígitos)"}
            testID="user-pin-input"
            value={f.pin}
            onChangeText={set("pin")}
            keyboardType="number-pad"
            maxLength={6}
          />
          {!!id && (
            <View style={s.switchRow}>
              <Text style={s.switchText}>Usuario activo</Text>
              <Switch testID="user-active-switch" value={active} onValueChange={setActive} trackColor={{ true: colors.success, false: colors.surfaceTertiary }} />
            </View>
          )}
          <Btn testID="user-save-button" title="Guardar usuario" icon="content-save" onPress={save} loading={busy} big />
          {!!id && id !== me?.id && (
            <Btn testID="user-delete-button" title="Borrar usuario y todos sus datos" icon="delete-outline" variant="danger" onPress={remove} style={{ marginTop: 12 }} />
          )}
        </KeyboardAwareScrollView>
      )}
    </Gradient>
  );
}

const useStyles = makeStyles((c) => ({
  label: { color: c.onSurfaceTertiary, fontSize: 13, fontWeight: "700" },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 16, minHeight: 48 },
  switchText: { color: c.onSurface, fontSize: 16, fontWeight: "700" },
}));
