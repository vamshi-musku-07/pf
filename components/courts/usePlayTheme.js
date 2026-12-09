import { useAppearance } from "@/context/AppearanceContext";

const LIGHT = {
  bg: "#FFFFFF",
  surface: "#FFFFFF",
  surfaceMuted: "#F3F4F6",
  sheet: "#FFFFFF",
  sheetElevated: "#FFFFFF",
  text: "#111827",
  textSecondary: "#6B7280",
  textMuted: "#9CA3AF",
  border: "#E5E7EB",
  borderStrong: "#D1D5DB",
  accent: "#9AEA62",
  cta: "#111827",
  ctaText: "#FFFFFF",
  galleryBone: "#E5E7EB",
};

const DARK = {
  bg: "#0A0A0C",
  surface: "#16161A",
  surfaceMuted: "#1E1E24",
  sheet: "#121216",
  sheetElevated: "#1C1C22",
  text: "#F5F5F7",
  textSecondary: "#A1A1AA",
  textMuted: "#71717A",
  border: "#27272A",
  borderStrong: "#3F3F46",
  accent: "#9AEA62",
  cta: "#9AEA62",
  ctaText: "#081126",
  galleryBone: "#2A2A33",
};

export function useHomeTheme() {
  const { isDark } = useAppearance();
  const colors = isDark ? DARK : LIGHT;
  return {
    isDark,
    colors,
    dark: (style) => (isDark ? style : undefined),
    icon: (lightHex, darkKey = "text") => (isDark ? colors[darkKey] : lightHex),
  };
}

export function useTheme() {
  return useHomeTheme();
}
