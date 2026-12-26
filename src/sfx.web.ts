import type { Sfx } from "./sfx";

/** Gli stessi effetti con Web Audio: decodificati una volta, sovrapponibili, senza ritardo. */
const ctx = typeof AudioContext === "undefined" ? null : new AudioContext();
const ready = new Map<string, AudioBuffer>();
if (ctx) {
  // I browser tacciono finché non si tocca qualcosa, e iPhone si riaddormenta ogni volta che si cambia app.
  const wake = () => void (ctx.state !== "running" && ctx.resume().catch(() => {}));
  for (const e of ["pointerdown", "touchend", "keydown"]) window.addEventListener(e, wake, true);
}
export const sfx: Sfx | null = ctx && {
  async load(name, path) {
    const file = await (await fetch(path)).arrayBuffer();
    ready.set(name, await ctx.decodeAudioData(file));
  },
  play(name, volume, rate) {
    const sound = ready.get(name);
    if (!sound || ctx.state !== "running") return false;
    const from = ctx.createBufferSource(), level = ctx.createGain();
    from.buffer = sound;
    from.playbackRate.value = rate;
    level.gain.value = volume;
    from.connect(level).connect(ctx.destination);
    from.start();
    return true;
  },
};
