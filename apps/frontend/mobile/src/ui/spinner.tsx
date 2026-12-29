import { ActivityIndicator, type ActivityIndicatorProps } from "react-native";
import { useTheme } from "@/theme";

export function Spinner({ label, ...rest }: Omit<ActivityIndicatorProps, "color"> & { label: string }) {
  const { colors } = useTheme();
  return <ActivityIndicator accessibilityRole="progressbar" accessibilityLabel={label} color={colors.muted} {...rest} />;
}
