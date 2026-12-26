// Prova dell'APK su un Android emulato: entra in una stanza vera e gioca contro due bot, sui server pubblici.
import { execFileSync, fork } from "node:child_process";
import fs from "node:fs";
const PKG = "com.shameoncards.app";
const adb = (...a) => execFileSync("adb", a, { encoding: "utf8", maxBuffer: 3e7, timeout: 60000 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const note = (k, t) => console.log(`::${k}::${t.replace(/\n/g, " ").slice(0, 900)}`);
fs.mkdirSync("schermate", { recursive: true });
let shots = 0;
const shot = (n) => fs.writeFileSync(`schermate/${String(++shots).padStart(2, "0")}-${n}.png`, execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 3e7 }));
const nodes = () => {
  try {
    adb("shell", "uiautomator", "dump", "/sdcard/u.xml");
    return [...adb("shell", "cat", "/sdcard/u.xml").matchAll(/<node [^>]*>/g)].map(([n]) => {
      const g = (k) => (n.match(new RegExp(` ${k}="([^"]*)"`)) || [])[1] || "";
      const b = g("bounds").match(/\d+/g).map(Number);
      return { t: g("text") || g("content-desc"), id: g("resource-id"), pkg: g("package"), on: g("enabled") === "true", x: (b[0] + b[2]) >> 1, y: (b[1] + b[3]) >> 1, h: b[3] - b[1] };
    });
  } catch { return []; }
};
const tap = (n) => adb("shell", "input", "tap", String(n.x), String(n.y));
/** Colore di un punto dello schermo, dalla schermata grezza. */
const pixel = (x, y) => {
  const b = execFileSync("adb", ["exec-out", "screencap"], { maxBuffer: 3e7 });
  const w = b.readUInt32LE(0), h = b.readUInt32LE(4);
  const i = b.length - w * h * 4 + (y * w + x) * 4;
  return [b[i], b[i + 1], b[i + 2]];
};
const until = async (f, what, ms = 60000) => {
  const end = Date.now() + ms;
  let l = [];
  while (Date.now() < end) {
    l = nodes();
    // Finestre "non risponde" di altre app dell'emulatore: si chiudono. Se è la nostra, la prova fallisce.
    const stuck = l.find((n) => /isn't responding/.test(n.t.replace(/&#39;|&apos;/g, "'")));
    if (stuck && /Shame/.test(stuck.t)) throw Error("l'app non risponde");
    if (stuck) { tap(l.find((n) => n.t === "Wait")); await wait(1500); if (what === "campo nome") adb("shell", "am", "start", "-n", PKG + "/.MainActivity"); continue; }
    const n = l.find(f);
    if (n) return n;
    await wait(700);
  }
  shot("bloccato");
  throw Error(`non trovo: ${what}. A schermo: ${l.map((n) => n.t).filter(Boolean).join(" | ")}`);
};
const bot = (i, code) => {
  const c = fork("bot.cjs", [], { env: { ...process.env, STORE: `/tmp/b${i}.json`, BOT: JSON.stringify({ name: "Bot" + i, code, sets: [{ t: "set", goal: 3, seconds: 0, twists: false }] }) } });
  c.on("message", (m) => { if (m.code) c.code = m.code; if (m.st) c.st = m.st; if (m.crash) note("error", "bot: " + m.crash); });
  return c;
};
let bots = [];
try {
  adb("install", "-r", process.argv[2]);
  adb("shell", "settings", "put", "global", "hide_error_dialogs", "1");
  await wait(20000); // il telefono finto finisce di svegliarsi
  adb("logcat", "-G", "16M"); // altrimenti i primi messaggi vanno persi
  adb("logcat", "-c");
  adb("shell", "monkey", "-p", PKG, "-c", "android.intent.category.LAUNCHER", "1");
  const name = await until((n) => n.id === "name", "campo nome", 120000);
  shot("home");
  note("notice", "App avviata");
  bots.push(bot(0));
  while (!bots[0].code) await wait(100);
  bots.push(bot(1, bots[0].code));
  tap(name); await wait(1200); adb("shell", "input", "text", "Android"); await wait(600);
  adb("shell", "input", "keyevent", "66"); await wait(1200);
  adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", "shameoncards://join/" + bots[0].code.match(/.{4}/g).join("-"), PKG);
  await until((n) => n.t === "Bot0" || /Bot0/.test(n.t), "lobby con Bot0");
  shot("lobby");
  note("notice", "Entrato con il link d'invito, partita cifrata sui server pubblici, giocatori: " + bots[0].st?.names);
  while ((bots[0].st?.n ?? 0) < 3) await wait(300);
  bots[0].send({ start: 1 });
  const seen = new Set(); let played = 0, judged = 0;
  const end = Date.now() + 420000;
  while (Date.now() < end && bots[0].st?.ph !== "end") {
    const l = nodes(), has = (t) => l.find((n) => n.t === t && n.on);
    const step = async (k) => { if (!seen.has(k)) { seen.add(k); await wait(500); shot(k); } };
    const mine = l.filter((n) => n.id === "card" && n.h > 300);
    if (!seen.has("dito") && has("Scegli una carta") && mine.length > 1) {
      // La mano scorre di lato senza giocare niente, poi una carta si trascina in su e si lascia.
      seen.add("dito");
      const r = bots[0].st.r, y = mine[0].y;
      adb("shell", "input", "swipe", "900", String(y), "250", String(y), "350"); await wait(900);
      const after = nodes().filter((n) => n.id === "card" && n.h > 300);
      if (after.map((n) => n.t).join() === mine.map((n) => n.t).join() && after[0]?.x === mine[0].x) throw Error("la mano non scorre di lato");
      if (bots[0].st.r === r && bots[0].st.pl.includes("Android")) throw Error("scorrere la mano ha giocato una carta");
      const c = after.find((n) => n.x > 250 && n.x < 850) ?? after[0];
      const finger = (a, dy) => adb("shell", "input", "motionevent", a, String(c.x), String(c.y - dy));
      finger("DOWN", 0); for (const dy of [30, 90, 180, 290, 420]) finger("MOVE", dy);
      await wait(700);
      const color = pixel(c.x, c.y - 420); shot("trascina");
      finger("UP", 420); await wait(1500);
      if (bots[0].st.r === r && !bots[0].st.pl.includes("Android")) throw Error("trascinare la carta in su non la gioca");
      if (Math.min(...color) < 150) throw Error("la carta trascinata resta nascosta sotto la frase, colore " + color);
      note("notice", `Mano: scorre di lato, la carta si trascina e si gioca lasciandola (colore sotto il dito ${color})`);
      played++;
    } else if (has("Gioca")) { await step("scelta"); tap(has("Gioca")); played++; await wait(900); }
    else if (l.some((n) => /^Scegli (una|2) cart/.test(n.t))) {
      await step("mano");
      const y = l.find((n) => /^(Fai ridere|Scegli 2 carte, in)/.test(n.t))?.y;
      const w = Number(adb("shell", "wm", "size").match(/(\d+)x/)[1]);
      if (y) { const two = l.some((n) => /^Scegli 2/.test(n.t)); tap({ x: Math.round(w * 0.2), y: y + 260 }); await wait(500); if (two) tap({ x: Math.round(w * 0.55), y: y + 260 }); }
      await wait(500);
    } else if (has("Tocca per scoprire")) { tap(has("Tocca per scoprire")); await wait(900); }
    else if (has("Scegli la migliore") || l.some((n) => n.t === "Scegli la migliore")) { const r = l.filter((n) => n.id === "reply").at(-1); if (r) tap(r); await wait(500); await step("giudizio"); }
    else if (has("Vince questa")) { tap(has("Vince questa")); judged++; await wait(900); }
    else { if (l.some((n) => /prende il punto|Punto tuo/.test(n.t))) await step("risultato"); const a = l.find((n) => /^Avanti/.test(n.t)); if (a) tap(a); await wait(500); }
  }
  if (bots[0].st?.ph !== "end") throw Error("partita non finita, fase " + JSON.stringify(bots[0].st));
  await wait(1500); shot("fine");
  await until((n) => /frasi della vergogna/.test(n.t), "riepilogo finale");
  if (!played) throw Error("il telefono non ha mai giocato una carta");
  if (!seen.has("dito")) throw Error("non c'è stata occasione di provare il trascinamento");
  bots[0].send({ again: 1 });
  await until((n) => /^Turno 1,/.test(n.t), "rivincita immediata");
  note("notice", "Rivincita partita senza passare dalla lobby");
  tap(await until((n) => n.id === "menu", "tasto menu"));
  tap(await until((n) => n.t === "Bassi", "volume dei suoni")); await wait(700); shot("menu");
  tap(await until((n) => n.t === "Pieni", "volume dei suoni")); await wait(500);
  adb("shell", "input", "keyevent", "4"); await wait(900);
  // Telefono in tasca per un po', poi di nuovo in gioco.
  adb("shell", "input", "keyevent", "3"); await wait(20000);
  adb("shell", "monkey", "-p", PKG, "-c", "android.intent.category.LAUNCHER", "1");
  bots[0].send({ leave: 1 });
  await until((n) => /ha chiusa|Crea una stanza/.test(n.t), "avviso di stanza chiusa", 60000);
  shot("chiusa");
  // Il solito tavolo: si riapre con lo stesso codice e chi c'era si risiede.
  tap(await until((n) => n.t === "Torna al tavolo", "solito tavolo"));
  await until((n) => /^A tavola/.test(n.t), "tavolo riaperto", 20000);
  bots[1].send({ back: 1 });
  await until((n) => /Bot1/.test(n.t), "Bot1 di nuovo a tavola", 30000);
  shot("tavolo");
  note("notice", "Solito tavolo riaperto dal telefono, Bot1 si è riseduto da solo");
  adb("shell", "input", "keyevent", "4");
  tap(await until((n) => /^chiudi per tutti$/i.test(n.t), "domanda prima di uscire"));
  tap(await until((n) => n.t === "Inquadra il QR", "tasto QR"));
  tap(await until((n) => n.t === "Consenti la fotocamera", "richiesta fotocamera"));
  tap(await until((n) => /^(While using the app|Mentre usi)/.test(n.t), "permesso Android"));
  await wait(5000); shot("fotocamera");
  tap(await until((n) => n.t === "Annulla", "scanner aperto"));
  const t0 = Date.now();
  tap(await until((n) => n.t === "Crea una stanza", "crea stanza"));
  await until((n) => /^Codice /.test(n.t) || n.id === "room-code", "codice nuova stanza");
  shot("qr");
  note("notice", `Fotocamera ok, stanza creata in meno di ${Date.now() - t0} ms`);
  const audio = adb("logcat", "-d", "-s", "Sfx").split("\n");
  const loaded = Math.max(0, ...audio.map((r) => Number((r.match(/caricati (\d+)/) || [])[1] || 0)));
  const plays = audio.filter((r) => /suona /.test(r)).length;
  const lost = audio.filter((r) => /non riprodotto|errore/.test(r));
  if (loaded !== 11 || plays < 8 || lost.length) throw Error(`suoni: caricati ${loaded} su 11, riprodotti ${plays}, falliti ${lost.length} ${lost[0] || ""}`);
  note("notice", `Suoni: ${loaded} caricati, ${plays} riprodotti, nessuno perso`);
  note("notice", `Partita completa su Android: ${played} carte giocate, ${judged} turni da giudice, ripresa dopo la pausa riuscita`);
} catch (e) {
  note("error", String(e.message)); process.exitCode = 1;
} finally {
  const log = adb("logcat", "-d").split("\n").filter((r) => /ReactNativeJS.*(Error|error)|ANR in com.shameoncards|Process: com.shameoncards/.test(r));
  if (log.length) { note("error", "log: " + log.slice(0, 5).join(" / ")); process.exitCode = 1; }
  bots.forEach((b) => b.kill());
}
process.exit();
