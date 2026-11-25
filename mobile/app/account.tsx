import React, { useState } from "react";
import { Text } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Btn, Card, Field, Gradient, Header, SectionTitle, useToast } from "@/src/components/ui";
import { fullName } from "@/src/constants";
import { makeStyles } from "@/src/theme";

export default function Account() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user, logout } = useAuth();
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);

  const change = async () => {
    if (!/^\d{4,6}$/.test(next)) return toast("El nuevo PIN debe tener 4 a 6 dígitos", "error");
    setBusy(true);
    try {
      await api("/auth/pin", { method: "PUT", body: { current_pin: cur, new_pin: next } });
      toast("PIN cambiado");
      setCur("");
      setNext("");
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Gradient testID="account-screen">
      <Header title="Mi cuenta" />
      <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <Card>
          <Text style={s.name}>{fullName(user)}</Text>
          <Text style={s.sub}>@{user?.username} · {user?.role === "admin" ? "Administrador" : "Chófer"}</Text>
          <Text style={s.sub}>Tel: {user?.phone || "—"} · DNI: {user?.dni || "—"}</Text>
        </Card>
        <SectionTitle>Cambiar PIN</SectionTitle>
        <Field label="PIN actual" testID="account-current-pin-input" value={cur} onChangeText={setCur} keyboardType="number-pad" secureTextEntry maxLength={6} />
        <Field label="Nuevo PIN" testID="account-new-pin-input" value={next} onChangeText={setNext} keyboardType="number-pad" secureTextEntry maxLength={6} />
        <Btn testID="account-change-pin-button" title="Guardar nuevo PIN" icon="lock-reset" onPress={change} loading={busy} />
        <Btn testID="account-logout-button" title="Cerrar sesión" icon="logout" variant="ghost" onPress={logout} style={{ marginTop: 24 }} />
      </KeyboardAwareScrollView>
    </Gradient>
  );
}

const useStyles = makeStyles((c) => ({
  name: { color: c.onSurface, fontSize: 20, fontWeight: "900" },
  sub: { color: c.muted, fontSize: 14, marginTop: 4 },
}));
