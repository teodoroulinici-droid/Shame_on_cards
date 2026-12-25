/** Mette insieme frase e carta come farebbe una persona: "per colpa di" + "il cane" = "per colpa del cane". */
const JOIN: Record<string, string> = { di: "de", a: "a", da: "da", in: "ne", su: "su" };
// Minuscola solo davanti ad articoli e simili: i nomi propri ("Marco che cucina") restano maiuscoli.
const SMALL = /^(il|lo|la|i|gli|le|un|uno|una|mio|mia|miei|mie|tuo|tua|suo|sua|due|tre|quattro|dodici|sette|mille|quel|quella|quello|questo|questa|chi|che|quando|essere|fare|avere) |^(l'|un'|quell')/i;
const lower = (t: string) => (SMALL.test(t) ? t[0].toLowerCase() + t.slice(1) : t);

function fuse(prep: string, article: string) {
  const root = JOIN[prep.toLowerCase()];
  const a = article.toLowerCase();
  const joined = a === "il" ? root + "l" : a === "i" ? root + "i" : a === "gli" ? root + "gli" : root + "l" + a; // lo, la, le, l'
  return prep[0] === prep[0].toUpperCase() ? joined[0].toUpperCase() + joined.slice(1) : joined;
}
export type Piece = { text: string; card: boolean };
/** Divide la frase in pezzi; card = true per ciò che arriva da una carta (null se manca ancora). */
export function pieces(question: string, cards: string[]): Piece[] {
  const parts = question.split("___");
  const out: Piece[] = [];
  let before = "";
  parts.forEach((part, i) => {
    if (i === parts.length - 1) return out.push({ text: part, card: false });
    const card = cards[i];
    let head = part;
    let text = "______";
    if (card !== undefined) {
      before += part;
      const start = !before.trim() || /[.?]\s*"?\s*$/.test(before);
      text = start ? card : lower(card);
      const prep = head.match(/(^|\s)(di|a|da|in|su) $/i);
      const article = text.match(/^(il |lo |la |i |gli |le |l')/i);
      if (prep && article) {
        head = head.slice(0, -(prep[2].length + 1));
        text = fuse(prep[2], article[1].trim()) + (article[1].endsWith("'") ? "" : " ") + text.slice(article[1].length);
      }
      before += text;
    }
    out.push({ text: head, card: false }, { text, card: true });
  });
  return out;
}
