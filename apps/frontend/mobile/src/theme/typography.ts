import { Platform, type TextStyle } from "react-native";

// Each weight is its own embedded font file, so styles pick a family and never set fontWeight.
export const fonts = {
  light: "Geist-Light",
  lightItalic: "Geist-LightItalic",
  regular: "Geist-Regular",
  italic: "Geist-Italic",
  medium: "Geist-Medium",
  semibold: "Geist-SemiBold",
  semiboldItalic: "Geist-SemiBoldItalic",
  bold: "Geist-Bold",
  mono: "GeistMono-Regular",
  monoMedium: "GeistMono-Medium",
  monoSemibold: "GeistMono-SemiBold"
} as const;

export type FontName = keyof typeof fonts;

// iOS treats a font file's name as its family and picks an upright face unless told otherwise. Android looks for a
// separate "_italic" file when fontStyle is set, so it must not get one.
export function fontFace(font: FontName): TextStyle {
  if (Platform.OS !== "ios") return { fontFamily: fonts[font] };
  return { fontFamily: fonts[font], fontStyle: fonts[font].endsWith("Italic") ? "italic" : "normal" };
}

// Turns CSS-style values into React Native's: line height as a multiple and letter spacing in em.
export function textStyle(font: FontName, fontSize: number, lineHeight = 1.5, letterSpacingEm = 0): TextStyle {
  return {
    ...fontFace(font),
    fontSize,
    lineHeight: Math.round(fontSize * lineHeight * 100) / 100,
    letterSpacing: fontSize * letterSpacingEm,
    includeFontPadding: false
  };
}

export const textVariants = {
  title: textStyle("light", 27, 1.15, -0.03),
  heading: textStyle("semibold", 17, 1.45),
  body: textStyle("regular", 14, 1.55),
  copy: textStyle("regular", 12, 1.7),
  caption: textStyle("regular", 11, 1.6),
  label: textStyle("medium", 13, 1.4),
  strong: textStyle("semibold", 13, 1.4),
  row: textStyle("regular", 13, 1.2),
  eyebrow: textStyle("monoMedium", 10, 1.5, 0.14),
  mono: textStyle("mono", 11, 1.5)
} as const;

export type TextVariant = keyof typeof textVariants;

// The web's `.greeting`: 6.6% of its column, between 24 and 46 pixels.
export function greetingStyle(columnWidth: number): TextStyle {
  return textStyle("light", Math.min(46, Math.max(24, columnWidth * 0.066)), 1.2, -0.045);
}
