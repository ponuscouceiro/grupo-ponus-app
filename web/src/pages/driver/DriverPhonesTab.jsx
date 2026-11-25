import React from "react";
import { Phone, User } from "lucide-react";
import { useApi } from "@/lib/useApi";
import { Spinner, EmptyState } from "@/components/common";
import { fullName } from "@/lib/constants";

export default function DriverPhonesTab() {
  const { data, loading } = useApi("/directory");
  if (loading) return <Spinner />;
  const items = data ?? [];

  return (
    <div data-testid="driver-phones-screen">
      <h1 className="mb-4 flex items-center gap-2 text-xl font-black text-ponus-navy">
        <span className="h-6 w-1.5 rounded-full bg-ponus-gold" /> Teléfonos de la empresa
      </h1>
      {!items.length ? (
        <EmptyState icon={Phone} title="Sin contactos" />
      ) : (
        <div className="space-y-2">
          {items.map((u) => (
            <div key={u.id} data-testid={`phone-${u.id}`} className="flex items-center gap-3 rounded-2xl border bg-white p-4">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-ponus-navy2/10 text-ponus-navy2"><User size={20} /></span>
              <div className="min-w-0 flex-1">
                <div className="font-bold text-ponus-ink">{fullName(u)}</div>
                <div className="text-sm text-muted-foreground">{u.position || (u.role === "admin" ? "Administración" : "Chófer")}</div>
              </div>
              {u.phone ? (
                <a href={`tel:${u.phone}`} className="flex items-center gap-1.5 rounded-xl bg-ponus-navy2 px-3 py-2 text-sm font-bold text-white hover:brightness-110">
                  <Phone size={15} /> {u.phone}
                </a>
              ) : (
                <span className="text-sm text-muted-foreground">Sin teléfono</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
