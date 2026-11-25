import React, { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarClock, AlertOctagon, TruckIcon, HardHat, Users, Building2, Package, ClipboardCheck, FileText, HardDriveUpload, Check, Download, Upload, Loader2, DatabaseBackup } from "lucide-react";
import { api, uploadFile } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { PageHeader, Spinner } from "@/components/common";
import { toast } from "sonner";

const STATS = [
  { key: "pending_requests", label: "Solicitudes pendientes", icon: CalendarClock, color: "bg-amber-500", go: "/alerts" },
  { key: "pending_incidents", label: "Incidencias pendientes", icon: AlertOctagon, color: "bg-red-500", go: "/alerts?tab=incidents" },
  { key: "trucks_alert", label: "Camiones a revisar", icon: TruckIcon, color: "bg-rose-600", go: "/trucks" },
  { key: "working_today", label: "Fichajes hoy", icon: HardHat, color: "bg-green-600", go: "/today" },
];

const ACTIONS = [
  { label: "Empleados", icon: Users, go: "/drivers" },
  { label: "Camiones", icon: TruckIcon, go: "/trucks" },
  { label: "Empresas cliente", icon: Building2, go: "/clients" },
  { label: "Transpaletas", icon: Package, go: "/jacks" },
  { label: "Checklists", icon: ClipboardCheck, go: "/checklists" },
  { label: "Informes", icon: FileText, go: "/reports" },
];

export default function Dashboard() {
  const navigate = useNavigate();
  const { data, loading } = useApi("/admin/summary");

  if (loading) return <Spinner />;
  const d = data ?? {};

  return (
    <div data-testid="dashboard-screen">
      <PageHeader title="Panel de administración" subtitle="Resumen de la flota y el personal" />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {STATS.map((s) => (
          <button
            key={s.key}
            data-testid={`stat-${s.key}`}
            onClick={() => navigate(s.go)}
            className="flex flex-col items-start gap-3 rounded-2xl bg-gradient-to-br from-ponus-navy2 to-ponus-navy p-5 text-left shadow-md ring-1 ring-white/10 transition hover:-translate-y-0.5 hover:shadow-xl hover:ring-ponus-gold/60"
          >
            <span className={`flex h-11 w-11 items-center justify-center rounded-xl text-white ${s.color}`}>
              <s.icon size={22} />
            </span>
            <span className="text-3xl font-black text-ponus-gold">{d[s.key] ?? "–"}</span>
            <span className="text-sm font-semibold text-white/85">{s.label}</span>
          </button>
        ))}
      </div>

      <DriveCard />

      <BackupCard />

      <h2 className="mb-3 mt-8 flex items-center gap-2 text-lg font-bold text-ponus-navy"><span className="h-5 w-1.5 rounded-full bg-ponus-gold" /> Accesos rápidos</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {ACTIONS.map((a) => (
          <button
            key={a.label}
            onClick={() => navigate(a.go)}
            data-testid={`action-${a.go.slice(1)}`}
            className="flex flex-col items-center gap-2 rounded-2xl border border-ponus-navy2/15 bg-white p-5 text-center transition hover:-translate-y-0.5 hover:border-ponus-gold hover:shadow-lg"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-ponus-navy2 text-white">
              <a.icon size={24} />
            </span>
            <span className="text-sm font-bold text-ponus-navy">{a.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function DriveCard() {
  const { data, reload } = useApi("/drive/status");
  if (!data) return null;
  const redirect = `${process.env.REACT_APP_BACKEND_URL}/api/drive/callback`;

  const connect = async () => {
    try {
      const r = await api(`/drive/auth-url?redirect=${encodeURIComponent(process.env.REACT_APP_BACKEND_URL)}`);
      window.open(r.url, "_blank");
      setTimeout(reload, 3000);
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <div className="mt-6 flex flex-col gap-4 rounded-2xl border bg-white p-5 sm:flex-row sm:items-center" data-testid="drive-status-card">
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white ${data.connected ? "bg-green-600" : "bg-amber-500"}`}>
        {data.connected ? <Check size={22} /> : <HardDriveUpload size={22} />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="font-bold text-ponus-ink">Google Drive</div>
        <div className="text-sm text-muted-foreground" data-testid="drive-status-text">
          {data.connected ? "Conectado · los archivos se guardan en Drive" : "Sin conectar · necesario para subir archivos e informes"}
        </div>
        {!data.connected && (
          <div className="mt-2 text-xs text-muted-foreground">
            URI de redirección para Google Cloud: <span className="select-all font-mono text-ponus-blue">{redirect}</span>
          </div>
        )}
      </div>
      {!data.connected && data.client_ready && (
        <button onClick={connect} data-testid="drive-connect-button" className="rounded-xl bg-ponus-navy2 px-5 py-2.5 font-bold text-white transition hover:brightness-110">
          Conectar
        </button>
      )}
    </div>
  );
}


function BackupCard() {
  const fileRef = useRef(null);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);

  const doExport = async () => {
    setExporting(true);
    try {
      const data = await api("/admin/export-backup");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `copia-grupo-ponus-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Copia de seguridad descargada");
    } catch (e) {
      toast.error(e.message);
    } finally {
      setExporting(false);
    }
  };

  const doImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!window.confirm("Se restaurarán los datos del archivo. Los registros existentes se actualizarán y no se duplicarán. ¿Continuar?")) {
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    setImporting(true);
    try {
      const r = await uploadFile("/admin/import-backup", file);
      const total = Object.values(r.imported || {}).reduce((a, b) => a + b, 0);
      toast.success(`Copia importada · ${total} registro(s) restaurados`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="mt-6 flex flex-col gap-4 rounded-2xl border bg-white p-5 sm:flex-row sm:items-center" data-testid="backup-card">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-ponus-navy2 text-white"><DatabaseBackup size={22} /></span>
      <div className="min-w-0 flex-1">
        <div className="font-bold text-ponus-ink">Copia de seguridad completa (JSON)</div>
        <div className="text-sm text-muted-foreground">Descarga o restaura todos los datos (usuarios, chóferes, camiones, jornadas, hojas de ruta, clientes y configuración).</div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button onClick={doExport} disabled={exporting} data-testid="export-backup-button" className="flex items-center gap-2 rounded-xl bg-ponus-navy2 px-4 py-2.5 font-bold text-white transition hover:brightness-110 disabled:opacity-60">
          {exporting ? <Loader2 className="animate-spin" size={18} /> : <Download size={18} />} Exportar copia completa (JSON)
        </button>
        <input ref={fileRef} type="file" accept="application/json,.json" onChange={doImport} className="hidden" id="import-backup-input" data-testid="import-backup-input" />
        <label htmlFor="import-backup-input" className="flex cursor-pointer items-center gap-2 rounded-xl border border-ponus-navy2 px-4 py-2.5 font-bold text-ponus-navy2 transition hover:bg-ponus-navy2/5">
          {importing ? <Loader2 className="animate-spin" size={18} /> : <Upload size={18} />} Importar copia completa (JSON)
        </label>
      </div>
    </div>
  );
}
