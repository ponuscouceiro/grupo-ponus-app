import React from "react";
import { Gradient, Header } from "@/src/components/ui";
import { StackScroll } from "@/src/components/TabScreen";
import { Directory } from "@/src/components/Directory";

export default function Phones() {
  return (
    <Gradient testID="phones-screen">
      <Header title="Teléfonos de la empresa" />
      <StackScroll>
        <Directory />
      </StackScroll>
    </Gradient>
  );
}
