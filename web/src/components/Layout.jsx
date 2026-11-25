import React, { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { LayoutDashboard, Bell, CalendarDays, Truck, Users, Building2, ClipboardCheck, Package, Clock, FileText, UserCog, LogOut, Menu, X, Disc3 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";

const NAV = [
  { to: "/", label: "Panel", icon: LayoutDashboard, end: true },
  { to: "/alerts", label: "Avisos", icon: Bell, badge: "unread" },
  { to: "/calendar", label: "Calendario", icon: CalendarDays },
  { to: "/today", label: "Fichajes hoy", icon: Clock },
  { to: "/trucks", label: "Camiones", icon: Truck },
  { to: "/tyres", label: "Neumáticos", icon: Disc3 },
  { to: "/jacks", label: "Transpaletas", icon: Package },
  { to: "/checklists", label: "Checklists", icon: ClipboardCheck },
  { to: "/drivers", label: "Empleados", icon: Users },
  { to: "/clients", label: "Empresas cliente", icon: Building2 },
  { to: "/reports", label: "Informes", icon: FileText },
  { to: "/account", label: "Mi cuenta", icon: UserCog },
];

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [summary, setSummary] = useState({});
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () => api("/admin/summary").then((s) => alive && setSummary(s)).catch(() => {});
    load();
    const id = setInterval(load, 30000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const doLogout = () => {
    logout();
    navigate("/login");
  };

  const SideContent = (
    <>
      <div className="flex items-center gap-3 px-5 py-6">
        <img src="/logo.png" alt="Grupo Ponus" className="h-14 w-auto drop-shadow-lg" />
        <div className="leading-tight">
          <div className="text-[11px] font-black uppercase tracking-widest text-ponus-gold">Panel de</div>
          <div className="text-sm font-black tracking-wide text-white">Administración</div>
        </div>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-6">
        {NAV.map(({ to, label, icon: Icon, end, badge }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={() => setOpen(false)}
            data-testid={`nav-${to === "/" ? "home" : to.slice(1)}`}
            className={({ isActive }) =>
              `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                isActive ? "bg-ponus-gold text-ponus-ink shadow-lg shadow-black/20" : "text-white/80 hover:bg-white/10 hover:text-white"
              }`
            }
          >
            <Icon size={19} />
            <span className="flex-1">{label}</span>
            {badge && summary[badge] > 0 && (
              <span className="rounded-full bg-ponus-gold px-2 py-0.5 text-[11px] font-black text-ponus-ink group-aria-[current=page]:bg-ponus-ink group-aria-[current=page]:text-ponus-gold">
                {summary[badge]}
              </span>
            )}
          </NavLink>
        ))}
      </nav>
      {user?.can_clock !== false && (
        <button onClick={() => { setOpen(false); navigate("/conductor"); }} data-testid="go-driver-mode-button" className="mx-3 mb-1 flex items-center gap-3 rounded-xl bg-white/10 px-3 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/20">
          <Truck size={19} /> Modo conductor
        </button>
      )}
      <button onClick={doLogout} data-testid="logout-button" className="mx-3 mb-4 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-white/80 transition-colors hover:bg-white/10 hover:text-white">
        <LogOut size={19} /> Cerrar sesión
      </button>
    </>
  );

  return (
    <div className="flex min-h-screen bg-[#e6ecf6]">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-gradient-to-b from-ponus-deep via-ponus-navy2 to-ponus-navy lg:flex">{SideContent}</aside>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <aside className="absolute left-0 top-0 flex h-full w-64 flex-col bg-gradient-to-b from-ponus-deep via-ponus-navy2 to-ponus-navy">{SideContent}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 bg-gradient-to-r from-ponus-deep via-ponus-navy2 to-ponus-navy px-4 py-3 text-white shadow-lg lg:px-8">
          <button className="lg:hidden" onClick={() => setOpen(true)} data-testid="open-menu">
            <Menu size={22} />
          </button>
          <div className="ml-auto flex items-center gap-3">
            <div className="text-right leading-tight">
              <div className="text-sm font-bold text-white">{user?.name} {user?.surname}</div>
              <div className="text-[11px] text-white/70">{user?.position || "Administración"}</div>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-ponus-gold text-sm font-black text-ponus-ink">
              {(user?.name || "?").slice(0, 1).toUpperCase()}
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 lg:p-8">
          <Outlet context={{ refreshSummary: () => api("/admin/summary").then(setSummary).catch(() => {}) }} />
        </main>
      </div>
    </div>
  );
}
