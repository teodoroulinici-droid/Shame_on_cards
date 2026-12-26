import { AudioPlayer, createAudioPlayer, setAudioModeAsync } from "expo-audio";
import * as Haptics from "expo-haptics";
import * as Speech from "expo-speech";
import { session } from "./session";

const FILES = {
  select: require("../assets/sounds/select.wav"),
  flip: require("../assets/sounds/flip.wav"),
  deal: require("../assets/sounds/deal.wav"),
  reveal: require("../assets/sounds/reveal.wav"),
  pop: require("../assets/sounds/pop.wav"),
  tick: require("../assets/sounds/tick.wav"),
  point: require("../assets/sounds/point.wav"),
  win: require("../assets/sounds/win.wav"),
  lose: require("../assets/sounds/lose.wav"),
  twist: require("../assets/sounds/twist.wav"),
  final: require("../assets/sounds/final.wav"),
};
export type Sound = keyof typeof FILES;
const players: Partial<Record<Sound, AudioPlayer>> = {};

/** Carica tutto all'avvio, così il primo suono non arriva in ritardo, e lascia suonare la musica di sottofondo. */
export function warmUp() {
  setAudioModeAsync({ interruptionMode: "mixWithOthers", playsInSilentMode: false }).catch(() => {});
  try {
    for (const k of Object.keys(FILES) as Sound[]) players[k] ??= createAudioPlayer(FILES[k]);
  } catch {}
}
export function play(name: Sound) {
  if (!session().prefs.sound) return;
  try {
    const p = (players[name] ??= createAudioPlayer(FILES[name]));
    Promise.resolve(p.seekTo(0)).then(() => p.play()).catch(() => {});
  } catch {}
}
export function buzz(kind: "light" | "good" | "warn" = "light") {
  if (process.env.EXPO_OS === "web") return;
  const h =
    kind === "light" ? Haptics.selectionAsync()
    : Haptics.notificationAsync(kind === "good" ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning);
  h.catch(() => {});
}
export function say(text: string) {
  if (!session().prefs.voice) return;
  try {
    Speech.stop();
    Speech.speak(text, { language: "it-IT", rate: 0.95, pitch: 0.85 });
  } catch {}
}
export const hush = () => {
  try {
    Speech.stop();
  } catch {}
};
