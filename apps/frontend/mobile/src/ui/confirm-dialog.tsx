import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { Easing, FadeIn, ZoomIn } from "react-native-reanimated";
import { radius, useTheme } from "@/theme";
import { Button } from "./button";
import { useMotion } from "./motion";
import { Overlay } from "./overlay";
import { AppText } from "./text";

export type ConfirmOptions = {
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
};

type Confirm = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Confirm | null>(null);

// `await confirm({...})` replaces the web's window.confirm. Closing the dialog any other way counts as "no".
export function useConfirm(): Confirm {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error("useConfirm must be used inside ConfirmProvider.");
  return confirm;
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const answer = useRef<((value: boolean) => void) | null>(null);

  const settle = useCallback((value: boolean) => {
    answer.current?.(value);
    answer.current = null;
    setOptions(null);
  }, []);

  const confirm = useCallback<Confirm>((next) => {
    answer.current?.(false);
    setOptions(next);
    return new Promise((resolve) => {
      answer.current = resolve;
    });
  }, []);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {options ? <ConfirmDialog options={options} onSettle={settle} /> : null}
    </ConfirmContext.Provider>
  );
}

const fade = FadeIn.duration(160);
const grow = ZoomIn.duration(180).easing(Easing.out(Easing.cubic)).withInitialValues({ transform: [{ scale: 0.96 }] });

function ConfirmDialog({ options, onSettle }: { options: ConfirmOptions; onSettle: (value: boolean) => void }) {
  const { colors, shadows } = useTheme();
  return (
    <Overlay onClose={() => onSettle(false)}>
      <Animated.View entering={useMotion(fade)} style={[styles.layer, { backgroundColor: colors.scrim }]}>
        <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={() => onSettle(false)} />
        <Animated.View
          entering={useMotion(grow)}
          accessibilityRole="alert"
          style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line, boxShadow: shadows.menu }]}
        >
          <AppText variant="heading" accessibilityRole="header">{options.title}</AppText>
          {options.message ? <AppText variant="label" font="regular" tone="copy">{options.message}</AppText> : null}
          <View style={styles.actions}>
            <View style={styles.action}>
              <Button variant="secondary" title={options.cancelLabel ?? "Cancel"} onPress={() => onSettle(false)} />
            </View>
            <View style={styles.action}>
              <Button variant={options.danger ? "danger" : "primary"} title={options.confirmLabel} onPress={() => onSettle(true)} />
            </View>
          </View>
        </Animated.View>
      </Animated.View>
    </Overlay>
  );
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", padding: 24 },
  card: { width: "100%", maxWidth: 360, borderWidth: 1, borderRadius: radius.card, padding: 20, gap: 8 },
  actions: { flexDirection: "row", gap: 10, marginTop: 12 },
  action: { flex: 1 }
});
