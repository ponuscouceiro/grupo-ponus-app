import React from "react";
import { router, useLocalSearchParams } from "expo-router";
import { useApi } from "@/src/api";
import { Gradient, Header, IconBtn } from "@/src/components/ui";
import { StackScroll } from "@/src/components/TabScreen";
import { CalendarView } from "@/src/components/CalendarView";
import { DisciplineStatus } from "@/src/components/DisciplineStatus";
import { fullName } from "@/src/constants";

export default function EmployeeDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useApi<any>(`/users/${id}`);
  return (
    <Gradient testID="employee-detail-screen">
      <Header title={fullName(q.data) || "Chófer"} right={<IconBtn testID="employee-edit-button" icon="account-edit" onPress={() => router.push(`/user-form?id=${id}`)} />} />
      <StackScroll>
        <CalendarView userId={id} admin />
        <DisciplineStatus userId={id} />
      </StackScroll>
    </Gradient>
  );
}
