import { useEffect, useState } from "react";
import app from "../app.json";

const REPO = "teodoroulinici-droid/Shame_on_cards";
/** Indirizzo fisso: porta sempre all'ultima versione che ha superato i test. */
export const DOWNLOAD = `https://github.com/${REPO}/releases/latest/download/shame-on-cards.apk`;
export const VERSION = app.expo.version;

export function isNewer(a: string, b: string) {
  const [x, y] = [a, b].map((v) => v.replace(/^v/, "").split(".").map(Number));
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}
/** Versione nuova disponibile, oppure null. Senza rete non dice niente. */
export function useUpdate() {
  const [found, setFound] = useState<string | null>(null);
  useEffect(() => {
    if (process.env.EXPO_OS === "web") return; // la pagina è sempre l'ultima
    const stop = new AbortController();
    const t = setTimeout(() => stop.abort(), 8000);
    fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { signal: stop.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((r) => typeof r?.tag_name === "string" && isNewer(r.tag_name, VERSION) && setFound(r.tag_name.replace(/^v/, "")))
      .catch(() => {});
    return () => { clearTimeout(t); stop.abort(); };
  }, []);
  return found;
}
