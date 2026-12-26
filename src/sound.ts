import { AudioPlayer, createAudioPlayer, setAudioModeAsync } from "expo-audio";
import { Asset } from "expo-asset";
import { requireOptionalNativeModule } from "expo";
import * as Haptics from "expo-haptics";
import * as Speech from "expo-speech";
import { AppState } from "react-native";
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
/** Volume di ciascuno: più suoni insieme non devono saturare la cassa. */
const LEVEL: Record<Sound, number> = { select: 0.5, flip: 0.7, deal: 0.65, reveal: 0.75, pop: 0.45, tick: 0.7, point: 0.65, win: 0.8, lose: 0.8, twist: 0.8, final: 0.85 };

// Su Android gli effetti passano dal nostro modulo (modules/sfx). Altrove resta expo-audio, con due lettori a turno.
type Sfx = { load(name: string, path: string): number; play(name: string, volume: number, rate: number): boolean };
const sfx = requireOptionalNativeModule<Sfx>("Sfx");
const players: Partial<Record<Sound, AudioPlayer[]>> = {};
const last: Partial<Record<Sound, number>> = {};
let talking = false;

/** Carica tutto all'avvio, così il primo suono non arriva in ritardo. */
export async function warmUp() {
  if (!sfx) {
    setAudioModeAsync({ interruptionMode: "mixWithOthers", playsInSilentMode: false }).catch(() => {});
    return;
  }
  for (const k of Object.keys(FILES) as Sound[]) {
    try {
      const [file] = await Asset.loadAsync(FILES[k]);
      if (file.localUri) sfx.load(k, file.localUri.replace(/^file:\/\//, ""));
    } catch {}
  }
}
/** Con l'app in secondo piano la partita va avanti, ma in silenzio: niente rumori mentre si scrive altrove. */
const away = () => AppState.currentState === "background";
export function play(name: Sound) {
  if (away()) return;
  const { volume: master } = session().prefs;
  if (!master) return;
  const now = Date.now();
  if (now - (last[name] ?? 0) < 60) return; // due eventi nello stesso istante fanno un suono solo
  last[name] = now;
  const volume = LEVEL[name] * (talking ? 0.45 : 1) * (master === 1 ? 0.35 : 1);
  try {
    if (sfx) {
      // Le carte variano appena di tono, così non sembrano una mitragliatrice.
      sfx.play(name, volume, name === "flip" || name === "select" || name === "pop" ? 0.95 + Math.random() * 0.1 : 1);
      return;
    }
    const pair = (players[name] ??= [createAudioPlayer(FILES[name]), createAudioPlayer(FILES[name])]);
    const p = pair.shift()!;
    pair.push(p);
    p.volume = volume;
    Promise.resolve(p.seekTo(0)).then(() => p.play()).catch(() => {});
  } catch {}
}
export function buzz(kind: "light" | "good" | "warn" = "light") {
  if (process.env.EXPO_OS === "web" || !session().prefs.buzz || away()) return;
  const h =
    kind === "light" ? Haptics.selectionAsync()
    : Haptics.notificationAsync(kind === "good" ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning);
  h.catch(() => {});
}
let speech: ReturnType<typeof setTimeout> | undefined;
/** La voce aspetta che la carta si sia girata, e intanto gli effetti si abbassano. */
export function say(text: string) {
  if (!session().prefs.voice || away()) return;
  hush();
  speech = setTimeout(() => {
    const done = () => { talking = false; };
    try {
      talking = true;
      Speech.speak(text, { language: "it-IT", rate: 0.95, pitch: 0.85, onDone: done, onStopped: done, onError: done });
    } catch {
      done();
    }
  }, 420);
}
export function hush() {
  clearTimeout(speech);
  talking = false;
  try {
    Speech.stop();
  } catch {}
}
