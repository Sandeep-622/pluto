import type { ReactNode } from "react";
import { StyleSheet } from "react-native";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// A column whose bottom edge follows the keyboard frame by frame on both platforms, and otherwise clears the home
// indicator. The app draws edge to edge, so Android no longer resizes the window for the keyboard by itself.
export function KeyboardFrame({ children }: { children: ReactNode }) {
  const { height } = useReanimatedKeyboardAnimation();
  const { bottom } = useSafeAreaInsets();
  const lift = useAnimatedStyle(() => ({ paddingBottom: Math.max(-height.value, bottom) }), [bottom]);
  return <Animated.View style={[styles.frame, lift]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({ frame: { flex: 1 } });
