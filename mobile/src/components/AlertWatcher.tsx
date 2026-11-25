import { useEffect, useRef } from "react";
import { Alert, AppState, Linking, Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { api } from "@/src/api";
import { useAuth } from "@/src/auth";
import { targetOf } from "@/src/components/Notifications";

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
});

const POLL_MS = 30000;

/** Explain, then ask for permission (once more if allowed); offer Settings when blocked. */
async function ensurePermission(): Promise<boolean> {
  const p = await Notifications.getPermissionsAsync();
  if (p.granted) return true;
  if (!p.canAskAgain) return false;
  const go = await new Promise<boolean>((res) =>
    Alert.alert("Avisos con sonido", "Permite las notificaciones para que el móvil suene cuando llegue un aviso nuevo (solicitudes, incidencias, checklists…).", [
      { text: "Ahora no", style: "cancel", onPress: () => res(false) },
      { text: "Permitir", onPress: () => res(true) },
    ]),
  );
  if (!go) return false;
  const r = await Notifications.requestPermissionsAsync();
  if (!r.granted && !r.canAskAgain)
    Alert.alert("Notificaciones desactivadas", "Puedes activarlas en los ajustes del teléfono.", [
      { text: "Cerrar", style: "cancel" },
      { text: "Abrir ajustes", onPress: () => Linking.openSettings() },
    ]);
  return r.granted;
}

/**
 * While the app is open (or recently used) checks for new alerts every 30 s and shows a
 * local notification with sound for each new one. Does not work with the app fully closed.
 */
export function AlertWatcher() {
  const { user } = useAuth();
  const seen = useRef<string | null>(null);
  const allowed = useRef<boolean | null>(null);

  useEffect(() => {
    if (!user || Platform.OS === "web") return;
    if (Platform.OS === "android")
      Notifications.setNotificationChannelAsync("avisos", { name: "Avisos", importance: Notifications.AndroidImportance.HIGH, sound: "default", vibrationPattern: [0, 250, 250, 250] }).catch(() => {});
    seen.current = null;
    let stop = false;
    const check = async () => {
      if (AppState.currentState !== "active" && AppState.currentState !== "background") return;
      try {
        const r = await api<{ items: any[] }>("/notifications");
        const unread = r.items.filter((n) => !n.read);
        const latest = r.items[0]?.created_at ?? "";
        if (seen.current === null) {
          // first load: only remember where we are, don't ring for old alerts
          seen.current = latest;
          if (unread.length && allowed.current === null) allowed.current = await ensurePermission();
          return;
        }
        const fresh = unread.filter((n) => n.created_at > (seen.current ?? ""));
        seen.current = latest > (seen.current ?? "") ? latest : seen.current;
        if (!fresh.length || stop) return;
        if (allowed.current === null) allowed.current = await ensurePermission();
        if (!allowed.current) return;
        for (const n of fresh.slice(0, 3))
          await Notifications.scheduleNotificationAsync({
            content: { title: n.title, body: n.body, sound: true, data: { link: targetOf(n, user.role === "admin"), id: n.id } },
            trigger: Platform.OS === "android" ? { channelId: "avisos" } : null,
          });
      } catch {
        // offline: try again next round
      }
    };
    check();
    const t = setInterval(check, POLL_MS);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [user]);

  // tapping the phone notification opens the screen it refers to (incident, checklist…)
  useEffect(() => {
    if (!user || Platform.OS === "web") return;
    const go = (r: Notifications.NotificationResponse | null) => {
      const { link, id } = (r?.notification.request.content.data ?? {}) as { link?: string; id?: string };
      if (id) api(`/notifications/${id}/read`, { method: "POST" }).catch(() => {});
      if (link) router.push(link as any);
    };
    // app was closed and opened by tapping the notification
    Notifications.getLastNotificationResponseAsync()
      .then((r) => {
        if (r) {
          go(r);
          Notifications.clearLastNotificationResponseAsync().catch(() => {});
        }
      })
      .catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(go);
    return () => sub.remove();
  }, [user]);

  return null;
}
