import { memo, useEffect, useMemo } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";
import { useTheme } from "@/theme";

type Particle = { x: number; y: number; r: number; blue: boolean; alpha: number };

const layerCount = 5;

function scatter(count: number, width: number, height: number): Particle[] {
  return Array.from({ length: count }, () => ({
    x: Math.random() * width,
    y: Math.random() * height,
    r: Math.random() < 0.1 ? 2.6 + Math.random() * 1.6 : 1.1 + Math.random() * 1.3,
    blue: Math.random() < 0.18,
    alpha: 0.25 + Math.random() * 0.55
  }));
}

// The web moves every dot on a canvas each frame. Here a few layers drift at their own speed instead, which looks the
// same and costs a handful of transforms, so it stays smooth on slow phones.
export const ParticleField = memo(function ParticleField() {
  const { width, height } = useWindowDimensions();
  const perLayer = Math.round(Math.min(160, (width * height) / 9000) / layerCount);
  return (
    <View style={styles.field} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
      {Array.from({ length: layerCount }, (_, index) => (
        <ParticleLayer key={`${index}-${width}x${height}`} index={index} count={perLayer} width={width} height={height} />
      ))}
    </View>
  );
});

type LayerProps = { index: number; count: number; width: number; height: number };

function ParticleLayer({ index, count, width, height }: LayerProps) {
  const { colors, scheme } = useTheme();
  const still = useReducedMotion();
  const particles = useMemo(() => scatter(count, width, height), [count, width, height]);
  const drift = useSharedValue(0);
  const glow = useSharedValue(1);

  useEffect(() => {
    if (still) return;
    // The web drifts 0.12 to 0.42 pixels per frame, which is 7 to 25 points per second.
    const pointsPerSecond = 7 + (index / (layerCount - 1)) * 18;
    drift.set(withRepeat(withTiming(1, { duration: (height / pointsPerSecond) * 1000, easing: Easing.linear }), -1));
    glow.set(withRepeat(withTiming(0.55, { duration: 2000 + index * 450, easing: Easing.inOut(Easing.sin) }), -1, true));
    return () => {
      cancelAnimation(drift);
      cancelAnimation(glow);
    };
  }, [drift, glow, height, index, still]);

  const style = useAnimatedStyle(() => ({ opacity: glow.value, transform: [{ translateY: -drift.value * height }] }), [height]);
  const dim = scheme === "dark" ? 0.7 : 1;
  // Drawn twice, one screen apart, so the loop restarts without a jump.
  return (
    <Animated.View style={[styles.layer, { width, height: height * 2 }, style]}>
      <Svg width={width} height={height * 2}>
        {[0, height].flatMap((offset) =>
          particles.map((dot, key) => (
            <Circle
              key={`${offset}-${key}`}
              cx={dot.x}
              cy={dot.y + offset}
              r={dot.r}
              fill={dot.blue ? "rgb(61, 119, 255)" : colors.particle}
              fillOpacity={dot.blue ? dot.alpha : dot.alpha * dim}
            />
          ))
        )}
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  field: { ...StyleSheet.absoluteFill, overflow: "hidden" },
  layer: { position: "absolute", top: 0, left: 0 }
});
