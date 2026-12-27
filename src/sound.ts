import { AudioPlayer, createAudioPlayer, setAudioModeAsync } from "expo-audio";
import { Asset } from "expo-asset";
import * as Haptics from "expo-haptics";
import * as Speech from "expo-speech";
import { AppState } from "react-native";
import { session } from "./session";
import { sfx } from "./sfx";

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
/** Correzione di ciascuno, misurata sui file: a orecchio devono stare tutti vicini, con vittoria e finale appena sopra. */
const EVEN: Record<Sound, number> = { select: 0.85, flip: 1, deal: 1, reveal: 1, pop: 0.5, tick: 0.8, point: 0.66, win: 0.5, lose: 0.61, twist: 0.46, final: 0.6 };
/** L'orecchio non è lineare: a metà cursore si deve sentire la metà, non l'80%. */
const loudness = (level: number) => (level / 10) ** 1.7;

// Dove non c'è il nostro lettore (vedi sfx.ts) resta expo-audio, con due copie a turno.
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
      if (file.localUri) await sfx.load(k, file.localUri.replace(/^file:\/\//, ""));
    } catch {}
  }
}
/** Con l'app in secondo piano la partita va avanti, ma in silenzio: niente rumori mentre si scrive altrove. */
const away = () => AppState.currentState === "background";
export function play(name: Sound) {
  if (away()) return;
  const { level } = session().prefs;
  if (!level) return;
  const now = Date.now();
  if (now - (last[name] ?? 0) < 60) return; // due eventi nello stesso istante fanno un suono solo
  last[name] = now;
  const volume = EVEN[name] * loudness(level) * (talking ? 0.45 : 1);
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
  const { voice, level } = session().prefs;
  if (!voice || !level || away()) return;
  hush();
  speech = setTimeout(() => {
    const done = () => { talking = false; };
    try {
      talking = true;
      Speech.speak(text, { language: "it-IT", rate: 0.95, pitch: 0.85, volume: 0.25 + level * 0.075, onDone: done, onStopped: done, onError: done });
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
