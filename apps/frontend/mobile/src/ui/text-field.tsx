import { useState, type Ref } from "react";
import { StyleSheet, TextInput, type TextInputProps } from "react-native";
import { fonts, layout, radius, useTheme } from "@/theme";
import type { InputRef } from "./refs";

export type TextFieldProps = TextInputProps & { ref?: Ref<InputRef> };

// 16 points, like the web's phone inputs. Callers that lay out their own box (the composer) use TextInput directly.
export function TextField({ style, onFocus, onBlur, ref, ...rest }: TextFieldProps) {
  const { colors, scheme, shadows } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      ref={ref}
      placeholderTextColor={colors.placeholder}
      selectionColor={colors.accent}
      cursorColor={colors.accent}
      keyboardAppearance={scheme}
      maxFontSizeMultiplier={1.4}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
      style={[
        styles.field,
        {
          color: colors.ink,
          backgroundColor: colors.surfaceSubtle,
          borderColor: focused ? colors.chipActiveBorder : colors.line,
          boxShadow: focused ? shadows.focus : undefined
        },
        style
      ]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: layout.touch,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontFamily: fonts.regular,
    fontSize: 16,
    includeFontPadding: false
  }
});
