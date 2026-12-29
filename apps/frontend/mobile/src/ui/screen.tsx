import type { ReactNode } from "react";
import { StyleSheet, View, type ViewProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/theme";
import { DotGrid } from "./dot-grid";

export type ScreenProps = ViewProps & {
  // Draws the dotted backdrop of the landing page and the empty chat.
  dotted?: boolean;
  children: ReactNode;
};

// A full-screen background with the status bar, home indicator and cut-outs kept clear.
export function Screen({ dotted = false, style, children, ...rest }: ScreenProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.fill, { backgroundColor: colors.canvas }]}>
      {dotted ? <DotGrid /> : null}
      <View
        style={[styles.fill, { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }, style]}
        {...rest}
      >
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
