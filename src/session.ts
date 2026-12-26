import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { ANSWERS, QUESTIONS } from "./cards";
import { Action, Engine, readBits, Hello, isStock, Memory, newMemory, RESULT_SECONDS, Saved, State } from "./engine";
import { CODE_LENGTH, makeSeal, Seal, secretCode } from "./crypto";
import { connect, Link } from "./mqtt";

/**
 * Server pubblici gratuiti che smistano i messaggi tra i telefoni. Si usano entrambi
 * insieme: se uno non risponde la partita continua sull'altro.
 */
const SERVERS = (process.env.EXPO_PUBLIC_SERVERS ?? "wss://broker.emqx.io:8084/mqtt,wss://broker.hivemq.com:8884/mqtt").split(",");
const ROOT = "shame-on-cards-it/v8/";

type Me = { id: string; name: string; face: number; code: string; host: boolean };
export type Prefs = { sound: boolean; voice: boolean };
export type View = {
  prefs: Prefs;
  booted: boolean;
  me: Me;
  state: State | null;
  notice: string;
  roundEnds: number;
  toast: string;
  banned: number;
  invite: string; // codice arrivato da un link
};

let view: View = { booted: false, prefs: { sound: true, voice: true }, me: { id: "", name: "", face: Math.floor(Math.random() * 216), code: "", host: false }, state: null, notice: "", roundEnds: 0, toast: "", banned: 0, invite: "" };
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
let dev = "";
let memory: Memory = newMemory();
let acks: Record<string, number> = {}; // ultime mosse già applicate da chi ospita
let upSince = 0;
let seen = { a: new Set<number>(), q: new Set<number>(), match: "" };
let gone = { a: new Set<number>(), q: new Set<number>() };
let toastTimer: ReturnType<typeof setTimeout> | undefined;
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

const whoIs = (s: State | null, id?: string) => s?.players.find((p) => p.id === id)?.name ?? "Chi ospita";
function toast(text: string) {
  set({ toast: text });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => set({ toast: "" }), 6000);
}
const saveMemory = () => {
  keep("used", memory);
  if (view.banned !== memory.ban.length) set({ banned: memory.ban.length });
};
/** Ogni telefono impara dalla partita, così la memoria resta anche se la prossima volta ospita un altro. */
function learn(s: State) {
  if (!s.match) return;
  if (memory.match !== s.match) Object.assign(memory, { match: s.match, n: 0 });
  if (seen.match !== s.match) seen = { a: new Set(), q: new Set(), match: s.match };
  if (s.phase === "lobby") return;
  const cards = [...s.players.flatMap((p) => p.hand), ...Object.values(s.played).flat()];
  let dirty = false;
  const note = (kind: "a" | "q", t: string) => {
    if (memory[kind].at(-1) === t) return;
    memory[kind] = [...memory[kind].filter((x) => x !== t), t];
    dirty = true;
  };
  // Vale ogni carta passata per una mano qualsiasi, anche se non giocata: la prossima stanza
  // può crearla un altro telefono, e non deve ridare a te quelle che aveva chi ti sta accanto.
  for (const c of cards) {
    if (seen.a.has(c)) continue;
    seen.a.add(c);
    if (isStock(c)) note("a", ANSWERS[c].t);
    dirty = true;
  }
  if (!seen.q.has(s.question)) {
    seen.q.add(s.question);
    note("q", QUESTIONS[s.question].t);
    dirty = true;
  }
  for (const h of s.history.slice(memory.n)) {
    for (const c of h.cards.filter(isStock)) memory.wins[ANSWERS[c].t] = (memory.wins[ANSWERS[c].t] ?? 0) + 1;
    dirty = true;
  }
  memory.n = s.history.length;
  // Le bocciature diventano definitive quando finisce la pausa: fino ad allora si può cambiare idea.
  if (s.phase !== "result") {
    const out = [...s.bad.map((c) => ANSWERS[c].t), ...s.badQ.map((c) => QUESTIONS[c].t)].filter((t) => !memory.ban.includes(t));
    if (out.length) {
      memory.ban = [...memory.ban, ...out];
      dirty = true;
    }
  }
  if (dirty) saveMemory();
}
/** Riammette le carte bocciate su questo telefono. */
export function forgive() {
  memory.ban = [];
  saveMemory();
  engine?.count();
  sync();
}

function show(s: State) {
  const old = view.state;
  if (old && old.host !== s.host && old.match === s.match) toast(s.host === view.me.id ? "Adesso la partita è sul tuo telefono: tieni l'app aperta." : `Adesso la partita è sul telefono di ${whoIs(s, s.host)}.`);
  learn(s);
  const fresh = !old || old.host !== s.host || old.round !== s.round || old.phase !== s.phase;
  set({ state: s, notice: "", roundEnds: fresh ? Date.now() + (s.phase === "result" ? RESULT_SECONDS : s.seconds) * 1000 : view.roundEnds });
}
function pushState() {
  if (!engine) return;
  post("state", { v, s: engine.s, last: engine.last, dealt: engine.dealt() }, true);
}
function pushHello() {
  const { id, name, face } = view.me;
  sentAt = Math.max(Date.now(), sentAt + 1);
  post("acts", { id, dev, name, face, acts: outbox, at: sentAt } satisfies Hello & { at: number });
}
function sync() {
  if (!engine) return;
  const json = JSON.stringify(engine.s);
  if (json === lastJson) return;
  lastJson = json;
  v = Math.max(v + 1, Date.now());
  keep("game", { ...engine.save(), cards: ANSWERS.length }); // con un mazzo diverso la partita non si riprende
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
  if (kind === "state" && engine) return rival(m);
  if (kind === "acts" && !engine) return;
  if (engine) {
    if (typeof m?.id !== "string" || typeof m.at !== "number" || m.at <= (newest[m.id] ?? 0)) return;
    newest[m.id] = m.at;
    engine.hear(m);
    sync();
    return;
  }
  if (m?.closed && heardAt && (m.term ?? 0) >= (view.state?.term ?? 0)) {
    leave();
    set({ notice: "Chi ha creato la stanza l'ha chiusa. Capita anche nelle migliori famiglie." });
    return;
  }
  if (!m?.s || !Array.isArray(m.s.players) || typeof m.v !== "number" || typeof m.s.term !== "number") return;
  const cur = view.state;
  if (cur && (cur.term !== m.s.term || cur.host !== m.s.host)) {
    if (!stronger(m.s, cur)) return; // chi ospitava prima e non sa di essere stato sostituito
    lastV = 0;
  }
  if (m.v < lastV) return;
  heardAt = Date.now();
  acks = m.last ?? {};
  witness(m);
  if (m.v === lastV) {
    if (view.notice) set({ notice: "" });
    return;
  }
  if (m.s.kicked?.includes(view.me.id) || m.s.kicked?.includes(dev)) {
    leave(true);
    set({ notice: "Ti hanno messo alla porta. Se è un errore, chiedi un invito a una stanza nuova." });
    return;
  }
  lastV = m.v;
  show(m.s);
  if (m.s.host === view.me.id) takeOver(); // chi ospitava mi ha lasciato il tavolo
}
/** Elenco esatto delle carte uscite, tenuto da chi ospita. */
function witness(m: any) {
  if (seen.match !== m.s.match) seen = { a: new Set(), q: new Set(), match: m.s.match };
  gone = { a: readBits(m.dealt?.a), q: readBits(m.dealt?.q) };
}
/** Tra due che credono di ospitare vince chi ha preso il tavolo per ultimo; a parità, l'id minore. */
const stronger = (a: State, b: State) => a.term > b.term || (a.term === b.term && a.host < b.host);
function rival(m: any) {
  if (!engine || !m?.s || typeof m.s.term !== "number" || typeof m.v !== "number") return;
  if (m.s.host === engine.s.host && m.s.term === engine.s.term) return;
  if (!stronger(m.s, engine.s)) return pushState();
  engine = null;
  outbox = [];
  lastV = m.v;
  heardAt = Date.now();
  acks = m.last ?? {};
  witness(m);
  const me = { ...view.me, host: false };
  keep("me", me);
  keep("game", null);
  set({ me });
  show(m.s);
  pushHello();
}
function takeOver() {
  const s = view.state;
  if (engine || !s) return;
  engine = Engine.takeOver(s, { ...view.me, dev }, memory, { a: new Set([...seen.a, ...gone.a]), q: new Set([...seen.q, ...gone.q]) }, acks);
  // Le mie mosse non ancora arrivate le applico da solo.
  for (const a of outbox) if (a.q > (acks[view.me.id] ?? 0)) engine.act(view.me.id, a);
  outbox = [];
  newest = {};
  const me = { ...view.me, host: true };
  keep("me", me);
  set({ me });
  sync();
}

function open() {
  links = SERVERS.map((url: string) =>
    connect(url, [topic("state"), topic("acts"), topic("fx")], receive, () => {
      if (!engine) return pushHello();
      // Al rientro si ascolta prima di parlare: intanto un altro può aver preso il tavolo.
      if (engine.s.phase === "lobby" && engine.s.players.length === 1) pushState();
      else setTimeout(pushState, 1500);
    }),
  );
  joinedAt = Date.now();
  heardAt = 0;
  upSince = 0;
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
    if (!links.some((l) => l.alive())) upSince = 0;
    else upSince ||= t;
    // Chi ospita tace, ma i server rispondono: tocca a uno di noi, in ordine di tavolo.
    const s = view.state;
    if (s && heardAt && upSince && s.phase !== "lobby") {
      const rank = s.players.filter((p) => p.on && !p.bot && p.id !== s.host).findIndex((p) => p.id === view.me.id);
      const patience = s.phase === "end" ? 60000 : 25000;
      if (rank >= 0 && t - upSince > patience && t - heardAt > patience + rank * 8000) return takeOver();
    }
    if (!heardAt && t - joinedAt > 12000) {
      set({ notice: "Non trovo la stanza. Controlla il codice, che chi l'ha creata abbia l'app aperta e che abbiate tutti l'ultima versione." });
    } else if (heardAt && t - heardAt > 16000) {
      set({ notice: upSince ? `${whoIs(s, s?.host)} non risponde. ${s?.phase === "lobby" ? "Deve riaprire l'app." : "Se non torna, la partita passa a un altro telefono."}` : "Sei senza connessione, ci riprovo da solo." });
    }
  }, 2000);
}

export async function boot() {
  const [me, prefs, mem, phone] = await Promise.all([load<Me>("me"), load<Prefs>("prefs"), load<Partial<Memory>>("used"), load<string>("dev")]);
  dev = phone ?? letters(12);
  if (!phone) keep("dev", dev);
  memory = { ...newMemory(), ...mem };
  set({ banned: memory.ban.length });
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
  acks = {};
  seen = { a: new Set(), q: new Set(), match: "" };
  if (host) {
    const saved = resume ? await load<Saved & { cards?: number }>("game") : null;
    engine = new Engine(code, { ...me, dev }, memory, saved?.cards === ANSWERS.length && saved.s.kicked ? saved : null);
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
/** Chi ospita esce ma la partita continua sul telefono di un altro. */
export function passAndLeave() {
  if (!engine?.handOver()) return leave();
  v = Math.max(v + 1, Date.now());
  post("state", { v, s: engine.s, last: engine.last, dealt: engine.dealt() }, true);
  engine = null;
  leave(true);
}
export function leave(quiet = false) {
  if (engine) post("state", { closed: true, term: engine.s.term });
  if (engine) wipe();
  else if (!quiet) send({ t: "bye" });
  links.forEach((l) => l.close());
  links = [];
  clearInterval(timer);
  engine = null;
  seal = null;
  keep("game", null);
  const me = { id: "", name: view.me.name, face: view.me.face, code: "", host: false };
  keep("me", me);
  set({ me, state: null, notice: "", toast: "" });
}
export const wake = () => links.forEach((l) => l.wake());
