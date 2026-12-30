import Svg, { Circle, Path, Rect } from "react-native-svg";
import { useTheme } from "@/theme";

// Path data copied from apps/frontend/web/src/components/icon.tsx.
const paths = {
  plus: "M12 5v14M5 12h14",
  edit: "M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z",
  pin: "M12 17v5M8.5 3h7l-1 6 3.5 3.5v1.5h-12V12.5L9.5 9l-1-6Z",
  paperclip: "m16 6-8.414 8.586a2 2 0 0 0 2.828 2.828l8.414-8.586a4 4 0 0 0-5.656-5.656l-8.415 8.585a6 6 0 1 0 8.486 8.486l8.414-8.585",
  arrow: "M12 19V5M5 12l7-7 7 7",
  book: "M12 5c-3-2-7-2-10-1v15c3-1 7-1 10 1m0-15c3-2 7-2 10-1v15c-3-1-7-1-10 1V5Z",
  globe: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z",
  chat: "M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z",
  trash: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7",
  link: "M15 3h6v6M10 14 21 3M21 14v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h6",
  chevron: "m9 5 7 7-7 7",
  check: "m5 12 4 4L19 6",
  menu: "M4 6h16M4 12h16M4 18h16",
  close: "m6 6 12 12M6 18 18 6",
  shield: "M12 3 3 7v5c0 5 9 9 9 9s9-4 9-9V7l-9-4Zm-4 9 3 3 5-6",
  stop: "M6 6h12v12H6z",
  user: "M20 21a8 8 0 1 0-16 0M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
  users: "M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  logout: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
  thumbUp: "M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z",
  thumbDown: "M17 14V2M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41",
  moon: "M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z",
  panelLeft: "M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5ZM9 3v18",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.35-4.35",
  tools: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z"
} as const;

export type IconName = keyof typeof paths | "more" | "calculator";

type IconProps = { name: IconName; size?: number; color?: string };

// Decorative: the control around an icon carries the accessible name.
export function Icon({ name, size = 20, color }: IconProps) {
  const { colors } = useTheme();
  const tint = color ?? colors.ink;
  if (name === "more") {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
        <Circle cx={5} cy={12} r={2} fill={tint} />
        <Circle cx={12} cy={12} r={2} fill={tint} />
        <Circle cx={19} cy={12} r={2} fill={tint} />
      </Svg>
    );
  }
  if (name === "calculator") return <CalculatorIcon size={size} color={tint} />;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessible={false}>
      <Path d={paths[name]} stroke={tint} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function CalculatorIcon({ size, color }: { size: number; color: string }) {
  const keys = [[8.75, 13.25], [12, 13.25], [15.25, 13.25], [8.75, 17], [12, 17]] as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessible={false}>
      <Rect x={4.5} y={2.5} width={15} height={19} rx={4} stroke={color} strokeWidth={1.6} />
      <Rect x={7.5} y={5.5} width={9} height={4} rx={1.4} fill={color} opacity={0.9} />
      {keys.map(([cx, cy]) => <Circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={1.05} fill={color} />)}
      <Rect x={14.2} y={15.95} width={2.1} height={2.1} rx={0.7} fill={color} opacity={0.55} />
    </Svg>
  );
}

export function MedeulaMark({ size = 36, color }: { size?: number; color?: string }) {
  const { colors } = useTheme();
  const tint = color ?? colors.ink;
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" fill="none" accessible={false}>
      <Path d="M16 3v26M3 16h26M7 7l18 18M7 25 25 7" stroke={tint} strokeWidth={4.5} strokeLinecap="round" />
      <Circle cx={16} cy={16} r={5} fill={tint} />
    </Svg>
  );
}
