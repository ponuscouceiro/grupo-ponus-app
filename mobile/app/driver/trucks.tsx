import React from "react";
import { TabScreen } from "@/src/components/TabScreen";
import { TruckList } from "@/src/components/TruckList";

export default function DriverTrucks() {
  return (
    <TabScreen testID="driver-trucks-screen" subtitle="Camiones">
      <TruckList mine />
    </TabScreen>
  );
}
