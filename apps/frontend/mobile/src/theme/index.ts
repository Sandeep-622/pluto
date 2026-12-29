import { useColorScheme } from "react-native";

export type Theme = {
  colors: {
    background: string;
    surface: string;
    text: string;
    textMuted: string;
    border: string;
    primary: string;
    onPrimary: string;
    link: string;
    danger: string;
    dangerSurface: string;
    warning: string;
    warningSurface: string;
  };
  statusBarStyle: "light" | "dark";
};

const light: Theme = {
  colors: {
    background: "#FFFFFF",
    surface: "#F2F4F7",
    text: "#101828",
    textMuted: "#475467",
    border: "#E4E7EC",
    primary: "#1D4ED8",
    onPrimary: "#FFFFFF",
    link: "#1D4ED8",
    danger: "#B42318",
    dangerSurface: "#FEF3F2",
    warning: "#B54708",
    warningSurface: "#FFFAEB"
  },
  statusBarStyle: "dark"
};

const dark: Theme = {
  colors: {
    background: "#0B0F14",
    surface: "#161B22",
    text: "#F2F4F7",
    textMuted: "#98A2B3",
    border: "#2B3440",
    primary: "#60A5FA",
    onPrimary: "#0B0F14",
    link: "#60A5FA",
    danger: "#F97066",
    dangerSurface: "#3A1714",
    warning: "#FDB022",
    warningSurface: "#3A2A10"
  },
  statusBarStyle: "light"
};

export function useTheme(): Theme {
  return useColorScheme() === "dark" ? dark : light;
}

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;
