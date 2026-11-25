import React, { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { Bell, UserCog, LogOut, Clock, CalendarDays, Truck, Phone, ShieldCheck, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { EmptyState } from "@/components/common";
import { fmtDateTime, driverNotifRoute } from "@/lib/constants";

const TABS = [
  { to: "/conductor", label: "Fichar", icon: Clock, end: true },
  { to: "/conductor/calendario", label: "Calendario", icon: CalendarDays },
  { to: "/conductor/camiones", label: "Camiones", icon: Truck },
  { to: "/conductor/telefonos", label: "Teléfonos", icon: Phone },
];

export function DriverLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const notifs = useApi("/notifications");
  const [notifOpen, setNotifOpen] = useState(false);
  const unread = notifs.data?.unread ?? 0;

  useEffect(() => {
    const id = setInterval(() => notifs.reload(), 30000);
    return () => clearInterval(id);
  }, [notifs]);

  const openNotifs = async () => {
    setNotifOpen(true);
    await api("/notifications/read-all", { method: "POST" }).catch(() => {});
    notifs.reload();
  };

  return (
    <div className="min-h-screen bg-[#e6ecf6]">
      <header className="bg-gradient-to-r from-ponus-deep via-ponus-navy2 to-ponus-navy text-white shadow-lg">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <img src="/logo.png" alt="Grupo Ponus" className="h-9 w-auto" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-bold">Hola, {user?.name}</div>
            <div className="text-[11px] text-white/70">Panel del conductor</div>
          </div>
          {user?.role === "admin" && (
            <button onClick={() => navigate("/")} data-testid="driver-to-admin-button" title="Modo administración" className="rounded-xl bg-white/10 p-2 hover:bg-white/20">
              <ShieldCheck size={20} />
            </button>
          )}
          <button onClick={openNotifs} data-testid="driver-notifications-button" className="relative rounded-xl bg-white/10 p-2 hover:bg-white/20">
            <Bell size={20} />
            {unread > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-ponus-gold px-1 text-[11px] font-black text-ponus-ink">{unread}</span>}
          </button>
          <button onClick={() => navigate("/conductor/cuenta")} data-testid="driver-account-button" className="rounded-xl bg-white/10 p-2 hover:bg-white/20"><UserCog size={20} /></button>
          <button onClick={() => { logout(); navigate("/login"); }} data-testid="driver-logout-button" className="rounded-xl bg-white/10 p-2 hover:bg-white/20"><LogOut size={20} /></button>
        </div>
        <nav className="mx-auto flex max-w-3xl gap-1 px-2 pb-2">
          {TABS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              data-testid={`driver-tab-${label.toLowerCase()}`}
              className={({ isActive }) =>
                `flex flex-1 flex-col items-center gap-0.5 rounded-xl py-2 text-xs font-bold transition ${isActive ? "bg-ponus-gold text-ponus-ink" : "text-white/80 hover:bg-white/10"}`
              }
            >
              <Icon size={18} />
              {label}
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-3xl p-4">
        <Outlet context={{ reloadNotifs: notifs.reload }} />
      </main>

      <Dialog open={notifOpen} onOpenChange={setNotifOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Notificaciones</DialogTitle></DialogHeader>
          <NotifList items={notifs.data?.items ?? []} onChanged={notifs.reload} onClose={() => setNotifOpen(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function NotifList({ items, onChanged, onClose }) {
  const navigate = useNavigate();
  const del = async (e, n) => {
    e.stopPropagation();
    await api(`/notifications/${n.id}`, { method: "DELETE" });
    onChanged();
  };
  const go = (n) => {
    onClose?.();
    navigate(driverNotifRoute(n));
  };
  if (!items.length) return <EmptyState icon={Bell} title="Sin notificaciones" />;
  return (
    <div className="space-y-2">
      {items.map((n) => (
        <div key={n.id} onClick={() => go(n)} data-testid={`driver-notification-${n.id}`} className={`flex cursor-pointer items-start justify-between gap-3 rounded-xl border p-3 transition hover:border-ponus-blue/60 ${n.read ? "bg-white" : "border-ponus-blue/40 bg-ponus-blue/5"}`}>
          <div>
            <div className="font-bold text-ponus-ink">{n.title}</div>
            <p className="mt-0.5 text-sm text-slate-700">{n.body}</p>
            <p className="mt-1 text-xs text-muted-foreground">{fmtDateTime(n.created_at)}</p>
          </div>
          <button onClick={(e) => del(e, n)} className="text-slate-400 hover:text-red-500"><Trash2 size={18} /></button>
        </div>
      ))}
    </div>
  );
}
