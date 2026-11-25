import React from "react";
import { Text, View } from "react-native";
import { useApi } from "@/src/api";
import { Chip, ChipRow, Field } from "@/src/components/ui";
import { parseNum } from "@/src/constants";
import { makeStyles } from "@/src/theme";

/** Every field a driver fills when starting and ending a shift, for editing or adding a shift by hand. */
export type ShiftForm = {
  truckId: string;
  clientId: string;
  trailer: string;
  start: string;
  end: string;
  liters: string;
  euros: string;
  route: string;
  pallets: string;
  toll: string;
  highway: boolean;
  halfDay: boolean;
  startTime: string;
  endTime: string;
  pauseStart: string;
  pauseEnd: string;
  pauseCount: number;
  adL: string;
  adE: string;
};

const dec = (v: any) => (v ? String(v).replace(".", ",") : "");
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** "8:5", "805" or "0805" → "08:05" so drivers can type times quickly. */
const normTime = (t: string) => {
  const v = t.trim();
  if (!v) return "";
  const m = v.match(/^(\d{1,2})[:.,h]?(\d{2})$/);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : v;
};
const toMin = (t: string) => parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(3), 10);
export const fmtMinutes = (m: number | null | undefined) => (m == null ? "—" : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")} h`);

export const emptyShiftForm: ShiftForm = {
  truckId: "", clientId: "", trailer: "", start: "", end: "", liters: "", euros: "", route: "", pallets: "", toll: "", highway: false, halfDay: false,
  startTime: "", endTime: "", pauseStart: "", pauseEnd: "", pauseCount: 0, adL: "", adE: "",
};

export const shiftFormFrom = (sh: any): ShiftForm => ({
  truckId: sh.truck_id ?? "",
  clientId: sh.client_id ?? "",
  trailer: sh.trailer_plate ?? "",
  start: String(sh.start_km ?? ""),
  end: String(sh.end_km ?? ""),
  liters: dec(sh.fuel_liters),
  euros: dec(sh.fuel_euros),
  route: sh.route ?? "",
  pallets: sh.pallets ? String(sh.pallets) : "",
  toll: sh.toll_euros != null ? dec(sh.toll_euros) : "",
  highway: !!sh.highway,
  halfDay: !!sh.half_day,
  startTime: sh.start_time ?? "",
  endTime: sh.end_time ?? "",
  pauseStart: sh.pauses?.[0]?.start ?? "",
  pauseEnd: sh.pauses?.length ? (sh.pauses[sh.pauses.length - 1].end ?? "") : "",
  pauseCount: sh.pauses?.length ?? 0,
  adL: dec(sh.adblue_liters),
  adE: dec(sh.adblue_euros),
});

/** Returns an error message, or the request body when the form is valid. `orig` = form loaded from the shift (pauses only sent if changed). */
export function shiftFormBody(f: ShiftForm, needTruck: boolean, needClient: boolean, orig?: ShiftForm): string | Record<string, any> {
  const st = normTime(f.startTime), et = normTime(f.endTime), ps = normTime(f.pauseStart), pe = normTime(f.pauseEnd);
  for (const [v, l] of [[st, "Hora de inicio"], [et, "Hora de fin"], [ps, "Inicio de pausa"], [pe, "Fin de pausa"]])
    if (v && !TIME.test(v)) return `${l}: usa el formato HH:MM`;
  if (!!ps !== !!pe) return "Indica el inicio y el fin de la pausa (o deja los dos vacíos)";
  if (ps && st && et && !(toMin(st) <= toMin(ps) && toMin(ps) <= toMin(pe) && toMin(pe) <= toMin(et))) return "La pausa debe estar entre la hora de inicio y la de fin";
  const pauseChanged = !orig || orig.pauseStart !== f.pauseStart || orig.pauseEnd !== f.pauseEnd;
  if (needTruck && !f.truckId) return "Selecciona el camión";
  if (needClient && !f.clientId) return "Selecciona la empresa";
  if (!/^\d+$/.test(f.start) || !/^\d+$/.test(f.end)) return "Revisa los km de inicio y fin";
  if (parseInt(f.end, 10) < parseInt(f.start, 10)) return "Los km finales no pueden ser menores que los iniciales";
  if (f.route.trim().length < 2) return "Indica la ruta realizada";
  if (f.pallets && !/^\d+$/.test(f.pallets)) return "El número de palets debe ser un número";
  const liters = f.liters.trim() ? parseNum(f.liters) : 0;
  const euros = f.euros.trim() ? parseNum(f.euros) : 0;
  if (!(liters >= 0) || !(euros >= 0)) return "Revisa los litros y euros de gasoil";
  if ((liters > 0) !== (euros > 0)) return "Indica litros y euros del gasoil (o deja los dos vacíos)";
  const adL = f.adL.trim() ? parseNum(f.adL) : 0;
  const adE = f.adE.trim() ? parseNum(f.adE) : 0;
  if (!(adL >= 0) || !(adE >= 0) || (adL > 0) !== (adE > 0)) return "AdBlue: indica litros y euros (o deja los dos vacíos)";
  const toll = f.highway && f.toll.trim() ? parseNum(f.toll) : null;
  if (toll !== null && !(toll >= 0)) return "Revisa el precio de la autopista";
  return {
    ...(needTruck ? { truck_id: f.truckId } : {}),
    client_id: f.clientId || null,
    start_km: parseInt(f.start, 10),
    end_km: parseInt(f.end, 10),
    trailer_plate: f.trailer.trim() || null,
    fuel_liters: liters,
    fuel_euros: euros,
    adblue_liters: adL,
    adblue_euros: adE,
    route: f.route.trim(),
    pallets: parseInt(f.pallets || "0", 10),
    highway: f.highway,
    toll_euros: toll,
    half_day: f.halfDay,
    start_time: st || undefined, // empty = keep what was stored (non-Couceiro shifts don't show hours)
    end_time: et || undefined,
    ...(pauseChanged ? { pause_start: ps, pause_end: pe } : {}),
  };
}

export function ShiftFields({ value: f, onChange, withTruck }: { value: ShiftForm; onChange: (f: ShiftForm) => void; withTruck?: boolean }) {
  const s = useStyles();
  const trucks = useApi<any[]>(withTruck ? "/trucks" : null);
  const clients = useApi<any[]>("/clients");
  const set = (k: keyof ShiftForm) => (v: any) => onChange({ ...f, [k]: v });
  const total = /^\d+$/.test(f.start) && /^\d+$/.test(f.end) ? parseInt(f.end, 10) - parseInt(f.start, 10) : null;
  const st = normTime(f.startTime), et = normTime(f.endTime), ps = normTime(f.pauseStart), pe = normTime(f.pauseEnd);
  const hours = TIME.test(st) && TIME.test(et) ? (((toMin(et) - toMin(st)) % 1440) + 1440) % 1440 - (TIME.test(ps) && TIME.test(pe) ? toMin(pe) - toMin(ps) : 0) : null;
  const multiPause = f.pauseCount > 1;
  const isCou = /couceiro/i.test(clients.data?.find((c) => c.id === f.clientId)?.name || "");
  return (
    <View>
      {isCou && (
      <>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field label="Hora inicio" testID="shift-form-start-time" value={f.startTime} onChangeText={set("startTime")} placeholder="08:00" keyboardType="numbers-and-punctuation" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Hora fin" testID="shift-form-end-time" value={f.endTime} onChangeText={set("endTime")} placeholder="18:00" keyboardType="numbers-and-punctuation" />
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field label="Pausa desde" testID="shift-form-pause-start" value={f.pauseStart} onChangeText={set("pauseStart")} placeholder="13:00" keyboardType="numbers-and-punctuation" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Pausa hasta" testID="shift-form-pause-end" value={f.pauseEnd} onChangeText={set("pauseEnd")} placeholder="15:00" keyboardType="numbers-and-punctuation" />
        </View>
      </View>
      {multiPause && <Text style={s.note}>Esta jornada tiene varias pausas; si cambias la pausa quedará solo una.</Text>}
      {hours !== null && (
        <Text style={[s.total, hours < 0 && s.bad]} testID="shift-form-total-hours">
          Horas trabajadas: {fmtMinutes(Math.max(hours, 0))}
        </Text>
      )}
      </>
      )}
      {withTruck && (
        <>
          <Text style={s.label}>CAMIÓN</Text>
          <ChipRow>
            {(trucks.data ?? []).map((t) => (
              <Chip key={t.id} testID={`shift-form-truck-${t.plate}`} label={t.plate} selected={f.truckId === t.id} onPress={() => set("truckId")(t.id)} />
            ))}
          </ChipRow>
        </>
      )}
      {!!clients.data?.length && (
        <>
          <Text style={s.label}>EMPRESA</Text>
          <ChipRow>
            {clients.data.map((c) => (
              <Chip key={c.id} testID={`shift-form-client-${c.id}`} label={c.name} selected={f.clientId === c.id} onPress={() => set("clientId")(c.id)} />
            ))}
          </ChipRow>
        </>
      )}
      <Field label="Matrícula del remolque (vacío si no lleva)" testID="shift-edit-trailer" value={f.trailer} onChangeText={set("trailer")} autoCapitalize="characters" />
      <Field label="Km inicio" testID="shift-edit-start-km" value={f.start} onChangeText={set("start")} keyboardType="number-pad" />
      <Field label="Km finales" testID="shift-edit-end-km" value={f.end} onChangeText={set("end")} keyboardType="number-pad" />
      {total !== null && (
        <Text style={[s.total, total < 0 && s.bad]} testID="shift-form-total-km">
          Km totales: {total.toLocaleString("es-ES")} km
        </Text>
      )}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field label="Gasoil (litros)" testID="shift-form-fuel-liters" value={f.liters} onChangeText={set("liters")} keyboardType="decimal-pad" placeholder="0" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Gasoil (€)" testID="shift-form-fuel-euros" value={f.euros} onChangeText={set("euros")} keyboardType="decimal-pad" placeholder="0" />
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field label="AdBlue (L)" testID="shift-form-adblue-liters" value={f.adL} onChangeText={set("adL")} keyboardType="decimal-pad" placeholder="Opcional" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="AdBlue (€)" testID="shift-form-adblue-euros" value={f.adE} onChangeText={set("adE")} keyboardType="decimal-pad" placeholder="0" />
        </View>
      </View>
      <Field label="Ruta realizada" testID="shift-edit-route" value={f.route} onChangeText={set("route")} />
      <Field label="Nº de palets" testID="shift-edit-pallets" value={f.pallets} onChangeText={set("pallets")} keyboardType="number-pad" />
      <Text style={s.label}>¿AUTOPISTA?</Text>
      <ChipRow>
        <Chip testID="shift-edit-highway-no" label="No" selected={!f.highway} onPress={() => set("highway")(false)} />
        <Chip testID="shift-edit-highway-yes" label="Sí" selected={f.highway} onPress={() => set("highway")(true)} />
      </ChipRow>
      {f.highway && <Field label="Precio de la autopista (€, opcional)" testID="shift-edit-toll" value={f.toll} onChangeText={set("toll")} keyboardType="decimal-pad" />}
      <Text style={s.label}>JORNADA</Text>
      <ChipRow>
        <Chip testID="shift-edit-fullday" label="Jornada completa" selected={!f.halfDay} onPress={() => set("halfDay")(false)} />
        <Chip testID="shift-edit-halfday" label="1/2 jornada" selected={f.halfDay} onPress={() => set("halfDay")(true)} />
      </ChipRow>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  label: { color: c.onSurfaceTertiary, fontSize: 13, fontWeight: "700", marginBottom: 4, marginTop: 4 },
  total: { color: c.brandPrimary, fontSize: 17, fontWeight: "900", marginBottom: 12, marginTop: -4 },
  bad: { color: c.error },
  note: { color: c.warning, fontSize: 13, marginBottom: 8 },
}));
