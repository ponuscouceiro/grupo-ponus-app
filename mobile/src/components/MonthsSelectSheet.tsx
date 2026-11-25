import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Btn, IconBtn, Sheet } from "@/src/components/ui";
import { RouteOptions } from "@/src/components/RouteOptions";
import { NO_EXTRAS, type RouteOpts } from "@/src/pdf";
import { MONTHS } from "@/src/constants";
import { makeStyles, useTheme } from "@/src/theme";

/** Year + multi-month picker used before generating a PDF. `initial` is YYYY-MM preselected on open. */
export function MonthsSelectSheet({
  visible,
  onClose,
  initial,
  loading,
  onConfirm,
  title = "Imprimir / descargar",
  hint,
  fuelOption,
}: {
  visible: boolean;
  onClose: () => void;
  initial: string;
  loading: boolean;
  onConfirm: (months: string[], opts: RouteOpts) => void;
  title?: string;
  hint?: (n: number) => string;
  /** Show the route sheet choices: fuel costs and pallets (both off by default). */
  fuelOption?: boolean;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  const [year, setYear] = useState(Number(initial.slice(0, 4)));
  const [sel, setSel] = useState<number[]>([]);
  const [opts, setOpts] = useState<RouteOpts>(NO_EXTRAS);
  useEffect(() => {
    if (visible) {
      setOpts(NO_EXTRAS);
      setYear(Number(initial.slice(0, 4)));
      setSel([Number(initial.slice(5, 7))]);
    }
  }, [visible, initial]);
  const toggle = (m: number) => setSel((p) => (p.includes(m) ? p.filter((x) => x !== m) : [...p, m].sort((a, b) => a - b)));
  const text = hint ? hint(sel.length) : sel.length > 1 ? `${sel.length} meses en una sola hoja horizontal` : sel.length === 1 ? "1 mes con detalle completo" : "Ningún mes seleccionado";

  return (
    <Sheet visible={visible} onClose={onClose} title={title} testID="print-months-sheet">
      <View style={s.nav}>
        <IconBtn testID="print-prev-year" icon="chevron-left" onPress={() => setYear(year - 1)} />
        <Text style={s.year}>{year}</Text>
        <IconBtn testID="print-next-year" icon="chevron-right" onPress={() => setYear(year + 1)} />
      </View>
      <View style={s.grid}>
        {MONTHS.map((name, i) => {
          const on = sel.includes(i + 1);
          return (
            <Pressable key={name} testID={`print-month-${i + 1}`} onPress={() => toggle(i + 1)} style={[s.cell, on && { backgroundColor: colors.brandPrimary }]}>
              <Text style={[s.cellText, on && { color: colors.onBrandPrimary }]}>{name}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={s.row}>
        <Btn testID="print-select-all" title="Todo el año" icon="calendar-check" variant="ghost" style={{ flex: 1 }} onPress={() => setSel(MONTHS.map((_, i) => i + 1))} />
        <Btn testID="print-select-none" title="Ninguno" icon="close" variant="ghost" style={{ flex: 1 }} onPress={() => setSel([])} />
      </View>
      <Text style={s.hint}>{text}</Text>
      {fuelOption && <RouteOptions value={opts} onChange={setOpts} />}
      <Btn
        testID="print-confirm-button"
        title="Generar PDF"
        icon="file-pdf-box"
        loading={loading}
        disabled={!sel.length}
        onPress={() => onConfirm(sel.map((m) => `${year}-${String(m).padStart(2, "0")}`), opts)}
      />
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  year: { color: c.onSurface, fontSize: 20, fontWeight: "800" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  cell: { width: "31%", minHeight: 48, borderRadius: 14, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  cellText: { color: c.onSurface, fontWeight: "700" },
  row: { flexDirection: "row", gap: 8, marginBottom: 12 },
  hint: { color: c.onSurfaceSecondary, fontSize: 15, marginBottom: 12 },
}));
