import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { textStyle, useTheme } from "@/theme";
import { AppText, MedeulaMark } from "@/ui";
import { initialsFor } from "./group-names";

const size = 28;

// Decorative: the name is always printed beside it. A picture that fails to load is replaced by initials.
export function GroupAvatar({ name, picture }: { name: string; picture?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <Circle>
      {picture && picture !== failed
        ? <Image alt="" source={picture} style={styles.picture} contentFit="cover" onError={() => setFailed(picture)} />
        : <AppText tone="accent" maxFontSizeMultiplier={1} style={styles.initials}>{initialsFor(name)}</AppText>}
    </Circle>
  );
}

export function MedeulaAvatar() {
  return <Circle><MedeulaMark size={16} /></Circle>;
}

function Circle({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[styles.circle, { backgroundColor: colors.surfaceActive, borderColor: colors.line }]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { width: size, height: size, borderRadius: size / 2, borderWidth: 1, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  picture: { width: "100%", height: "100%" },
  initials: textStyle("monoSemibold", 10, 1.2)
});
