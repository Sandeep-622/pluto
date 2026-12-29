import { useEffect, useMemo, useState, type ReactNode } from "react";
import { PanResponder, Pressable, StyleSheet, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { radius, useTheme } from "@/theme";
import { useBackHandler } from "@/ui";
import { DrawerOpenContext } from "./drawer-open";
import { useDrawerWidth } from "./drawer-width";

const slide = { duration: 420, easing: Easing.bezier(0.32, 0.72, 0, 1) };

type DrawerLayoutProps = {
  open: boolean;
  onClose: () => void;
  drawer: ReactNode;
  children: ReactNode;
};

// Slides the drawer over the screen. It closes on a tap outside, a swipe to the left or the Android back button.
export function DrawerLayout({ open, onClose, drawer, children }: DrawerLayoutProps) {
  const { colors, shadows } = useTheme();
  const width = useDrawerWidth();
  const progress = useSharedValue(open ? 1 : 0);
  // The drawer mounts on first use and then stays, so its scroll position survives closing.
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  useEffect(() => {
    progress.set(withTiming(open ? 1 : 0, slide));
  }, [open, progress]);

  useBackHandler(onClose, open);

  const swipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, { dx, dy }) => dx < -10 && Math.abs(dx) > Math.abs(dy) * 1.5,
        onPanResponderMove: (_, { dx }) => progress.set(1 + Math.min(0, dx) / width),
        onPanResponderRelease: (_, { dx, vx }) => {
          if (dx < -width / 3 || vx < -0.5) onClose();
          else progress.set(withTiming(1, slide));
        },
        onPanResponderTerminate: () => progress.set(withTiming(1, slide))
      }),
    [onClose, progress, width]
  );

  const panelStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (progress.value - 1) * width }] }), [width]);
  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.value }));

  return (
    <View style={styles.fill}>
      <View style={styles.fill} importantForAccessibility={open ? "no-hide-descendants" : "auto"} accessibilityElementsHidden={open}>
        {children}
      </View>
      <View
        style={StyleSheet.absoluteFill}
        pointerEvents={open ? "auto" : "none"}
        importantForAccessibility={open ? "auto" : "no-hide-descendants"}
        accessibilityElementsHidden={!open}
        accessibilityViewIsModal={open}
        {...swipe.panHandlers}
      >
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }, scrimStyle]}>
          <Pressable style={styles.fill} accessibilityRole="button" accessibilityLabel="Close navigation" onPress={onClose} />
        </Animated.View>
        <Animated.View
          style={[
            styles.panel,
            { width, backgroundColor: colors.sidebar, borderColor: colors.line, boxShadow: open ? shadows.drawer : undefined },
            panelStyle
          ]}
        >
          {mounted ? <DrawerOpenContext value={open}>{drawer}</DrawerOpenContext> : null}
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  panel: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    borderRightWidth: 1,
    borderTopRightRadius: radius.card,
    borderBottomRightRadius: radius.card
  }
});
