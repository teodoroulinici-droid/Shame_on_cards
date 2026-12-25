import { ANSWERS, blanks, Card, QUESTIONS } from "./cards";

/** Regole del gioco. Gira solo sul telefono di chi crea la stanza. */
export const HAND = 7;
export const MAX_PLAYERS = 10;
const OFFLINE_MS = 22000;

export type Player = {
  id: string;
  name: string;
  score: number;
  hand: number[];
  on: boolean;
  swap: boolean; // può ancora cambiare mano
  auto: boolean; // carta scelta dal caso a tempo scaduto
};
export type State = {
  code: string;
  host: string;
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
};
export type Action =
  | { t: "set"; packs?: number[]; goal?: number; seconds?: number }
  | { t: "start" }
  | { t: "play"; cards: number[]; round: number }
  | { t: "swap"; round: number }
  | { t: "open"; i: number }
  | { t: "pick"; i: number; round: number }
  | { t: "next"; round: number }
  | { t: "skip"; round: number }
  | { t: "again" }
  | { t: "bye" };
export type Hello = { id: string; name: string; acts: (Action & { q: number })[] };
export type Used = { a: string[]; q: string[] };
export type Saved = { s: State; deck: { a: number[]; q: number[] }; last: Record<string, number>; deadline: number };

const rnd = (n: number) => Math.floor(Math.random() * n);
export const shuffle = <T,>(list: T[]) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
export const enoughCards = (s: State) =>
  ANSWERS.filter((c) => s.packs.includes(c.p)).length >= s.players.length * HAND + (s.players.length - 1) * s.goal;
export const canSwap = (s: State) => s.left >= HAND + s.players.length * 2;

const isInts = (x: unknown): x is number[] => Array.isArray(x) && x.every((n) => Number.isInteger(n));

export class Engine {
  s: State;
  deck: { a: number[]; q: number[] } = { a: [], q: [] };
  last: Record<string, number> = {};
  deadline = 0;
  private seen: Record<string, number> = {};

  constructor(
    code: string,
    me: { id: string; name: string },
    public used: Used,
    saved?: Saved | null,
    private now: () => number = Date.now,
  ) {
    if (saved && saved.s.code === code) {
      this.s = saved.s;
      this.deck = saved.deck;
      this.last = saved.last;
      this.deadline = saved.deadline;
      this.s.players.forEach((p) => (this.seen[p.id] = this.now()));
    } else {
      this.s = {
        code, host: me.id, phase: "lobby", goal: 5, seconds: 90, packs: [0, 1, 2, 3, 4],
        players: [this.seat(me.id, me.name)], round: 0, judge: "", question: 0,
        played: {}, order: [], open: [], winner: null, left: 0, dry: false,
      };
    }
  }

  save(): Saved {
    return { s: this.s, deck: this.deck, last: this.last, deadline: this.deadline };
  }

  private seat(id: string, name: string): Player {
    return { id, name, score: 0, hand: [], on: true, swap: true, auto: false };
  }
  private find(id: string) {
    return this.s.players.find((p) => p.id === id);
  }
  private get here() {
    return this.s.players.filter((p) => p.on);
  }

  /** Prima le carte mai viste, poi le viste da più tempo. Mai doppioni nella stessa partita. */
  private build(all: Card[], used: string[]) {
    const ids = all.map((_, i) => i).filter((i) => this.s.packs.includes(all[i].p));
    const old = ids.filter((i) => used.includes(all[i].t));
    old.sort((x, y) => used.indexOf(all[x].t) - used.indexOf(all[y].t));
    return [...shuffle(ids.filter((i) => !used.includes(all[i].t))), ...old];
  }
  private mark(kind: "a" | "q", text: string) {
    this.used[kind] = [...this.used[kind].filter((t) => t !== text), text];
  }
  private deal(p: Player) {
    while (p.hand.length < HAND && this.deck.a.length) {
      const c = this.deck.a.shift()!;
      p.hand.push(c);
      this.mark("a", ANSWERS[c].t);
    }
  }

  private turn() {
    const s = this.s;
    const from = s.players.findIndex((p) => p.id === s.judge);
    const ring = s.players.map((_, k) => s.players[(from + 1 + k) % s.players.length]);
    s.judge = (ring.find((p) => p.on) ?? s.players[0]).id;
    s.players.forEach((p) => {
      p.auto = false;
      this.deal(p);
    });
    if (!this.deck.q.length || s.players.some((p) => p.hand.length < 3)) {
      s.phase = "end";
      s.dry = true;
      return;
    }
    s.question = this.deck.q.shift()!;
    this.mark("q", QUESTIONS[s.question].t);
    Object.assign(s, { played: {}, order: [], open: [], winner: null, left: this.deck.a.length, phase: "play" });
    s.round++;
    this.deadline = s.seconds ? this.now() + s.seconds * 1000 : 0;
  }
  private toJudge() {
    this.s.order = shuffle(Object.keys(this.s.played));
    this.s.open = [];
    this.s.phase = "judge";
  }
  private check() {
    const s = this.s;
    if (s.phase !== "play" || Object.keys(s.played).length < 2) return;
    if (this.here.every((p) => p.id === s.judge || s.played[p.id])) this.toJudge();
  }

  act(id: string, a: Action) {
    const s = this.s;
    const p = this.find(id);
    if (!p) return;
    const boss = id === s.host;
    const judge = id === s.judge;
    switch (a.t) {
      case "set":
        if (!boss || s.phase !== "lobby") return;
        if (a.packs?.length) s.packs = a.packs;
        if (a.goal) s.goal = a.goal;
        if (a.seconds !== undefined) s.seconds = a.seconds;
        return;
      case "start":
        if (!boss || s.phase !== "lobby" || this.here.length < 3 || !enoughCards(s)) return;
        s.players = this.here;
        s.players.forEach((x) => Object.assign(x, { hand: [], score: 0, swap: true }));
        this.deck = { a: this.build(ANSWERS, this.used.a), q: this.build(QUESTIONS, this.used.q) };
        s.round = 0;
        s.dry = false;
        s.judge = s.players[rnd(s.players.length)].id;
        return this.turn();
      case "play": {
        if (s.phase !== "play" || judge || s.played[id] || a.round !== s.round || !isInts(a.cards)) return;
        if (a.cards.length !== blanks(QUESTIONS[s.question]) || new Set(a.cards).size !== a.cards.length) return;
        if (!a.cards.every((c) => p.hand.includes(c))) return;
        s.played[id] = a.cards;
        p.hand = p.hand.filter((c) => !a.cards.includes(c));
        return this.check();
      }
      case "swap":
        if (s.phase !== "play" || judge || s.played[id] || !p.swap || a.round !== s.round || !canSwap(s)) return;
        p.swap = false;
        p.hand = [];
        this.deal(p);
        s.left = this.deck.a.length;
        return;
      case "open":
        if (s.phase === "judge" && judge && s.order[a.i] && !s.open.includes(a.i)) s.open.push(a.i);
        return;
      case "pick": {
        if (s.phase !== "judge" || !judge || a.round !== s.round || !s.order[a.i] || s.open.length < s.order.length) return;
        s.winner = s.order[a.i];
        const w = this.find(s.winner);
        if (w) w.score++;
        s.phase = "result";
        return;
      }
      case "next":
        if (s.phase !== "result" || a.round !== s.round || !(boss || judge)) return;
        if (s.players.some((x) => x.score >= s.goal)) s.phase = "end";
        else this.turn();
        return;
      case "skip":
        if (!boss || a.round !== s.round) return;
        if (s.phase === "play" && Object.keys(s.played).length >= 2) this.toJudge();
        else if (s.phase === "play" || s.phase === "judge") this.turn();
        return;
      case "again":
        if (!boss || s.phase !== "end") return;
        s.phase = "lobby";
        s.players.forEach((x) => Object.assign(x, { score: 0, hand: [] }));
        return;
      case "bye": {
        if (boss) return;
        const mid = judge && (s.phase === "play" || s.phase === "judge");
        if (mid) p.on = false;
        if (mid) this.turn();
        s.players = s.players.filter((x) => x.id !== id);
        this.check();
      }
    }
  }

  /** Messaggio arrivato dalla rete: può essere ripetuto o malformato. */
  hear(m: Hello) {
    if (!m || typeof m.id !== "string" || !m.id || m.id.length > 12 || m.id === this.s.host) return;
    const acts = Array.isArray(m.acts) ? m.acts.filter((a) => a && typeof a.q === "number") : [];
    let p = this.find(m.id);
    if (!p) {
      if (acts.some((a) => a.t === "bye") || this.s.players.length >= MAX_PLAYERS) return;
      p = this.seat(m.id, String(m.name || "Anonimo").slice(0, 14));
      this.s.players.push(p);
      if (this.s.phase !== "lobby" && this.s.phase !== "end") this.deal(p);
    }
    p.on = true;
    this.seen[m.id] = this.now();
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
    for (const p of s.players) {
      if (p.id === s.host || !p.on || t - (this.seen[p.id] ?? 0) < OFFLINE_MS) continue;
      p.on = false;
      this.check();
    }
    if (s.phase !== "play" || !this.deadline || t < this.deadline + 1500) return;
    const n = blanks(QUESTIONS[s.question]);
    for (const p of this.here) {
      if (p.id === s.judge || s.played[p.id] || p.hand.length < n) continue;
      const cards = shuffle(p.hand).slice(0, n);
      s.played[p.id] = cards;
      p.hand = p.hand.filter((c) => !cards.includes(c));
      p.auto = true;
    }
    if (Object.keys(s.played).length) this.toJudge();
    else this.deadline = t + s.seconds * 1000;
  }
}
