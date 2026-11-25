import { QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { LogBox, StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";

import { ErrorBoundary } from "@/src/components/error-boundary";
import { queryClient } from "@/src/query-client";
import { AuthProvider, useAuth } from "@/src/auth";
import { Gradient, Loader, ToastProvider } from "@/src/components/ui";
import { colors } from "@/src/theme";
import { AlertWatcher } from "@/src/components/AlertWatcher";
import { DisciplineSign } from "@/src/components/DisciplineSign";

LogBox.ignoreAllLogs(true);

/** Waits for the saved session before mounting screens, so no request goes out without the token. */
function AuthGate() {
  const { loading, user } = useAuth();
  return (
    <>
      <StatusBar style="light" />
      {loading ? (
        <Gradient>
          <Loader />
        </Gradient>
      ) : user && !user.discipline_signed ? (
        <DisciplineSign />
      ) : (
        <>
          <AlertWatcher />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.gradientTop } }} />
        </>
      )}
    </>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <KeyboardProvider>
            <AuthProvider>
              <ToastProvider>
                <AuthGate />
              </ToastProvider>
            </AuthProvider>
          </KeyboardProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
