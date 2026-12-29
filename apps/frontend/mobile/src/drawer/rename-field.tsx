import { useState } from "react";
import { StyleSheet, TextInput, type StyleProp, type TextStyle } from "react-native";
import { maxConversationTitleLength } from "@pluto/shared/history";
import { fonts, useTheme } from "@/theme";

type RenameFieldProps = { title: string; onFinish: (title: string) => void; style?: StyleProp<TextStyle> };

// Covers the title it edits. The Done key and leaving the field both save, as on the web.
export function RenameField({ title, onFinish, style }: RenameFieldProps) {
  const { colors, scheme } = useTheme();
  const [draft, setDraft] = useState(title);
  return (
    <TextInput
      testID="rename-field"
      accessibilityLabel="Case name"
      autoFocus
      // Not `value`: writing the text back while someone types fast makes the iPhone's caret fall behind the letters.
      defaultValue={title}
      onChangeText={setDraft}
      onBlur={() => onFinish(draft)}
      maxLength={maxConversationTitleLength}
      returnKeyType="done"
      submitBehavior="blurAndSubmit"
      selectionColor={colors.accent}
      cursorColor={colors.accent}
      keyboardAppearance={scheme}
      maxFontSizeMultiplier={1.4}
      style={[styles.field, { color: colors.ink, backgroundColor: colors.surface, borderColor: colors.chipActiveBorder }, style]}
    />
  );
}

const styles = StyleSheet.create({
  field: { position: "absolute", borderWidth: 1, borderRadius: 5, paddingHorizontal: 8, paddingVertical: 0, fontFamily: fonts.regular, fontSize: 14, includeFontPadding: false }
});
