import { useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { radius, textStyle, useTheme } from "@/theme";
import { AppText } from "@/ui";

type CheckToggleProps = { label: string; value: boolean; onChange: (value: boolean) => void; testID: string };

const thumbWidth = 52;
const slide = { duration: 320, easing: Easing.bezier(0.34, 1.4, 0.5, 1) };

// Gradients and edges of the web's `.calc-toggle`, which has no variables for them.
const glass = {
  light: {
    track: "linear-gradient(180deg, rgba(255, 255, 255, 0.55), rgba(255, 255, 255, 0.18))",
    trackBorder: "rgba(255, 255, 255, 0.6)",
    trackShadow: "inset 0 1px 2px rgba(11, 13, 18, 0.1)",
    thumb: "linear-gradient(180deg, rgba(255, 255, 255, 0.95), rgba(255, 255, 255, 0.65))",
    thumbBorder: "rgba(255, 255, 255, 0.9)",
    thumbShadow: "0 2px 6px rgba(11, 13, 18, 0.16)"
  },
  dark: {
    track: "linear-gradient(180deg, rgba(255, 255, 255, 0.1), rgba(255, 255, 255, 0.03))",
    trackBorder: "rgba(255, 255, 255, 0.1)",
    trackShadow: "inset 0 1px 2px rgba(0, 0, 0, 0.4)",
    thumb: "linear-gradient(180deg, rgba(255, 255, 255, 0.22), rgba(255, 255, 255, 0.1))",
    thumbBorder: "rgba(255, 255, 255, 0.18)",
    thumbShadow: "0 2px 6px rgba(0, 0, 0, 0.45)"
  }
} as const;
const positive = {
  thumb: "linear-gradient(180deg, rgba(84, 134, 255, 0.92), rgba(42, 100, 240, 0.88))",
  thumbBorder: "rgba(255, 255, 255, 0.45)",
  thumbShadow: "0 3px 10px rgba(47, 107, 255, 0.4)"
} as const;

export function CheckToggle({ label, value, onChange, testID }: CheckToggleProps) {
  const { colors, scheme } = useTheme();
  const track = glass[scheme];
  const thumb = value ? positive : track;
  const position = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    position.set(withTiming(value ? 1 : 0, slide));
  }, [position, value]);
  const moving = useAnimatedStyle(() => ({ transform: [{ translateX: position.get() * thumbWidth }] }));

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[styles.track, { backgroundColor: colors.surfacePill, backgroundImage: track.track, borderColor: track.trackBorder, boxShadow: track.trackShadow }]}
    >
      <Animated.View style={[styles.thumb, { backgroundImage: thumb.thumb, borderColor: thumb.thumbBorder, boxShadow: thumb.thumbShadow }, moving]} />
      <Side text="−ve" name="Negative" field={label} selected={!value} color={value ? colors.faint : colors.inkSoft} onPress={() => onChange(false)} testID={`${testID}-negative`} />
      <Side text="+ve" name="Positive" field={label} selected={value} color={value ? colors.onAccent : colors.faint} onPress={() => onChange(true)} testID={`${testID}-positive`} />
    </View>
  );
}

type SideProps = { text: string; name: string; field: string; selected: boolean; color: string; onPress: () => void; testID: string };

function Side({ text, name, field, selected, color, onPress, testID }: SideProps) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityLabel={name}
      accessibilityHint={field}
      accessibilityState={{ checked: selected }}
      hitSlop={{ top: 8, bottom: 8 }}
      onPress={onPress}
      style={styles.side}
    >
      <AppText style={[styles.text, { color }]}>{text}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: { width: 112, flexDirection: "row", borderWidth: 1, borderRadius: radius.pill, padding: 3 },
  thumb: { position: "absolute", top: 3, bottom: 3, left: 3, width: thumbWidth, borderWidth: 1, borderRadius: radius.pill },
  side: { flex: 1, minHeight: 28, alignItems: "center", justifyContent: "center" },
  text: textStyle("semibold", 12, 1.5)
});
