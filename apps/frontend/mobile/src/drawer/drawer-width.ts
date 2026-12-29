import { useWindowDimensions } from "react-native";

export const useDrawerWidth = () => Math.min(useWindowDimensions().width * 0.82, 380);
