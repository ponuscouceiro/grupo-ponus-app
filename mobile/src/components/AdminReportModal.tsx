import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useApi } from "@/src/api";
import { Btn, Chip, IconBtn, Sheet } from "@/src/components/ui";
import { RouteOptions } from "@/src/components/RouteOptions";
import { NO_EXTRAS, type RouteOpts } from "@/src/pdf";
import { MONTHS, fullName } from "@/src/constants";
import { makeStyles, useTheme } from "@/src/theme";

export type CustomReportFilter = {
  months: string[];
  opts: RouteOpts;
  driverIds: string[];
  truckPlates: string[];
  clientNames: string[];
};

export function AdminReportModal({
  visible,
  onClose,
  initial,
  loading,
  title = "Generador de informe a medida",
  showRouteOptions = false,
  onConfirm,
}: {
  visible: boolean;
  onClose: () => void;
  initial: string;
  loading: boolean;
  title?: string;
  showRouteOptions?: boolean;
  onConfirm: (filter: CustomReportFilter) => void;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  const usersQ = useApi<any[]>(visible ? "/users" : null);
  const trucksQ = useApi<any[]>(visible ? "/trucks" : null);
  const clientsQ = useApi<any[]>(visible ? "/clients" : null);

  const [year, setYear] = useState(Number(initial.slice(0, 4)));
  const [selMonths, setSelMonths] = useState<number[]>([Number(initial.slice(5, 7))]);
  const [opts, setOpts] = useState<RouteOpts>(NO_EXTRAS);
  const [selDrivers, setSelDrivers] = useState<string[]>([]);
  const [selTrucks, setSelTrucks] = useState<string[]>([]);
  const [selClients, setSelClients] = useState<string[]>([]);

  const drivers = (usersQ.data ?? []).filter((u) => u.active !== false);
  const trucks = trucksQ.data ?? [];
  const clients = clientsQ.data ?? [];

  useEffect(() => {
    if (visible) {
      setYear(Number(initial.slice(0, 4)));
      setSelMonths([Number(initial.slice(5, 7))]);
      setOpts(NO_EXTRAS);
    }
  }, [visible, initial]);

  useEffect(() => { if (visible && drivers.length) setSelDrivers(drivers.map((d) => d.id)); }, [visible, usersQ.data]);
  useEffect(() => { if (visible && trucks.length) setSelTrucks(trucks.map((t) => t.plate)); }, [visible, trucksQ.data]);
  useEffect(() => { if (visible && clients.length) setSelClients(clients.map((c) => c.name)); }, [visible, clientsQ.data]);

  const toggleItem = <T,>(list: T[], val: T, setList: (next: T[]) => void) =>
    setList(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);

  return (
    <Sheet visible={visible} onClose={onClose} title={title} testID="admin-custom-report-sheet">
      <View style={s.nav}>
        <IconBtn testID="rep-prev-year" icon="chevron-left" onPress={() => setYear(year - 1)} />
        <Text style={s.year}>{year}</Text>
        <IconBtn testID="rep-next-year" icon="chevron-right" onPress={() => setYear(year + 1)} />
      </View>
      <View style={s.grid}>
        {MONTHS.map((name, i) => {
          const on = selMonths.includes(i + 1);
          return (
            <Pressable key={name} testID={`rep-month-${i + 1}`} onPress={() => toggleItem(selMonths, i + 1, (v) => setSelMonths(v.sort((a, b) => a - b)))} style={[s.cell, on && { backgroundColor: colors.brandPrimary }]}>
              <Text style={[s.cellText, on && { color: colors.onBrandPrimary }]}>{name}</Text>
            </Pressable>
          );
        })}
      </View>

      {!!drivers.length && (
        <View style={s.block}>
          <View style={s.blockHead}>
            <Text style={s.label}>Chóferes ({selDrivers.length}/{drivers.length})</Text>
            <Pressable onPress={() => setSelDrivers(selDrivers.length === drivers.length ? [] : drivers.map((d) => d.id))}>
              <Text style={[s.link, { color: colors.brandPrimary }]}>{selDrivers.length === drivers.length ? "Ninguno" : "Todos"}</Text>
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
            {drivers.map((d) => <Chip key={d.id} testID={`rep-drv-${d.id}`} label={fullName(d)} selected={selDrivers.includes(d.id)} onPress={() => toggleItem(selDrivers, d.id, setSelDrivers)} />)}
          </ScrollView>
        </View>
      )}

      {!!trucks.length && (
        <View style={s.block}>
          <View style={s.blockHead}>
            <Text style={s.label}>Camiones ({selTrucks.length}/{trucks.length})</Text>
            <Pressable onPress={() => setSelTrucks(selTrucks.length === trucks.length ? [] : trucks.map((t) => t.plate))}>
              <Text style={[s.link, { color: colors.brandPrimary }]}>{selTrucks.length === trucks.length ? "Ninguno" : "Todos"}</Text>
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
            {trucks.map((t) => <Chip key={t.id} testID={`rep-trk-${t.plate}`} label={t.plate} selected={selTrucks.includes(t.plate)} onPress={() => toggleItem(selTrucks, t.plate, setSelTrucks)} />)}
          </ScrollView>
        </View>
      )}

      {!!clients.length && (
        <View style={s.block}>
          <View style={s.blockHead}>
            <Text style={s.label}>Empresas cliente ({selClients.length}/{clients.length})</Text>
            <Pressable onPress={() => setSelClients(selClients.length === clients.length ? [] : clients.map((c) => c.name))}>
              <Text style={[s.link, { color: colors.brandPrimary }]}>{selClients.length === clients.length ? "Ninguna" : "Todas"}</Text>
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
            {clients.map((c) => <Chip key={c.id} testID={`rep-cli-${c.id}`} label={c.name} selected={selClients.includes(c.name)} onPress={() => toggleItem(selClients, c.name, setSelClients)} />)}
          </ScrollView>
        </View>
      )}

      {showRouteOptions && <RouteOptions value={opts} onChange={setOpts} />}

      <Btn
        testID="rep-generate-pdf"
        title="Generar informe PDF"
        icon="file-pdf-box"
        loading={loading}
        disabled={!selMonths.length || (drivers.length > 0 && !selDrivers.length)}
        onPress={() => onConfirm({
          months: selMonths.map((m) => `${year}-${String(m).padStart(2, "0")}`),
          opts,
          driverIds: selDrivers,
          truckPlates: selTrucks,
          clientNames: selClients,
        })}
      />
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  year: { color: c.onSurface, fontSize: 20, fontWeight: "800" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 12 },
  cell: { width: "31%", minHeight: 42, borderRadius: 12, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  cellText: { color: c.onSurface, fontWeight: "700" },
  block: { marginBottom: 10 },
  blockHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  label: { color: c.onSurfaceTertiary, fontSize: 12, fontWeight: "800", textTransform: "uppercase" },
  link: { fontSize: 13, fontWeight: "700" },
  chips: { gap: 6, paddingVertical: 4 },
}));
