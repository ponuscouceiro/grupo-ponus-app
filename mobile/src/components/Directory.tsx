import React from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { useApi } from "@/src/api";
import { Card, Empty, Icon, Loader } from "@/src/components/ui";
import { makeStyles, useTheme } from "@/src/theme";
import { fullName } from "@/src/constants";

/** Company phone list, generated automatically from the users created by the admin. */
export function Directory() {
  const s = useStyles();
  const { colors } = useTheme();
  const q = useApi<any[]>("/directory");
  if (q.loading && !q.data) return <Loader />;
  if (!q.data?.length) return <Empty icon="phone-off" text="Sin teléfonos" />;
  return (
    <View style={{ gap: 10 }}>
      {q.data.map((u) => (
        <Card key={u.id} style={s.row} testID={`directory-item-${u.id}`}>
          <View style={s.avatar}>
            <Text style={s.initials}>{(u.name?.[0] ?? "") + (u.surname?.[0] ?? "")}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.name}>{fullName(u)}</Text>
            <Text style={s.sub}>
              {u.position || (u.role === "admin" ? "Administración" : "Chófer")} · {u.phone || "Sin teléfono"}
            </Text>
          </View>
          {!!u.phone && (
            <Pressable testID={`directory-call-${u.id}`} onPress={() => Linking.openURL(`tel:${u.phone}`)} style={s.call}>
              <Icon name="phone" size={22} color={colors.onSuccess} />
            </Pressable>
          )}
        </Card>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12 },
  avatar: { width: 46, height: 46, borderRadius: 14, backgroundColor: c.brandSecondary, alignItems: "center", justifyContent: "center" },
  initials: { color: c.onBrandSecondary, fontWeight: "900", fontSize: 16 },
  name: { color: c.onSurface, fontSize: 17, fontWeight: "800" },
  sub: { color: c.muted, fontSize: 14, marginTop: 2 },
  call: { width: 48, height: 48, borderRadius: 16, backgroundColor: c.success, alignItems: "center", justifyContent: "center" },
}));
