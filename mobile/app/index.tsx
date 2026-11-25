import React, { useState } from "react";
import { Image, Text, View } from "react-native";
import { Redirect } from "expo-router";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/src/auth";
import { Btn, Field, Gradient, Loader } from "@/src/components/ui";
import { makeStyles } from "@/src/theme";

export default function Login() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { user, loading, login } = useAuth();
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (loading)
    return (
      <Gradient>
        <View style={{ flex: 1, justifyContent: "center" }}>
          <Loader />
        </View>
      </Gradient>
    );
  if (user) return <Redirect href={user.role === "admin" ? "/admin" : "/driver"} />;

  const submit = async () => {
    setError("");
    if (!username.trim() || !/^\d{4,6}$/.test(pin)) {
      setError("Introduce tu usuario y un PIN de 4 a 6 dígitos");
      return;
    }
    setBusy(true);
    try {
      await login(username.trim(), pin);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Gradient testID="login-screen">
      <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={[s.wrap, { paddingTop: insets.top + 48, paddingBottom: insets.bottom + 24 }]} keyboardShouldPersistTaps="handled">
        <Image testID="login-logo" source={require("@/assets/images/logo.png")} style={s.logo} resizeMode="contain" accessibilityLabel="Grupo Ponus" />
        <Text style={s.tag} numberOfLines={2}>
          Gestión de flota y personal
        </Text>

        <View style={s.form}>
          <Field label="Usuario o teléfono" testID="login-username-input" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} placeholder="tu usuario" />
          <Field label="PIN" testID="login-pin-input" value={pin} onChangeText={setPin} keyboardType="number-pad" secureTextEntry maxLength={6} placeholder="••••" onSubmitEditing={submit} returnKeyType="go" />
          {!!error && (
            <Text testID="login-error" style={s.error}>
              {error}
            </Text>
          )}
          <Btn testID="login-submit-button" title="Entrar" icon="login" onPress={submit} loading={busy} big />
        </View>
        <Text style={s.foot}>Tu PIN es personal. Lo facilita el administrador.</Text>
      </KeyboardAwareScrollView>
    </Gradient>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { paddingHorizontal: 24, alignItems: "center", flexGrow: 1 },
  logo: { width: "100%", maxWidth: 320, aspectRatio: 574 / 259, borderRadius: 24, marginBottom: 8 },
  tag: { color: c.muted, fontSize: 16, fontWeight: "600", marginTop: 6, width: "100%", textAlign: "center" },
  form: { width: "100%", maxWidth: 420, marginTop: 40 },
  error: { color: c.onError, backgroundColor: c.error, padding: 12, borderRadius: 12, marginBottom: 12, fontWeight: "700" },
  foot: { color: c.muted, fontSize: 13, marginTop: 24, textAlign: "center", width: "100%" },
}));
