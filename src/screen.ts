import { useWindowDimensions } from "react-native";

/** Vero nel browser: PC, ma anche iPhone e telefoni senza l'app. */
export const WEB = process.env.EXPO_OS === "web";

/** Misure dello schermo. Su un monitor il tavolo si allarga, su un telefono piccolo si stringe. */
export function useScreen() {
  const { width, height } = useWindowDimensions();
  const wide = width >= 900 && height >= 480;
  return {
    width, height, wide,
    low: height < 700, // prima di tutto si devono leggere la frase e le carte
    k: wide ? Math.min(1.45, Math.max(1, Math.min(width / 1250, height / 850))) : 1, // quanto ingrandire le carte
  };
}
