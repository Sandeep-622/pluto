import "@/api/configure";
import { useEffect } from "react";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { Platform, StyleSheet, View } from "react-native";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ConversationSession } from "@/conversations/conversation-session";
import { ProfileProvider, useProfile } from "@/profile/profile-context";
import { appStage } from "@/session/app-stage";
import { SessionProvider, useSession } from "@/session/session-context";
import { ThemeProvider, useTheme } from "@/theme";
import { Brand, ConfirmProvider, OverlayHost, Screen } from "@/ui";

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <KeyboardProvider>
        <ThemeProvider>
          <SessionProvider>
            <ConversationSession />
            <ProfileProvider>
              <OverlayHost>
                <ConfirmProvider>
                  <AppNavigator />
                </ConfirmProvider>
              </OverlayHost>
            </ProfileProvider>
          </SessionProvider>
        </ThemeProvider>
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}

function AppNavigator() {
  const { colors, statusBarStyle } = useTheme();
  const { status } = useSession();
  const profile = useProfile();
  const stage = appStage(status, profile.status);

  useEffect(() => {
    if (status !== "loading") void SplashScreen.hideAsync();
  }, [status]);

  return (
    <>
      <StatusBar style={statusBarStyle} />
      {/* On iPhone the screen decides the status bar style, and StatusBar alone misses a theme change. */}
      <Stack screenOptions={{ statusBarStyle: Platform.OS === "ios" ? statusBarStyle : undefined, headerShown: false, animation: "fade", contentStyle: { backgroundColor: colors.canvas } }}>
        <Stack.Protected guard={stage === "chat"}>
          <Stack.Screen name="index" />
        </Stack.Protected>
        <Stack.Protected guard={stage === "onboarding"}>
          <Stack.Screen name="onboarding" />
        </Stack.Protected>
        <Stack.Protected guard={stage === "signIn" || stage === "loading"}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
        <Stack.Screen name="+not-found" />
      </Stack>
      {stage === "loading" ? <LoadingCover /> : null}
    </>
  );
}

// The web shows only its brand while a returning visitor's session and profile are being checked.
function LoadingCover() {
  return (
    <View style={StyleSheet.absoluteFill}>
      <Screen dotted style={styles.centered} accessibilityState={{ busy: true }}>
        <Brand />
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({ centered: { alignItems: "center", justifyContent: "center" } });
