import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { HistoryList } from "@/history/history-list";
import { spacing } from "@/theme";
import { Button, Screen } from "@/ui";

export default function HistoryScreen() {
  const router = useRouter();
  return (
    <Screen>
      <View style={styles.newChat}>
        <Button title="New chat" accessibilityLabel="Start a new chat" onPress={() => router.replace("/")} />
      </View>
      <HistoryList />
    </Screen>
  );
}

const styles = StyleSheet.create({
  newChat: { marginBottom: spacing.md }
});
