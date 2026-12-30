import { useLayoutEffect, useState, type ReactNode, type RefObject } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View, type LayoutChangeEvent } from "react-native";
import Animated, { Easing, FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { radius, useTheme } from "@/theme";
import { placePopover, type AnchorBox, type PopoverAlign, type PopoverSide } from "./popover-position";
import { useMotion } from "./motion";
import { Overlay, useOverlayHostRef } from "./overlay";
import type { ViewRef } from "./refs";

const appear = FadeIn.duration(160).easing(Easing.out(Easing.quad));

export type PopoverProps = {
  open: boolean;
  onClose: () => void;
  anchor: RefObject<ViewRef | null>;
  // Preferred side. The popover flips when there is no room there.
  side?: PopoverSide;
  align?: PopoverAlign;
  width?: number;
  // Larger corners, for a card of text instead of a menu.
  rounded?: boolean;
  accessibilityLabel?: string;
  children: ReactNode;
};

// A floating panel next to the control that opened it. A tap outside or the Android back button closes it.
export function Popover({ open, ...rest }: PopoverProps) {
  return open ? <OpenPopover {...rest} /> : null;
}

function OpenPopover({ onClose, anchor, side = "bottom", align = "start", width, rounded = false, accessibilityLabel, children }: Omit<PopoverProps, "open">) {
  const { colors, shadows } = useTheme();
  const entering = useMotion(appear);
  const hostRef = useOverlayHostRef();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const [box, setBox] = useState<AnchorBox | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    anchor.current?.measureLayout(host, (x, y, anchorWidth, anchorHeight) => setBox({ x, y, width: anchorWidth, height: anchorHeight }));
  }, [anchor, hostRef, screen.width, screen.height]);

  function measure(event: LayoutChangeEvent) {
    const next = event.nativeEvent.layout;
    setSize((current) => (current?.width === next.width && current.height === next.height ? current : { width: next.width, height: next.height }));
  }

  const position = box && size ? placePopover({ anchor: box, size, side, align, screen, insets }) : null;
  return (
    <Overlay onClose={onClose}>
      <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Close menu" onPress={onClose} />
      {/* Laid out invisibly once, so its real size decides which side it opens on. */}
      <View
        onLayout={measure}
        accessibilityLabel={accessibilityLabel}
        style={[styles.frame, { maxWidth: screen.width - 24, width }, position ?? styles.measuring]}
      >
        {position ? (
          <Animated.View
            entering={entering}
            style={[styles.panel, rounded && styles.rounded, { backgroundColor: colors.surface, borderColor: colors.line, boxShadow: shadows.menu }]}
          >
            {children}
          </Animated.View>
        ) : (
          <View style={[styles.panel, { borderColor: colors.line }]}>{children}</View>
        )}
      </View>
    </Overlay>
  );
}

const styles = StyleSheet.create({
  frame: { position: "absolute" },
  measuring: { left: 0, top: 0, opacity: 0 },
  panel: { borderWidth: 1, borderRadius: radius.lg, padding: 5 },
  rounded: { borderRadius: radius.card }
});
