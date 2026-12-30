import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { Easing, FadeIn, FadeOut, SlideInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { layout, radius, useTheme } from "@/theme";
import { IconButton } from "./icon-button";
import { useMotion } from "./motion";
import { Overlay } from "./overlay";
import { AppText } from "./text";

const slide = SlideInDown.duration(320).easing(Easing.bezier(0.32, 0.72, 0, 1));

const scrimIn = FadeIn.duration(200);
const scrimOut = FadeOut.duration(150);

export type SheetProps = { open: boolean; onClose: () => void; title: string; children: ReactNode };

// A bottom panel for longer choices and details. Content scrolls inside its own ScrollView or FlatList.
export function Sheet({ open, ...rest }: SheetProps) {
  return open ? <OpenSheet {...rest} /> : null;
}

function OpenSheet({ onClose, title, children }: Omit<SheetProps, "open">) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Overlay onClose={onClose}>
      <Animated.View entering={useMotion(scrimIn)} exiting={useMotion(scrimOut)} style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} />
      </Animated.View>
      <View style={styles.dock} pointerEvents="box-none">
        <Animated.View
          entering={useMotion(slide)}
          style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.line, paddingBottom: Math.max(insets.bottom, 16) }]}
        >
          <View style={styles.head}>
            <AppText variant="heading" accessibilityRole="header" numberOfLines={1} style={styles.title}>{title}</AppText>
            <IconButton icon="close" label="Close" iconSize={16} color={colors.muted} onPress={onClose} />
          </View>
          {children}
        </Animated.View>
      </View>
    </Overlay>
  );
}

const styles = StyleSheet.create({
  dock: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    maxHeight: "80%",
    borderWidth: 1,
    borderBottomWidth: 0,
    borderTopLeftRadius: radius.composer,
    borderTopRightRadius: radius.composer,
    paddingHorizontal: 12
  },
  head: { minHeight: layout.touch + 12, flexDirection: "row", alignItems: "center", paddingLeft: 8 },
  title: { flex: 1 }
});
