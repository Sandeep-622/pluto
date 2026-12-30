import { ActivityIndicator, Pressable, StyleSheet, type PressableProps } from "react-native";
import { layout, radius, textStyle, useTheme, type Theme } from "@/theme";
import { Icon, type IconName } from "./icon";
import { AppText } from "./text";

type ButtonVariant = "primary" | "secondary" | "danger";

export type ButtonProps = Omit<PressableProps, "children" | "style"> & {
  title: string;
  variant?: ButtonVariant;
  loading?: boolean;
  // Small text for the actions of a panel. The touch area stays 44 points high.
  small?: boolean;
  trailingIcon?: IconName;
};

function paletteOf(variant: ButtonVariant, { colors, shadows }: Theme) {
  if (variant === "primary") return { background: colors.accentSolid, pressed: colors.accentDeep, text: colors.onAccent, border: "transparent", shadow: shadows.keyAccent };
  if (variant === "danger") return { background: colors.dangerBg, pressed: colors.dangerBg, text: colors.dangerText, border: colors.dangerBorder, shadow: undefined };
  return { background: colors.surfaceSelect, pressed: colors.surfaceSelectHover, text: colors.ink, border: "transparent", shadow: undefined };
}

export function Button({ title, variant = "primary", loading = false, small = false, disabled, trailingIcon, ...rest }: ButtonProps) {
  const theme = useTheme();
  const palette = paletteOf(variant, theme);
  const inactive = Boolean(disabled) || loading;
  const text = inactive ? theme.colors.buttonDisabledFg : palette.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      style={({ pressed }) => [
        styles.button,
        small && styles.small,
        inactive
          ? { backgroundColor: theme.colors.buttonDisabledBg, borderColor: "transparent" }
          : { backgroundColor: pressed ? palette.pressed : palette.background, borderColor: palette.border, boxShadow: palette.shadow }
      ]}
      {...rest}
    >
      {loading ? <ActivityIndicator size="small" color={text} /> : null}
      <AppText style={[small ? styles.smallTitle : styles.title, { color: text }]}>{title}</AppText>
      {trailingIcon && !loading ? <Icon name={trailingIcon} size={16} color={text} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: layout.touch,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10
  },
  small: { borderRadius: radius.sm, paddingHorizontal: 10 },
  title: textStyle("regular", 13, 1.4),
  smallTitle: textStyle("regular", 10.5, 1.5)
});
