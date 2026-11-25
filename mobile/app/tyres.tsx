import React from "react";
import { Text, View } from "react-native";
import { Redirect, router } from "expo-router";
import { useApi } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Card, Empty, Gradient, Header, Icon, Loader } from "@/src/components/ui";
import { StackScroll } from "@/src/components/TabScreen";
import { makeStyles, useTheme } from "@/src/theme";

/** Neumáticos: every truck plate; tapping one opens its tyre observations (admin only). */
export default function Tyres() {
  const s = useStyles();
  const { colors } = useTheme();
  const { user } = useAuth();
  const q = useApi<any[]>("/trucks");
  if (user?.role !== "admin") return <Redirect href="/" />;
  return (
    <Gradient testID="tyres-screen">
      <Header title="Neumáticos" />
      <StackScroll>
        {q.loading && !q.data ? (
          <Loader />
        ) : !q.data?.length ? (
          <Empty icon="truck-outline" text="Todavía no hay camiones" />
        ) : (
          <View style={{ gap: 12 }}>
            {q.data.map((t) => (
              <Card key={t.id} testID={`tyres-truck-${t.plate}`} onPress={() => router.push({ pathname: "/tyres/[id]", params: { id: t.id, plate: t.plate } })} style={s.card}>
                <View style={[s.icon, { backgroundColor: colors.brandSecondary }]}>
                  <Icon name="tire" size={28} color={colors.onBrandSecondary} />
                </View>
                <Text style={s.plate}>{t.plate}</Text>
                <Icon name="chevron-right" size={26} color={colors.onSurface} />
              </Card>
            ))}
          </View>
        )}
      </StackScroll>
    </Gradient>
  );
}

const useStyles = makeStyles((c) => ({
  card: { flexDirection: "row", alignItems: "center", gap: 12 },
  icon: { width: 52, height: 52, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  plate: { color: c.onSurface, fontSize: 20, fontWeight: "900", letterSpacing: 1, flex: 1 },
}));
