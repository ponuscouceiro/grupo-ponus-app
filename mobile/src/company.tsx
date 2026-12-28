import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "@/src/api";

export type BrandPaletteKey = "ponus" | "emerald" | "crimson" | "slate" | "amber";
export type ImageQualityKey = "low" | "medium" | "high";

export const IMAGE_QUALITY_VALUE: Record<ImageQualityKey, number> = {
  low: 0.35,
  medium: 0.6,
  high: 0.85,
};

let currentImageQuality: number = 0.6;
export function getImageQuality() {
  return currentImageQuality;
}

export type BrandPalette = {
  key: BrandPaletteKey;
  label: string;
  gradientTop: string;
  gradientMid: string;
  gradientBottom: string;
  brandPrimary: string;
  onBrandPrimary: string;
};

export const BRAND_PALETTES: Record<BrandPaletteKey, BrandPalette> = {
  ponus: { key: "ponus", label: "Azul Ponus (Original)", gradientTop: "#0B192C", gradientMid: "#13294B", gradientBottom: "#081220", brandPrimary: "#38BDF8", onBrandPrimary: "#062033" },
  emerald: { key: "emerald", label: "Verde Logística", gradientTop: "#06281E", gradientMid: "#0D3B2E", gradientBottom: "#041A13", brandPrimary: "#34D399", onBrandPrimary: "#04261B" },
  crimson: {key: "crimson", label: "Rojo Transporte", gradientTop: "#2A0B12", gradientMid: "#43121D", gradientBottom: "#1B060B", brandPrimary: "#FB7185", onBrandPrimary: "#330710" },
  slate: { key: "slate", label: "Gris Ejecutivo", gradientTop: "#111827", gradientMid: "#1F2937", gradientBottom: "#0B0F19", brandPrimary: "#93C5FD", onBrandPrimary: "#0F172A" },
  amber: {key: "amber", label: "Ámbar Industrial", gradientTop: "#241707", gradientMid: "#3B260C", gradientBottom: "#160E04", brandPrimary: "#FBBF24", onBrandPrimary: "#291803" },
};

export type CompanySettings = {
  company_name: string;
  tagline: string;
  logo_url: string;
  cif: string;
  address: string;
  phone: string;
  email: string;
  palette: BrandPaletteKey;
  image_quality: ImageQualityKey;
  footer_note: string;
};

export const DEFAULT_COMPANY: CompanySettings = {
  company_name: "GRUPO PONUS",
  tagline: "Gestión de flota y personal",
  logo_url: "",
  cif: "",
  address: "",
  phone: "",
  email: "",
  palette: "ponus",
  image_quality: "medium",
  footer_note: "",
};

type CompanyCtx = {
  company: CompanySettings;
  palette: BrandPalette;
  reloadCompany: () => Promise<void>;
  setCompanyLocal: (next: CompanySettings) => void;
};

const Ctx = createContext<CompanyCtx>({
  company: DEFAULT_COMPANY,
  palette: BRAND_PALETTES.ponus,
  reloadCompany: async () => {},
  setCompanyLocal: () => {},
});

export function CompanyProvider({ children }: {children: React.ReactNode }) {
  const [company, setCompany] = useState<CompanySettings>(DEFAULT_COMPANY);

  const apply = useCallback((next: CompanySettings) => {
    setCompany(next);
    currentImageQuality = IMAGE_QUALITY_VALUE[next.image_quality] ?? 0.6;
  }, []);

  const reloadCompany = useCallback(async () => {
    try {
      const data = await api<Partial<CompanySettings>>("/company-settings");
      if (data && typeof data === "object") {
        apply({ ...DEFAULT_COMPANY, ...data });
      }
    } catch {}
  }, [apply]);

  useEffect(() => {
    reloadCompany();
  }, [reloadCompany]);

  const palette = BRAND_PALETTES[company.palette] ?? BRAND_PALETTES.ponus;

  return (
    <Ctx.Provider value={{ company, palette, reloadCompany, setCompanyLocal: apply }}>
      {children}
    </Ctx.Provider>
  );
}

export function useCompany() {
  return useContext(Ctx);
}
