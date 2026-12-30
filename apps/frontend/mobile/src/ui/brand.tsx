import { StyleSheet, View } from "react-native";
import { textStyle, useTheme } from "@/theme";
import { MedeulaMark } from "./icon";
import { AppText } from "./text";

// The wordmark, with the star mark in front of it except in the drawer.
export function Brand({ mark = true }: { mark?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={styles.brand} accessible accessibilityLabel="Medeula">
      {mark ? <MedeulaMark /> : null}
      <AppText style={styles.word} maxFontSizeMultiplier={1}>
        medeula<AppText style={[styles.word, { color: colors.accent }]} maxFontSizeMultiplier={1}>.</AppText>
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  brand: { flexDirection: "row", alignItems: "center", gap: 10 },
  word: textStyle("semibold", 36, 1.2, -0.05)
});
