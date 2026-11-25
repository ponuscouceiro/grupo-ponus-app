import React from "react";
import { DriverCalendarView } from "@/components/DriverCalendarView";

export default function DriverCalendarTab() {
  return (
    <div data-testid="driver-calendar-screen">
      <h1 className="mb-4 flex items-center gap-2 text-xl font-black text-ponus-navy">
        <span className="h-6 w-1.5 rounded-full bg-ponus-gold" /> Mi calendario
      </h1>
      <DriverCalendarView />
    </div>
  );
}
