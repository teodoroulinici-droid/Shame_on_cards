import { useEffect, useRef } from "react";
import { WEB } from "./screen";

let tabbed = false; // l'ultimo spostamento è stato con Tab, non col mouse
export type Keys = Record<string, (() => void) | undefined>;
/** Tasti rapidi, solo dove c'è una tastiera. Chi si muove con Tab usa il tasto che ha selezionato, come sempre. */
export function useKeys(keys: Keys) {
  const now = useRef(keys);
  now.current = keys;
  useEffect(() => {
    if (!WEB) return;
    const mouse = () => { tabbed = false; };
    const press = (e: KeyboardEvent) => {
      if (e.key === "Tab") tabbed = true;
      // Esc si ascolta al rilascio, come fanno le finestre: altrimenti lo stesso tasto apre e chiude.
      if ((e.key === "Escape") !== (e.type === "keyup") || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
      const at = e.target as HTMLElement;
      if (/^(INPUT|TEXTAREA)$/.test(at.tagName) || at.closest?.("[role=dialog]")) return;
      if (e.key === "Enter" && tabbed && at !== document.body) return;
      const act = now.current[e.key];
      if (!act) return;
      e.preventDefault();
      e.stopPropagation();
      act();
    };
    window.addEventListener("pointerdown", mouse, true);
    window.addEventListener("keydown", press, true);
    window.addEventListener("keyup", press, true);
    return () => {
      window.removeEventListener("pointerdown", mouse, true);
      window.removeEventListener("keydown", press, true);
      window.removeEventListener("keyup", press, true);
    };
  }, []);
}
