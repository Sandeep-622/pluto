import { Pressable, StyleSheet, View } from "react-native";
import { feedbackReasonOptions, type FeedbackReason, type FeedbackValue } from "@pluto/shared/contract";
import { fonts, radius, textStyle, useTheme } from "@/theme";
import { AppText, Icon } from "@/ui";

type FeedbackProps = { value?: FeedbackValue; reason?: FeedbackReason; onChange: (value: FeedbackValue, reason?: FeedbackReason) => void };

export function Feedback({ value, reason, onChange }: FeedbackProps) {
  const { colors } = useTheme();
  const idle = { backgroundColor: colors.surfaceMuted, borderColor: colors.line };
  const helpful = value === "helpful";
  const unhelpful = value === "not_helpful";
  const helpfulText = helpful ? colors.accentText : colors.copy;
  const unhelpfulText = unhelpful ? colors.dangerText : colors.copy;
  return (
    <View>
      <View style={styles.bar} accessibilityLabel="Answer feedback">
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: helpful }}
          testID="feedback-helpful"
          hitSlop={touchArea}
          onPress={() => onChange("helpful")}
          style={[styles.button, helpful ? { backgroundColor: colors.surfaceActive, borderColor: colors.accent } : idle]}
        >
          <Icon name="thumbUp" size={14} color={helpfulText} />
          <AppText style={[styles.buttonText, { color: helpfulText }, helpful && styles.chosen]}>Helpful</AppText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: unhelpful }}
          testID="feedback-not-helpful"
          hitSlop={touchArea}
          onPress={() => onChange("not_helpful")}
          style={[styles.button, unhelpful ? { backgroundColor: colors.dangerBg, borderColor: colors.dangerBorder } : idle]}
        >
          <Icon name="thumbDown" size={14} color={unhelpfulText} />
          <AppText style={[styles.buttonText, { color: unhelpfulText }, unhelpful && styles.chosen]}>Not helpful</AppText>
        </Pressable>
        {value ? <AppText tone="muted" style={styles.small} accessibilityLiveRegion="polite">Thanks for the feedback.</AppText> : null}
      </View>
      {unhelpful ? (
        <View style={styles.reasons} accessibilityLabel="Why was this not helpful?">
          <AppText tone="muted" style={styles.small}>What went wrong?</AppText>
          {feedbackReasonOptions.map((option) => {
            const chosen = reason === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="button"
                accessibilityState={{ selected: chosen }}
                testID={`feedback-reason-${option.value}`}
                hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
                onPress={() => onChange("not_helpful", option.value)}
                style={[styles.reason, chosen ? { backgroundColor: colors.dangerBg, borderColor: colors.dangerBorder } : idle]}
              >
                <AppText style={[styles.small, { color: chosen ? colors.dangerText : colors.copy }]}>{option.label}</AppText>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const touchArea = { top: 8, bottom: 8, left: 3, right: 3 };

const styles = StyleSheet.create({
  bar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 16 },
  button: { flexDirection: "row", alignItems: "center", gap: 5, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 5 },
  buttonText: textStyle("regular", 11, 1.5),
  chosen: { fontFamily: fonts.medium },
  small: textStyle("regular", 10, 1.5),
  reasons: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: 10 },
  reason: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 4 }
});
