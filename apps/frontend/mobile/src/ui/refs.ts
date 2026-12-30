import type { ComponentRef } from "react";
import type { TextInput, View } from "react-native";

// Use these with useRef: `useRef<ViewRef>(null)`. In React Native 0.88 `View` itself is not an instance type.
export type ViewRef = ComponentRef<typeof View>;
export type InputRef = ComponentRef<typeof TextInput>;
