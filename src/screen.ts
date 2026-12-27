import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useEffect } from "react";
import { AppState, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Vero nel browser: PC, ma anche iPhone e telefoni senza l'app. */
export const WEB = process.env.EXPO_OS === "web";

/** Misure dello schermo. Su un monitor il tavolo si allarga, su un telefono piccolo si stringe. */
export function useScreen() {
  const { width, height } = useWindowDimensions();
  const inset = useSafeAreaInsets();
  const room = height - inset.top - inset.bottom; // tolte le barre del telefono
  const wide = width >= 900 && height >= 480;
  return {
    width, height, wide,
    low: room < 700, // prima di tutto si devono leggere la frase e le carte
    tiny: !wide && room < 620, // telefoni molto piccoli, o un iPhone SE con le barre di Safari
    k: wide ? Math.min(1.45, Math.max(1, Math.min(width / 1250, height / 850))) : 1, // quanto ingrandire le carte
  };
}

/** Schermo acceso finché si è a tavola. Il browser ci rinuncia ogni volta che si cambia scheda o app: al ritorno si richiede. */
export function useAwake() {
  useEffect(() => {
    const on = () => void activateKeepAwakeAsync("tavolo").catch(() => {});
    on();
    const back = AppState.addEventListener("change", (s) => WEB && s === "active" && on());
    return () => {
      back.remove();
      deactivateKeepAwake("tavolo").catch(() => {});
    };
  }, []);
}
