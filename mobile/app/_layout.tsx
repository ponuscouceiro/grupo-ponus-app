import { useEffect, useState } from "react";
import { Platform, LogBox, StyleSheet, View } from "react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import { Stack, usePathname } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { ErrorBoundary } from "@/src/components/error-boundary";
import { queryClient } from "@/src/query-client";
import { api } from "@/src/api";
import { AuthProvider, useAuth } from "@/src/auth";
import { CompanyProvider, useCompany } from "@/src/company";
import { Gradient, Loader, ToastProvider } from "@/src/components/ui";
import { AlertWatcher } from "@/src/components/AlertWatcher";
import { DisciplineSign } from "@/src/components/DisciplineSign";

LogBox.ignoreAllLogs(true);

function AuthGate() {
  const { loading, user } = useAuth();
  const { palette } = useCompany();
  const pathname = usePathname();
  const [hasAnn, setHasAnn] = useState(false);
  const [deferred, setDeferred] = useState(false);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    setDeferred(false);
  }, [user?.id]);

  useEffect(() => {
    let active = true;
    if (!user || !user.discipline_signed || deferred) {
      setHasAnn(false);
      return;
    }
    api<any[]>("/announcements/pending")
      .then((list) => { if (active) setHasAnn(Array.isArray(list) && list.length > 0); })
      .catch(() => { if (active) setHasAnn(false); })
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [user?.id, user?.discipline_signed, pathname, deferred]);

  const blocked = !!user && (!user.discipline_signed || hasAnn);

  return (
    <View style={[styles.root, { backgroundColor: palette.gradientTop }]}>
      <View style={Platform.OS === "web" ? styles.webShell : styles.nativeShell}>
        <StatusBar style="light" />
        {loading || (user && checking) ? (
          <Gradient><Loader /></Gradient>
        ) : blocked ? (
          <DisciplineSign onAllSigned={() => setHasAnn(false)} onDefer={() => { setDeferred(true); setHasAnn(false); }} />
        ) : (
          <>
            <AlertWatcher />
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.gradientTop } }} />
          </>
        )}
      </View>
    </View>
  );
}

export default function RootLayout() {
  useEffect(() => {
    if (Platform.OS === "web" && typeof document !== "undefined") {
      const id = "mci-web-font";
      if (!document.getElementById(id)) {
        const style = document.createElement("style");
        style.id = id;
        style.textContent = `@font-face { font-family: "material-community"; src: url("/icons.ttf") format("truetype"); } @font-face { font-family: "MaterialDesignIcons"; src: url("/icons.ttf") format("truetype"); }`;
        document.head.appendChild(style);
      }
    }
  }, []);

  return (
    <GestureHandlerRootView style={styles.root}>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <KeyboardProvider>
            <CompanyProvider>
              <AuthProvider>
                <ToastProvider>
                  <AuthGate />
                </ToastProvider>
              </AuthProvider>
            </CompanyProvider>
          </KeyboardProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  nativeShell: { flex: 1 },
  webShell: { flex: 1, width: "100%", maxWidth: 1200, alignSelf: "center" },
});
