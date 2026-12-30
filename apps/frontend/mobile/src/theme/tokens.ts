// The web app's design tokens at phone width (apps/frontend/web/src/app/globals.css). Names follow its CSS variables.
// The last group holds values that later rules in that file hard-code or mix, so they have no variable on the web.

export type ThemeColors = typeof light;
export type ThemeShadows = typeof lightShadows;

const light = {
  ink: "#0b0d12",
  inkSoft: "#3a404c",
  copy: "#4a5160",
  muted: "#5a6170",
  faint: "#616877",
  placeholder: "#6a7180",
  accent: "#2f6bff",
  accentText: "#1f46a6",
  accentDeep: "#1f46a6",
  accentSolid: "#2a64f0",
  accentHi: "#5486ff",
  onAccent: "#ffffff",
  line: "#e3e7ee",
  lineStrong: "#d3d8e0",
  divider: "#cbd2de",
  paper: "#ffffff",
  mist: "#f5f7fa",
  haze: "#eef2f8",
  surface: "#ffffff",
  surfaceSubtle: "#fbfcfd",
  surfaceMuted: "#f7f8fa",
  surfacePill: "#f2f4f7",
  surfaceHover: "#ebf0f7",
  surfaceActive: "#e6ecf8",
  surfaceSelect: "#e9ecf1",
  surfaceSelectHover: "#dde1e8",
  iconBoxBorder: "#dbe3f3",
  chipActiveBorder: "#a9c1ff",
  toggleOff: "#d5d9e0",
  buttonDisabledBg: "#e3e7ee",
  buttonDisabledFg: "#5a6170",
  scrim: "rgba(11, 13, 18, 0.45)",
  dangerBg: "#fdf1f0",
  dangerBorder: "#e0584d",
  dangerText: "#b3342a",
  noticeBg: "#fff4e2",
  noticeText: "#8f5207",
  warningText: "#6b3d05",

  canvas: "#ffffff",
  canvasDot: "rgba(70, 76, 90, 0.16)",
  particle: "rgb(70, 76, 90)",
  sidebar: "#e1e2e4",
  sidebarSelected: "#c9cbd0",
  userBubble: "#d1deff",
  memberBubble: "#eef0f3",
  focusBorder: "rgba(61, 119, 255, 0.45)",
  selectDisc: "#0a84ff"
};

const dark: ThemeColors = {
  ink: "#e8eaef",
  inkSoft: "#cdd2db",
  copy: "#bcc2cc",
  muted: "#a9b0bc",
  faint: "#9ba2ae",
  placeholder: "#828996",
  accent: "#3d77ff",
  accentText: "#9bb8ff",
  accentDeep: "#2349b8",
  accentSolid: "#3169e8",
  accentHi: "#6a95ff",
  onAccent: "#ffffff",
  line: "rgba(255, 255, 255, 0.1)",
  lineStrong: "rgba(255, 255, 255, 0.16)",
  divider: "rgba(255, 255, 255, 0.18)",
  paper: "#15171d",
  mist: "#0f1116",
  haze: "#1c2029",
  surface: "#1b1e25",
  surfaceSubtle: "#1a1d24",
  surfaceMuted: "#1e2129",
  surfacePill: "#1e2129",
  surfaceHover: "#222630",
  surfaceActive: "#232d42",
  surfaceSelect: "#272b34",
  surfaceSelectHover: "#313642",
  iconBoxBorder: "rgba(106, 149, 255, 0.25)",
  chipActiveBorder: "#5486ff",
  toggleOff: "#3b404c",
  buttonDisabledBg: "#272b34",
  buttonDisabledFg: "#9ba2ae",
  scrim: "rgba(0, 0, 0, 0.65)",
  dangerBg: "#2b1716",
  dangerBorder: "rgba(255, 143, 133, 0.45)",
  dangerText: "#ff8f85",
  noticeBg: "#262014",
  noticeText: "#f5cf8f",
  warningText: "#f5cf8f",

  canvas: "#0b0d12",
  canvasDot: "rgba(120, 130, 150, 0.22)",
  particle: "rgb(205, 210, 219)",
  sidebar: "#0f1116",
  sidebarSelected: "rgba(255, 255, 255, 0.12)",
  userBubble: "#223255",
  memberBubble: "#1b1e25",
  focusBorder: "rgba(61, 119, 255, 0.45)",
  selectDisc: "#0a84ff"
};

const composerFocus =
  "0 0 0 1px rgba(61, 119, 255, 0.12), 0 0 18px 2px rgba(61, 119, 255, 0.14), 0 0 42px 6px rgba(61, 119, 255, 0.08), 0 18px 40px -24px rgba(47, 107, 255, 0.35)";
const menu = "0 12px 32px rgba(0, 0, 0, 0.28), 0 2px 6px rgba(0, 0, 0, 0.12)";
const drawer = "12px 0 40px rgba(0, 0, 0, 0.35)";
const accountMenu = "0 8px 24px rgba(0, 0, 0, 0.18)";

// CSS box-shadow strings for the `boxShadow` style.
const lightShadows = {
  card: "0 3px 0 #e3e7ee, 0 18px 36px -20px rgba(11, 13, 18, 0.18)",
  focus: "0 0 0 3px rgba(47, 107, 255, 0.14)",
  keyAccent: "inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 3px 0 #1f46a6, 0 8px 16px -8px rgba(47, 107, 255, 0.45)",
  composerFocus,
  menu,
  drawer,
  accountMenu
};

const darkShadows: ThemeShadows = {
  card: "0 3px 0 #0a0b0e, 0 22px 44px -20px rgba(0, 0, 0, 0.72)",
  focus: "0 0 0 3px rgba(61, 119, 255, 0.24)",
  keyAccent: "inset 0 1px 0 rgba(255, 255, 255, 0.28), 0 3px 0 #1c3a94, 0 10px 20px -8px rgba(0, 0, 0, 0.65)",
  composerFocus,
  menu,
  drawer,
  accountMenu
};

export const palettes = {
  light: { colors: light, shadows: lightShadows },
  dark: { colors: dark, shadows: darkShadows }
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { sm: 6, md: 8, lg: 10, xl: 12, card: 14, composer: 18, bubble: 22, pill: 999 } as const;

// Shared phone-width measurements. Touch targets are at least 44 points.
export const layout = {
  touch: 44,
  topBar: 56,
  drawerHeader: 60,
  topBarPadding: 22,
  chatPadding: 20,
  drawerPadding: 22,
  // Drawer rows start 6 points from the drawer's edges, wider than its text column.
  drawerRowInset: 6,
  contentMaxWidth: 760
} as const;
