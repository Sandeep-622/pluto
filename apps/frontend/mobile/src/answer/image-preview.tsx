import { useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { Image, type ImageSource } from "expo-image";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { onUserStoreCleared } from "@/storage/local-store";
import { layout, radius, textStyle, useTheme } from "@/theme";
import { AppText, Icon, IconButton, Overlay, useMotion } from "@/ui";
import { openSource } from "./open-source";

// Web images are kept on the phone to save data. Signing out removes them with the chats.
onUserStoreCleared(() => {
  void Image.clearDiskCache();
  void Image.clearMemoryCache();
});

const widestList = 624;

type ImageCardProps = {
  // Null when no version of the image could be loaded.
  source: ImageSource | null;
  unavailable: string;
  caption: string;
  label: string;
  onError: () => void;
  onOpen: () => void;
  children?: ReactNode;
};

export function ImageCard({ source, unavailable, caption, label, onError, onOpen, children }: ImageCardProps) {
  const { colors } = useTheme();
  const { width: screenWidth } = useWindowDimensions();
  // Two cards per row, as on the web. A single card keeps the same width.
  const width = Math.floor((Math.min(screenWidth - layout.chatPadding * 2, widestList) - 10) / 2);
  return (
    <View style={[styles.card, { width, borderColor: colors.line, backgroundColor: colors.paper }]}>
      {source ? (
        <Pressable accessibilityRole="imagebutton" accessibilityLabel={label} testID="answer-image" onPress={onOpen} style={[styles.thumbnail, { backgroundColor: colors.mist }]}>
          <Image source={source} alt={caption} contentFit="contain" cachePolicy={source.headers ? "memory" : "disk"} onError={onError} style={styles.fill} />
        </Pressable>
      ) : (
        <View style={[styles.unavailable, { backgroundColor: colors.mist }]}><AppText tone="muted" style={styles.note}>{unavailable}</AppText></View>
      )}
      <View style={styles.caption}>
        <AppText variant="caption" tone="soft" numberOfLines={2} style={styles.captionText}>{caption}</AppText>
        {children}
      </View>
    </View>
  );
}

export function ViewSourceLink({ url }: { url: string }) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="link" testID="view-source" hitSlop={10} onPress={() => openSource(url)} style={styles.link}>
      <AppText variant="caption" tone="accent" style={styles.linkText}>View source: {new URL(url).hostname}</AppText>
      <Icon name="link" size={13} color={colors.accentText} />
    </Pressable>
  );
}

const appear = FadeIn.duration(160);

type ImageViewerProps = { source: ImageSource | null; unavailable: string; caption: string; onError: () => void; onClose: () => void; children: ReactNode };

export function ImageViewer({ source, unavailable, caption, onError, onClose, children }: ImageViewerProps) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [shape, setShape] = useState<number | null>(null);
  const imageWidth = width * 0.92 - 34;
  return (
    <Overlay onClose={onClose}>
      <Animated.View entering={useMotion(appear)} style={[styles.backdrop, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={onClose} />
        <View testID="image-preview" accessibilityLabel="Image preview" style={[styles.viewer, { width: width * 0.92, maxHeight: height * 0.9, backgroundColor: colors.paper, borderColor: colors.line }]}>
          <ScrollView contentContainerStyle={styles.viewerContent} showsVerticalScrollIndicator={false}>
            <View style={styles.toolbar}>
              <AppText font="semibold" style={styles.note}>Image preview</AppText>
              <IconButton icon="close" label="Close image preview" outlined onPress={onClose} />
            </View>
            {source ? (
              // On iPhone the image can be pinched to zoom. Android's scroll view cannot do that.
              <ScrollView maximumZoomScale={4} centerContent showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false} style={{ height: Math.min(height * 0.65, imageWidth / (shape ?? 1.25)), backgroundColor: colors.mist }} contentContainerStyle={styles.zoom}>
                <Image source={source} alt={caption} contentFit="contain" cachePolicy={source.headers ? "memory" : "disk"} onError={onError} onLoad={({ source: { width: w, height: h } }) => { if (w && h) setShape(w / h); }} style={styles.fill} />
              </ScrollView>
            ) : (
              <View style={[styles.unavailable, { backgroundColor: colors.mist }]}><AppText tone="muted" style={styles.note}>{unavailable}</AppText></View>
            )}
            <AppText style={styles.viewerCaption}>{caption}</AppText>
            {children}
          </ScrollView>
        </View>
      </Animated.View>
    </Overlay>
  );
}

const styles = StyleSheet.create({
  fill: { width: "100%", height: "100%" },
  card: { overflow: "hidden", borderWidth: 1, borderRadius: 9 },
  thumbnail: { height: 120, padding: 8 },
  unavailable: { minHeight: 140, padding: 16, alignItems: "center", justifyContent: "center" },
  note: textStyle("regular", 12, 1.6),
  caption: { paddingHorizontal: 10, paddingVertical: 9 },
  captionText: { marginBottom: 6 },
  link: { flexDirection: "row", alignItems: "center", gap: 6 },
  linkText: { flexShrink: 1 },
  backdrop: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0, 0, 0, 0.67)" },
  viewer: { borderWidth: 1, borderRadius: radius.xl, overflow: "hidden" },
  viewerContent: { padding: 16 },
  toolbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 12 },
  zoom: { flexGrow: 1 },
  viewerCaption: { ...textStyle("regular", 12, 1.7), marginTop: 12, marginBottom: 8 }
});
