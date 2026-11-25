import React from "react";
import { Redirect } from "expo-router";
import { useAuth } from "@/src/auth";
import { TabsLayout } from "@/src/components/TabsLayout";
import { Gradient, Loader } from "@/src/components/ui";

export default function DriverLayout() {
  const { user, loading } = useAuth();
  if (loading)
    return (
      <Gradient>
        <Loader />
      </Gradient>
    );
  if (!user) return <Redirect href="/" />;
  if (user.can_clock === false) return <Redirect href="/admin" />;
  return (
    <TabsLayout
      tabs={[
        { name: "index", label: "Fichar", icon: "clock-check-outline", sf: "clock.badge.checkmark" },
        { name: "calendar", label: "Calendario", icon: "calendar-month", sf: "calendar" },
        { name: "trucks", label: "Camiones", icon: "truck", sf: "truck.box.fill" },
        { name: "phones", label: "Teléfonos", icon: "phone", sf: "phone.fill" },
      ]}
    />
  );
}
