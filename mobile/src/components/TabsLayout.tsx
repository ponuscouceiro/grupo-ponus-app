import React from "react";
import { Platform } from "react-native";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NativeTabs } from "expo-router/unstable-native-tabs";
import { Icon } from "@/src/components/ui";
import { usesNativeTabs } from "@/src/navigation";
import { useTheme } from "@/src/theme";

export type TabDef = { name: string; label: string; icon: React.ComponentProps<typeof Icon>["name"]; sf: string };

export function TabsLayout({ tabs }: { tabs: TabDef[] }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  if (usesNativeTabs) {
    return (
      <NativeTabs tintColor={colors.brandPrimary}>
        {tabs.map((t) => (
          <NativeTabs.Trigger key={t.name} name={t.name}>
            <NativeTabs.Trigger.Icon sf={t.sf as any} />
            <NativeTabs.Trigger.Label>{t.label}</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
        ))}
      </NativeTabs>
    );
  }
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brandPrimary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.border,
          // phones with on-screen back/home/recent buttons: keep the tabs above the system bar
          ...(Platform.OS === "web" ? { height: 64 } : { height: 60 + Math.max(insets.bottom, 8), paddingBottom: Math.max(insets.bottom, 8), paddingTop: 6 }),
        },
        tabBarItemStyle: { alignSelf: "center" },
        tabBarLabelStyle: { fontSize: 12, fontWeight: "700" },
      }}
    >
      {tabs.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{ title: t.label, tabBarButtonTestID: `tab-${t.name}`, tabBarIcon: ({ color, size }) => <Icon name={t.icon} size={size} color={color} /> }}
        />
      ))}
    </Tabs>
  );
}
