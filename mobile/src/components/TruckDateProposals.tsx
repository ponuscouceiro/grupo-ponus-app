import React, { useState } from "react";
import { Text, View } from "react-native";
import { api } from "@/src/api";
import { Btn, Card, Chip, Field, Sheet, useToast } from "@/src/components/ui";
import { fmtDate } from "@/src/constants";
import { makeStyles, useTheme } from "@/src/theme";

const FIELDS = [
  { key: "itv_expiry", label: "ITV" },
  { key: "insurance_expiry", label: "Seguro" },
  { key: "tachograph_expiry", label: "Tacógrafo" },
  { key: "extinguisher_expiry", label: "Extintores" },
  { key: "maintenance_next_date", label: "Próximo mantenimiento" },
];

/** DD/MM/AAAA -> AAAA-MM-DD ("" if invalid) */
const toIso = (v: string) => {
  const m = v.trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (!m) return "";
  const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = new Date(`${iso}T12:00:00`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : "";
};

/** Drivers propose expiry dates; they apply only after an admin approves them. */
export function TruckDateProposals({ truckId, pending, admin, onChange }: { truckId: string; pending: any[]; admin: boolean; onChange: () => void }) {
  const s = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [field, setField] = useState("itv_expiry");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async () => {
    const iso = toIso(date);
    if (!iso) return toast("Indica la fecha (DD/MM/AAAA)", "error");
    setBusy(true);
    try {
      await api(`/trucks/${truckId}/date-requests`, { method: "POST", body: { field, date: iso } });
      toast("Fecha enviada; queda pendiente de aprobar por un administrador");
      setOpen(false);
      setDate("");
      onChange();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const decide = async (id: string, approve: boolean) => {
    try {
      await api(`/truck-date-requests/${id}/decide`, { method: "POST", body: { approve } });
      toast(approve ? "Fecha aprobada y aplicada" : "Fecha rechazada");
      onChange();
    } catch (e: any) {
      toast(e.message, "error");
    }
  };

  return (
    <View style={{ marginTop: 10, gap: 8 }}>
      {pending.map((p) => (
        <Card key={p.id} testID={`truck-date-pending-${p.id}`} style={{ borderColor: colors.warning, borderWidth: 2 }}>
          <Text style={s.title}>
            {p.label}: {fmtDate(p.date)}
          </Text>
          <Text style={s.sub}>Propuesta por {p.user_name} · pendiente de aprobar</Text>
          {admin && (
            <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
              <Btn testID={`truck-date-approve-${p.id}`} title="Aprobar" icon="check" onPress={() => decide(p.id, true)} style={{ flex: 1 }} />
              <Btn testID={`truck-date-reject-${p.id}`} title="Rechazar" icon="close" variant="danger" onPress={() => decide(p.id, false)} style={{ flex: 1 }} />
            </View>
          )}
        </Card>
      ))}
      {!admin && <Btn testID="truck-date-propose-button" title="Añadir fecha de caducidad" icon="calendar-plus" variant="secondary" onPress={() => setOpen(true)} />}
      <Sheet visible={open} onClose={() => setOpen(false)} title="Nueva fecha de caducidad" testID="truck-date-sheet">
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
          {FIELDS.map((f) => (
            <Chip key={f.key} testID={`truck-date-field-${f.key}`} label={f.label} selected={field === f.key} onPress={() => setField(f.key)} />
          ))}
        </View>
        <Field label="Fecha de caducidad (DD/MM/AAAA)" testID="truck-date-input" value={date} onChangeText={setDate} placeholder="31/12/2026" keyboardType="numbers-and-punctuation" />
        <Text style={[s.sub, { marginBottom: 12 }]}>Un administrador tiene que aprobarla antes de que se aplique.</Text>
        <Btn testID="truck-date-send-button" title="Enviar para aprobar" icon="send" onPress={send} loading={busy} />
      </Sheet>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  title: { color: c.onSurface, fontSize: 16, fontWeight: "800" },
  sub: { color: c.muted, fontSize: 14, marginTop: 2 },
}));
