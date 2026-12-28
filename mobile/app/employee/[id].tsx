import React from "react";
import { Linking, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { authUrl, useApi } from "@/src/api";
import { Btn, Card, Gradient, Header, Icon, IconBtn, SectionTitle } from "@/src/components/ui";
import { StackScroll } from "@/src/components/TabScreen";
import { CalendarView } from "@/src/components/CalendarView";
import { DisciplineStatus } from "@/src/components/DisciplineStatus";
import { fullName } from "@/src/constants";
import { useTheme } from "@/src/theme";

export default function EmployeeDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const q = useApi<any>(`/users/${id}`);
  const annQ = useApi<any[]>(`/users/${id}/announcements`);
  return (
    <Gradient testID="employee-detail-screen">
      <Header title={fullName(q.data) || "Chófer"} right={<IconBtn testID="employee-edit-button" icon="account-edit" onPress={function() { router.push(`/user-form?id=${id}`); }} />} />
      <StackScroll>
        <CalendarView userId={id} admin />
        <DisciplineStatus userId={id} />
        <SectionTitle>Comunicados firmados</SectionTitle>
        {!(annQ.data ?? []).length ? (
          <Card><Text style={{ color: colors.muted, fontSize: 14 }}>Sin comunicados firmados</Text></Card>
        ) : (
          <View style={{ gap: 8 }}>
            {(annQ.data ?? []).map(function(item: any) { return (
              <Card key={item.announcement_id} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Icon name="check-decagram" size={22} color={colors.success} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.onSurface, fontSize: 15, fontWeight: "800" }}>{item.announcement_title || "Comunicado"}</Text>
                  <Text style={{ color: colors.muted, fontSize: 13 }}>{item.signed_at} · DNI {item.dni}</Text>
                </View>
                <Btn title="PDF" icon="file-pdf-box" variant="secondary" onPress={function() { Linking.openURL(authUrl(item.file_id)); }} />
              </Card>
            ); })}
          </View>
        )}
      </StackScroll>
    </Gradient>
  );
}
