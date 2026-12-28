import React, { useEffect, useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { api, authUrl, useApi } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Btn, Card, Chip, ChipRow, Empty, Field, Icon, IconBtn, Pill, SectionTitle, Sheet, useToast } from "@/src/components/ui";
import { TabScreen } from "@/src/components/TabScreen";
import { NotificationsList } from "@/src/components/Notifications";
import { TruckStatusCard } from "@/src/components/TruckStatusCard";
import { CalendarView } from "@/src/components/CalendarView";
import { Autocomplete } from "@/src/components/Autocomplete";
import { REQ_LABEL, STATUS_LABEL, fmtDate, parseNum, statusColor } from "@/src/constants";
import { makeStyles, useTheme } from "@/src/theme";

export default function DriverHome() {
  const s = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const { user, logout } = useAuth();
  const shift = useApi<any>("/shifts/current");
  const trucks = useApi<any[]>("/trucks");
  const reqs = useApi<any[]>("/requests/mine");
  const myAnns = useApi<any[]>(user ? `/users/${user.id}/announcements` : null);
  const notifs = useApi<{ items: any[]; unread: number }>("/notifications");
  const [startOpen, setStartOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [fuelOpen, setFuelOpen] = useState(false);
  const [fuelLit, setFuelLit] = useState("");
  const [adLit, setAdLit] = useState("");
  const [adEur, setAdEur] = useState("");
  const [fuelKm, setFuelKm] = useState("");
  const [toll, setToll] = useState("");
  const [truckId, setTruckId] = useState("");
  const [km, setKm] = useState("");
  const [busy, setBusy] = useState(false);
  const [calKey, setCalKey] = useState(0);
  const [fuelL, setFuelL] = useState("");
  const [highway, setHighway] = useState<boolean | null>(null);
  const [route, setRoute] = useState("");
  const [pallets, setPallets] = useState("");
  const checklist = useApi<{ pending: any; current: any }>("/checklists/status");
  const clients = useApi<any[]>("/clients");
  const [clientId, setClientId] = useState("");
  const [clientMenu, setClientMenu] = useState(false);
  const [trailer, setTrailer] = useState<boolean | null>(null);
  const [trailerPlate, setTrailerPlate] = useState("");
  const [halfDay, setHalfDay] = useState(false);
  const [station, setStation] = useState("");
  const [truckText, setTruckText] = useState("");
  const [trailers, setTrailers] = useState<string[]>([]);
  const open = shift.data;
  // hours and split-shift pause only apply to the client Couceiro
  const couceiro = /couceiro/i.test(open?.client_name || "");
  const clientName = clients.data?.find((c) => c.id === clientId)?.name;
  const reloadClients = clients.reload;
  const reloadTrucks = trucks.reload;
  useEffect(() => {
    if (startOpen) {
      reloadClients();
      reloadTrucks();
    }
  }, [startOpen, reloadClients, reloadTrucks]);
  useEffect(() => {
    if (clientId && clients.data && !clients.data.some((c) => c.id === clientId)) setClientId("");
  }, [clients.data, clientId]);

  const start = async () => {
    if (!truckId) return toast("Selecciona la matrícula", "error");
    if (clients.data?.length && !clientId) return toast("Selecciona la empresa", "error");
    if (!/^\d+$/.test(km)) return toast("Introduce los km de inicio", "error");
    if (trailer === null) return toast("Indica si llevas remolque", "error");
    if (trailer && trailerPlate.trim().length < 3) return toast("Escribe la matrícula del remolque", "error");
    setBusy(true);
    try {
      await api("/shifts/start", { method: "POST", body: { truck_id: truckId, start_km: parseInt(km, 10), client_id: clientId || null, trailer_plate: trailer ? trailerPlate.trim() : null } });
      toast("Jornada iniciada · asistencia registrada");
      setStartOpen(false);
      setKm("");
      setTruckId("");
      setTruckText("");
      setTrailer(null);
      setTrailerPlate("");
      shift.reload();
      checklist.reload();
      setCalKey((k) => k + 1);
    } catch (e: any) {
      onShiftError(e, () => setStartOpen(false));
    } finally {
      setBusy(false);
    }
  };
  const end = async () => {
    if (!/^\d+$/.test(km)) return toast("Introduce los km finales", "error");
    if (route.trim().length < 2) return toast("Indica la ruta realizada", "error");
    if (pallets && !/^\d+$/.test(pallets)) return toast("El número de palets debe ser un número", "error");
    if (highway === null) return toast("Indica si has cogido autopista", "error");
    const tollEur = highway && toll.trim() ? parseNum(toll) : null;
    if (tollEur !== null && !(tollEur >= 0)) return toast("Revisa el precio de la autopista", "error");
    setBusy(true);
    try {
      const r = await api("/shifts/end", {
        method: "POST",
        body: { end_km: parseInt(km, 10), highway, route: route.trim(), pallets: parseInt(pallets || "0", 10), toll_euros: tollEur, half_day: halfDay },
      });
      setToll("");
      setHalfDay(false);
      setHighway(null);
      setRoute("");
      setPallets("");
      toast(`Jornada cerrada · ${r.end_km - r.start_km} km`);
      setEndOpen(false);
      setKm("");
      shift.reload();
      setCalKey((k) => k + 1);
    } catch (e: any) {
      onShiftError(e, () => setEndOpen(false));
    } finally {
      setBusy(false);
    }
  };

  /** Shift errors prefixed with CHECKLIST: send the driver to the weekly checklist form. */
  const onShiftError = (e: any, close: () => void) => {
    const msg: string = e.message ?? "";
    if (msg.startsWith("CHECKLIST:")) {
      toast(msg.replace("CHECKLIST:", "").trim(), "error");
      close();
      router.push("/checklist-new");
    } else toast(msg, "error");
  };

  const refuel = async () => {
    const liters = fuelLit.trim() ? parseNum(fuelLit) : 0;
    const euros = fuelL.trim() ? parseNum(fuelL) : 0;
    if (!/^\d+$/.test(fuelKm)) return toast("Indica los km del camión al repostar", "error");
    if (!(liters >= 0) || !(euros >= 0) || (liters > 0) !== (euros > 0)) return toast("Gasoil: indica litros y euros (o deja los dos vacíos si solo echas AdBlue)", "error");
    const adL = adLit.trim() ? parseNum(adLit) : 0;
    const adE = adEur.trim() ? parseNum(adEur) : 0;
    if (!(adL >= 0) || !(adE >= 0) || (adL > 0) !== (adE > 0)) return toast("AdBlue: indica litros y euros (o deja los dos vacíos)", "error");
    if (!liters && !adL) return toast("Indica el gasoil, el AdBlue o los dos", "error");
    setBusy(true);
    try {
      await api("/shifts/fuel", { method: "POST", body: { km: parseInt(fuelKm, 10), liters, euros, station: station.trim(), adblue_liters: adL || null, adblue_euros: adE || null } });
      toast(liters ? `Repostaje de ${liters.toLocaleString("es-ES")} L · ${euros.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € anotado` : `AdBlue de ${adL.toLocaleString("es-ES")} L anotado`);
      setFuelL("");
      setFuelLit("");
      setAdLit("");
      setAdEur("");
      setFuelKm("");
      setFuelOpen(false);
      shift.reload();
      setCalKey((k) => k + 1);
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const togglePause = async () => {
    const paused = !!open?.paused;
    setBusy(true);
    try {
      await api(paused ? "/shifts/resume" : "/shifts/pause", { method: "POST" });
      toast(paused ? "Jornada reanudada" : "Jornada en pausa");
      shift.reload();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const openNotifs = async () => {
    setNotifOpen(true);
    await api("/notifications/read-all", { method: "POST" }).catch(() => {});
  };

  return (
    <TabScreen
      testID="driver-home-screen"
      subtitle={`Hola, ${user?.name ?? ""}`}
      onRefresh={() => {
        shift.reload();
        setCalKey((k) => k + 1);
        reqs.reload(); myAnns.reload();
        clients.reload();
        trucks.reload();
        notifs.reload();
        checklist.reload();
      }}
      right={
        <>
          <IconBtn testID="driver-notifications-button" icon="bell-outline" badge={notifs.data?.unread} onPress={openNotifs} />
          <IconBtn testID="driver-menu-button" icon="account-cog-outline" onPress={() => router.push("/account")} />
        </>
      }
    >
      {user?.role === "admin" && (
        <Btn testID="go-admin-panel-button" title="Volver al panel de administración" icon="shield-account" variant="secondary" onPress={() => (router.canGoBack() ? router.back() : router.replace("/admin"))} style={{ marginBottom: 16 }} />
      )}

      {!!checklist.data?.pending && (
        <Card testID="checklist-pending-card" onPress={() => router.push("/checklist-new")} style={[s.checkCard, { borderColor: checklist.data.pending.overdue ? colors.error : colors.warning }]}>
          <Icon name="clipboard-check-outline" size={32} color={checklist.data.pending.overdue ? colors.error : colors.warning} />
          <View style={{ flex: 1 }}>
            <Text style={s.checkTitle}>Checklist semanal pendiente</Text>
            <Text style={s.sub}>
              {checklist.data.pending.plate} · {checklist.data.pending.overdue ? "de la semana pasada, cúbrelo para poder fichar" : "obligatorio para cerrar la jornada del viernes"}
            </Text>
          </View>
          <Icon name="chevron-right" size={26} color={colors.onSurface} />
        </Card>
      )}
      {!checklist.data?.pending && !!checklist.data?.current?.editable && (
        <Card testID="checklist-edit-card" onPress={() => router.push("/checklist-new")} style={[s.checkCard, { borderColor: colors.success }]}>
          <Icon name="clipboard-edit-outline" size={32} color={colors.success} />
          <View style={{ flex: 1 }}>
            <Text style={s.checkTitle}>Checklist de esta semana cubierto</Text>
            <Text style={s.sub}>{checklist.data.current.plate} · cubierto por {checklist.data.current.user_name} · puedes revisarlo o modificarlo hasta cerrar la jornada del viernes</Text>
          </View>
          <Icon name="pencil" size={24} color={colors.onSurface} />
        </Card>
      )}

      <Card testID="driver-incident-card" onPress={() => router.push(open ? `/incident-new?truckId=${open.truck_id}` : "/incident-new")} style={[s.checkCard, { borderColor: colors.error }]}>
        <Icon name="alert-plus" size={32} color={colors.error} />
        <View style={{ flex: 1 }}>
          <Text style={s.checkTitle}>Incidencias del camión</Text>
          <Text style={s.sub}>Notifica una avería o daño al administrador</Text>
        </View>
        <Icon name="chevron-right" size={26} color={colors.onSurface} />
      </Card>

      <Card testID="shift-card" style={{ alignItems: "center", paddingVertical: 24 }}>
        <View style={[s.ring, { borderColor: open ? colors.success : colors.brandPrimary }]}>
          <Icon name={open ? "truck-check" : "truck-outline"} size={48} color={open ? colors.success : colors.brandPrimary} />
        </View>
        {open ? (
          <>
            <Text style={s.big} testID="shift-open-plate">
              {open.plate}
            </Text>
            {!!open.trailer_plate && (
              <Text style={s.sub} testID="shift-open-trailer">
                Remolque: {open.trailer_plate}
              </Text>
            )}
            <Text style={s.sub}>Jornada en curso · inicio {open.start_km.toLocaleString("es-ES")} km{couceiro && open.start_time ? ` · ${open.start_time} h` : ""}</Text>
            {open.paused && (
              <Text style={[s.sub, { color: colors.warning, fontWeight: "800" }]} testID="shift-paused-label">
                En pausa desde las {open.pauses?.[open.pauses.length - 1]?.start}
              </Text>
            )}
            {!!open.client_name && (
              <Text style={s.sub} testID="shift-open-client">
                Empresa: {open.client_name}
              </Text>
            )}
            <Text style={s.sub} testID="shift-open-fuel">
              Gasoil hoy: {(open.fuel_liters ?? 0).toLocaleString("es-ES")} L · {(open.fuel_euros ?? 0).toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
              {open.adblue_liters ? ` · AdBlue ${open.adblue_liters.toLocaleString("es-ES")} L · ${(open.adblue_euros ?? 0).toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €` : ""}
            </Text>
            <Btn
              testID="add-refuel-button"
              title="Anotar repostaje"
              icon="gas-station"
              variant="secondary"
              style={{ alignSelf: "stretch", marginTop: 20 }}
              onPress={() => {
                setFuelL("");
                setFuelLit("");
                setFuelKm("");
                setFuelOpen(true);
                // last fuel station stays pre-filled
                api<{ station: string }>("/shifts/last-trailer").then((r) => setStation(r.station || "")).catch(() => {});
              }}
            />
            {couceiro && (
              <Btn
                testID={open.paused ? "resume-shift-button" : "pause-shift-button"}
                title={open.paused ? "Reanudar jornada" : "Pausar jornada (jornada partida)"}
                icon={open.paused ? "play-circle" : "pause-circle"}
                variant="secondary"
                loading={busy}
                style={{ alignSelf: "stretch", marginTop: 10 }}
                onPress={togglePause}
              />
            )}
            <Btn
              testID="end-shift-button"
              title="Finalizar jornada"
              icon="flag-checkered"
              variant="danger"
              big
              style={{ alignSelf: "stretch", marginTop: 10 }}
              onPress={() => {
                setKm("");
                setEndOpen(true);
              }}
            />
          </>
        ) : (
          <>
            <Text style={s.big}>Sin fichar</Text>
            <Text style={s.sub}>Selecciona tu camión y anota los km de inicio</Text>
            <Btn testID="start-shift-button" title="FICHAR · Iniciar jornada" icon="fingerprint" big style={{ alignSelf: "stretch", marginTop: 20 }} onPress={async () => {
                  setStartOpen(true);
                  // keep the last truck and trailer pre-filled; the driver changes them if needed
                  try {
                    const r = await api<{ trailer_plate: string | null; truck_id: string | null; trailers: string[] }>("/shifts/last-trailer");
                    setTrailers(r.trailers ?? []);
                    setTrailer(!!r.trailer_plate || (r.truck_id ? false : null));
                    if (r.trailer_plate) setTrailerPlate(r.trailer_plate);
                    const t = (await api<any[]>("/trucks")).find((x) => x.id === r.truck_id);
                    if (t) {
                      setTruckId(t.id);
                      setTruckText(t.plate);
                      setKm(String(t.km_current ?? ""));
                    }
                  } catch {}
                }} />
          </>
        )}
      </Card>

      {open && (
        <Card testID="consumption-card" style={s.consCard}>
          <View>
            <Text style={s.consLabel}>CONSUMO MEDIO · {open.plate}</Text>
            <Text style={s.consValue} testID="shift-open-consumption">
              {open.consumption ? `${open.consumption.toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} L/100 km` : "Sin datos"}
            </Text>
            {!open.consumption && <Text style={s.sub}>Hacen falta 2 repostajes con depósito lleno</Text>}
          </View>
          <View style={s.consSep} />
          <View>
            <Text style={s.consLabel}>MEDIA KM/DÍA · MES</Text>
            <Text style={s.consValue} testID="shift-open-month-avg-km">
              {open.month_avg_km != null ? `${open.month_avg_km.toLocaleString("es-ES")} km` : "—"}
            </Text>
          </View>
        </Card>
      )}

      {open && <TruckStatusCard truckId={open.truck_id} />}

      <SectionTitle>Mi calendario</SectionTitle>
      <CalendarView refreshKey={calKey} />

      <SectionTitle>Vacaciones y días libres</SectionTitle>
      <Btn testID="new-request-button" title="Solicitar vacaciones / días libres" icon="calendar-plus" variant="secondary" onPress={() => router.push("/request-new")} />
      <View style={{ gap: 10, marginTop: 12 }}>
        {!reqs.data?.length ? (
          <Empty icon="calendar-blank-outline" text="No tienes solicitudes" testID="requests-empty" />
        ) : (
          reqs.data.map((r) => (
            <Card key={r.id} testID={`my-request-${r.id}`}>
              <View style={s.row}>
                <Text style={s.reqTitle}>{REQ_LABEL[r.type]}</Text>
                <Pill label={STATUS_LABEL[r.status]} color={statusColor(colors, r.status)} />
              </View>
              <Text style={s.sub}>
                {fmtDate(r.start_date)} → {fmtDate(r.end_date)}
                {r.reason ? ` · ${r.reason}` : ""}
              </Text>
              {!!r.note && <Text style={s.note}>Admin: {r.note}</Text>}
            </Card>
          ))
        )}
      </View>

      <Sheet visible={startOpen} onClose={() => setStartOpen(false)} title="Iniciar jornada" testID="start-shift-sheet">
        <Autocomplete
          label="Matrícula del camión"
          testID="start-truck-input"
          placeholder="Escribe los primeros números"
          value={truckText}
          onChangeText={(t) => {
            setTruckText(t);
            const m = trucks.data?.find((x) => x.plate.replace(/[\s-]/g, "").toUpperCase() === t.replace(/[\s-]/g, "").toUpperCase());
            setTruckId(m?.id ?? "");
            if (m) setKm(String(m.km_current ?? ""));
          }}
          options={(trucks.data ?? []).map((t) => ({ id: t.id, label: t.plate, sub: `${Number(t.km_current).toLocaleString("es-ES")} km` }))}
          onPick={(o) => {
            const t = trucks.data?.find((x) => x.id === o.id);
            setTruckId(o.id);
            setTruckText(o.label);
            setKm(String(t?.km_current ?? ""));
          }}
        />
        {!!truckId && (
          <View style={[s.truckOpt, { borderColor: colors.brandPrimary, backgroundColor: colors.brandTertiary, marginTop: -4, marginBottom: 16 }]} testID="start-truck-selected">
            <Icon name="truck" size={22} color={trucks.data?.find((x) => x.id === truckId)?.all_ok ? colors.success : colors.error} />
            <Text style={s.truckPlate}>{truckText}</Text>
            <Icon name="check-circle" size={22} color={colors.brandPrimary} />
          </View>
        )}
        {!trucks.data?.length && <Text style={[s.sub, { marginBottom: 16 }]}>No hay camiones dados de alta.</Text>}
        {!!clients.data?.length && (
          <View style={{ marginBottom: 16 }}>
            <Text style={s.label}>EMPRESA PARA LA QUE TRABAJAS HOY</Text>
            <Pressable testID="start-client-dropdown" onPress={() => setClientMenu(!clientMenu)} style={[s.truckOpt, clientId && { borderColor: colors.brandPrimary }]}>
              <Icon name="domain" size={22} color={colors.brandPrimary} />
              <Text style={[s.truckPlate, { fontSize: 16 }]} numberOfLines={1}>
                {clientName ?? "Seleccionar empresa"}
              </Text>
              <Icon name={clientMenu ? "chevron-up" : "chevron-down"} size={22} color={colors.onSurface} />
            </Pressable>
            {clientMenu && (
              <View style={s.menu}>
                {clients.data.map((c) => (
                  <Pressable
                    key={c.id}
                    testID={`start-client-option-${c.id}`}
                    onPress={() => {
                      setClientId(c.id);
                      setClientMenu(false);
                    }}
                    style={[s.menuItem, clientId === c.id && { backgroundColor: colors.brandTertiary }]}
                  >
                    <Text style={s.menuText}>{c.name}</Text>
                    {clientId === c.id && <Icon name="check" size={20} color={colors.brandPrimary} />}
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        )}
        <Field label="Km de inicio" testID="start-km-input" value={km} onChangeText={setKm} keyboardType="number-pad" placeholder="Ej. 125400" />
        <Text style={s.label}>¿LLEVAS REMOLQUE?</Text>
        <ChipRow>
          <Chip testID="start-trailer-no" label="No" selected={trailer === false} onPress={() => setTrailer(false)} />
          <Chip testID="start-trailer-yes" label="Sí" selected={trailer === true} onPress={() => setTrailer(true)} />
        </ChipRow>
        {trailer === true && (
          <Autocomplete
            label="Matrícula del remolque"
            testID="start-trailer-input"
            value={trailerPlate}
            onChangeText={setTrailerPlate}
            placeholder="Ej. R-1234-BCD"
            options={trailers.map((p) => ({ id: p, label: p }))}
            onPick={(o) => setTrailerPlate(o.label)}
          />
        )}
        <Btn testID="confirm-start-shift-button" title="Confirmar e iniciar" icon="play-circle" onPress={start} loading={busy} />
      </Sheet>

      <Sheet visible={endOpen} onClose={() => setEndOpen(false)} title="Finalizar jornada" testID="end-shift-sheet">
        <Text style={[s.sub, { marginBottom: 12 }]}>
          {open?.plate} · inicio {open?.start_km} km
        </Text>
        <Field label="Km finales" testID="end-km-input" value={km} onChangeText={setKm} keyboardType="number-pad" placeholder="Ej. 125780" />
        <Field label="Ruta realizada" testID="end-route-input" value={route} onChangeText={setRoute} placeholder="Ej. Redondela – Vigo – Ourense" />
        <Field label="Nº de palets (opcional)" testID="end-pallets-input" value={pallets} onChangeText={setPallets} keyboardType="number-pad" placeholder="0" />
        <Text style={s.label}>¿HAS COGIDO AUTOPISTA?</Text>
        <ChipRow>
          <Chip testID="end-highway-no" label="No" selected={highway === false} onPress={() => setHighway(false)} />
          <Chip testID="end-highway-yes" label="Sí" selected={highway === true} onPress={() => setHighway(true)} />
        </ChipRow>
        <Text style={s.label}>JORNADA</Text>
        <ChipRow>
          <Chip testID="end-fullday" label="Día completo" selected={!halfDay} onPress={() => setHalfDay(false)} />
          <Chip testID="end-halfday" label="Medio día (1/2)" selected={halfDay} onPress={() => setHalfDay(true)} />
        </ChipRow>
        {highway === true && (
          <Field label="Precio de la autopista (€, opcional)" testID="end-toll-input" value={toll} onChangeText={setToll} keyboardType="decimal-pad" placeholder="Ej. 12,40" />
        )}
        <Btn testID="confirm-end-shift-button" title="Cerrar jornada" icon="stop-circle" variant="danger" onPress={end} loading={busy} />
      </Sheet>

      <Sheet visible={fuelOpen} onClose={() => setFuelOpen(false)} title="Anotar repostaje" testID="refuel-sheet">
        <Text style={[s.sub, { marginBottom: 12 }]}>
          {open?.plate} · llevas {(open?.fuel_liters ?? 0).toLocaleString("es-ES")} L · {(open?.fuel_euros ?? 0).toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € hoy
        </Text>
        <Field label="Km del camión al repostar" testID="refuel-km-input" value={fuelKm} onChangeText={setFuelKm} keyboardType="number-pad" placeholder="Ej. 125400" />
        <Field label="Gasolinera (marca)" testID="refuel-station-input" value={station} onChangeText={setStation} placeholder="Ej. Repsol, Cepsa, Galp…" />
        <Field label="Gasoil: litros (llena el depósito; vacío si solo AdBlue)" testID="refuel-liters-input" value={fuelLit} onChangeText={setFuelLit} keyboardType="decimal-pad" placeholder="Ej. 320,5" />
        <Field label="Euros repostados (€)" testID="refuel-euros-input" value={fuelL} onChangeText={setFuelL} keyboardType="decimal-pad" placeholder="Ej. 485,50" />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Field label="AdBlue (L)" testID="refuel-adblue-liters-input" value={adLit} onChangeText={setAdLit} keyboardType="decimal-pad" placeholder="Opcional" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="AdBlue (€)" testID="refuel-adblue-euros-input" value={adEur} onChangeText={setAdEur} keyboardType="decimal-pad" placeholder="Opcional" />
          </View>
        </View>
        <Btn testID="confirm-refuel-button" title="Guardar repostaje" icon="gas-station" onPress={refuel} loading={busy} />
      </Sheet>

      <Sheet
        visible={notifOpen}
        onClose={() => {
          setNotifOpen(false);
          notifs.reload();
        }}
        title="Notificaciones"
        testID="driver-notifications-sheet"
      >
        <NotificationsList items={notifs.data?.items ?? []} onChanged={notifs.reload} onNavigate={() => setNotifOpen(false)} />
      </Sheet>
      <SectionTitle>Mis comunicados</SectionTitle>
      {!(myAnns.data ?? []).length ? (
        <Card><Text style={s.sub}>Sin comunicados firmados</Text></Card>
      ) : (
        <View style={{ gap: 8, marginTop: 8 }}>
          {(myAnns.data ?? []).map(function(a: any) { return (
            <Card key={a.announcement_id} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Icon name="check-decagram" size={22} color={colors.success} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.onSurface, fontSize: 15, fontWeight: "800" }}>{a.announcement_title || "Comunicado"}</Text>
                <Text style={s.sub}>Firmado: {a.signed_at}</Text>
              </View>
              <Btn title="PDF" icon="file-pdf-box" variant="secondary" onPress={function() { Linking.openURL(authUrl(a.file_id)); }} />
            </Card>
          ); })}
        </View>
      )}
      <Pressable testID="driver-logout-button" onPress={logout} style={s.logout}>
        <Icon name="logout" size={18} color={colors.muted} />
        <Text style={s.sub}>Cerrar sesión</Text>
      </Pressable>
    </TabScreen>
  );
}

const useStyles = makeStyles((c) => ({
  ring: { width: 96, height: 96, borderRadius: 32, borderWidth: 3, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  checkCard: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 2, marginBottom: 16 },
  consCard: { gap: 12, marginTop: 16, marginBottom: 0, borderWidth: 2, borderColor: c.brandPrimary, paddingVertical: 16 },
  consLabel: { color: c.onSurfaceTertiary, fontSize: 13, fontWeight: "800", letterSpacing: 0.5 },
  consValue: { color: c.onSurface, fontSize: 26, fontWeight: "900", marginTop: 2 },
  consSep: { height: 1, backgroundColor: c.border },
  checkTitle: { color: c.onSurface, fontSize: 17, fontWeight: "800" },
  big: { color: c.onSurface, fontSize: 26, fontWeight: "900", letterSpacing: 1 },
  sub: { color: c.muted, fontSize: 14, marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  reqTitle: { color: c.onSurface, fontSize: 17, fontWeight: "800" },
  note: { color: c.onSurfaceSecondary, fontSize: 14, marginTop: 6, fontStyle: "italic" },
  label: { color: c.onSurfaceTertiary, fontSize: 13, fontWeight: "700", marginBottom: 8 },
  truckOpt: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderRadius: 16, borderWidth: 1.5, borderColor: c.border, backgroundColor: c.surfaceTertiary, minHeight: 56 },
  truckPlate: { color: c.onSurface, fontSize: 18, fontWeight: "900", flex: 1 },
  logout: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 24, minHeight: 44 },
  menu: { marginTop: 6, borderRadius: 16, backgroundColor: c.surfaceTertiary, borderWidth: 1, borderColor: c.border, overflow: "hidden" },
  menuItem: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, minHeight: 48, borderBottomWidth: 1, borderBottomColor: c.divider },
  menuText: { color: c.onSurface, fontSize: 16, fontWeight: "700", flex: 1 },
}));
