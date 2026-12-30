import { useRef, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { layout, useTheme } from "@/theme";
import { AppText, Icon, IconButton, Menu, type MenuItem, type ViewRef } from "@/ui";

// The web's size. IconButton widens the touch area to 44 points, which the gap between two buttons leaves room for.
export const headingButton = 26;

type SectionHeadingProps = {
  title: string;
  expanded: boolean;
  onToggle: () => void;
  // Follows a closed section, which sits closer.
  tight?: boolean;
  testID: string;
  children: ReactNode;
};

export function SectionHeading({ title, expanded, onToggle, tight = false, testID, children }: SectionHeadingProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.heading, { marginTop: tight ? 11 : 17, marginBottom: expanded ? -3 : -9 }]}>
      <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded }} onPress={onToggle} style={styles.toggle}>
        <AppText variant="label" tone="muted">{title}</AppText>
        <View style={expanded && styles.down}><Icon name="chevron" size={13} color={colors.muted} /></View>
      </Pressable>
      {children}
    </View>
  );
}

export function SectionMenu({ label, items, testID }: { label: string; items: MenuItem[]; testID: string }) {
  const { colors } = useTheme();
  const trigger = useRef<ViewRef>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton ref={trigger} icon="more" size={headingButton} iconSize={16} label={label} testID={testID} color={colors.inkSoft} expanded={open} onPress={() => setOpen(true)} />
      <Menu open={open} onClose={() => setOpen(false)} anchor={trigger} align="end" wide items={items} />
    </>
  );
}

const styles = StyleSheet.create({
  // The web's heading is 26 points high with 26 above and 6 below. The margins make up for the taller touch area.
  heading: { minHeight: layout.touch, flexDirection: "row", alignItems: "center", gap: 18, paddingLeft: layout.drawerPadding, paddingRight: 10 },
  toggle: { flex: 1, minHeight: layout.touch, flexDirection: "row", alignItems: "center", gap: 4 },
  down: { transform: [{ rotate: "90deg" }] }
});
