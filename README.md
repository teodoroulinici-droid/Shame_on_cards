# Shame on Cards

App nativa (Expo / React Native) per giocare in 2-10, ognuno sul proprio telefono. Dal PC (e da iPhone) si gioca nel browser, nella stessa partita.
Se restate in uno la partita si ferma e aspetta: si può andare avanti con i giocatori finti, che allora giudicano a turno. Funziona anche da soli, dalla lobby.

## Ottenere l'APK per Android

**Con GitHub, senza computer:** carica questa cartella in un repository. A ogni modifica su `main`
parte "Crea APK" (scheda Actions). Quando finisce, scarica `shame-on-cards-apk` da lì.
L'APK pubblicato è firmato con la chiave privata nel segreto `FIRMA` (Settings > Secrets and variables > Actions).
Non va mai messa nel repository: senza quella chiave non si possono più pubblicare aggiornamenti.

**Con Expo:** `npm install`, poi `npx eas-cli build -p android --profile preview` (account Expo gratuito).

Dopo i test, la compilazione pubblica l'APK in Releases: `releases/latest/download/shame-on-cards.apk` è il link diretto. Gli inviti portano a https://teodoroulinici-droid.github.io/Shame_on_cards/ (cartella `sito`, pubblicata dal ramo `gh-pages`).

## Dal PC (e da iPhone), nel browser

La stessa app, esportata per il browser: https://teodoroulinici-droid.github.io/Shame_on_cards/gioca/
Ogni modifica su `main` viene provata con Chrome e WebKit sui server veri (`test/browser.mjs`) e poi pubblicata nel ramo `gh-pages`.
Cose solo del browser: `public/` (pagina e icone), i file `.web.ts` in `src`, `src/keys.ts` (tastiera), `src/screen.ts` (misure dello schermo).
Sul PC gioca una scheda sola alla volta (`src/tab.web.ts`).

## Provarla subito su Android o iPhone

`npm install`, `npx expo start`, poi inquadra il codice QR con l'app Expo Go.
Su iPhone, per installarla davvero serve un account sviluppatore Apple: `npx eas-cli build -p ios`.

## Dove mettere le mani

- `src/cards.ts`: mazzi e carte. Una riga per carta, `___` è lo spazio da riempire. Tutti devono avere la stessa versione.
- `src/engine.ts`: regole. Gira sul telefono (o PC) di chi ospita; se sparisce per 18-25 secondi subentra un altro, subito se chiude la pagina.
  `crowd()` fa entrare e uscire i finti, `lonely()` ferma la partita quando resta una persona sola, `auto()` fa giudicare i finti.
- `src/awards.ts`: premi di fine partita. `src/update.ts`: avviso di nuova versione (chiede a GitHub all'avvio).
- `src/session.ts`: collegamento tra i telefoni, tramite due server MQTT pubblici e gratuiti.
  Tutto è cifrato (`src/crypto.ts`, XChaCha20-Poly1305) con una chiave ricavata dal codice della stanza.
  I server vedono solo indirizzi IP, orari e dimensioni dei messaggi. Per un server vostro cambiate `SERVERS`.
  Il solito tavolo riusa lo stesso codice: chi arriva per primo lo apre, gli altri si siedono.
- `src/hand.tsx`: la mano di carte (tocco, trascinamento, carte nuove) e l'elenco completo. `src/table-screen.tsx`: il tavolo.
  La frase (`FitCard` in `src/ui.tsx`) sceglie da sola la misura del testo che sta intera nello schermo.
- `src/menu.tsx`: menu, regole spiegate e uscita. `src/lobby-screen.tsx`, `src/home-screen.tsx`: il resto delle schermate.
- `src/avatar.tsx`, `src/effects.tsx`, `src/sound.ts`: facce, reazioni e animazioni, suoni e voce.
- `modules/sfx`: riproduzione degli effetti su Android (SoundPool).
- `src/theme.ts`: colori e caratteri.
