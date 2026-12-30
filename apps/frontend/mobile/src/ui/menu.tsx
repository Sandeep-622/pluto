import { Pressable, StyleSheet, View } from "react-native";
import { radius, useTheme } from "@/theme";
import { Icon, type IconName } from "./icon";
import { Popover, type PopoverProps } from "./popover";
import { AppText } from "./text";

export type MenuItem = {
  key: string;
  label: string;
  icon?: IconName;
  danger?: boolean;
  disabled?: boolean;
  // Leaves the menu open after the tap, for example to show "Link copied!".
  keepOpen?: boolean;
  onPress: () => void;
};

export type MenuProps = Omit<PopoverProps, "children"> & { items: MenuItem[]; wide?: boolean };

// The web's three-dot menus: small rows with an icon, in a popover beside the button.
export function Menu({ items, wide = false, onClose, ...rest }: MenuProps) {
  return (
    <Popover onClose={onClose} {...rest}>
      <View style={[styles.list, wide && styles.wide]} accessibilityRole="menu">
        {items.map((item) => (
          <MenuRow
            key={item.key}
            item={item}
            onPress={() => {
              if (!item.keepOpen) onClose();
              item.onPress();
            }}
          />
        ))}
      </View>
    </Popover>
  );
}

function MenuRow({ item, onPress }: { item: MenuItem; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityState={{ disabled: Boolean(item.disabled) }}
      disabled={item.disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { opacity: item.disabled ? 0.45 : 1 }, pressed && { backgroundColor: colors.surfaceHover }]}
    >
      {({ pressed }) => {
        const color = item.danger && pressed ? colors.dangerText : colors.inkSoft;
        return (
          <>
            {item.icon ? <Icon name={item.icon} size={14} color={color} /> : null}
            <AppText variant="label" font="regular" style={{ color }}>{item.label}</AppText>
          </>
        );
      }}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { minWidth: 138, gap: 2 },
  wide: { minWidth: 156 },
  row: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 10, paddingVertical: 8, borderRadius: radius.sm }
});
