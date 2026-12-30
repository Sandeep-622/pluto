import { useTheme, useThemePreference } from "@/theme";
import { IconButton } from "./icon-button";

export function ThemeToggle({ outlined = false }: { outlined?: boolean }) {
  const { colors, scheme } = useTheme();
  const { toggle } = useThemePreference();
  const dark = scheme === "dark";
  return (
    <IconButton
      icon={dark ? "sun" : "moon"}
      iconSize={18}
      label={dark ? "Switch to light mode" : "Switch to dark mode"}
      color={outlined ? colors.copy : colors.muted}
      outlined={outlined}
      onPress={toggle}
    />
  );
}
