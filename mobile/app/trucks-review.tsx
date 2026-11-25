import React from "react";
import { Gradient, Header } from "@/src/components/ui";
import { StackScroll } from "@/src/components/TabScreen";
import { TruckList } from "@/src/components/TruckList";
import { JacksToReview } from "@/src/components/JacksToReview";

/** Dashboard "Camiones a revisar": only trucks with something expired or about to expire. */
export default function TrucksReview() {
  return (
    <Gradient testID="trucks-review-screen">
      <Header title="Camiones a revisar" />
      <StackScroll>
        <TruckList onlyAlert />
        <JacksToReview />
      </StackScroll>
    </Gradient>
  );
}
