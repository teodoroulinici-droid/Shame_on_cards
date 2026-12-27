import { isGhost, State } from "./engine";

export type Award = { title: string; who: string; why: string };
/** Premi di fine partita, calcolati dalla storia dei turni. */
export function awards(s: State): Award[] {
  const out: Award[] = [];
  const name = (id: string) => s.players.find((p) => p.id === id && !p.bot)?.name;
  const top = (count: Record<string, number>, min: number) => {
    const [first, second] = Object.entries(count).filter(([id]) => name(id.split("|")[0])).sort((a, b) => b[1] - a[1]);
    return first && first[1] >= min && first[1] !== second?.[1] ? first : null; // a pari merito niente premio
  };
  const add = (c: Record<string, number>, k: string) => { c[k] = (c[k] ?? 0) + 1; };
  const lost: Record<string, number> = {}, ghost: Record<string, number> = {}, pet: Record<string, number> = {}, bet: Record<string, number> = {}, won: Record<string, number> = {};
  for (const h of s.history) {
    h.lost.forEach((id) => { add(lost, id); if (isGhost(h.id)) add(ghost, id); if (h.bets.includes(id)) add(bet, id); });
    if (h.bets.includes(h.id)) add(won, h.id);
    if (h.judge && !isGhost(h.judge)) add(pet, h.id + "|" + h.judge); // un dado non ha preferiti
  }
  const a = top(lost, 3);
  if (a) out.push({ title: "Il più ignorato", who: name(a[0])!, why: `${a[1]} risposte finite nel nulla` });
  const b = top(ghost, 1);
  if (b) out.push({ title: "Umiliato da un dado", who: name(b[0])!, why: b[1] === 1 ? "una volta, ed è bastata" : `${b[1]} volte, da chi non sa leggere` });
  const c = top(pet, 2);
  if (c) {
    const [me, judge] = c[0].split("|");
    out.push({ title: "Il cocco del giudice", who: name(me)!, why: `${c[1]} punti regalati da ${name(judge) ?? "qualcuno che è scappato"}` });
  }
  const d = top(bet, 1);
  if (d) out.push({ title: "Rovinato dal gioco", who: name(d[0])!, why: d[1] === 1 ? "una scommessa persa" : `${d[1]} scommesse perse` });
  const e = top(won, 1);
  if (e) out.push({ title: "Faccia tosta", who: name(e[0])!, why: e[1] === 1 ? "una scommessa vinta" : `${e[1]} scommesse vinte` });
  return out;
}
