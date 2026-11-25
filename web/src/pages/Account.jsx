import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { KeyRound, LogOut } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { PageHeader } from "@/components/common";
import { Input } from "@/pages/Clients";
import { toast } from "sonner";

export default function Account() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);

  const change = async () => {
    if (!/^\d{4,6}$/.test(next)) return toast.error("El nuevo PIN debe tener de 4 a 6 dígitos");
    setBusy(true);
    try {
      await api("/auth/pin", { method: "PUT", body: { current_pin: cur, new_pin: next } });
      toast.success("PIN actualizado");
      setCur("");
      setNext("");
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="account-screen">
      <PageHeader title="Mi cuenta" subtitle={`${user?.name} ${user?.surname || ""}`} />
      <div className="max-w-md space-y-6">
        <div className="rounded-2xl border bg-white p-6">
          <h2 className="mb-4 flex items-center gap-2 font-bold text-ponus-ink"><KeyRound size={18} /> Cambiar PIN</h2>
          <div className="space-y-3">
            <Input label="PIN actual" type="password" value={cur} onChange={(v) => setCur(v.replace(/\D/g, ""))} testId="current-pin" />
            <Input label="Nuevo PIN" type="password" value={next} onChange={(v) => setNext(v.replace(/\D/g, ""))} testId="new-pin" />
          </div>
          <button onClick={change} disabled={busy} data-testid="change-pin-button" className="mt-4 w-full rounded-xl bg-ponus-navy2 py-3 font-bold text-white hover:brightness-110 disabled:opacity-60">
            Actualizar PIN
          </button>
        </div>
        <button onClick={() => { logout(); navigate("/login"); }} className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 py-3 font-bold text-red-600 hover:bg-red-100">
          <LogOut size={18} /> Cerrar sesión
        </button>
      </div>
    </div>
  );
}
