import React from "react";
import { router } from "expo-router";
import { Btn } from "@/src/components/ui";
import { TabScreen } from "@/src/components/TabScreen";
import { TruckList } from "@/src/components/TruckList";

export default function AdminTrucks() {
  return (
    <TabScreen testID="admin-trucks-screen" subtitle="Flota">
      <Btn testID="add-truck-button" title="Añadir camión" icon="truck-plus" onPress={() => router.push("/truck-form")} style={{ marginBottom: 16 }} />
      <TruckList />
    </TabScreen>
  );
}
