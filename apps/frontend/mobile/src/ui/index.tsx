import { ActivityIndicator, Pressable, StyleSheet, Text, View, type PressableProps, type TextProps, type ViewProps } from "react-native";
import { radius, spacing, useTheme } from "@/theme";

export function Screen({ style, children, ...rest }: ViewProps) {
  const theme = useTheme();
  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.background }, style]} {...rest}>
      {children}
    </View>
  );
}

export function Card({ style, ...rest }: ViewProps) {
  const theme = useTheme();
  return <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }, style]} {...rest} />;
}

type TextVariant = "title" | "heading" | "body" | "caption" | "label";
type TextTone = "default" | "muted" | "danger";

export function AppText({ variant = "body", tone = "default", style, ...rest }: TextProps & { variant?: TextVariant; tone?: TextTone }) {
  const theme = useTheme();
  const color = tone === "muted" ? theme.colors.textMuted : tone === "danger" ? theme.colors.danger : theme.colors.text;
  return <Text style={[styles[variant], { color }, style]} {...rest} />;
}

type ButtonProps = Omit<PressableProps, "children" | "style"> & {
  title: string;
  variant?: "primary" | "secondary" | "danger";
  loading?: boolean;
};

export function Button({ title, variant = "primary", loading = false, disabled, ...rest }: ButtonProps) {
  const theme = useTheme();
  const isDisabled = Boolean(disabled) || loading;
  const palette =
    variant === "primary"
      ? { background: theme.colors.primary, foreground: theme.colors.onPrimary }
      : variant === "danger"
        ? { background: theme.colors.danger, foreground: "#FFFFFF" }
        : { background: theme.colors.surface, foreground: theme.colors.text };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: palette.background, opacity: isDisabled ? 0.5 : pressed ? 0.85 : 1 }
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={palette.foreground} />
      ) : (
        <Text style={[styles.buttonLabel, { color: palette.foreground }]}>{title}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: spacing.lg },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: spacing.lg },
  title: { fontSize: 28, fontWeight: "700" },
  heading: { fontSize: 20, fontWeight: "600" },
  body: { fontSize: 16, lineHeight: 23 },
  caption: { fontSize: 13, lineHeight: 18 },
  label: { fontSize: 14, fontWeight: "600" },
  button: {
    minHeight: 48,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg
  },
  buttonLabel: { fontSize: 16, fontWeight: "600" }
});
