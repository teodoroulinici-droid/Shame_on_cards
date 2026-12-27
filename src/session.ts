import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { ANSWERS, PACKS, QUESTIONS } from "./cards";
import { Action, Engine, isGhost, readBits, Hello, isStock, Memory, newMemory, RESULT_SECONDS, Saved, State } from "./engine";
import { CODE_LENGTH, inviteLink, makeSealSoftly, Seal, secretCode } from "./crypto";
import { connect, Link } from "./mqtt";
import { drawQR } from "./qr-code";

/**
 * Server pubblici gratuiti che smistano i messaggi tra i telefoni. Si usano entrambi
 * insieme: se uno non risponde la partita continua sull'altro.
 */
const SERVERS = (process.env.EXPO_PUBLIC_SERVERS ?? "wss://broker.emqx.io:8084/mqtt,wss://broker.hivemq.com:8884/mqtt").split(",");
const ROOT = "shame-on-cards-it/v8/";

/** Regole usate l'ultima volta: la prossima stanza riparte da lì. I mazzi per nome, perché l'ordine può cambiare. */
type Rules = { packs: string[]; goal: number; seconds: number; twists: boolean; ghosts: number };
type Me = { id: string; name: string; face: number; code: string; host: boolean };
/** level: volume da 0 a 10. */
export type Prefs = { level: number; buzz: boolean; voice: boolean };
export const LEVEL = 5; // di serie, a metà: i suoni accompagnano, non svegliano i vicini
/** Il solito tavolo: il codice resta valido, così la prossima serata basta un tocco. Niente carte del gruppo qui dentro. */
export type Recent = { code: string; names: string[]; rules: Rules };
export type View = {
  prefs: Prefs;
  booted: boolean;
  me: Me;
  state: State | null;
  notice: string;
  ends: number; // quando finisce la fase in corso, 0 se non c'è limite
  acked: number; // ultima mia mossa confermata da chi ospita
  recent: Recent | null;
  tips: number; // quante volte ho già giocato, per i suggerimenti dei primi turni
  toast: string;
  banned: number;
  invite: string; // codice arrivato da un link
};

let view: View = { booted: false, prefs: { level: LEVEL, buzz: true, voice: true }, me: { id: "", name: "", face: Math.floor(Math.random() * 216), code: "", host: false }, state: null, notice: "", ends: 0, acked: 0, recent: null, tips: 0, toast: "", banned: 0, invite: "" };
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
let downSince = 0;
let beatAt = 0; // ultimo battito
let pushedAt = 0; // ultimo stato mandato agli altri
let helloAt = 0;
let savedAt = 0;
let shoutAt = 0;
let echo = { t: 0, at: 0 }; // ultima ora letta da chi ospita, e quando
let rules: Rules | null = null;
let probe = { t: 0, at: 0 }; // tavolo trovato aperto al rientro: si aspetta che dia segni di vita
let autoTimer: ReturnType<typeof setTimeout> | undefined; // prossimo gesto del finto che giudica
let looking = false; // sto guardando se al solito tavolo c'è già qualcuno: prima di parlare si ascolta
let nextCode = ""; // codice della prossima stanza, già pronto: crearla è istantaneo
let seen = { a: new Set<number>(), q: new Set<number>(), match: "" };
let gone = { a: new Set<number>(), q: new Set<number>() };
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let newest: Record<string, number> = {}; // contro chi rimanda messaggi vecchi

type Kind = "state" | "acts" | "fx";
const EMPTY = new Uint8Array(0);
let seal: Seal | null = null;
const topic = (kind: Kind) => ROOT + (seal?.channel ?? "") + "/" + kind;
/** Unica uscita verso la rete: tutto passa di qui e parte cifrato. */
let closing = false; // la pagina si sta chiudendo: dopo l'addio non si dice più niente
function post(kind: Kind, data: unknown, retain = false) {
  if (!seal || closing) return;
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
    if (isGhost(h.judge)) continue; // un finto sceglie a caso: non insegna niente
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

/**
 * Un tavolo vivo aggiorna l'ora a ogni battito, una registrazione rimasta sui server no.
 * Se l'orologio dell'altro telefono è sballato, basta che cammini come il mio.
 */
function alive(m: any) {
  if (typeof m.t !== "number") return true; // versioni vecchie
  const now = Date.now();
  const { t, at } = echo;
  if (m.t !== t) echo = { t: m.t, at: now };
  return Math.abs(now - m.t) < 120000 || (t > 0 && m.t > t && Math.abs(m.t - t - (now - at)) < 3000);
}
const humans = (s: State) => s.players.filter((p) => !p.bot);
const rulesOf = ({ packs, goal, seconds, twists, ghosts, players }: State): Rules => ({ packs: packs.map((i) => PACKS[i]?.name), goal, seconds, twists, ghosts: ghosts ?? players.filter((p) => p.bot).length });
/** Chi va e chi viene, in una riga: così si capisce subito chi manca. */
function announce(old: State, s: State) {
  if (old.match !== s.match || s.phase === "lobby" || s.pause) return;
  const bots = (x: State) => x.players.length - humans(x).length;
  if (bots(s) > bots(old)) toast(s.solo ? "Entrano i finti. A giudicare si fa a turno, anche loro." : "Siete rimasti in due: entrano i finti a fare numero.");
  for (const p of humans(s)) {
    const before = old.players.find((x) => x.id === p.id);
    if (p.id === view.me.id || (before && before.on === p.on)) continue;
    toast(!before ? `${p.name} entra in partita.` : p.on ? `Rieccoci: ${p.name} è di nuovo qui.` : `${p.name} non risponde più. Se torna, ritrova posto e punti.`);
  }
  const left = humans(old).find((p) => p.id !== view.me.id && !s.players.some((x) => x.id === p.id));
  if (left) toast(`${left.name} ha lasciato il tavolo.`);
}
/** Tiene a mente il tavolo, per poterci tornare un'altra sera. */
function remember(s: State) {
  const t = Date.now();
  if (t - savedAt > 60000) keep("at", (savedAt = t));
  const others = humans(s).filter((p) => p.id !== view.me.id).map((p) => p.name);
  // Se qualcuno è stato espulso il codice è bruciato: la prossima volta serve una stanza nuova.
  const next = s.kicked?.length ? null : others.length ? { code: s.code, names: others, rules: rulesOf(s) } : view.recent;
  if (JSON.stringify(next) === JSON.stringify(view.recent)) return;
  keep("recent", next);
  set({ recent: next });
}
function show(s: State, ms?: number) {
  const old = view.state;
  if (old && old.host !== s.host && old.match === s.match) toast(s.host === view.me.id ? "Adesso la partita la tieni tu: non chiudere il gioco." : `Adesso la partita la tiene ${whoIs(s, s.host)}.`);
  else if (old) announce(old, s);
  learn(s);
  const fresh = !old || old.host !== s.host || old.round !== s.round || old.phase !== s.phase;
  // I telefoni con versioni vecchie non mandano il tempo rimasto: allora si parte dal totale.
  const ends = ms !== undefined ? endsFrom(ms, fresh) : fresh ? Date.now() + (s.phase === "result" ? RESULT_SECONDS : s.seconds) * 1000 : view.ends;
  set({ state: s, notice: "", ends });
  remember(s);
}
/** Ora locale di fine fase. Piccole differenze si ignorano, altrimenti la barra del tempo saltella. */
const endsFrom = (ms: number, fresh: boolean) => {
  const e = ms > 0 ? Date.now() + ms : 0;
  return fresh || Math.abs(e - view.ends) > 1500 ? e : view.ends;
};
/** Il giudice sta ancora leggendo: chi ospita lo saprà tra un attimo, qui si aggiorna subito. */
export const stretch = (ms: number) => set({ ends: Date.now() + ms });
function pushState() {
  if (!engine || looking) return;
  pushedAt = Date.now();
  post("state", { v, t: Date.now(), ms: engine.remaining(), s: engine.s, last: engine.last, dealt: engine.dealt() }, true);
}
function pushHello() {
  const { id, name, face } = view.me;
  // Prima si aspetta di vedere il tavolo: il saluto porta la data della seduta, così non è riciclabile un'altra sera.
  if (!view.state) return;
  sentAt = Math.max(Date.now(), sentAt + 1);
  helloAt = Date.now();
  post("acts", { id, dev, name, face, acts: outbox, at: sentAt, born: view.state.born } satisfies Hello & { at: number; born?: number });
}
/** Se giudica un finto, il prossimo gesto ha un suo orario: non si aspetta il battito. */
function plan() {
  clearTimeout(autoTimer);
  const ms = engine?.auto();
  if (ms) autoTimer = setTimeout(() => { engine?.tick(); sync(); }, ms + 15);
}
function sync() {
  if (!engine || looking) return false;
  plan();
  const json = JSON.stringify(engine.s);
  if (json === lastJson) return false;
  lastJson = json;
  v = Math.max(v + 1, Date.now());
  keep("game", { ...engine.save(), cards: ANSWERS.length }); // con un mazzo diverso la partita non si riprende
  pushState();
  show(JSON.parse(json), engine.remaining());
  return true;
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
  read(from, box);
  if (links.length && Date.now() - beatAt > 3000) pulse();
}
function read(from: string, box: Uint8Array) {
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
  // Il tavolo può passare a un telefono con una versione vecchia: i tasti che non capisce spariscono.
  if (kind === "state" && m?.s && typeof m.ms !== "number") delete m.s.api;
  if (kind === "state" && engine) return rival(m);
  if (kind === "acts" && !engine) return;
  if (engine) {
    if (typeof m?.id !== "string" || typeof m.at !== "number" || m.at <= (newest[m.id] ?? 0)) return;
    if (m.born !== undefined && m.born !== engine.s.born) return; // saluto di un'altra serata
    newest[m.id] = m.at;
    const before = engine.last[m.id];
    engine.hear(m);
    // Anche una mossa senza effetto va confermata, altrimenti chi l'ha fatta resta in sospeso.
    if (!sync() && engine.last[m.id] !== before) pushState();
    return;
  }
  if (m?.closed) {
    const cur = view.state;
    if (!heardAt || !cur || (m.born ?? 0) !== (cur.born ?? 0) || (m.term ?? 0) < cur.term) return;
    leave(true);
    set({ notice: "Chi ha creato la stanza l'ha chiusa. Capita anche nelle migliori famiglie." });
    return;
  }
  if (!m?.s || !Array.isArray(m.s.players) || typeof m.v !== "number" || typeof m.s.term !== "number") return;
  const cur = view.state;
  // Resto di un'altra serata rimasto sui server: si aspetta che il tavolo riapra davvero.
  if (!cur && !seated(m.s) && !alive(m)) return;
  if (cur && (cur.term !== m.s.term || cur.host !== m.s.host || (cur.born ?? 0) !== (m.s.born ?? 0))) {
    // Un tavolo dove sono seduto non si lascia per uno dove non ci sono, a meno che il mio taccia da un pezzo e l'altro sia vivo.
    const here = seated(cur), there = seated(m.s);
    const lost = Date.now() - heardAt > (here ? 20000 : 8000) && alive(m);
    if (!(here !== there ? there || lost : stronger(m.s, cur) || (!here && lost))) return;
    lastV = 0;
  }
  if (m.v < lastV) return;
  heardAt = Date.now();
  confirm(m.last);
  witness(m);
  if (m.v === lastV) {
    const ends = typeof m.ms === "number" ? endsFrom(m.ms, false) : view.ends;
    if (view.notice || ends !== view.ends) set({ notice: "", ends });
    if (!helloAt || (!seated(m.s) && Date.now() - helloAt > 1500)) pushHello();
    return;
  }
  if (m.s.kicked?.includes(view.me.id) || m.s.kicked?.includes(dev)) {
    leave(true);
    keep("recent", null);
    set({ recent: null, notice: "Ti hanno messo alla porta. Se è un errore, chiedi un invito a una stanza nuova." });
    return;
  }
  lastV = m.v;
  show(m.s, typeof m.ms === "number" ? m.ms : undefined);
  if (m.s.host === view.me.id) return takeOver(); // chi ospitava mi ha lasciato il tavolo
  if (!helloAt || (!seated(m.s) && Date.now() - helloAt > 1500)) pushHello();
}
const seated = (s: State) => s.players.some((p) => p.id === view.me.id);
/** Le mosse confermate escono dalla lista di quelle da ripetere. */
function confirm(last: unknown) {
  acks = (last as Record<string, number>) ?? {};
  const acked = acks[view.me.id] ?? 0;
  outbox = outbox.filter((a) => a.q > acked);
  if (acked !== view.acked) set({ acked });
}
/** Elenco esatto delle carte uscite, tenuto da chi ospita. */
function witness(m: any) {
  if (seen.match !== m.s.match) seen = { a: new Set(), q: new Set(), match: m.s.match };
  gone = { a: readBits(m.dealt?.a), q: readBits(m.dealt?.q) };
}
/** Vince la seduta più recente, poi chi ha preso il tavolo per ultimo; a parità, l'id minore. */
const age = (s: State) => s.born ?? 0;
const stronger = (a: State, b: State) => (age(a) !== age(b) ? age(a) > age(b) : a.term !== b.term ? a.term > b.term : a.host < b.host);
/** Sul canale c'è un altro che ospita. Si decide chi dei due resta. */
function rival(m: any) {
  if (!engine || !Array.isArray(m?.s?.players) || typeof m.s.term !== "number" || typeof m.v !== "number") return;
  const [a, b]: State[] = [m.s, engine.s];
  if (a.host === b.host && a.term === b.term && age(a) === age(b)) return;
  if (looking && typeof m.t === "number" && m.t <= probe.t) return; // la stessa voce dall'altro server
  if (looking && typeof m.t === "number" && !probe.t) {
    // Un tavolo c'è, ma può essere il fantasma di quello appena chiuso. Si saluta: se è vivo risponde subito.
    probe = { t: m.t, at: Date.now() };
    const { id, name, face } = view.me;
    sentAt = Math.max(Date.now(), sentAt + 1);
    return post("acts", { id, dev, name, face, acts: [], at: sentAt, born: a.born });
  }
  const lone = (s: State) => s.phase === "lobby" && humans(s).length < 2;
  // A un tavolo morto non si cede mai. Tra due appena aperti resta il primo, tra due avviati il più recente.
  const yields = alive(m) && (lone(a) !== lone(b) ? lone(b) : lone(b) && age(a) !== age(b) ? age(a) < age(b) : stronger(a, b));
  if (!yields) {
    if (looking || Date.now() - shoutAt < 1200) return; // niente botta e risposta all'infinito
    shoutAt = Date.now();
    return pushState();
  }
  engine = null;
  looking = false;
  outbox = [];
  lastV = m.v;
  heardAt = Date.now();
  confirm(m.last);
  witness(m);
  const me = { ...view.me, host: false };
  keep("me", me);
  keep("game", null);
  set({ me });
  show(m.s, typeof m.ms === "number" ? m.ms : undefined);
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
  set({ me, acked: Number.MAX_SAFE_INTEGER });
  sync();
}

function open() {
  const settle = () => {
    if (!looking) return;
    const wait = probe.t ? probe.at + 3200 - Date.now() : 0;
    if (wait > 0) return void setTimeout(settle, wait);
    looking = false;
    sync();
  };
  if (looking) setTimeout(settle, 7000); // senza rete si apre lo stesso
  links = SERVERS.map((url: string) =>
    connect(url, [topic("state"), topic("acts"), topic("fx")], receive, () => {
      if (!engine) return pushHello();
      if (looking) return void setTimeout(settle, 1500 + Math.random() * 1500); // a caso, così due che arrivano insieme non aprono due tavoli
      // Al rientro si ascolta prima di parlare: intanto un altro può aver preso il tavolo.
      if (engine.s.phase === "lobby" && humans(engine.s).length < 2) pushState();
      else setTimeout(pushState, 1500);
    }),
  );
  joinedAt = Date.now();
  heardAt = upSince = downSince = beatAt = 0;
  timer = setInterval(pulse, 2000);
}
/** Senza nessun server da un pezzo. Nel browser, se la rete c'è, vuol dire che blocca le porte del gioco: capita negli uffici. */
const offline = () =>
  process.env.EXPO_OS === "web" && navigator.onLine
    ? "Questa rete non lascia passare il gioco. Prova con un'altra, per esempio l'hotspot del telefono."
    : "Sei senza connessione, ci riprovo da solo.";
/**
 * Battito del tavolo: assenti, tempo scaduto, saluti. Con l'app o la scheda in secondo piano i timer
 * quasi si fermano, quindi lo danno anche i messaggi degli altri.
 */
function pulse() {
  const t = Date.now();
  beatAt = t;
  if (links.some((l) => l.alive())) {
    upSince ||= t;
    downSince = 0;
  } else {
    upSince = 0;
    downSince ||= t;
  }
  const cut = downSince > 0 && t - downSince > 9000;
  if (engine) {
    engine.tick();
    if (!sync() && t - pushedAt > 5500) pushState();
    const notice = cut && !looking ? offline() : "";
    if (view.notice !== notice) set({ notice });
    return;
  }
  if (t - helloAt > 5500) pushHello();
  // Chi ospita tace, ma i server rispondono: tocca a uno di noi, in ordine di tavolo.
  const s = view.state;
  if (s && heardAt && upSince && s.phase !== "lobby") {
    const line = s.players.filter((p) => (p.on || p.id === view.me.id) && !p.bot && p.id !== s.host);
    const rank = line.findIndex((p) => p.id === view.me.id);
    const patience = s.phase === "end" ? 60000 : line.length > 1 ? 25000 : 18000; // in due non c'è da mettersi d'accordo con nessuno
    if (rank >= 0 && t - upSince > patience && t - heardAt > patience + rank * 8000) return takeOver();
  }
  // Al solito tavolo e mai fatto sedere: era un tavolo morto. Codice e regole le ho, lo riapro io.
  if (s && upSince && !seated(s) && view.recent?.code === view.me.code && t - Math.max(heardAt, joinedAt) > 12000) return reopen();
  if (cut && (!heardAt || t - heardAt > 9000)) set({ notice: offline() });
  else if (!heardAt && t - joinedAt > 12000)
    set({ notice: "Non trovo la stanza. Controlla il codice, che chi l'ha creata abbia il gioco aperto e che abbiate tutti l'ultima versione." });
  else if (heardAt && upSince && t - heardAt > 16000)
    set({ notice: `${whoIs(s, s?.host)} non risponde. ${s?.phase === "lobby" ? "Deve riaprire il gioco." : "Se non torna, la partita passa a qualcun altro."}` });
}

export async function boot() {
  const [me, prefs, mem, phone, recent, at, tips, old] = await Promise.all([
    load<Me>("me"), load<Partial<Prefs> & { volume?: number }>("prefs"), load<Partial<Memory>>("used"), load<string>("dev"), load<Recent>("recent"), load<number>("at"), load<number>("tips"), load<Rules>("rules"),
  ]);
  dev = phone ?? letters(12);
  if (!phone) keep("dev", dev);
  memory = { ...newMemory(), ...mem };
  rules = old;
  set({ banned: memory.ban.length, recent, tips: tips ?? 0 });
  if (prefs) set({ prefs: { level: prefs.level ?? [0, 3, LEVEL][prefs.volume ?? 2] ?? LEVEL, buzz: prefs.buzz ?? true, voice: prefs.voice ?? true } });
  keep("extra", null); // le versioni vecchie conservavano le carte del gruppo
  // I codici corti delle vecchie versioni non erano cifrati: si riparte da zero.
  // Dopo un paio d'ore non si riprende la partita di ieri: si riparte da casa, con il tavolo a portata di tocco.
  const stale = at !== null && Date.now() - at > 2 * 3600 * 1000;
  if (me?.code?.length === CODE_LENGTH && !stale) {
    set({ invite: "" }); // si riprende la partita lasciata, non un altro invito
    await enter(me.code, me.host, me);
  } else {
    if (stale) keep("game", null);
    set({ me: { ...view.me, name: me?.name ?? "", face: me?.face ?? view.me.face } });
    keep("me", view.me);
  }
  set({ booted: true });
  prepare();
}
const seals = new Map<string, Promise<Seal>>();
/** La chiave di una stanza si calcola una volta sola. */
const sealOf = (code: string) => {
  const s = seals.get(code) ?? makeSealSoftly(code);
  seals.set(code, s);
  return s;
};
/** Mentre si guarda la schermata iniziale si preparano, con calma, il solito tavolo e la prossima stanza. */
async function prepare() {
  await new Promise((ok) => setTimeout(ok, 700));
  if (view.me.code) return;
  if (view.recent) await sealOf(view.recent.code);
  nextCode ||= secretCode();
  await sealOf(nextCode);
  if (!view.me.code) drawQR(inviteLink(nextCode));
}
async function enter(code: string, host: boolean, resume?: Me, fixed?: Rules) {
  const me = resume ?? { id: letters(8), name: view.me.name, face: view.me.face, code, host };
  outbox = [];
  newest = {};
  lastV = 0;
  lastJson = "";
  acks = {};
  helloAt = 0;
  looking = !!fixed;
  probe = { t: 0, at: 0 };
  echo = { t: 0, at: 0 };
  seen = { a: new Set(), q: new Set(), match: "" };
  if (host) {
    const saved = resume ? await load<Saved & { cards?: number }>("game") : null;
    engine = new Engine(code, { ...me, dev }, memory, saved?.cards === ANSWERS.length && saved.s.kicked ? saved : null);
    if (!saved) usual(fixed ?? rules, !!fixed);
  }
  set({ me, state: null, notice: "", acked: host ? Number.MAX_SAFE_INTEGER : 0 });
  keep("me", me);
  keep("at", (savedAt = Date.now()));
  const made = await sealOf(code);
  if (view.me.id !== me.id) return; // nel frattempo è uscito
  seal = made;
  open();
  sync();
}
function reopen() {
  engine = new Engine(view.me.code, { ...view.me, dev }, memory);
  usual(view.recent?.rules ?? null, true);
  outbox = [];
  newest = {};
  const me = { ...view.me, host: true };
  keep("me", me);
  set({ me, notice: "", acked: Number.MAX_SAFE_INTEGER });
  sync();
}
/** Rimette le regole dell'ultima volta. I giocatori finti solo al solito tavolo, dove si sa quanti si è. */
function usual(r: Rules | null, ghosts: boolean) {
  if (!engine || !r) return;
  const packs = r.packs.map((n) => PACKS.findIndex((p) => p.name === n)).filter((i) => i >= 0);
  engine.act(engine.s.host, { t: "set", packs, goal: r.goal, seconds: r.seconds, twists: r.twists, ghost: ghosts ? r.ghosts : 0 });
}
/** Torna al solito tavolo. Chi arriva per primo lo apre, gli altri si siedono. */
export function backToTable(name: string) {
  const r = view.recent;
  if (!r) return;
  set({ me: { ...view.me, name } });
  return enter(r.code, true, undefined, r.rules);
}
export function forgetTable() {
  keep("recent", null);
  set({ recent: null });
}
export const createRoom = (name: string) => {
  set({ me: { ...view.me, name } });
  const code = nextCode || secretCode();
  nextCode = "";
  return enter(code, true);
};
/** Cambia il codice finché non è entrato nessuno. */
export async function newCode() {
  if (!engine || engine.s.phase !== "lobby" || engine.s.players.filter((p) => !p.bot).length > 1) return;
  const code = secretCode();
  const made = await sealOf(code);
  if (!engine || humans(engine.s).length > 1) return; // intanto è entrato qualcuno
  wipe();
  links.forEach((l) => l.close());
  clearInterval(timer);
  engine.s.code = code;
  seal = made;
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
let lastQ = 0;
/** Manda una mossa. Restituisce il suo numero, per sapere quando è confermata (0 se ospito io: è già fatta). */
export function send(a: Action): number {
  if (engine) {
    engine.act(view.me.id, a);
    if (a.t === "set") {
      rules = rulesOf(engine.s);
      keep("rules", rules);
    }
    if (!sync() && a.t === "open") set({ ends: Date.now() + engine.remaining() });
    return 0;
  }
  const q = Math.max(Date.now(), lastQ + 1, view.acked + 1);
  lastQ = q;
  outbox = [...outbox.slice(-19), { q, ...a }];
  pushHello();
  // Rete ballerina: si ripete finché chi ospita non conferma. Il tavolo scarta i doppioni.
  for (const ms of [900, 2500]) setTimeout(() => view.me.code && outbox.some((x) => x.q === q) && pushHello(), ms);
  return q;
}
/** Un turno giocato: dopo i primi, i suggerimenti spariscono. */
export function learned() {
  if (view.tips > 3) return;
  set({ tips: view.tips + 1 });
  keep("tips", view.tips);
}
/** Chi ospita esce ma la partita continua sul telefono di un altro. */
export function passAndLeave() {
  if (!engine?.handOver()) return leave();
  v = Math.max(v + 1, Date.now());
  post("state", { v, t: Date.now(), ms: engine.remaining(), s: engine.s, last: engine.last, dealt: engine.dealt() }, true);
  engine = null;
  leave(true);
}
/**
 * La pagina si chiude o si ricarica. Chi ospita passa la mano ma si tiene il posto, gli altri avvisano:
 * così nessuno resta ad aspettare un fantasma, e chi stava solo ricaricando ritrova le sue carte.
 */
export function vanish() {
  if (!view.me.code || !view.state) return;
  if (!engine) {
    const { id, name, face } = view.me;
    sentAt = Math.max(Date.now(), sentAt + 1);
    post("acts", { id, dev, name, face, acts: outbox, at: sentAt, born: view.state.born, off: true });
    closing = true;
    return;
  }
  if (!engine.handOver(true)) return; // con i soli finti la partita resta salvata qui
  v = Math.max(v + 1, Date.now());
  post("state", { v, t: Date.now(), ms: engine.remaining(), s: engine.s, last: engine.last, dealt: engine.dealt() }, true);
  closing = true;
  engine = null;
  const me = { ...view.me, host: false };
  keep("me", me);
  keep("game", null);
  set({ me });
}
export function leave(quiet = false) {
  if (engine) post("state", { closed: true, term: engine.s.term, born: engine.s.born });
  if (engine) wipe();
  else if (!quiet) send({ t: "bye" });
  links.forEach((l) => l.close());
  links = [];
  clearInterval(timer);
  clearTimeout(autoTimer);
  engine = null;
  looking = false;
  seal = null;
  keep("game", null);
  const me = { id: "", name: view.me.name, face: view.me.face, code: "", host: false };
  keep("me", me);
  set({ me, state: null, notice: "", toast: "", acked: 0, ends: 0 });
  prepare();
}
/** Un'altra scheda del browser ha preso il posto: qui ci si ferma senza salutare nessuno, la partita continua di là. */
export function pause() {
  links.forEach((l) => l.close());
  links = [];
  clearInterval(timer);
  clearTimeout(autoTimer);
  engine = null;
  seal = null;
  set({ booted: false, state: null, notice: "", me: { ...view.me, code: "" } });
}
export const wake = () => {
  closing = false;
  links.forEach((l) => l.wake());
};
