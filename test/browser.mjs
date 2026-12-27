// Prova della versione per il browser: un PC (Chrome, tastiera) e un iPhone (WebKit, dito) entrano dalla pagina
// d'invito nella stanza di un bot e giocano fino in fondo; poi è il PC a ospitare. Sui server pubblici, come online.
import { fork } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import * as pw from "playwright";

const ROOT = path.resolve(process.argv[2]), SITE = "http://localhost:8099/Shame_on_cards/";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const note = (k, t) => console.log(`::${k}::${t.replace(/\n/g, " ").slice(0, 900)}`);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".jpg": "image/jpeg", ".wav": "audio/wav", ".ttf": "font/ttf", ".ico": "image/x-icon" };
const server = http.createServer((q, r) => {
  let f = path.join(ROOT, decodeURIComponent(new URL(q.url, SITE).pathname));
  if (f.endsWith(path.sep)) f += "index.html";
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { "content-type": TYPES[path.extname(f)] ?? "application/octet-stream" }).end(fs.readFileSync(f));
}).listen(8099);
fs.mkdirSync("schermate-browser", { recursive: true });

const bots = [];
const bot = (name, o = {}) => {
  const c = fork("bot.cjs", [], { env: { ...process.env, STORE: `/tmp/w-${name}.json`, BOT: JSON.stringify({ name, ...o }) } });
  c.on("message", (m) => { if (m.code) c.code = m.code; if (m.st) c.st = m.st; if (m.crash) note("error", `bot ${name}: ${m.crash}`); });
  bots.push(c);
  return c;
};
const until = async (f, what, ms = 60000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(150)) if (await f()) return;
  throw Error("non succede: " + what);
};
const browsers = [], errors = [];
const open = async (engine, name, options) => {
  const b = await pw[engine].launch(process.env.CHROME && engine === "chromium" ? { executablePath: process.env.CHROME } : {});
  browsers.push(b);
  const c = await b.newContext(options);
  await c.addInitScript(() => {
    window.__suoni = 0;
    const S = window.AudioBufferSourceNode?.prototype, go = S?.start;
    if (go) S.start = function (...a) { window.__suoni++; return go.apply(this, a); };
  });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`${name}: ${e}`));
  p.on("console", (m) => m.type() === "error" && !/fonts\.g|Failed to load resource|interactive-widget/.test(m.text()) && errors.push(`${name}: ${m.text()}`));
  p.nome = name;
  return p;
};
const button = (p, t) => p.getByRole("button", { name: t, exact: true });
const has = async (p, t) => (await button(p, t).count()) > 0;
const shot = (p, n) => p.screenshot({ path: `schermate-browser/${p.nome}-${n}.png` }).catch(() => {});
const seen = new Set();
const once = async (p, n) => { const k = p.nome + n; if (!seen.has(k)) { seen.add(k); await wait(500); await shot(p, n); } };

/** Una mossa, se tocca a questo giocatore. Il PC usa la tastiera, l'iPhone il dito. */
async function move(p, keys) {
  const pick = async () => (await has(p, "Scegli una carta")) || (await has(p, "Scegli 2 carte"));
  if (await pick()) {
    await once(p, "mano");
    const two = await has(p, "Scegli 2 carte");
    if (keys && (p.giocate ?? 0) % 2) {
      // Col mouse, prendendo la carta dal basso: è lì che prima scappava da sotto il puntatore.
      for (const i of two ? [2, 4] : [2]) {
        const b = await p.getByTestId("card").nth(i).boundingBox();
        await p.mouse.move(b.x + b.width * 0.4, b.y - 60); await p.mouse.move(b.x + b.width * 0.4, b.y + b.height * 0.93, { steps: 8 }); await wait(200);
        await p.mouse.down(); await wait(60); await p.mouse.up(); await wait(250);
      }
      await button(p, "Gioca").click();
    } else if (keys) { await p.keyboard.press("3"); if (two) await p.keyboard.press("4"); await wait(200); await p.keyboard.press("Enter"); }
    else { await p.getByTestId("card").nth(0).tap(); if (two) await p.getByTestId("card").nth(1).tap(); await wait(200); await button(p, "Gioca").tap(); }
    await wait(700);
    if (await pick()) throw Error(p.nome + ": la carta non parte");
    p.giocate = (p.giocate ?? 0) + 1;
  } else if (await p.locator("[data-testid=covered]:not([aria-disabled=true])").count()) {
    if (keys) await p.keyboard.press("Enter"); else await p.locator("[data-testid=covered]").first().tap();
    await wait(350);
  } else if (await has(p, "Scegli la migliore")) {
    if (keys) await p.keyboard.press("1"); else await p.getByTestId("reply").first().tap();
    await wait(250);
    await once(p, "giudizio");
    if (keys) await p.keyboard.press("Enter"); else await button(p, "Vince questa").tap();
    p.giudicate = (p.giudicate ?? 0) + 1;
    await wait(400);
  } else if (await p.getByRole("button", { name: /^Avanti/ }).count()) {
    await once(p, "pausa");
    if (keys) await p.keyboard.press("Enter"); else await p.getByRole("button", { name: /^Avanti/ }).tap().catch(() => {});
    await wait(300);
  }
}

try {
  const host = bot("Bot0", { sets: [{ t: "set", goal: 3, seconds: 0, twists: false }] });
  await until(() => host.code, "la stanza del bot");
  const invite = SITE + "#" + host.code.match(/.{4}/g).join("-");
  const pc = await open("chromium", "PC", { viewport: { width: 1366, height: 768 }, locale: "it-IT" });
  const players = [[pc, true]];
  const t0 = Date.now();
  await pc.goto(invite);
  await pc.getByRole("link", { name: "Entra dal PC" }).click();
  await pc.getByText("Invito ricevuto").waitFor();
  await pc.keyboard.type("PC"); // il nome ha già il cursore
  await pc.keyboard.press("Enter");
  await pc.getByText(/A tavola/).waitFor();
  await until(() => host.st?.names.includes("PC"), "il PC a tavola");
  note("notice", `PC (Chrome) a tavola dal link d'invito in ${Date.now() - t0} ms, server pubblici`);
  if (!process.env.SOLO) {
    const iphone = await open("webkit", "iPhone", { ...pw.devices["iPhone 14"], locale: "it-IT" });
    await iphone.goto(invite);
    await iphone.getByRole("link", { name: "Entra dal browser" }).tap();
    await iphone.getByText("Invito ricevuto").waitFor();
    await iphone.getByTestId("name").fill("iPhone");
    await button(iphone, "Entra nella stanza").tap();
    await until(() => host.st?.names.includes("iPhone"), "l'iPhone a tavola");
    note("notice", "iPhone (WebKit) a tavola dal link d'invito");
    players.push([iphone, false]);
  } else bot("Bot9", { code: host.code });
  await until(() => host.st.n === 3, "in tre");
  await shot(pc, "lobby");
  host.send({ start: 1 });
  await until(async () => { for (const [p, keys] of players) await move(p, keys); return host.st.ph === "end"; }, "la fine della partita", 480000);
  for (const [p] of players) { await p.getByText("Le frasi della vergogna").waitFor(); await wait(400); await shot(p, "fine"); }
  if (!pc.giocate) throw Error("il PC non ha mai giocato una carta");
  const suoni = await pc.evaluate(() => window.__suoni);
  if (suoni < 5) throw Error("sul PC sono partiti solo " + suoni + " suoni");
  note("notice", players.map(([p]) => `${p.nome}: ${p.giocate ?? 0} carte giocate, ${p.giudicate ?? 0} turni da giudice`).join("; ") + `; suoni sul PC: ${suoni}`);
  host.send({ leave: 1 });
  for (const [p] of players) await p.getByText(/ha chiusa/).waitFor();

  // Adesso ospita il PC, in due: i finti li aggiunge il gioco.
  await button(pc, "Crea una stanza").click();
  await pc.getByTestId("room-code").waitFor();
  const code = (await pc.getByTestId("room-code").innerText()).replace(/[^A-Z0-9]/g, "");
  const guest = bot("Ospite", { code });
  await button(pc, "Si comincia, con due finti").click({ timeout: 60000 });
  await until(async () => { await move(pc, true); if (await pc.getByTestId("own").count()) { await pc.getByTestId("own").fill("boh"); await pc.keyboard.press("Enter"); } if (await has(pc, "Vota questa")) await button(pc, "Vota questa").click(); return guest.st?.r >= 4; }, "quattro turni ospitati dal PC", 300000);
  note("notice", "Partita ospitata dal PC sui server pubblici: 4 turni regolari");

  // L'altro sparisce: pausa, poi avanti con i finti senza bloccarsi.
  guest.kill("SIGKILL");
  const gone = Date.now();
  await pc.getByText("Abbiamo perso Ospite").waitFor({ timeout: 60000 });
  const after = Math.round((Date.now() - gone) / 1000);
  await shot(pc, "rimasto-solo");
  await button(pc, "Vai avanti con i finti").click();
  const turno = async () => Number(((await pc.getByText(/^Turno \d+/).first().textContent({ timeout: 2000 }).catch(() => "")).match(/\d+/) || [])[0] || 0);
  const from = await turno();
  await until(async () => { await move(pc, true); if (await pc.getByTestId("own").count()) { await pc.getByTestId("own").fill("boh"); await pc.keyboard.press("Enter"); } return (await has(pc, "Rivincita")) || (await turno()) >= from + 5; }, "cinque turni con i finti", 240000);
  note("notice", `PC rimasto da solo: avvisato dopo ${after} s, poi altri 5 turni con i finti senza fermarsi`);
  if (errors.length) throw Error("errori in pagina: " + [...new Set(errors)].slice(0, 4).join(" / "));
} catch (e) {
  note("error", String(e.message));
  for (const b of browsers) for (const c of b.contexts()) for (const p of c.pages()) { await shot(p, "bloccato"); note("error", `${p.nome}: ${(await p.evaluate(() => document.body.innerText).catch(() => "")).slice(0, 400)}`); }
  if (errors.length) note("error", errors.slice(0, 4).join(" / "));
  process.exitCode = 1;
} finally {
  bots.forEach((b) => b.kill());
  for (const b of browsers) await b.close().catch(() => {});
  server.close();
}
process.exit();
