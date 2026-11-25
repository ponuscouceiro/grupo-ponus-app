import React from "react";
import { Redirect } from "expo-router";
import { useAuth } from "@/src/auth";
import { TabsLayout } from "@/src/components/TabsLayout";
import { Gradient, Loader } from "@/src/components/ui";

export default function AdminLayout() {
  const { user, loading } = useAuth();
  if (loading)
    return (
      <Gradient>
        <Loader />
      </Gradient>
    );
  if (!user || user.role !== "admin") return <Redirect href="/" />;
  return (
    <TabsLayout
      tabs={[
        { name: "index", label: "Panel", icon: "view-dashboard", sf: "square.grid.2x2.fill" },
        { name: "drivers", label: "Personal", icon: "account-group", sf: "person.2.fill" },
        { name: "trucks", label: "Flota", icon: "truck", sf: "truck.box.fill" },
        { name: "checklists", label: "Checklist", icon: "clipboard-check-outline", sf: "checklist" },
        { name: "alerts", label: "Avisos", icon: "bell", sf: "bell.fill" },
      ]}
    />
  );
}
