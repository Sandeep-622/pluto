import { useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { radius, useTheme } from "@/theme";
import { AppText } from "@/ui";
import { composerTextScale } from "./composer-pill";

type OnlyBooksToggleProps = { value: boolean; disabled: boolean; onChange: (value: boolean) => void };

export function OnlyBooksToggle({ value, disabled, onChange }: OnlyBooksToggleProps) {
  const { colors } = useTheme();
  const position = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    position.set(withTiming(value ? 1 : 0, { duration: 200 }));
  }, [position, value]);
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: position.value * 11 }] }));
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel="Only books"
      testID="only-books"
      accessibilityHint="When off, web search is included and your question goes to a public web service. Do not include patient details."
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={() => onChange(!value)}
      style={styles.row}
    >
      <View style={[styles.track, { backgroundColor: value ? colors.accent : colors.toggleOff }]}>
        <Animated.View style={[styles.knob, knob]} />
      </View>
      <AppText variant="label" tone="muted" maxFontSizeMultiplier={composerTextScale}>Only books</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 36, flexDirection: "row", alignItems: "center", gap: 8 },
  track: { width: 25, height: 14, borderRadius: radius.pill, padding: 2 },
  knob: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#ffffff", boxShadow: "0 1px 2px rgba(0, 0, 0, 0.25)" }
});
