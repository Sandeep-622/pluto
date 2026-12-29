import { StyleSheet, View, type ViewProps } from "react-native";
import { radius, useTheme } from "@/theme";

export function Card({ style, ...rest }: ViewProps) {
  const { colors, shadows } = useTheme();
  return <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line, boxShadow: shadows.card }, style]} {...rest} />;
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.card, paddingTop: 24, paddingHorizontal: 20, paddingBottom: 20 }
});
