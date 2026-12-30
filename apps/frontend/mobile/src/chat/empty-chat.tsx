import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { Easing, FadeInDown } from "react-native-reanimated";
import { greetingStyle, layout, useTheme } from "@/theme";
import { AppText, useMotion } from "@/ui";

const rise = (delay: number) => FadeInDown.duration(480).delay(delay).easing(Easing.bezier(0.22, 1, 0.36, 1)).withInitialValues({ transform: [{ translateY: 12 }] });

const firstLine = rise(0);
const secondLine = rise(55);

export function EmptyChatGreeting() {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const greeting = greetingStyle(Math.min(width - layout.chatPadding * 2, layout.contentMaxWidth));
  return (
    <View style={styles.welcome} accessible accessibilityRole="header" accessibilityLabel="Hey Doc, what's on your clinical radar?">
      <Animated.View entering={useMotion(firstLine)}>
        <AppText style={[greeting, styles.line]}>Hey Doc,</AppText>
      </Animated.View>
      <Animated.View entering={useMotion(secondLine)}>
        <AppText style={[greeting, styles.line]} numberOfLines={1} adjustsFontSizeToFit>
          {"What’s on your clinical "}
          <AppText font="lightItalic" style={[greeting, { color: colors.accentHi }]}>radar?</AppText>
        </AppText>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  welcome: { paddingHorizontal: layout.chatPadding, paddingBottom: 18 },
  line: { textAlign: "center" }
});
