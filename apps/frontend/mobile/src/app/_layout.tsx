import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";

import { ProfileGate } from "@/profile/profile-gate";
import { AuthGate } from "@/session/auth-gate";
import { SessionProvider } from "@/session/session-context";
import { useTheme } from "@/theme";

// AuthGate hides the splash screen once the stored session has loaded.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const theme = useTheme();

  return (
    <SessionProvider>
      <AuthGate>
        <ProfileGate>
          <StatusBar style={theme.statusBarStyle} />
          <Stack screenOptions={{ contentStyle: { backgroundColor: theme.colors.background } }}>
            <Stack.Screen name="index" options={{ title: "Medeula" }} />
            <Stack.Screen name="c/[conversationId]" options={{ title: "Conversation" }} />
            <Stack.Screen name="sign-in" options={{ headerShown: false }} />
            <Stack.Screen name="onboarding" options={{ title: "Your profile" }} />
            <Stack.Screen name="history" options={{ title: "History" }} />
            <Stack.Screen name="settings" options={{ title: "Settings" }} />
          </Stack>
        </ProfileGate>
      </AuthGate>
    </SessionProvider>
  );
}
