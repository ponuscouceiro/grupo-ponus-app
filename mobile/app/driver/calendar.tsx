import React from "react";
import { TabScreen } from "@/src/components/TabScreen";
import { CalendarView } from "@/src/components/CalendarView";

export default function DriverCalendar() {
  return (
    <TabScreen testID="driver-calendar-screen" subtitle="Mi calendario">
      <CalendarView />
    </TabScreen>
  );
}
