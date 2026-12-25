import { AudioPlayer, createAudioPlayer } from "expo-audio";
import * as Haptics from "expo-haptics";
import * as Speech from "expo-speech";
import { session } from "./session";

const FILES = {
  flip: require("../assets/sounds/flip.wav"),
  pop: require("../assets/sounds/pop.wav"),
  tick: require("../assets/sounds/tick.wav"),
  win: require("../assets/sounds/win.wav"),
  lose: require("../assets/sounds/lose.wav"),
};
const players: Partial<Record<keyof typeof FILES, AudioPlayer>> = {};

export function play(name: keyof typeof FILES) {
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
