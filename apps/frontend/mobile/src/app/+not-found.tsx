import { Redirect } from "expo-router";

// Links the app has no screen for open the chat instead of an error page.
export default function NotFound() {
  return <Redirect href="/" />;
}
