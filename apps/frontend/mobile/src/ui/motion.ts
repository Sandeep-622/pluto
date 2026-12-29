import { useReducedMotion } from "react-native-reanimated";

// Pass every `entering` and `exiting` animation through this. When the phone has animations turned off, Reanimated 4.7
// leaves a view with an entering animation at its first frame, which is invisible for all fades.
export function useMotion<T>(animation: T): T | undefined {
  return useReducedMotion() ? undefined : animation;
}
