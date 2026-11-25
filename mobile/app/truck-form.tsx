import React, { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/src/api";
import { Btn, Field, Gradient, Header, Loader, SectionTitle, useToast } from "@/src/components/ui";
import { confirmAction } from "@/src/confirm";
import { dmyToIso, fmtDate } from "@/src/constants";

const EMPTY = {
  plate: "",
  brand: "",
  model: "",
  year: "",
  km_current: "0",
  itv_expiry: "",
  insurance_expiry: "",
  tachograph_expiry: "",
  extinguisher_expiry: "",
  tyre_size: "",
  maintenance_last_km: "0",
  maintenance_interval_km: "30000",
  maintenance_next_date: "",
  notes: "",
};
const DATES = ["itv_expiry", "insurance_expiry", "tachograph_expiry", "extinguisher_expiry", "maintenance_next_date"] as const;

export default function TruckForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [f, setF] = useState<Record<string, string>>(EMPTY);
  const [loading, setLoading] = useState(!!id);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    api(`/trucks/${id}`).then((t) => {
      const o: Record<string, string> = {};
      Object.keys(EMPTY).forEach((k) => (o[k] = t[k] == null ? "" : (DATES as readonly string[]).includes(k) ? fmtDate(t[k]) : String(t[k])));
      setF(o);
      setLoading(false);
    });
  }, [id]);

  const set = (k: string) => (v: string) => setF({ ...f, [k]: v });
  const save = async () => {
    if (!f.plate.trim()) return toast("La matrícula es obligatoria", "error");
    for (const k of DATES) if (f[k] && !dmyToIso(f[k])) return toast("Las fechas deben ser DD/MM/AAAA", "error");
    const body: any = { ...f, year: f.year ? parseInt(f.year, 10) : null };
    ["km_current", "maintenance_last_km", "maintenance_interval_km"].forEach((k) => (body[k] = parseInt(f[k] || "0", 10) || 0));
    DATES.forEach((k) => (body[k] = f[k] ? dmyToIso(f[k]) : null));
    setBusy(true);
    try {
      await api(id ? `/trucks/${id}` : "/trucks", { method: id ? "PUT" : "POST", body });
      toast(id ? "Camión actualizado" : "Camión añadido");
      router.back();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!(await confirmAction("Borrar camión", "Se borrarán para siempre el camión, sus incidencias, documentos y checklists. Las jornadas de los chóferes se mantienen en sus hojas de ruta."))) return;
    setBusy(true);
    try {
      await api(`/trucks/${id}`, { method: "DELETE" });
      toast("Camión borrado");
      router.replace("/admin/trucks");
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Gradient testID="truck-form-screen">
      <Header title={id ? "Editar camión" : "Nuevo camión"} />
      {loading ? (
        <Loader />
      ) : (
        <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
          <Field label="Matrícula" testID="truck-plate-input" value={f.plate} onChangeText={set("plate")} autoCapitalize="characters" placeholder="1234 ABC" />
          <Field label="Marca" testID="truck-brand-input" value={f.brand} onChangeText={set("brand")} />
          <Field label="Modelo" testID="truck-model-input" value={f.model} onChangeText={set("model")} />
          <Field label="Año" testID="truck-year-input" value={f.year} onChangeText={set("year")} keyboardType="number-pad" />
          <Field label="Km actuales" testID="truck-km-input" value={f.km_current} onChangeText={set("km_current")} keyboardType="number-pad" />
          <SectionTitle>Vencimientos (DD/MM/AAAA)</SectionTitle>
          <Field label="ITV" testID="truck-itv-input" value={f.itv_expiry} onChangeText={set("itv_expiry")} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" />
          <Field label="Seguro" testID="truck-insurance-input" value={f.insurance_expiry} onChangeText={set("insurance_expiry")} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" />
          <Field label="Tacógrafo" testID="truck-tachograph-input" value={f.tachograph_expiry} onChangeText={set("tachograph_expiry")} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" />
          <Field label="Extintores" testID="truck-extinguisher-input" value={f.extinguisher_expiry} onChangeText={set("extinguisher_expiry")} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" />
          <Field label="Medida de los neumáticos" testID="truck-tyre-size-input" value={f.tyre_size} onChangeText={set("tyre_size")} autoCapitalize="characters" placeholder="Ej. 315/70 R22.5" />
          <SectionTitle>Mantenimiento</SectionTitle>
          <Field label="Km del último mantenimiento" testID="truck-maint-last-km-input" value={f.maintenance_last_km} onChangeText={set("maintenance_last_km")} keyboardType="number-pad" />
          <Field label="Intervalo de mantenimiento (km)" testID="truck-maint-interval-input" value={f.maintenance_interval_km} onChangeText={set("maintenance_interval_km")} keyboardType="number-pad" />
          <Field label="Próximo mantenimiento (fecha)" testID="truck-maint-date-input" value={f.maintenance_next_date} onChangeText={set("maintenance_next_date")} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" />
          <Field label="Notas" testID="truck-notes-input" value={f.notes} onChangeText={set("notes")} multiline />
          <Btn testID="truck-save-button" title="Guardar camión" icon="content-save" onPress={save} loading={busy} big />
          {!!id && <Btn testID="truck-delete-button" title="Borrar camión y todos sus datos" icon="delete-outline" variant="danger" onPress={remove} style={{ marginTop: 12 }} />}
        </KeyboardAwareScrollView>
      )}
    </Gradient>
  );
}
