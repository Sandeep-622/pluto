import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { BackHandler, StyleSheet, View } from "react-native";
import type { ViewRef } from "./refs";

type OverlayApi = {
  show: (id: string, node: ReactNode) => void;
  hide: (id: string) => void;
  hostRef: RefObject<ViewRef | null>;
};

const OverlayContext = createContext<OverlayApi | null>(null);

// Draws menus, sheets and dialogs above the whole app inside the same window. Native Modals are avoided because iOS drops
// one that opens while another is closing (menu, then confirm), and on Android opening one closes the keyboard.
export function OverlayHost({ children }: { children: ReactNode }) {
  const hostRef = useRef<ViewRef>(null);
  const [layers, setLayers] = useState<{ id: string; node: ReactNode }[]>([]);
  const api = useMemo<OverlayApi>(
    () => ({
      hostRef,
      show: (id, node) =>
        setLayers((current) =>
          current.some((layer) => layer.id === id)
            ? current.map((layer) => (layer.id === id ? { id, node } : layer))
            : [...current, { id, node }]
        ),
      hide: (id) => setLayers((current) => current.filter((layer) => layer.id !== id))
    }),
    []
  );
  const covered = layers.length > 0;
  return (
    <OverlayContext.Provider value={api}>
      <View ref={hostRef} style={styles.host} collapsable={false}>
        <View style={styles.host} importantForAccessibility={covered ? "no-hide-descendants" : "auto"} accessibilityElementsHidden={covered}>
          {children}
        </View>
        {layers.map((layer) => (
          <View key={layer.id} style={StyleSheet.absoluteFill} accessibilityViewIsModal>
            {layer.node}
          </View>
        ))}
      </View>
    </OverlayContext.Provider>
  );
}

function useOverlayApi(): OverlayApi {
  const api = useContext(OverlayContext);
  if (!api) throw new Error("Overlays must be used inside OverlayHost.");
  return api;
}

export function useOverlayHostRef(): RefObject<ViewRef | null> {
  return useOverlayApi().hostRef;
}

type OverlayProps = { onClose: () => void; children: ReactNode };

// Mounted means open. The Android back button closes the newest overlay first. Children render under OverlayHost, so they
// can use its providers (theme, session) but not contexts created below it.
export function Overlay({ onClose, children }: OverlayProps) {
  const id = useId();
  const api = useOverlayApi();

  useLayoutEffect(() => {
    api.show(id, children);
  }, [api, id, children]);

  useLayoutEffect(() => () => api.hide(id), [api, id]);

  useBackHandler(onClose);
  return null;
}

// Runs `onBack` instead of the default back action while the caller is mounted and `enabled`.
export function useBackHandler(onBack: () => void, enabled = true): void {
  const latest = useRef(onBack);
  useEffect(() => {
    latest.current = onBack;
  }, [onBack]);
  useEffect(() => {
    if (!enabled) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      latest.current();
      return true;
    });
    return () => subscription.remove();
  }, [enabled]);
}

const styles = StyleSheet.create({ host: { flex: 1 } });
