import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { ANSWERS } from "./cards";
import { Action, Engine, Hello, RESULT_SECONDS, Saved, State, Used } from "./engine";
import { CODE_LENGTH, makeSeal, Seal, secretCode } from "./crypto";
import { connect, Link } from "./mqtt";

/**
 * Server pubblici gratuiti che smistano i messaggi tra i telefoni. Si usano entrambi
 * insieme: se uno non risponde la partita continua sull'altro.
 */
const SERVERS = (process.env.EXPO_PUBLIC_SERVERS ?? "wss://broker.emqx.io:8084/mqtt,wss://broker.hivemq.com:8884/mqtt").split(",");
const ROOT = "shame-on-cards-it/v6/";

type Me = { id: string; name: string; face: number; code: string; host: boolean };
export type Prefs = { sound: boolean; voice: boolean };
export type View = {
  prefs: Prefs;
  booted: boolean;
  me: Me;
  state: State | null;
  notice: string;
  roundEnds: number;
  invite: string; // codice arrivato da un link
};

let view: View = { booted: false, prefs: { sound: true, voice: true }, me: { id: "", name: "", face: Math.floor(Math.random() * 216), code: "", host: false }, state: null, notice: "", roundEnds: 0, invite: "" };
const subs = new Set<() => void>();
const set = (patch: Partial<View>) => {
  view = { ...view, ...patch };
  subs.forEach((f) => f());
};
export const useSession = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => view, () => view);

const load = async <T,>(k: string): Promise<T | null> => {
  try {
    const v = await AsyncStorage.getItem("pg." + k);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
};
const keep = (k: string, v: unknown) => {
  (v === null ? AsyncStorage.removeItem("pg." + k) : AsyncStorage.setItem("pg." + k, JSON.stringify(v))).catch(() => {});
};

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const letters = (n: number) => Array.from({ length: n }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join("");

let engine: Engine | null = null;
let links: Link[] = [];
let timer: ReturnType<typeof setInterval> | undefined;
let outbox: Hello["acts"] = [];
let lastJson = "";
let lastV = 0;
let heardAt = 0;
let joinedAt = 0;
let v = 0;
let sentAt = 0;
let newest: Record<string, number> = {}; // contro chi rimanda messaggi vecchi

type Kind = "state" | "acts" | "fx";
const EMPTY = new Uint8Array(0);
let seal: Seal | null = null;
const topic = (kind: Kind) => ROOT + (seal?.channel ?? "") + "/" + kind;
/** Unica uscita verso la rete: tutto passa di qui e parte cifrato. */
function post(kind: Kind, data: unknown, retain = false) {
  if (!seal) return;
  const box = seal.lock(kind, JSON.stringify(data));
  links.forEach((l) => l.publish(topic(kind), box, retain));
}
/** Toglie dai server l'ultimo stato rimasto in memoria. */
const wipe = () => links.forEach((l) => l.publish(topic("state"), EMPTY, true));

function show(s: State) {
  const old = view.state;
  const fresh = !old || old.round !== s.round || old.phase !== s.phase;
  set({ state: s, notice: "", roundEnds: fresh ? Date.now() + (s.phase === "result" ? RESULT_SECONDS : s.seconds) * 1000 : view.roundEnds });
}
function pushState() {
  if (!engine) return;
  post("state", { v, s: engine.s }, true);
}
function pushHello() {
  const { id, name, face } = view.me;
  sentAt = Math.max(Date.now(), sentAt + 1);
  post("acts", { id, name, face, acts: outbox, at: sentAt } satisfies Hello & { at: number });
}
function sync() {
  if (!engine) return;
  const json = JSON.stringify(engine.s);
  if (json === lastJson) return;
  lastJson = json;
  v = Math.max(v + 1, Date.now());
  keep("game", { ...engine.save(), cards: ANSWERS.length }); // con un mazzo diverso la partita non si riprende
  keep("used", engine.used);
  pushState();
  show(JSON.parse(json));
}
/** Reazioni: volano sullo schermo di tutti e non lasciano traccia. */
export const REACTIONS = ["😂", "💀", "🤮", "👏", "😳"];
const fxSubs = new Set<(i: number) => void>();
export const onReaction = (f: (i: number) => void) => (fxSubs.add(f), () => void fxSubs.delete(f));
const fxSeen = new Set<string>();
let lastFx = 0;
export function react(i: number) {
  if (Date.now() - lastFx < 180) return;
  lastFx = Date.now();
  const k = letters(10);
  heardFx({ k, i });
  post("fx", { k, i });
}
function heardFx(m: any) {
  if (typeof m?.k !== "string" || !REACTIONS[m.i] || fxSeen.has(m.k)) return;
  if (fxSeen.size > 300) fxSeen.clear();
  fxSeen.add(m.k);
  fxSubs.forEach((f) => f(m.i));
}
function receive(from: string, box: Uint8Array) {
  const kind = from.slice(from.lastIndexOf("/") + 1) as Kind;
  const data = seal && from === topic(kind) ? seal.open(kind, box) : null;
  if (!data) return; // vuoto, alterato o scritto da chi non ha il codice
  let m: any;
  try {
    m = JSON.parse(data);
  } catch {
    return;
  }
  if (kind === "fx") return heardFx(m);
  if (engine) {
    if (typeof m?.id !== "string" || typeof m.at !== "number" || m.at <= (newest[m.id] ?? 0)) return;
    newest[m.id] = m.at;
    engine.hear(m);
    sync();
    return;
  }
  if (m?.closed && heardAt) {
    leave();
    set({ notice: "Chi ha creato la stanza l'ha chiusa. Capita anche nelle migliori famiglie." });
    return;
  }
  if (!m?.s || !Array.isArray(m.s.players) || typeof m.v !== "number" || m.v < lastV) return;
  heardAt = Date.now();
  if (m.v === lastV) {
    if (view.notice) set({ notice: "" });
    return;
  }
  lastV = m.v;
  show(m.s);
}

function open() {
  const host = view.me.host;
  links = SERVERS.map((url: string) =>
    connect(url, [topic(host ? "acts" : "state"), topic("fx")], receive, () => (host ? pushState() : pushHello())),
  );
  joinedAt = Date.now();
  heardAt = 0;
  let beat = 0;
  timer = setInterval(() => {
    beat++;
    if (engine) {
      engine.tick();
      sync();
      if (beat % 3 === 0) pushState();
      return;
    }
    if (beat % 3 === 0) pushHello();
    const t = Date.now();
    if (!heardAt && t - joinedAt > 12000) {
      set({ notice: "Non trovo la stanza. Controlla il codice, che chi l'ha creata abbia l'app aperta e che abbiate tutti l'ultima versione." });
    } else if (heardAt && t - heardAt > 16000) {
      set({ notice: `Collegamento perso, ci riprovo da solo. Se dura, ${view.state?.players.find((p) => p.id === view.state?.host)?.name ?? "chi ospita"} deve riaprire l'app.` });
    }
  }, 2000);
}

export async function boot() {
  const [me, prefs] = await Promise.all([load<Me>("me"), load<Prefs>("prefs")]);
  if (prefs) set({ prefs });
  keep("extra", null); // le versioni vecchie conservavano le carte del gruppo
  // I codici corti delle vecchie versioni non erano cifrati: si riparte da zero.
  if (me?.code?.length === CODE_LENGTH) await enter(me.code, me.host, me);
  else set({ me: { ...view.me, name: me?.name ?? "", face: me?.face ?? view.me.face } });
  set({ booted: true });
}
async function enter(code: string, host: boolean, resume?: Me) {
  const me = resume ?? { id: letters(8), name: view.me.name, face: view.me.face, code, host };
  outbox = [];
  newest = {};
  lastV = 0;
  lastJson = "";
  if (host) {
    const [saved, used] = await Promise.all([resume ? load<Saved & { cards?: number }>("game").then((g) => (g?.cards === ANSWERS.length ? g : null)) : null, load<Used>("used")]);
    engine = new Engine(code, me, used ?? { a: [], q: [] }, saved);
  }
  set({ me, state: null, notice: "" });
  keep("me", me);
  await new Promise((ok) => setTimeout(ok, 30)); // prima la schermata, poi il calcolo della chiave
  if (view.me.code !== code) return;
  seal = makeSeal(code);
  open();
  sync();
}
export const createRoom = (name: string) => {
  set({ me: { ...view.me, name } });
  return enter(secretCode(), true);
};
/** Cambia il codice finché non è entrato nessuno. */
export function newCode() {
  if (!engine || engine.s.phase !== "lobby" || engine.s.players.filter((p) => !p.bot).length > 1) return;
  wipe();
  links.forEach((l) => l.close());
  clearInterval(timer);
  engine.s.code = secretCode();
  seal = makeSeal(engine.s.code);
  const me = { ...view.me, code: engine.s.code };
  keep("me", me);
  set({ me });
  open();
  sync();
}
export function setFace(face: number) {
  const me = { ...view.me, face };
  keep("me", me);
  set({ me });
  if (me.code) send({ t: "face", face });
}
export function setPrefs(patch: Partial<Prefs>) {
  const prefs = { ...view.prefs, ...patch };
  keep("prefs", prefs);
  set({ prefs });
}
export const session = () => view;
export const setInvite = (invite: string) => {
  if (!view.me.code) set({ invite }); // a partita in corso un link non ti porta via
};
export const joinRoom = (name: string, code: string) => {
  set({ me: { ...view.me, name } });
  return enter(code, false);
};
export function send(a: Action) {
  if (engine) {
    engine.act(view.me.id, a);
    sync();
    return;
  }
  outbox = [...outbox.slice(-3), { q: Math.max(Date.now(), (outbox.at(-1)?.q ?? 0) + 1), ...a }];
  pushHello();
  // Rete ballerina: si ripete, il tavolo scarta i doppioni.
  const q = outbox.at(-1)?.q;
  for (const ms of [900, 2500]) setTimeout(() => view.me.code && outbox.at(-1)?.q === q && pushHello(), ms);
}
export function leave() {
  if (engine) post("state", { closed: true });
  if (engine) wipe();
  else send({ t: "bye" });
  links.forEach((l) => l.close());
  links = [];
  clearInterval(timer);
  engine = null;
  seal = null;
  keep("game", null);
  const me = { id: "", name: view.me.name, face: view.me.face, code: "", host: false };
  keep("me", me);
  set({ me, state: null, notice: "" });
}
export const wake = () => links.forEach((l) => l.wake());
