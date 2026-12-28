import React, { useEffect, useState } from "react";
import { Image, KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { router } from "expo-router";
import { useAuth } from "@/src/auth";
import { useCompany } from "@/src/company";
import { authUrl } from "@/src/api";
import { Brand, Btn, Field, Gradient, Loader, useToast } from "@/src/components/ui";
import { makeStyles } from "@/src/theme";

export default function LoginScreen() {
  const s = useStyles();
  const { user, loading, login } = useAuth();
  const { company } = useCompany();
  const toast = useToast();
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(function() { if (!loading && user) router.replace(user.role === "admin" ? "/admin" : "/driver"); }, [loading, user]);
  if (loading || user) return <Gradient><Loader /></Gradient>;

  const submit = async function() {
    if (!username.trim() || !pin.trim()) return toast("Introduce usuario y PIN", "error");
    setBusy(true);
    try {
      const u = await login(username.trim(), pin.trim());
      router.replace(u.role === "admin" ? "/admin" : "/driver");
    } catch (e: any) { toast(e.message || "Error al iniciar sesión", "error"); } finally { setBusy(false); }
  };

  const logoSrc = company.logo_url ? { uri: company.logo_url.startsWith("http") || company.logo_url.startsWith("data:") ? company.logo_url : authUrl(company.logo_url) } : require("@/assets/images/logo.png");

  return (
    <Gradient testID="login-screen">
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          <View style={s.top}>
            <Image testID="login-logo" source={logoSrc} style={s.logo} resizeMode="contain" />
            <Brand size={32} />
            <Text style={s.tag}>{company.tagline || "Gestión de flota y personal"}</Text>
          </View>
          <View style={s.card}>
            <Field testID="login-username-input" label="Usuario" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} placeholder="Ej: grupoponus" />
            <Field testID="login-pin-input" label="PIN" value={pin} onChangeText={setPin} keyboardType="number-pad" secureTextEntry maxLength={8} placeholder="••••" />
            <Btn testID="login-submit-button" title="Entrar" icon="login" loading={busy} onPress={submit} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Gradient>
  );
}

const useStyles = makeStyles(function(c) { return {
  scroll: { flexGrow: 1, justifyContent: "center", padding: 20, gap: 24 },
  top: { alignItems: "center", gap: 8 },
  logo: { width: 120, height: 120, borderRadius: 24, marginBottom: 4 },
  tag: { color: c.onSurfaceSecondary, fontSize: 16, fontWeight: "600", textAlign: "center" },
  card: { backgroundColor: c.surface, borderRadius: 24, padding: 20, gap: 4 },
}; });
