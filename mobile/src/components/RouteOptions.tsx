import React from "react";
import { Text, View } from "react-native";
import { Chip, ChipRow } from "@/src/components/ui";
import type { RouteOpts } from "@/src/pdf";
import { makeStyles } from "@/src/theme";

/** Choices shown before printing a route sheet: fuel and pallets (off by default) and hours (on by default). */
export function RouteOptions({ value, onChange }: { value: RouteOpts; onChange: (v: RouteOpts) => void }) {
  const s = useStyles();
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={s.label}>COMBUSTIBLE (GASTO Y LITROS)</Text>
      <ChipRow>
        <Chip testID="route-fuel-without" label="Sin gasto ni litros" selected={!value.fuel} onPress={() => onChange({ ...value, fuel: false })} />
        <Chip testID="route-fuel-with" label="Con gasto y litros" selected={value.fuel} onPress={() => onChange({ ...value, fuel: true })} />
      </ChipRow>
      <Text style={[s.label, { marginTop: 8 }]}>PALETS</Text>
      <ChipRow>
        <Chip testID="route-pallets-without" label="Sin palets" selected={!value.pallets} onPress={() => onChange({ ...value, pallets: false })} />
        <Chip testID="route-pallets-with" label="Con palets" selected={value.pallets} onPress={() => onChange({ ...value, pallets: true })} />
      </ChipRow>
      <Text style={[s.label, { marginTop: 8 }]}>HORAS</Text>
      <ChipRow>
        <Chip testID="route-hours-without" label="Sin horas" selected={!value.hours} onPress={() => onChange({ ...value, hours: false })} />
        <Chip testID="route-hours-with" label="Con horas" selected={value.hours} onPress={() => onChange({ ...value, hours: true })} />
      </ChipRow>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  label: { color: c.onSurfaceTertiary, fontSize: 13, fontWeight: "700", marginBottom: 8 },
}));
