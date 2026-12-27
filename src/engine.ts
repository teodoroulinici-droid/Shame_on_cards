import { ANSWERS, blanks, Card, QUESTIONS } from "./cards";

/** Regole del gioco. Gira sul telefono di chi ospita; se sparisce, un altro prende il suo posto. */
export const HAND = 7;
export const MAX_PLAYERS = 10;
export const RESULT_SECONDS = 20;
/** Versione del motore di chi ospita: i tasti nuovi si mostrano solo se il suo telefono li capisce. */
export const API = 3;
export const JUDGE_MS = 75000; // senza tocchi del giudice, decide il caso
/** Di serie si parte cattivi: Senza perdono, Umorismo nero, Demenziale, Sul personale. */
const DEFAULT_PACKS = [0, 4, 5, 6];
export const MAX_EXTRA = 40;
/** Giocatori finti: buttano giù carte a occhi chiusi. */
export const GHOSTS = [["CASO", "Il Caso"], ["CASO2", "La Sfiga"], ["CASO3", "Il Karma"]] as const;
export const isGhost = (id: string) => GHOSTS.some((g) => g[0] === id);
/**
 * Quanti finti servono con tante persone presenti. Servono almeno due risposte da confrontare, quindi in due
 * ne entrano, e da soli entrano tutti: uno alla volta fanno anche il giudice.
 */
export const wanted = (people: number, asked: number) => (people >= 3 ? asked : people === 2 ? asked || 2 : GHOSTS.length);
const EXTRA = 10000; // da qui in su: carte scritte dal gruppo
const WRITTEN = 20000; // da qui in su: risposte inventate nei turni "Scrivila tu"
const OFFLINE_MS = 22000;

export type Player = {
  id: string;
  dev: string; // telefono, per non far rientrare chi è stato espulso
  name: string;
  face: number;
  bot?: boolean;
  score: number;
  won?: number; // partite vinte da quando il tavolo è aperto
  hand: number[];
  on: boolean;
  swap: boolean; // può ancora cambiare mano
  undo?: { out: number; got: number; at: number } | null; // scarto ancora annullabile
  spare?: number | null; // pescata restituita: resta riservata a lui per questo turno
  toss: number; // ultimo turno in cui ha scartato una carta
  auto: boolean; // carta scelta dal caso a tempo scaduto
};
export type Special = "none" | "double" | "all" | "write";
export type Round = { q: number; cards: number[]; name: string; id: string; judge: string; lost: string[]; bets: string[]; star: string[] };
export type State = {
  code: string;
  host: string;
  api?: number;
  born?: number; // quando è nata questa seduta: lo stesso codice può servire per più serate
  term: number; // cresce a ogni passaggio di mano: vince il più alto
  match: string;
  star: string[]; // giocatori nominati nella frase
  kicked: string[];
  pool: number; // risposte disponibili con i mazzi scelti
  twists: boolean;
  special: Special;
  turnOf: string; // ultimo giudice, per la rotazione
  texts: string[];
  votes: Record<string, number>;
  bets: string[];
  gain: number;
  tie: boolean;
  bad: number[];
  badQ: number[];
  phase: "lobby" | "play" | "judge" | "result" | "end";
  goal: number;
  seconds: number;
  packs: number[];
  players: Player[];
  round: number;
  judge: string;
  question: number;
  played: Record<string, number[]>;
  order: string[];
  open: number[];
  winner: string | null;
  left: number; // risposte ancora nel mazzo
  dry: boolean;
  fate: boolean; // il giudice era assente: ha deciso il caso
  worn?: string[]; // carte del gruppo già uscite in questa stanza, dalla più vecchia
  ghosts?: number; // finti chiesti da chi ospita; gli altri entrano ed escono da soli
  solo?: boolean; // una persona sola, per scelta: giudicano anche i finti
  pause?: { who: string } | null; // rimasti in uno: tutto fermo finché non si decide
  extra: string[]; // carte scritte dal gruppo
  history: Round[];
};
export type Action =
  | { t: "set"; packs?: number[]; goal?: number; seconds?: number; ghost?: boolean | number; twists?: boolean }
  | { t: "add"; text: string }
  | { t: "del"; text: string }
  | { t: "face"; face: number }
  | { t: "start" }
  | { t: "play"; cards: number[]; round: number; bet?: boolean }
  | { t: "unplay"; round: number }
  | { t: "write"; text: string; round: number; bet?: boolean }
  | { t: "toss"; card: number; round: number }
  | { t: "untoss"; round: number }
  | { t: "vote"; i: number; round: number }
  | { t: "bad"; card: number; on: boolean }
  | { t: "badQ"; on: boolean; round: number }
  | { t: "swap"; round: number }
  | { t: "open"; i: number }
  | { t: "pick"; i: number; round: number }
  | { t: "next"; round: number }
  | { t: "skip"; round: number }
  | { t: "solo" }
  | { t: "again"; go?: boolean }
  | { t: "kick"; id: string }
  | { t: "bye" };
/** off: la scheda si sta chiudendo, meglio saperlo subito. */
export type Hello = { off?: boolean; id: string; dev?: string; name: string; face: number; acts: (Action & { q: number })[] };
/** Memoria del telefono: carte già viste, bocciate e vincenti. Mai le carte scritte dal gruppo. */
export type Memory = { a: string[]; q: string[]; ban: string[]; wins: Record<string, number>; match: string; n: number };
export const newMemory = (): Memory => ({ a: [], q: [], ban: [], wins: {}, match: "", n: 0 });
/** Carte uscite in questa partita, compresse in bit: viaggiano con lo stato, così chi subentra non ne ripete nessuna. */
export type Dealt = { a: string; q: string };
const slot = (c: number) => (c >= EXTRA ? ANSWERS.length + c - EXTRA : c);
export const packBits = (ids: Iterable<number>) => {
  const out: number[] = [];
  for (const c of ids) if (c < WRITTEN) out[slot(c) >> 2] = (out[slot(c) >> 2] ?? 0) | (1 << (slot(c) & 3));
  return Array.from(out, (x) => (x ?? 0).toString(16)).join("");
};
export const readBits = (hex: unknown) => {
  const out = new Set<number>();
  if (typeof hex !== "string") return out;
  [...hex.slice(0, 2000)].forEach((h, i) => {
    const x = parseInt(h, 16);
    for (let k = 0; k < 4; k++) if (x & (1 << k)) out.add(i * 4 + k < ANSWERS.length ? i * 4 + k : EXTRA + i * 4 + k - ANSWERS.length);
  });
  return out;
};
export type Saved = { dealt?: Dealt; s: State; deck: { a: number[]; q: number[] }; last: Record<string, number>; deadline: number };

const rnd = (n: number) => Math.floor(Math.random() * n);
export const shuffle = <T,>(list: T[]) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
export const answerText = (s: State, card: number) => (card >= WRITTEN ? s.texts[card - WRITTEN] : card >= EXTRA ? s.extra[card - EXTRA] : ANSWERS[card]?.t) ?? "Carta smarrita";
export const enoughCards = (s: State, seats = s.players.length) => s.pool >= seats * HAND + (seats - 1) * s.goal;
export const isStock = (card: number) => card < EXTRA;
export const canToss = (s: State, p: Player) => p.toss !== s.round && s.left > s.players.length;
export const canSwap = (s: State) => s.left >= HAND + s.players.length * 2;

const isInts = (x: unknown): x is number[] => Array.isArray(x) && x.every((n) => Number.isInteger(n));

export class Engine {
  s: State;
  deck: { a: number[]; q: number[] } = { a: [], q: [] };
  last: Record<string, number> = {};
  deadline = 0;
  stepAt = 0; // prossimo gesto del finto che giudica
  dealtA = new Set<number>();
  dealtQ = new Set<number>();
  private seen: Record<string, number> = {};
  private lastTick = 0;

  constructor(
    code: string,
    me: { id: string; name: string; face: number; dev?: string },
    public memory: Memory,
    saved?: Saved | null,
    private now: () => number = Date.now,
  ) {
    if (saved && saved.s.code === code) {
      this.s = saved.s;
      this.deck = saved.deck;
      this.last = saved.last;
      // App riaperta dopo un po': nessuno deve trovarsi il tempo già scaduto.
      this.deadline = saved.deadline && Math.max(saved.deadline, this.now() + 15000);
      this.dealtA = readBits(saved.dealt?.a);
      this.dealtQ = readBits(saved.dealt?.q);
      this.s.players.forEach((p) => (this.seen[p.id] = this.now()));
    } else {
      this.s = {
        code, host: me.id, api: API, born: this.now(), term: 1, match: "", star: [], kicked: [], pool: 0, twists: true, special: "none", turnOf: "", texts: [], votes: {}, bets: [], gain: 1, tie: false, bad: [], badQ: [], phase: "lobby", goal: 5, seconds: 90, packs: DEFAULT_PACKS,
        players: [this.seat(me.id, me.name, me.face, me.dev)], round: 0, judge: "", question: 0,
        played: {}, order: [], open: [], winner: null, left: 0, dry: false, fate: false, extra: [], history: [],
      };
    }
    this.count();
  }

  /** Continua una partita ospitata da un altro telefono. Il mazzo si ricompone senza le carte già viste. */
  static takeOver(s: State, me: { id: string; name: string; face: number; dev?: string }, memory: Memory, seen: { a: Set<number>; q: Set<number> }, last: Record<string, number>, now: () => number = Date.now) {
    const old = s.host;
    const copy: State = { ...JSON.parse(JSON.stringify(s)), host: me.id, api: API, term: s.term + 1 };
    const e = new Engine(s.code, me, memory, { s: copy, deck: { a: [], q: [] }, last: { ...last }, deadline: 0 }, now);
    const gone = new Set([...seen.a, ...copy.players.flatMap((p) => p.hand), ...Object.values(copy.played).flat(), ...copy.history.flatMap((h) => h.cards)]);
    const asked = new Set([...seen.q, copy.question, ...copy.history.map((h) => h.q)]);
    e.deck = { a: e.answers().filter((c) => !gone.has(c)), q: e.build(QUESTIONS, "q").filter((c) => !asked.has(c)) };
    e.dealtA = gone;
    e.dealtQ = asked;
    copy.left = e.deck.a.length;
    copy.players.forEach((p) => {
      if (p.id === old && old !== me.id) p.on = false;
      if (p.id === me.id) p.on = true;
    });
    e.deadline = copy.phase === "play" ? (copy.seconds ? now() + copy.seconds * 1000 : 0) : now() + (copy.phase === "judge" ? JUDGE_MS : RESULT_SECONDS * 1000);
    if (!e.lonely()) {
      if (copy.phase === "play") e.crowd();
      e.check();
      e.checkVotes();
    }
    return e;
  }
  /** Chi ospita esce ma lascia il tavolo a un altro. Con "back" il posto resta suo: magari sta solo ricaricando la pagina. */
  handOver(back = false) {
    const s = this.s;
    const next = s.players.find((p) => p.on && !p.bot && p.id !== s.host);
    if (!next) return false;
    const me = this.find(s.host)!;
    s.host = next.id;
    s.term++;
    if (back) this.lose(me);
    else this.act(me.id, { t: "bye" });
    return true;
  }
  count() {
    const s = this.s;
    const ban = new Set(this.memory.ban);
    s.pool = ANSWERS.filter((c) => s.packs.includes(c.p) && !ban.has(c.t)).length + s.extra.length;
  }

  save(): Saved {
    return { s: this.s, deck: this.deck, last: this.last, deadline: this.deadline, dealt: this.dealt() };
  }
  /** Millisecondi che restano alla fase in corso, 0 se non c'è un limite. */
  remaining() {
    return this.deadline && ["play", "judge", "result"].includes(this.s.phase) ? Math.max(1, this.deadline - this.now()) : 0;
  }
  dealt(): Dealt {
    return { a: packBits(this.dealtA), q: packBits(this.dealtQ) };
  }

  private seat(id: string, name: string, face: number, dev = ""): Player {
    return { id, dev: String(dev).slice(0, 12), name: name.replace(/[_{}]/g, "").trim() || "Anonimo", face: Number.isInteger(face) ? Math.abs(face) % 216 : 0, score: 0, hand: [], on: true, swap: true, toss: 0, auto: false };
  }
  private find(id: string) {
    return this.s.players.find((p) => p.id === id);
  }
  private get here() {
    return this.s.players.filter((p) => p.on);
  }
  private get people() {
    return this.here.filter((p) => !p.bot);
  }

  /** Fa entrare i finti che mancano e uscire quelli di troppo. Chi entra a turno iniziato gioca subito. */
  private crowd() {
    const s = this.s;
    const bots = s.players.filter((p) => p.bot);
    const want = wanted(this.people.length, s.ghosts ?? bots.length);
    if (bots.length > want && s.phase !== "play") {
      const out = bots.slice(want).map((p) => p.id);
      s.players = s.players.filter((p) => !out.includes(p.id));
    }
    for (const [i, [id, name]] of GHOSTS.entries()) {
      if (s.players.filter((p) => p.bot).length >= want) break;
      if (this.find(id)) continue;
      const p = { ...this.seat(id, name, i), bot: true };
      s.players.push(p);
      if (s.phase !== "play") continue;
      this.deal(p);
      this.random(p);
    }
  }
  /** Rimasti in uno a partita iniziata: ci si ferma. Si riparte se torna qualcuno, o se si sceglie di andare avanti con i finti. */
  private lonely(who = "") {
    const s = this.s;
    if (this.people.length > 1) {
      s.solo = false;
      if (s.pause) this.resume();
      return false;
    }
    if (!s.solo && !s.pause && (s.phase === "play" || s.phase === "judge" || s.phase === "result"))
      s.pause = { who: who || s.players.filter((p) => !p.on && !p.bot).map((p) => p.name).join(" e ") };
    return !!s.pause;
  }
  private resume() {
    const s = this.s;
    s.pause = null;
    if (this.deadline) this.deadline = Math.max(this.deadline, this.now() + 20000);
    // Il giudice non c'è più: la frase in corso non ha senso, se ne pesca un'altra.
    if (s.phase !== "result" && s.special !== "all" && !this.find(s.judge)?.on) this.turn();
  }
  /** Qualcuno non risponde più: il posto resta suo, la partita si adegua. */
  private lose(p: Player) {
    p.on = false;
    if (this.lonely(p.name)) return;
    if (this.s.phase === "play") this.crowd();
    this.check();
    this.checkVotes();
  }

  /** Prima le carte mai viste, poi le viste da più tempo. Mai doppioni nella stessa partita. */
  private build(all: Card[], kind: "a" | "q") {
    const { ban, wins } = this.memory;
    const banned = new Set(ban);
    const at = new Map(this.memory[kind].map((t, i) => [t, i]));
    const ids = all.map((_, i) => i).filter((i) => this.s.packs.includes(all[i].p) && !banned.has(all[i].t));
    // La precedenza alle vincenti vale solo per quelle uscite da un pezzo: mai una carta della partita prima.
    const won = (i: number) => (kind === "a" && (at.get(all[i].t) ?? Infinity) < at.size - 160 ? wins[all[i].t] ?? 0 : 0);
    // Le carte che hanno vinto più volte ogni tanto rientrano tra le nuove, ma mai se sono uscite di recente.
    const hot = new Set(ids.filter((i) => won(i) >= 2 && Math.random() < 0.2));
    const old = ids.filter((i) => at.has(all[i].t) && !hot.has(i));
    old.sort((x, y) => at.get(all[x].t)! - won(x) * 80 - (at.get(all[y].t)! - won(y) * 80));
    return [...shuffle(ids.filter((i) => !at.has(all[i].t) || hot.has(i))), ...old];
  }
  private answers() {
    const pile = this.build(ANSWERS, "a");
    // Le carte del gruppo mai uscite finiscono tra le prime. Quelle già viste aspettano in fondo.
    const { extra, worn = [] } = this.s;
    const top = pile.splice(0, this.s.players.length * HAND + 20);
    const mine = extra.map((_, i) => EXTRA + i);
    const seen = (c: number) => worn.indexOf(extra[c - EXTRA]);
    return [...shuffle([...top, ...mine.filter((c) => seen(c) < 0)]), ...pile, ...mine.filter((c) => seen(c) >= 0).sort((x, y) => seen(x) - seen(y))];
  }
  private mark(kind: "a" | "q", text: string) {
    this.memory[kind] = [...this.memory[kind].filter((t) => t !== text), text];
  }
  private deal(p: Player) {
    while (p.hand.length < HAND && this.deck.a.length) {
      const c = this.deck.a.shift()!;
      p.hand.push(c);
      this.dealtA.add(c);
      if (c < EXTRA) this.mark("a", ANSWERS[c].t);
      else {
        const t = this.s.extra[c - EXTRA];
        this.s.worn = [...(this.s.worn ?? []).filter((x) => x !== t), t];
      }
    }
  }

  private turn() {
    const s = this.s;
    s.phase = "result"; // tra un turno e l'altro: i finti possono entrare e uscire
    this.crowd();
    const humans = this.people.length;
    const before = s.special;
    const kinds: Special[] = humans >= 3 ? ["double", "all", "write"] : ["double", "write"];
    s.special = s.twists && s.round >= 1 && before === "none" && Math.random() < 0.3 ? kinds[rnd(kinds.length)] : "none";
    if (s.special === "write") {
      const k = this.deck.q.findIndex((c) => blanks(QUESTIONS[c]) === 1); // si inventa una risposta sola
      if (k > 0) this.deck.q.unshift(...this.deck.q.splice(k, 1));
      if (k < 0) s.special = "none";
    }
    if (s.special === "all") s.judge = "";
    else {
      const from = s.players.findIndex((p) => p.id === s.turnOf);
      const ring = s.players.map((_, k) => s.players[(from + 1 + k) % s.players.length]);
      s.judge = s.turnOf = (ring.find((p) => p.on && (s.solo || !p.bot)) ?? s.players[0]).id;
    }
    // Se a giocare restano solo i finti, "Scrivila tu" non ha nessuno che scriva.
    if (s.special === "write" && this.people.every((p) => p.id === s.judge)) s.special = "none";
    s.players.forEach((p) => {
      p.auto = false;
      p.undo = p.spare = null;
      this.deal(p);
    });
    if (!this.deck.q.length || s.players.some((p) => p.hand.length < 3)) {
      s.dry = true;
      return this.finish();
    }
    s.question = this.deck.q.shift()!;
    this.dealtQ.add(s.question);
    this.mark("q", QUESTIONS[s.question].t);
    s.star = shuffle(this.here.filter((p) => !p.bot)).slice(0, 2).map((p) => p.name);
    Object.assign(s, { played: {}, order: [], open: [], winner: null, fate: false, tie: false, votes: {}, bets: [], gain: 1, left: this.deck.a.length, phase: "play" });
    s.round++;
    this.deadline = s.seconds ? this.now() + s.seconds * 1000 : 0;
    s.players.filter((p) => p.bot && p.id !== s.judge).forEach((p) => this.random(p));
    this.check(); // da soli, quando si è giudici, gli altri hanno già giocato tutti
  }
  private random(p: Player) {
    const need = blanks(QUESTIONS[this.s.question]);
    const cards = shuffle(p.hand).slice(0, need);
    if (cards.length < need) return;
    this.s.played[p.id] = cards;
    p.hand = p.hand.filter((c) => !cards.includes(c));
  }
  private toJudge() {
    this.s.order = shuffle(Object.keys(this.s.played));
    this.s.open = this.s.special === "all" ? this.s.order.map((_, i) => i) : [];
    this.s.phase = "judge";
    this.deadline = this.now() + JUDGE_MS;
    this.stepAt = this.now() + 3500;
    this.checkVotes();
  }
  /** Quando toccherà al finto che giudica, tra quanti millisecondi. 0 se il giudice è una persona. */
  auto() {
    return this.s.phase === "judge" && !this.s.pause && this.find(this.s.judge)?.bot ? Math.max(50, this.stepAt - this.now()) : 0;
  }
  /** Il finto che giudica: scopre le carte con calma, se non lo fate prima voi, poi ci pensa su e decide. */
  private verdict() {
    const s = this.s;
    if (this.now() < this.stepAt) return;
    const next = s.order.findIndex((_, i) => !s.open.includes(i));
    if (next >= 0) return this.reveal(next);
    // A caso, ma con un debole per le carte che in passato vi hanno fatto ridere.
    const taste = s.order.map((id) => 1 + Math.min(3, s.played[id].reduce((n, c) => n + (c < EXTRA ? this.memory.wins[ANSWERS[c].t] ?? 0 : 0), 0)));
    let x = Math.random() * taste.reduce((a, b) => a + b, 0);
    this.award(Math.max(0, taste.findIndex((w) => (x -= w) < 0)));
  }
  private reveal(i: number) {
    const s = this.s;
    if (!s.open.includes(i)) s.open = [...s.open, i];
    this.stepAt = this.now() + (s.open.length < s.order.length ? 3500 : 2600);
  }
  private checkVotes() {
    const s = this.s;
    if (s.phase !== "judge" || s.special !== "all") return;
    const voters = this.here.filter((p) => !p.bot && s.order.some((id) => id !== p.id));
    if (voters.every((p) => s.votes[p.id] !== undefined)) this.tally();
  }
  private tally() {
    const s = this.s;
    const sum = s.order.map((_, i) => Object.values(s.votes).filter((x) => x === i).length);
    const top = Math.max(...sum);
    const best = sum.flatMap((n, i) => (n === top ? [i] : []));
    s.tie = best.length > 1;
    this.award(best[rnd(best.length)]);
  }
  private award(i: number) {
    const s = this.s;
    s.winner = s.order[i];
    const w = this.find(s.winner);
    const bet = s.bets.includes(s.winner);
    s.gain = (s.special === "double" ? 2 : 1) + (bet ? 1 : 0);
    if (w) w.score += s.gain;
    const lost = s.order.filter((id) => id !== s.winner);
    for (const p of s.players) if (lost.includes(p.id) && s.bets.includes(p.id)) p.score = Math.max(0, p.score - 1);
    s.history.push({ q: s.question, cards: s.played[s.winner], name: w?.name ?? "Qualcuno", id: s.winner, judge: s.judge, lost, bets: s.bets, star: s.star });
    this.deadline = this.now() + RESULT_SECONDS * 1000;
    s.phase = "result";
  }
  private finish() {
    const s = this.s;
    s.phase = "end";
    const top = Math.max(...s.players.map((p) => p.score));
    const best = s.players.filter((p) => p.score === top);
    if (best.length === 1) best[0].won = (best[0].won ?? 0) + 1; // il pareggio non lo vince nessuno
  }
  private check() {
    const s = this.s;
    if (s.phase !== "play") return;
    const able = s.players.filter((p) => p.id !== s.judge && (p.bot ? s.played[p.id] : p.on || s.played[p.id]));
    if (able.length && able.every((p) => s.played[p.id])) this.toJudge();
  }

  act(id: string, a: Action): void {
    const s = this.s;
    const p = this.find(id);
    if (!p) return;
    const boss = id === s.host;
    const judge = id === s.judge;
    if (s.pause && !["solo", "bye", "kick", "face"].includes(a.t)) return; // tutto fermo
    switch (a.t) {
      case "set":
        if (!boss || s.phase !== "lobby") return;
        if (a.packs?.length) s.packs = a.packs;
        if (a.goal) s.goal = a.goal;
        if (a.seconds !== undefined) s.seconds = a.seconds;
        if (a.twists !== undefined) s.twists = a.twists;
        this.count();
        if (a.ghost !== undefined) {
          s.players = s.players.filter((x) => !x.bot);
          const n = Math.min(a.ghost === true ? 1 : Number(a.ghost) || 0, GHOSTS.length, MAX_PLAYERS - s.players.length);
          GHOSTS.slice(0, n).forEach(([gid, name], i) => s.players.push({ ...this.seat(gid, name, i), bot: true }));
          s.ghosts = n;
        }
        return;
      case "add": {
        const text = String(a.text ?? "").replace(/\s+/g, " ").trim().slice(0, 70);
        const same = (t: string) => t.toLowerCase() === text.toLowerCase();
        if (s.phase !== "lobby" || text.length < 2 || s.extra.length >= MAX_EXTRA) return;
        if (s.extra.some(same) || ANSWERS.some((c) => same(c.t))) return;
        s.extra = [...s.extra, text[0].toUpperCase() + text.slice(1)];
        this.count();
        return;
      }
      case "del":
        if (boss && s.phase === "lobby") s.extra = s.extra.filter((t) => t !== a.text);
        this.count();
        return;
      case "face":
        if (Number.isInteger(a.face)) p.face = Math.abs(a.face) % 216;
        return;
      case "start": {
        if (!boss || s.phase !== "lobby") return;
        const before = s.players;
        s.players = this.here;
        s.ghosts ??= s.players.filter((x) => x.bot).length;
        s.solo = this.people.length < 2;
        s.pause = null;
        this.crowd();
        if (!enoughCards(s)) {
          s.players = before;
          return;
        }
        s.players.forEach((x) => Object.assign(x, { hand: [], score: 0, swap: true, toss: 0, undo: null, spare: null }));
        this.deck = { a: this.answers(), q: this.build(QUESTIONS, "q") };
        s.round = 0;
        this.dealtA.clear();
        this.dealtQ.clear();
        s.dry = false;
        s.history = [];
        Object.assign(s, { match: Math.random().toString(36).slice(2, 10), texts: [], bad: [], badQ: [], special: "none" });
        s.turnOf = shuffle(s.players.filter((x) => s.solo || !x.bot))[0].id;
        return this.turn();
      }
      case "solo":
        if (!boss || !s.pause) return;
        s.solo = true;
        s.pause = null;
        if (s.phase === "result") this.deadline = this.now() + RESULT_SECONDS * 1000;
        else this.turn();
        return;
      case "play": {
        if (s.phase !== "play" || s.special === "write" || judge || s.played[id] || a.round !== s.round || !isInts(a.cards)) return;
        if (a.cards.length !== blanks(QUESTIONS[s.question]) || new Set(a.cards).size !== a.cards.length) return;
        if (!a.cards.every((c) => p.hand.includes(c))) return;
        s.played[id] = a.cards;
        p.hand = p.hand.filter((c) => !a.cards.includes(c));
        if (a.bet && p.score > 0) s.bets = [...s.bets, id];
        return this.check();
      }
      case "unplay": {
        // Finché gli altri stanno ancora scegliendo si può riprendere quello che si è giocato.
        const mine = s.played[id];
        if (s.phase !== "play" || !mine || p.bot || a.round !== s.round) return;
        const { [id]: _, ...rest } = s.played;
        s.played = rest;
        s.bets = s.bets.filter((x) => x !== id);
        p.hand = [...p.hand, ...mine.filter((c) => c < WRITTEN)];
        return;
      }
      case "write": {
        const text = String(a.text ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
        if (s.phase !== "play" || s.special !== "write" || judge || s.played[id] || a.round !== s.round || !text) return;
        s.texts = [...s.texts, text[0].toUpperCase() + text.slice(1).replace(/[.\s]+$/, "")];
        s.played[id] = [WRITTEN + s.texts.length - 1];
        if (a.bet && p.score > 0) s.bets = [...s.bets, id];
        return this.check();
      }
      case "toss":
        if (s.phase !== "play" || s.special === "write" || judge || s.played[id] || a.round !== s.round || !canToss(s, p) || !p.hand.includes(a.card)) return;
        p.toss = s.round;
        p.undo = { out: a.card, got: -1, at: p.hand.indexOf(a.card) };
        p.hand = p.hand.filter((c) => c !== a.card);
        if (p.spare != null) p.hand.push(p.spare);
        else this.deal(p);
        p.spare = null;
        p.undo.got = p.hand[p.hand.length - 1];
        s.left = this.deck.a.length;
        return;
      case "untoss": {
        const u = p.undo;
        if (s.phase !== "play" || s.played[id] || a.round !== s.round || !u || !p.hand.includes(u.got)) return;
        p.hand = p.hand.filter((c) => c !== u.got);
        p.hand.splice(u.at, 0, u.out);
        // Riscartando si ritrova la stessa: annullare non serve a sbirciare, e nessun altro la vede comparire in mano.
        p.spare = u.got;
        p.undo = null;
        p.toss = 0;
        return;
      }
      case "vote":
        if (s.phase !== "judge" || s.special !== "all" || a.round !== s.round || !s.order[a.i] || s.order[a.i] === id) return;
        s.votes = { ...s.votes, [id]: a.i };
        return this.checkVotes();
      case "bad":
        if (s.phase !== "result" || !isStock(a.card) || !Object.values(s.played).flat().includes(a.card)) return;
        s.bad = a.on ? [...new Set([...s.bad, a.card])] : s.bad.filter((c) => c !== a.card);
        return;
      case "badQ":
        if (s.phase !== "result" || a.round !== s.round) return;
        s.badQ = a.on ? [...new Set([...s.badQ, s.question])] : s.badQ.filter((c) => c !== s.question);
        return;
      case "swap":
        if (s.phase !== "play" || s.special === "write" || judge || s.played[id] || !p.swap || a.round !== s.round || !canSwap(s)) return;
        p.swap = false;
        p.undo = null;
        p.hand = [];
        this.deal(p);
        s.left = this.deck.a.length;
        return;
      case "open":
        if (s.phase !== "judge" || !s.order[a.i]) return;
        // Se giudica un finto le carte le può scoprire chiunque: lui ci mette di più.
        if (!judge) return void (s.special !== "all" && this.find(s.judge)?.bot && !s.open.includes(a.i) && this.reveal(a.i));
        if (!s.open.includes(a.i)) s.open.push(a.i);
        this.deadline = this.now() + JUDGE_MS; // anche rileggere una risposta è un segno di vita
        return;
      case "pick":
        if (s.phase !== "judge" || !judge || a.round !== s.round || !s.order[a.i]) return;
        s.open = s.order.map((_, i) => i); // chi sceglie le ha scoperte tutte, anche se un messaggio si è perso
        return this.award(a.i);
      case "next":
        if (s.phase !== "result" || a.round !== s.round || !(boss || judge)) return;
        if (s.players.some((x) => x.score >= s.goal)) this.finish();
        else this.turn();
        return;
      case "skip":
        if (!boss || a.round !== s.round) return;
        if (s.phase === "play" && Object.keys(s.played).length >= 2) this.toJudge();
        else if (s.phase === "play" || s.phase === "judge") this.turn();
        return;
      case "again":
        if (!boss || s.phase !== "end") return;
        Object.assign(s, { phase: "lobby", bad: [], badQ: [] });
        this.count();
        // Restano solo i finti chiesti: gli altri rientrano da soli, se servono.
        s.players = s.players.filter((x) => !x.bot || GHOSTS.findIndex((g) => g[0] === x.id) < (s.ghosts ?? GHOSTS.length));
        s.players.forEach((x) => Object.assign(x, { score: 0, hand: [] }));
        if (a.go) this.act(id, { t: "start" });
        return;
      case "kick": {
        const out = boss && a.id !== id ? this.find(a.id) : undefined;
        if (!out || out.bot) return;
        s.kicked = [...s.kicked, out.id, ...(out.dev ? [out.dev] : [])].slice(-40);
        return this.act(out.id, { t: "bye" });
      }
      case "bye": {
        if (boss) return;
        const mid = judge && (s.phase === "play" || s.phase === "judge");
        p.on = false;
        const alone = this.lonely(p.name);
        if (mid && !alone) this.turn();
        s.players = s.players.filter((x) => x.id !== id);
        if (alone) return;
        if (s.phase === "play") this.crowd();
        this.check();
        this.checkVotes();
      }
    }
  }

  /** Messaggio arrivato dalla rete: può essere ripetuto o malformato. */
  hear(m: Hello) {
    if (!m || typeof m.id !== "string" || !m.id || m.id.length > 12 || m.id === this.s.host || isGhost(m.id)) return;
    if (this.s.kicked.includes(m.id) || (m.dev && this.s.kicked.includes(m.dev))) return;
    const acts = Array.isArray(m.acts) ? m.acts.filter((a) => a && typeof a.q === "number") : [];
    let p = this.find(m.id);
    if (!p) {
      if (m.off || acts.some((a) => a.t === "bye") || this.s.players.length >= MAX_PLAYERS) return;
      const base = String(m.name || "Anonimo").slice(0, 14);
      let name = base;
      for (let k = 2; this.s.players.some((x) => x.name.toLowerCase() === name.toLowerCase()); k++) name = base.slice(0, 12) + " " + k;
      p = this.seat(m.id, name, m.face, m.dev);
      this.s.players.push(p);
      if (this.s.phase !== "lobby" && this.s.phase !== "end") this.deal(p);
    }
    if (m.off) {
      if (p.on) this.lose(p);
      return;
    }
    p.on = true;
    this.seen[m.id] = this.now();
    if (this.s.pause || this.s.solo) this.lonely();
    for (const a of acts) {
      if (a.q <= (this.last[m.id] ?? 0)) continue;
      this.last[m.id] = a.q;
      this.act(m.id, a);
    }
  }

  /** Da chiamare ogni paio di secondi: assenti e tempo scaduto. */
  tick() {
    const s = this.s;
    const t = this.now();
    // App ferma in tasca: il tempo perso non conta, altrimenti risulterebbero tutti assenti.
    const passed = this.lastTick ? t - this.lastTick : 0;
    const gap = passed > 8000 ? passed : 0;
    this.lastTick = t;
    if (gap) for (const k in this.seen) this.seen[k] += gap;
    if (this.deadline && (gap || s.pause)) this.deadline += passed;
    for (const p of s.players) {
      if (p.id === s.host || p.bot || !p.on || t - (this.seen[p.id] ?? 0) < OFFLINE_MS) continue;
      this.lose(p);
    }
    if (s.pause) return;
    if (this.auto()) return this.verdict();
    if (s.phase === "judge" && s.special === "all") return void (t > this.deadline && this.tally());
    if (s.phase === "judge" && (t > this.deadline || !this.find(s.judge)?.on)) {
      s.open = s.order.map((_, i) => i);
      s.fate = true;
      return this.award(rnd(s.order.length));
    }
    if (s.phase === "result" && t > this.deadline) return this.act(s.host, { t: "next", round: s.round });
    if (s.phase !== "play" || !this.deadline || t < this.deadline + 1500) return;
    const n = blanks(QUESTIONS[s.question]);
    for (const p of this.here) {
      if (p.id === s.judge || s.played[p.id] || p.hand.length < n) continue;
      this.random(p);
      p.auto = true;
    }
    if (Object.keys(s.played).length) this.toJudge();
    else this.deadline = t + s.seconds * 1000;
  }
}
