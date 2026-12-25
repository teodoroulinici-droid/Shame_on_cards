import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { Action, Engine, Hello, Saved, State, Used } from "./engine";
import { connect, Link } from "./mqtt";

/**
 * Server pubblici gratuiti che smistano i messaggi tra i telefoni. Si usano entrambi
 * insieme: se uno non risponde la partita continua sull'altro.
 */
const SERVERS = (process.env.EXPO_PUBLIC_SERVERS ?? "wss://broker.emqx.io:8084/mqtt,wss://broker.hivemq.com:8884/mqtt").split(",");
const ROOT = "shame-on-cards-it/v2/";

type Me = { id: string; name: string; code: string; host: boolean };
export type View = {
  booted: boolean;
  me: Me;
  state: State | null;
  notice: string;
  roundEnds: number;
};

let view: View = { booted: false, me: { id: "", name: "", code: "", host: false }, state: null, notice: "", roundEnds: 0 };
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

const topic = (kind: "state" | "acts") => ROOT + view.me.code + "/" + kind;

function show(s: State) {
  const old = view.state;
  const fresh = !old || old.round !== s.round || old.phase !== s.phase;
  set({ state: s, notice: "", roundEnds: fresh ? Date.now() + s.seconds * 1000 : view.roundEnds });
}
function pushState() {
  if (!engine) return;
  const data = JSON.stringify({ v, s: engine.s });
  links.forEach((l) => l.publish(topic("state"), data, true));
}
function pushHello() {
  const { id, name } = view.me;
  links.forEach((l) => l.publish(topic("acts"), JSON.stringify({ id, name, acts: outbox } satisfies Hello)));
}
function sync() {
  if (!engine) return;
  const json = JSON.stringify(engine.s);
  if (json === lastJson) return;
  lastJson = json;
  v = Math.max(v + 1, Date.now());
  keep("game", engine.save());
  keep("used", engine.used);
  pushState();
  show(JSON.parse(json));
}
function receive(data: string) {
  let m: any;
  try {
    m = JSON.parse(data);
  } catch {
    return;
  }
  if (engine) {
    engine.hear(m);
    sync();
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
    connect(url, topic(host ? "acts" : "state"), receive, () => (host ? pushState() : pushHello())),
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
      set({ notice: "Non trovo la stanza. Controlla il codice, e che chi l'ha creata abbia l'app aperta." });
    } else if (heardAt && t - heardAt > 16000) {
      set({ notice: "Mi sto ricollegando…" });
    }
  }, 2000);
}

export async function boot() {
  const me = await load<Me>("me");
  if (me?.code) await enter(me.code, me.host, me);
  else set({ me: { ...view.me, name: me?.name ?? "" } });
  set({ booted: true });
}
async function enter(code: string, host: boolean, resume?: Me) {
  const me = resume ?? { id: letters(8), name: view.me.name, code, host };
  outbox = [];
  lastV = 0;
  lastJson = "";
  if (host) {
    const [saved, used] = await Promise.all([resume ? load<Saved>("game") : null, load<Used>("used")]);
    engine = new Engine(code, me, used ?? { a: [], q: [] }, saved);
  }
  set({ me, state: null, notice: "" });
  keep("me", me);
  open();
  sync();
}
export const createRoom = (name: string) => {
  set({ me: { ...view.me, name } });
  return enter(letters(5), true);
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
}
export function leave() {
  if (engine) links.forEach((l) => l.publish(topic("state"), "", true));
  else send({ t: "bye" });
  links.forEach((l) => l.close());
  links = [];
  clearInterval(timer);
  engine = null;
  keep("game", null);
  const me = { id: "", name: view.me.name, code: "", host: false };
  keep("me", me);
  set({ me, state: null, notice: "" });
}
export const wake = () => links.forEach((l) => l.wake());
