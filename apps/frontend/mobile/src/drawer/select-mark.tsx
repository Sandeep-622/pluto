import { StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useTheme } from "@/theme";

export function SelectMark({ checked }: { checked: boolean }) {
  const { colors } = useTheme();
  if (!checked) return <View style={[styles.mark, styles.ring, { borderColor: colors.ink }]} />;
  return (
    <View style={[styles.mark, { backgroundColor: colors.selectDisc }]}>
      <Svg width={20} height={20} viewBox="0 0 20 20" fill="none">
        <Path d="M6.1 10.2l2.7 2.7 5.2-5.6" stroke="#ffffff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { width: 20, height: 20, borderRadius: 10 },
  ring: { borderWidth: 1.5, opacity: 0.45 }
});
