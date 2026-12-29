import type { Ref } from "react";
import { Text, type TextProps } from "react-native";
import { fonts, textVariants, useTheme, type FontName, type TextVariant, type ThemeColors } from "@/theme";
import type { ViewRef } from "./refs";

export type TextTone = "default" | "soft" | "copy" | "muted" | "faint" | "accent" | "onAccent" | "danger";

const toneColors: Record<TextTone, keyof ThemeColors> = {
  default: "ink",
  soft: "inkSoft",
  copy: "copy",
  muted: "muted",
  faint: "faint",
  accent: "accentText",
  onAccent: "onAccent",
  danger: "dangerText"
};

export type AppTextProps = TextProps & {
  variant?: TextVariant;
  tone?: TextTone;
  // Wins over the font file of the variant and of `style`. Use this instead of fontWeight, which embedded fonts ignore on Android.
  font?: FontName;
  ref?: Ref<ViewRef>;
};

export function AppText({ variant = "body", tone = "default", font, style, ...rest }: AppTextProps) {
  const { colors } = useTheme();
  return (
    <Text
      maxFontSizeMultiplier={1.4}
      style={[textVariants[variant], { color: colors[toneColors[tone]] }, style, font && { fontFamily: fonts[font] }]}
      {...rest}
    />
  );
}
