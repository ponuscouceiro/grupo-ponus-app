import React, { useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { useAuth } from "@/context/AuthContext";
import { SignaturePad } from "@/components/SignaturePad";
import { Spinner } from "@/components/common";

export default function Discipline() {
  const { user, setUser } = useAuth();
  const { data } = useApi("/discipline");
  const [sig, setSig] = useState({ strokes: [], ratio: 3 });
  const [dni, setDni] = useState(user?.dni || "");
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!data) return <div className="flex min-h-screen items-center justify-center bg-slate-100"><Spinner /></div>;

  const submit = async () => {
    setError("");
    if (!accepted) return setError("Marca la casilla de aceptación para continuar");
    if ((sig.strokes || []).reduce((n, s) => n + s.length, 0) < 5) return setError("Dibuja tu firma en el recuadro");
    if (!user?.dni && !dni.trim()) return setError("Indica tu DNI");
    setBusy(true);
    try {
      const updated = await api("/discipline/sign", { method: "POST", body: { strokes: sig.strokes, ratio: sig.ratio, dni: dni.trim() } });
      setUser(updated);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 py-8" data-testid="discipline-screen">
      <div className="mx-auto max-w-3xl px-5">
        <div className="mb-5 flex items-center gap-3">
          <ShieldCheck className="text-ponus-navy2" size={30} />
          <div>
            <h1 className="text-2xl font-black text-ponus-ink">{data.title}</h1>
            <p className="text-sm text-muted-foreground">Versión {data.version} · Lee y firma para continuar</p>
          </div>
        </div>

        <div className="max-h-[48vh] space-y-2 overflow-y-auto rounded-2xl border bg-white p-6 text-sm leading-relaxed text-slate-700">
          {data.blocks.map((b, i) =>
            b.kind === "h" ? (
              <h3 key={i} className="pt-2 text-base font-bold text-ponus-ink">
                {b.text}
              </h3>
            ) : (
              <p key={i} className="text-justify">
                {b.text}
              </p>
            ),
          )}
        </div>

        <div className="mt-5 space-y-4 rounded-2xl border bg-white p-6">
          {!user?.dni && (
            <div>
              <label className="mb-1.5 block text-sm font-bold text-ponus-ink">DNI</label>
              <input
                data-testid="discipline-dni-input"
                value={dni}
                onChange={(e) => setDni(e.target.value.toUpperCase())}
                placeholder="12345678A"
                className="w-full rounded-xl border border-slate-300 px-4 py-2.5 outline-none focus:border-ponus-blue focus:ring-2 focus:ring-ponus-blue/30"
              />
            </div>
          )}
          <div>
            <label className="mb-1.5 block text-sm font-bold text-ponus-ink">Firma</label>
            <SignaturePad onChange={setSig} />
          </div>
          <label className="flex items-start gap-3 text-sm text-slate-700">
            <input type="checkbox" data-testid="discipline-accept" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-0.5 h-5 w-5 accent-ponus-navy2" />
            <span>He leído y acepto el presente régimen disciplinario.</span>
          </label>
          {error && <p className="rounded-xl bg-red-500 px-4 py-2.5 text-sm font-semibold text-white">{error}</p>}
          <button
            onClick={submit}
            disabled={busy}
            data-testid="discipline-sign-button"
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-ponus-gold py-3.5 font-black text-ponus-ink transition hover:brightness-105 disabled:opacity-60"
          >
            {busy ? <Loader2 className="animate-spin" size={20} /> : <ShieldCheck size={20} />} Firmar y continuar
          </button>
        </div>
      </div>
    </div>
  );
}
