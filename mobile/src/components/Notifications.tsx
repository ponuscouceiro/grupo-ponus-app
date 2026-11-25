import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { api } from "@/src/api";
import { useAuth } from "@/src/auth";
import { fmtDateTime } from "@/src/constants";
import { Btn, Icon, useToast } from "@/src/components/ui";
import { makeStyles, useTheme } from "@/src/theme";

const ICON: Record<string, any> = { request: "calendar-account", incident: "alert-octagon", info: "information", expiry: "calendar-alert", jack: "dolly", checklist: "clipboard-check-outline", truck_date: "calendar-edit" };

/** Screen opened when a notification is tapped (stored link, or derived from its type for older notifications). */
export function targetOf(n: any, admin: boolean): string | null {
  if (n.link) return n.link;
  if (!n.ref) return null;
  switch (n.kind) {
    case "checklist":
      return admin ? `/checklist/${n.ref}` : null;
    case "expiry":
    case "truck_date":
      return `/truck/${n.ref}`;
    case "jack":
      return `/jack/${n.ref}`;
    case "request":
      return admin ? "/admin/alerts?tab=requests" : "/driver/calendar";
    case "incident":
      return admin ? `/admin/alerts?tab=incidents&open=${n.ref}` : "/driver/trucks";
    default:
      return null;
  }
}

export function NotificationsList({ items, onChanged, onNavigate }: { items: any[]; onChanged: () => void; onNavigate?: () => void }) {
  const s = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState("");

  const openTarget = (n: any) => {
    const to = targetOf(n, user?.role === "admin");
    api(`/notifications/${n.id}/read`, { method: "POST" }).then(onChanged).catch(() => {});
    if (!to) return;
    onNavigate?.();
    router.push(to as any);
  };

  const remove = async (id: string) => {
    if (deleting) return;
    setDeleting(id);
    try {
      await api(`/notifications/${id}`, { method: "DELETE" });
      onChanged();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setDeleting("");
    }
  };
  const clearAll = async () => {
    setBusy(true);
    try {
      await api("/notifications/read-all", { method: "POST" });
      await api("/notifications", { method: "DELETE" });
      toast("Notificaciones borradas");
      onChanged();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  if (!items.length) return <Text style={s.sub}>Sin notificaciones.</Text>;
  return (
    <View style={{ gap: 8 }}>
      <Btn testID="notifications-clear-all-button" title="Borrar todas" icon="delete-sweep-outline" variant="ghost" onPress={clearAll} loading={busy} />
      {items.map((n) => (
        <Pressable key={n.id} onPress={() => openTarget(n)} style={[s.item, !n.read && { borderColor: colors.brandPrimary }]} testID={`notification-${n.id}`}>
          <Icon name={ICON[n.kind] ?? "bell"} size={22} color={n.kind === "incident" ? colors.error : colors.brandPrimary} />
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{n.title}</Text>
            <Text style={s.sub}>{n.body}</Text>
            <Text style={s.time}>{fmtDateTime(n.created_at)}</Text>
          </View>
          <Pressable testID={`notification-delete-${n.id}`} onPress={() => remove(n.id)} hitSlop={8} style={s.del}>
            <Icon name="trash-can-outline" size={22} color={colors.muted} />
          </Pressable>
        </Pressable>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  item: { flexDirection: "row", gap: 10, padding: 12, borderRadius: 16, backgroundColor: c.surfaceTertiary, borderWidth: 1.5, borderColor: "transparent" },
  title: { color: c.onSurface, fontWeight: "800", fontSize: 15 },
  sub: { color: c.onSurfaceSecondary, fontSize: 14, marginTop: 2 },
  time: { color: c.muted, fontSize: 12, marginTop: 4 },
  del: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
}));
