import type { Ref } from "react";
import { Pressable, StyleSheet, type PressableProps } from "react-native";
import { layout, radius, useTheme } from "@/theme";
import { Icon, type IconName } from "./icon";
import type { ViewRef } from "./refs";

export type IconButtonProps = Omit<PressableProps, "children" | "style" | "accessibilityLabel"> & {
  icon: IconName;
  label: string;
  iconSize?: number;
  // Visual size. The touch area never drops below 44 points.
  size?: number;
  color?: string;
  // Keeps the fill while the menu or panel this button opens is on screen.
  expanded?: boolean;
  outlined?: boolean;
  ref?: Ref<ViewRef>;
};

export function IconButton({ icon, label, iconSize = 20, size = layout.touch, color, expanded, outlined = false, disabled, ref, ...rest }: IconButtonProps) {
  const { colors } = useTheme();
  const slop = Math.max(0, (layout.touch - size) / 2);
  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled), ...(expanded === undefined ? null : { expanded }) }}
      disabled={disabled}
      hitSlop={slop}
      style={({ pressed }) => [
        styles.button,
        { width: size, height: size, opacity: disabled ? 0.48 : 1 },
        outlined && { backgroundColor: colors.surfacePill, borderColor: colors.line },
        (pressed || expanded) && { backgroundColor: colors.surfaceHover }
      ]}
      {...rest}
    >
      <Icon name={icon} size={iconSize} color={color ?? colors.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { alignItems: "center", justifyContent: "center", borderRadius: radius.md, borderWidth: 1, borderColor: "transparent" }
});
