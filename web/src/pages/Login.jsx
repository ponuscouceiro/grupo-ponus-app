import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { LogIn, Loader2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (!username.trim() || !/^\d{4,6}$/.test(pin)) {
      setError("Introduce tu usuario y un PIN de 4 a 6 dígitos");
      return;
    }
    setBusy(true);
    try {
      const u = await login(username.trim(), pin);
      navigate(u.role === "admin" ? "/" : "/conductor");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-ponus-deep via-ponus-navy2 to-ponus-navy p-6" data-testid="login-screen">
      <div className="w-full max-w-md">
        <div className="mb-8 flex flex-col items-center text-center">
          <img src="/logo.png" alt="Grupo Ponus" className="mb-4 w-80 drop-shadow-2xl" />
          <p className="text-base font-semibold text-ponus-gold">Gestión de flota y personal</p>
        </div>
        <form onSubmit={submit} className="space-y-4 rounded-3xl border border-white/10 bg-white/95 p-7 shadow-2xl backdrop-blur">
          <div>
            <label className="mb-1.5 block text-sm font-bold text-ponus-ink">Usuario o teléfono</label>
            <input
              data-testid="login-username-input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoCapitalize="none"
              autoCorrect="off"
              placeholder="tu usuario"
              className="w-full rounded-xl border border-slate-300 px-4 py-3 text-base outline-none focus:border-ponus-blue focus:ring-2 focus:ring-ponus-blue/30"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-bold text-ponus-ink">PIN</label>
            <input
              data-testid="login-pin-input"
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
              placeholder="••••"
              className="w-full rounded-xl border border-slate-300 px-4 py-3 text-base tracking-[0.3em] outline-none focus:border-ponus-blue focus:ring-2 focus:ring-ponus-blue/30"
            />
          </div>
          {error && (
            <p data-testid="login-error" className="rounded-xl bg-red-500 px-4 py-2.5 text-sm font-semibold text-white">
              {error}
            </p>
          )}
          <button
            type="submit"
            data-testid="login-submit-button"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-ponus-gold py-3.5 text-base font-black text-ponus-ink transition hover:brightness-105 disabled:opacity-60"
          >
            {busy ? <Loader2 className="animate-spin" size={20} /> : <LogIn size={20} />} Entrar
          </button>
          <p className="text-center text-xs text-muted-foreground">Tu PIN es personal. Lo facilita el administrador.</p>
        </form>
      </div>
    </div>
  );
}
