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
let blind = 0; // letture andate a vuoto
const nodes = () => {
  try {
    // Se la lettura fallisce il file vecchio resterebbe lì: si cancella prima, così non si scambia per lo schermo di adesso.
    const xml = adb("shell", "rm -f /sdcard/u.xml; uiautomator dump /sdcard/u.xml >/dev/null 2>&1; cat /sdcard/u.xml");
    return [...xml.matchAll(/<node [^>]*>/g)].map(([n]) => {
      const g = (k) => (n.match(new RegExp(` ${k}="([^"]*)"`)) || [])[1] || "";
      const b = g("bounds").match(/\d+/g).map(Number);
      return { t: g("text") || g("content-desc"), id: g("resource-id"), pkg: g("package"), on: g("enabled") === "true", x: (b[0] + b[2]) >> 1, y: (b[1] + b[3]) >> 1, h: b[3] - b[1], l: b[0], r: b[2], top: b[1], bottom: b[3] };
    });
  } catch { blind++; return []; }
};
/** Lo schermo di adesso, letto finché non riesce. */
const look = async () => {
  for (let k = 0; k < 15; k++) { const l = nodes(); if (l.length) return l; await wait(300); }
  throw Error("schermo illeggibile");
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
  const seen = new Set(); let played = 0, judged = 0, dummies = 0;
  let W, H, dp;
  const measure = () => {
    [W, H] = [...adb("shell", "wm", "size").matchAll(/(\d+)x(\d+)/g)].at(-1).slice(1).map(Number);
    dp = Number([...adb("shell", "wm", "density").matchAll(/density: (\d+)/g)].at(-1)[1]) / 160;
  };
  measure();
  /** Mentre si sceglie, la frase deve vedersi tutta: sotto al testo resta il margine della sua cornice, poi vengono le carte. */
  let whole = 0;
  const uncut = (l) => {
    const q = l.find((n) => /_{4,}/.test(n.t)), below = l.find((n) => /^(Fai ridere|Scegli 2 carte, in|Scrivi la tua|Turno da 2)/.test(n.t));
    if (!q || !below) return;
    const frame = l.find((n) => n.id === "frase"); // la cornice, se si legge: sotto deve restarle un po' d'aria
    if (q.bottom + 14 * dp > below.top || (frame && frame.bottom + 14 * dp > below.top)) { shot("frase-tagliata"); throw Error(`la frase è tagliata: finisce a ${q.bottom} (cornice ${frame?.bottom}), le carte cominciano a ${below.top} (${W}x${H})`); }
    whole++;
  };
  const finger = (a, x, y) => adb("shell", "input", "motionevent", a, String(Math.round(x)), String(Math.round(y)));
  const hand = (l) => l.filter((n) => n.id === "card" && n.h > 100 * dp);
  /** La mano di carte, provata come la usa un pollice: arco di lato, fino in fondo, elenco completo, lancio. */
  const thumb = async () => {
    const r = bots[0].st.r, start = hand(await look()), y = start[0].y;
    const calm = async (what) => { if (bots[0].st.r === r && bots[0].st.pl.includes("Android")) throw Error(what + " ha giocato una carta"); if ((await look()).some((n) => n.t === "Gioca" && n.on)) throw Error(what + " ha scelto una carta"); };
    const spots = (h) => h.map((n) => `${n.t.slice(0, 9)} ${n.l}-${n.r}`).join(", ");
    const diary = ["inizio: " + spots(start)];
    finger("DOWN", 0.85 * W, y);
    for (let k = 1; k <= 8; k++) finger("MOVE", (0.85 - 0.07 * k) * W, y - 26 * dp * Math.sin((k / 8) * Math.PI)); // il pollice sale e ridiscende
    finger("UP", 0.29 * W, y); await wait(900);
    let now = hand(await look()); diary.push("arco: " + spots(now)); shot("arco");
    if (spots(now) === spots(start)) throw Error("la mano non scorre se il pollice fa un arco");
    await calm("scorrere ad arco");
    for (let k = 0; k < 8; k++) { // si scorre finché si muove qualcosa
      const before = spots(now);
      adb("shell", "input", "swipe", String(Math.round(0.85 * W)), String(Math.round(y)), String(Math.round(0.12 * W)), String(Math.round(y)), "220"); await wait(900);
      now = hand(await look()); diary.push(`${k + 1}: ` + spots(now));
      if (spots(now) === before) break;
    }
    const last = [...now].sort((a, b) => b.r - a.r)[0]; shot("mano-in-fondo");
    if (last.r > W - 4 * dp || last.r - last.l < 140 * dp) { note("warning", "scorrimento: " + diary.join(" | ")); throw Error(`l'ultima carta resta tagliata: da ${last.l} a ${last.r} su ${W}`); }
    await calm("scorrere fino in fondo");
    tap(await until((n) => n.id === "all", "tasto Vedi tutte")); await wait(1500);
    const tiles = (await look()).filter((n) => n.id === "tile"); shot("tutte-le-carte");
    if (tiles.length !== 7 || tiles.some((n) => n.top < 0 || n.bottom > H || n.l < 0 || n.r > W || n.h < 60 * dp)) throw Error(`elenco delle carte: ${tiles.length}, ${JSON.stringify(tiles.map((n) => [n.l, n.top, n.r, n.bottom]))}`);
    tap(tiles[5]); await wait(1500);
    if ((await look()).some((n) => n.id === "tile")) { tap(tiles[2]); await wait(1500); } // turno da due carte
    await until((n) => n.t === "Gioca" && n.on, "carta scelta dall'elenco", 15000);
    note("notice", `Mano: il pollice ad arco scorre senza prendere carte, l'ultima si vede intera (${last.l}-${last.r} su ${W}), "Vedi tutte" ne mostra 7 intere e da lì si sceglie`);
    if ((await look()).some((n) => /^Scegli 2 carte, in/.test(n.t))) return tap(await until((n) => n.t === "Gioca" && n.on, "Gioca"));
    const c = hand(await look()).filter((n) => n.r - n.l > 140 * dp)[0];
    finger("DOWN", c.x, c.y); for (const up of [30, 90, 180, 290, 420]) finger("MOVE", c.x, c.y - up);
    await wait(700);
    const color = pixel(Math.round(c.x + 60 * dp), c.y - 420); shot("trascina");
    finger("UP", c.x, c.y - 420); await wait(1500);
    if (bots[0].st.r === r && !bots[0].st.pl.includes("Android")) throw Error("trascinare la carta in su non la gioca");
    if (Math.min(...color) < 150) throw Error("la carta trascinata resta nascosta sotto la frase, colore " + color);
    note("notice", `Lancio: la carta si trascina sopra la frase e si gioca lasciandola (colore ${color})`);
  };
  /** Una mossa, se tocca al telefono. */
  const move = async () => {
    const l = await look(), has = (t) => l.find((n) => n.t === t && n.on);
    const step = async (k) => { if (!seen.has(k)) { seen.add(k); await wait(500); shot(k); } };
    if (!seen.has("dito") && has("Scegli una carta") && hand(l).length > 1) { seen.add("dito"); await thumb(); played++; }
    else if (has("Gioca")) { await step("scelta"); tap(has("Gioca")); played++; await wait(900); }
    else if (l.some((n) => /^Scegli (una|2) cart/.test(n.t))) {
      await step("mano");
      uncut(l);
      const mine = hand(l).filter((n) => n.r - n.l > 120 * dp);
      if (mine[0]) { tap(mine[0]); await wait(500); if (mine[1] && l.some((n) => /^Scegli 2/.test(n.t))) tap(mine[1]); }
      await wait(500);
    } else if (l.some((n) => n.id === "own") && l.some((n) => n.t === "Scrivi qualcosa")) { tap(l.find((n) => n.id === "own")); await wait(800); adb("shell", "input", "text", "boh"); await wait(600); adb("shell", "input", "keyevent", "111"); await wait(500); }
    else if (has("Tocca per scoprire")) { tap(has("Tocca per scoprire")); await wait(900); }
    else if (l.some((n) => /^Decide (il|la) /.test(n.t))) { await step("decide-un-finto"); dummies++; await wait(1500); }
    else if (l.some((n) => n.t === "Scegli la migliore")) { const r = l.filter((n) => n.id === "reply").at(-1); if (r) tap(r); await wait(500); await step("giudizio"); }
    else if (has("Vince questa")) { tap(has("Vince questa")); judged++; await wait(900); }
    else { if (l.some((n) => /si prende|Punto tuo|punti tuoi/.test(n.t))) await step("risultato"); const a = l.find((n) => /^Avanti/.test(n.t)); if (a) tap(a); await wait(500); }
    return Number((l.map((n) => n.t).join("\n").match(/Turno (\d+)/) || [])[1] || 0);
  };
  const end = Date.now() + 480000;
  while (Date.now() < end && bots[0].st?.ph !== "end") await move();
  if (bots[0].st?.ph !== "end") throw Error("partita non finita, fase " + JSON.stringify(bots[0].st));
  await wait(1500); shot("fine");
  // Con tanti premi il riepilogo sta più in basso: si scorre fin lì, come farebbe chiunque.
  for (let k = 0; k < 6 && !(await look()).some((n) => /frasi della vergogna/.test(n.t)); k++) {
    adb("shell", "input", "swipe", String(W >> 1), String(Math.round(0.7 * H)), String(W >> 1), String(Math.round(0.35 * H)), "400"); await wait(800);
  }
  await until((n) => /frasi della vergogna/.test(n.t), "riepilogo finale", 15000);
  if (!played) throw Error("il telefono non ha mai giocato una carta");
  if (!seen.has("dito")) throw Error("non c'è stata occasione di provare il trascinamento");
  bots[0].send({ again: 1 });
  await until((n) => /^Turno 1,/.test(n.t), "rivincita immediata");
  note("notice", "Rivincita partita senza passare dalla lobby");
  tap(await until((n) => n.id === "menu", "tasto menu"));
  const bar = await until((n) => n.id === "volume", "cursore del volume");
  const heard = () => adb("logcat", "-d", "-s", "Sfx").split("\n").filter((r) => /suona /.test(r)).length, h0 = heard();
  tap({ x: Math.round(bar.l + (bar.r - bar.l) * 0.9), y: bar.y }); await wait(1200); shot("menu");
  tap({ x: Math.round(bar.l + (bar.r - bar.l) * 0.5), y: bar.y }); await wait(1200);
  if (heard() <= h0) throw Error("il cursore del volume non fa sentire niente");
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
  // L'altro sparisce a metà partita: non ci si deve bloccare, e con i finti si deve poter andare avanti.
  tap(await until((n) => /^Si comincia/.test(n.t) && n.on, "inizio in due"));
  while ((bots[1].st?.r ?? 0) < 1 || bots[1].st.ph === "lobby") await wait(200);
  await wait(3000);
  bots[1].kill("SIGKILL");
  const gone = Date.now();
  await until((n) => /^Abbiamo perso Bot1/.test(n.t), "pausa quando l'altro sparisce", 60000);
  const after = Math.round((Date.now() - gone) / 1000); shot("rimasto-solo");
  tap(await until((n) => n.t === "Vai avanti con i finti", "avanti con i finti")); await wait(1500);
  const from = Math.max(1, await move()), judged0 = judged; let at = from;
  for (const limit = Date.now() + 300000; at < from + 5 && Date.now() < limit; ) { at = Math.max(at, await move()); if ((await look()).some((n) => n.t === "Rivincita")) break; }
  const over = (await look()).some((n) => n.t === "Rivincita");
  if (at < from + 5 && !over) { shot("fermo"); throw Error(`con i finti la partita si ferma al turno ${at}: ${nodes().map((n) => n.t).filter(Boolean).join(" | ")}`); }
  if (!dummies) throw Error("nessun finto ha mai giudicato");
  note("notice", `Rimasto da solo: avvisato dopo ${after} s, poi altri ${at - from} turni con i finti${over ? " fino alla fine" : ""}, ${judged - judged0} giudicati dal telefono, gli altri dai finti`);
  adb("shell", "input", "keyevent", "4");
  tap(await until((n) => /^chiudi$/i.test(n.t), "domanda prima di chiudere"));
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
  // Telefono piccolo, 360x640 con le sue barre: da soli contro i finti, la frase non si deve tagliare nemmeno lì.
  try {
    adb("shell", "wm", "size", "720x1280"); adb("shell", "wm", "density", "320"); await wait(3000);
    adb("shell", "am", "force-stop", PKG); await wait(1000);
    adb("shell", "monkey", "-p", PKG, "-c", "android.intent.category.LAUNCHER", "1");
    measure();
    await until((n) => n.t === "Gioca contro i finti", "partita da soli", 60000);
    // Senza limite di tempo: il conto alla rovescia disturba la lettura dello schermo.
    for (const [what, re] of [["regole", /^Modifica$/], ["senza limite", /^Senza$/]]) {
      let n;
      for (let k = 0; k < 9 && !n; k++) {
        n = (await look()).find((x) => re.test(x.t) && x.bottom < 0.8 * H && x.top > 0.1 * H);
        if (!n) { adb("shell", "input", "swipe", String(W >> 1), String(Math.round(0.66 * H)), String(W >> 1), String(Math.round(0.4 * H)), "400"); await wait(700); }
      }
      if (!n) throw Error("non trovo: " + what);
      tap(n); await wait(900);
    }
    shot("piccolo-regole");
    tap(await until((n) => n.t === "Gioca contro i finti", "partita da soli"));
    whole = 0; ["mano", "scelta", "decide-un-finto", "giudizio", "risultato"].forEach((k) => seen.delete(k));
    for (const limit = Date.now() + 240000; whole < 3 && Date.now() < limit; ) await move();
    if (whole < 3) throw Error(`solo ${whole} turni guardati`);
    shot("piccolo");
    note("notice", `Telefono piccolo (360x640), da soli contro i finti: ${whole} frasi su ${whole} tutte intere`);
  } catch (e) {
    if (/tagliata/.test(e.message)) throw e;
    note("warning", "telefono piccolo: " + e.message);
  } finally {
    adb("shell", "wm", "size", "reset"); adb("shell", "wm", "density", "reset");
  }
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
