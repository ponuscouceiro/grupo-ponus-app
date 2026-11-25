// Design tokens for GRUPO PONUS. Single "light" key, but the palette is a deep-blue gradient UI.
// A plain key is a background, its `on` partner is the text/icon on top of it.
import { useMemo } from "react";
import { Appearance, StyleSheet, useColorScheme } from "react-native";

export type ColorScheme = "light" | "dark";

const light = {
  surface: "#0B2A5B",
  onSurface: "#FFFFFF",
  surfaceSecondary: "rgba(255,255,255,0.10)",
  onSurfaceSecondary: "#E6EEFA",
  surfaceTertiary: "rgba(255,255,255,0.16)",
  onSurfaceTertiary: "#D3E1F5",
  surfaceInverse: "#FFFFFF",
  onSurfaceInverse: "#0B2A5B",
  muted: "#A9C0E0",

  brand: "#2F7BF5",
  onBrand: "#FFFFFF",
  brandPrimary: "#FFB627",
  onBrandPrimary: "#0A1F44",
  brandSecondary: "#2F7BF5",
  onBrandSecondary: "#FFFFFF",
  brandTertiary: "rgba(47,123,245,0.28)",
  onBrandTertiary: "#FFFFFF",

  success: "#22C55E",
  onSuccess: "#FFFFFF",
  warning: "#F59E0B",
  onWarning: "#0A1F44",
  error: "#EF4444",
  onError: "#FFFFFF",
  info: "#38BDF8",
  onInfo: "#0A1F44",

  border: "rgba(255,255,255,0.16)",
  borderStrong: "rgba(255,255,255,0.45)",
  divider: "rgba(255,255,255,0.10)",

  // App specific
  gradientTop: "#071936",
  gradientMid: "#0F3A78",
  gradientBottom: "#1C62BE",
  tabBar: "#071936",
  sheet: "#0E2F63",
  backdrop: "rgba(3,10,25,0.6)",
  dayAsistencia: "#22C55E",
  dayBaja: "#EF4444",
  dayBajaMedica: "#991B1B",
  dayVacaciones: "#1F3FD1",
  dayVacacionesAnt: "#7DD3FC",
  dayOtros: "#A855F7",
  dayHalf: "#FACC15",
  dayAsuntos: "#2DD4BF",
  dayPermisos: "#EC4899",
  onDayLight: "#0A1F44",
  holiday: "#FFB627",
  signaturePaper: "#FFFFFF",
  signatureInk: "#0A1F44",
};

export type ThemeColors = typeof light;

export const defaultScheme = "light" satisfies ColorScheme;

export const themes: { light: ThemeColors; dark?: ThemeColors } = { light };

export function setColorScheme(scheme: ColorScheme | null) {
  Appearance.setColorScheme?.(scheme ?? "unspecified");
}

setColorScheme?.(themes.dark ? null : defaultScheme);

export function useTheme(): { scheme: ColorScheme; colors: ThemeColors } {
  const system = useColorScheme();
  const scheme: ColorScheme = (system === "light" || system === "dark") && themes[system] ? system : defaultScheme;
  return { scheme, colors: themes[scheme] ?? themes.light };
}

export const colors = light;

export function makeStyles<T extends StyleSheet.NamedStyles<T> | StyleSheet.NamedStyles<any>>(
  factory: (colors: ThemeColors) => T & StyleSheet.NamedStyles<any>,
): () => T {
  return function useStyles(): T {
    const { colors } = useTheme();
    return useMemo(() => StyleSheet.create(factory(colors)), [colors]);
  };
}
