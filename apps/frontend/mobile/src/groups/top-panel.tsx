import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, type ViewStyle } from "react-native";
import Animated, { Easing, FadeInUp, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { layout, radius, useTheme } from "@/theme";
import { Overlay, useMotion } from "@/ui";

const appear = FadeInUp.duration(180).easing(Easing.out(Easing.quad)).withInitialValues({ transform: [{ translateY: -6 }] });
const disappear = FadeOut.duration(140);
const gap = 12;

type TopPanelProps = { onClose: () => void; label: string; testID: string; contentStyle?: ViewStyle; children: ReactNode };

// The web's cards under the top bar: Create Group and the members of a group. A tap outside closes them.
export function TopPanel({ onClose, ...rest }: TopPanelProps) {
  return <Overlay onClose={onClose}><Panel onClose={onClose} {...rest} /></Overlay>;
}

function Panel({ onClose, label, testID, contentStyle, children }: TopPanelProps) {
  const { colors, shadows } = useTheme();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const top = insets.top + layout.topBar + gap;
  return (
    <>
      <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={`Close ${label}`} onPress={onClose} />
      <Animated.View
        entering={useMotion(appear)}
        exiting={useMotion(disappear)}
        testID={testID}
        accessibilityLabel={label}
        style={[
          styles.panel,
          { top, maxHeight: height - top - insets.bottom - gap, backgroundColor: colors.surface, borderColor: colors.line, boxShadow: shadows.menu }
        ]}
      >
        <ScrollView contentContainerStyle={[styles.content, contentStyle]} keyboardShouldPersistTaps="handled" alwaysBounceVertical={false}>{children}</ScrollView>
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  panel: { position: "absolute", left: gap, right: gap, borderWidth: 1, borderRadius: radius.card },
  content: { padding: 14, gap: 12 }
});
