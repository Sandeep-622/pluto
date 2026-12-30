import type { Ref } from "react";
import { Pressable, StyleSheet } from "react-native";
import { radius, useTheme } from "@/theme";
import { AppText, Icon, type IconName, type ViewRef } from "@/ui";

type ComposerPillProps = {
  icon: IconName;
  label: string;
  accessibilityLabel?: string;
  disabled?: boolean;
  // Keeps the fill while the menu it opens is on screen.
  expanded?: boolean;
  testID?: string;
  onPress?: () => void;
  ref?: Ref<ViewRef>;
};

// The most that the row under the composer can grow and still fit a phone 360 points wide.
export const composerTextScale = 1.25;

// The Attach and Tools buttons under the composer.
export function ComposerPill({ icon, label, accessibilityLabel = label, disabled = false, expanded, testID, onPress, ref }: ComposerPillProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, expanded }}
      testID={testID}
      disabled={disabled}
      hitSlop={{ top: 4, bottom: 4 }}
      onPress={onPress}
      style={({ pressed }) => [styles.pill, { opacity: disabled ? 0.48 : 1 }, (pressed || expanded) && { backgroundColor: colors.surfaceHover }]}
    >
      <Icon name={icon} size={14} color={colors.muted} />
      <AppText variant="label" tone="muted" maxFontSizeMultiplier={composerTextScale}>{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: { minHeight: 36, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 10, borderRadius: radius.lg }
});
