import { StyleSheet } from "react-native";
import { AppText, Card } from "@/ui";
import { spacing } from "@/theme";

export function ChatIntro() {
  return (
    <Card style={styles.card}>
      <AppText variant="heading">Ask a clinical question</AppText>
      <AppText tone="muted">
        Answers cite your books and, when web search is on, public web sources. Do not include patient details.
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm }
});
