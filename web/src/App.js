import { BrowserRouter, Routes, Route, Navigate, Outlet } from "react-router-dom";
import { Toaster } from "sonner";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { Layout } from "@/components/Layout";
import { DriverLayout } from "@/components/DriverLayout";
import { Spinner } from "@/components/common";
import Login from "@/pages/Login";
import Discipline from "@/pages/Discipline";
import Dashboard from "@/pages/Dashboard";
import Alerts from "@/pages/Alerts";
import Calendar from "@/pages/Calendar";
import Today from "@/pages/Today";
import Trucks from "@/pages/Trucks";
import TruckDetail from "@/pages/TruckDetail";
import Tyres from "@/pages/Tyres";
import Jacks from "@/pages/Jacks";
import Checklists from "@/pages/Checklists";
import Drivers from "@/pages/Drivers";
import Clients from "@/pages/Clients";
import Reports from "@/pages/Reports";
import Account from "@/pages/Account";
import DriverHome from "@/pages/driver/DriverHome";
import DriverCalendarTab from "@/pages/driver/DriverCalendarTab";
import DriverTrucksTab from "@/pages/driver/DriverTrucksTab";
import DriverPhonesTab from "@/pages/driver/DriverPhonesTab";
import ChecklistForm from "@/pages/driver/ChecklistForm";
import IncidentNew from "@/pages/driver/IncidentNew";
import RequestNew from "@/pages/driver/RequestNew";

function FullSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100">
      <Spinner />
    </div>
  );
}

// Auth + discipline gate; renders the nested routes once passed.
function Protected() {
  const { user, loading } = useAuth();
  if (loading) return <FullSpinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (!user.discipline_signed) return <Discipline />;
  return <Outlet />;
}

function AdminOnly() {
  const { user } = useAuth();
  return user.role === "admin" ? <Outlet /> : <Navigate to="/conductor" replace />;
}

function DriverAllowed() {
  const { user } = useAuth();
  const ok = user.role === "driver" || (user.role === "admin" && user.can_clock !== false);
  return ok ? <Outlet /> : <Navigate to="/" replace />;
}

function RoleRedirect() {
  const { user } = useAuth();
  return <Navigate to={user?.role === "admin" ? "/" : "/conductor"} replace />;
}

function LoginGate() {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen bg-ponus-navy" />;
  if (user) return <Navigate to={user.role === "admin" ? "/" : "/conductor"} replace />;
  return <Login />;
}

function App() {
  return (
    <AuthProvider>
      <Toaster position="top-right" richColors />
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginGate />} />
          <Route element={<Protected />}>
            {/* Admin / Office panel */}
            <Route element={<AdminOnly />}>
              <Route element={<Layout />}>
                <Route path="/" element={<Dashboard />} />
                <Route path="/alerts" element={<Alerts />} />
                <Route path="/calendar" element={<Calendar />} />
                <Route path="/today" element={<Today />} />
                <Route path="/trucks" element={<Trucks />} />
                <Route path="/trucks/:id" element={<TruckDetail />} />
                <Route path="/tyres" element={<Tyres />} />
                <Route path="/jacks" element={<Jacks />} />
                <Route path="/checklists" element={<Checklists />} />
                <Route path="/drivers" element={<Drivers />} />
                <Route path="/clients" element={<Clients />} />
                <Route path="/reports" element={<Reports />} />
                <Route path="/account" element={<Account />} />
              </Route>
            </Route>

            {/* Driver app */}
            <Route element={<DriverAllowed />}>
              <Route path="/conductor" element={<DriverLayout />}>
                <Route index element={<DriverHome />} />
                <Route path="calendario" element={<DriverCalendarTab />} />
                <Route path="camiones" element={<DriverTrucksTab />} />
                <Route path="telefonos" element={<DriverPhonesTab />} />
                <Route path="cuenta" element={<Account />} />
                <Route path="checklist" element={<ChecklistForm />} />
                <Route path="incidencia" element={<IncidentNew />} />
                <Route path="solicitud" element={<RequestNew />} />
              </Route>
            </Route>

            <Route path="*" element={<RoleRedirect />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
