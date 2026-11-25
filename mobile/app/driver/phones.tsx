import React from "react";
import { TabScreen } from "@/src/components/TabScreen";
import { Directory } from "@/src/components/Directory";

export default function DriverPhones() {
  return (
    <TabScreen testID="driver-phones-screen" subtitle="Teléfonos de la empresa">
      <Directory />
    </TabScreen>
  );
}
