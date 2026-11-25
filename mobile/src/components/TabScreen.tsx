import React from "react";
import { RefreshControl, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Gradient, TabHeader } from "@/src/components/ui";
import { usesNativeTabs } from "@/src/navigation";
import { useTheme } from "@/src/theme";

/** Root for every tab screen: gradient, sticky brand header, scroll content with correct bottom spacing. */
export function TabScreen({ subtitle, right, children, onRefresh, testID }: { subtitle: string; right?: React.ReactNode; children: React.ReactNode; onRefresh?: () => void; testID: string }) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  return (
    <Gradient testID={testID}>
      <TabHeader subtitle={subtitle} right={right} />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: bottomChrome + 24 }}
        refreshControl={onRefresh ? <RefreshControl refreshing={false} onRefresh={onRefresh} tintColor={colors.onSurface} /> : undefined}
      >
        {children}
      </ScrollView>
    </Gradient>
  );
}

/** Root for stack (non-tab) screens. */
export function StackScroll({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }}>{children}</ScrollView>;
}
