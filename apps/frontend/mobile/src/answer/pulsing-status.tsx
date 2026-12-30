import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { textStyle } from "@/theme";
import { AppText } from "@/ui";

// One line that says what is happening, with the web's pulsing dots.
export function PulsingStatus({ text }: { text: string }) {
  const still = useReducedMotion();
  const opacity = useSharedValue(1);
  useEffect(() => {
    if (still) return;
    opacity.set(withRepeat(withTiming(0.35, { duration: 600, easing: Easing.inOut(Easing.ease) }), -1, true));
    return () => cancelAnimation(opacity);
  }, [opacity, still]);
  const dots = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <View style={styles.row} accessible accessibilityLiveRegion="polite" accessibilityLabel={text} testID="answer-status">
      <AppText tone="muted" style={styles.text}>{text}</AppText>
      <Animated.View style={dots}><AppText tone="muted" style={styles.text}>...</AppText></Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: "row" }, text: textStyle("regular", 12, 1.5) });
