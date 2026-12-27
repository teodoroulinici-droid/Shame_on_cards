import { LinearGradient } from "expo-linear-gradient";
import { ComponentRef, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, KeyboardAvoidingView, LayoutChangeEvent, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "./avatar";
import { ask, blanks } from "./cards";
import { Confetti, Flip, LastCall, ReactionBar, ReactionLayer, TimeBar } from "./effects";
import { Crown, Logo, Pop, Rays, Splash } from "./fx";
import { awards } from "./awards";
import { answerText, canSwap, canToss, enoughCards, isStock, JUDGE_MS, RESULT_SECONDS, Special, State, wanted } from "./engine";
import { AllCards, Hand, ordered } from "./hand";
import { Keys, useKeys } from "./keys";
import { Lobby } from "./lobby-screen";
import { confirmLeave, Menu } from "./menu";
import { useAwake, useScreen, WEB } from "./screen";
import { learned, leave, send, session, stretch, useSession } from "./session";
import { copies, shareText } from "./share";
import { buzz, hush, play, say } from "./sound";
import { C, F, FOIL } from "./theme";
import { Button, Enter, Filled, Fit, FitCard, Panel, QuestionCard, sentence, T, tap, Title } from "./ui";

const TWIST: Record<Exclude<Special, "none">, [string, string]> = {
  double: ["Doppio o niente", "Questo turno vale 2 punti."],
  all: ["Tutti giudici", "Giocate tutti, poi si vota insieme."],
  write: ["Scrivila tu", "Niente carte: la risposta la inventate voi."],
};
/** Misure della frase, dalla più comoda alla più stretta. */
const FITS = (wide: boolean, k: number): Fit[] => (wide
  ? [27, 24, 21].map((f): Fit => ({ font: f * k, width: 620 * k })).concat([{ font: 21, width: 620 * k, tight: true }, { font: 18, width: 620 * k, tight: true }, { font: 16, width: 620 * k, tight: true }])
  : [{ font: 21, width: 300 }, { font: 20, width: 340 }, { font: 18, width: 340 }, { font: 18, width: 400, tight: true }, { font: 16.5, width: 400, tight: true }, { font: 15, width: 400, tight: true }]);
const WAITING = [
  "Gli altri stanno scegliendo come farsi disprezzare.",
  "Il tempo passa. Per tutti, purtroppo.",
  "Qualcuno sta leggendo le carte ad alta voce. Fate finta di niente.",
  "Pazienza. È una virtù, come la rassegnazione.",
  "Sembra una riunione, ma con meno danni.",
  "Nessuna fretta. La fine arriva comunque.",
];

/** "Il Caso" dentro una frase: "ha vinto il Caso", "battuti dalla Sfiga". */
const by = (name: string, from = false) => (from ? (name.startsWith("La ") ? "alla " : "al ") + name.slice(3) : name[0].toLowerCase() + name.slice(1));

export function TableScreen() {
  useAwake();
  const { state: s, me, notice: trouble, toast } = useSession();
  const notice = trouble || toast;
  const inset = useSafeAreaInsets();
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      confirmLeave(session().state, session().me);
      return true;
    });
    return () => sub.remove();
  }, []);
  useKeys({ Escape: menu ? undefined : () => setMenu(true) });

  // Suoni ai cambi di fase, una volta sola.
  const step = s ? s.phase + s.round : "";
  const before = useRef("");
  const lastRound = useRef(0);
  useEffect(() => {
    if (!s || before.current === step) return;
    const first = !before.current;
    const dealt = s.round !== lastRound.current; // da soli, quando si giudica, il turno comincia già dalle risposte
    before.current = step;
    lastRound.current = s.round;
    if (first) return;
    if (s.phase === "play" || (s.phase === "judge" && dealt)) { hush(); play(s.special === "none" ? "deal" : "twist"); buzz("warn"); }
    if (s.phase === "result") {
      const won = s.winner === me.id;
      const ghost = s.players.find((p) => p.id === s.winner)?.bot;
      const burnt = s.bets.includes(me.id) && !won;
      play(ghost || burnt ? "lose" : won ? "win" : "point");
      buzz(won ? "good" : "light");
    }
    if (s.phase === "end") play("final");
  }, [step, s, me.id]);

  const mine = s?.players.find((p) => p.id === me.id);
  // Chi ha aperto un'altra scheda vede dal titolo quando tocca a lui.
  const turn = !!s && !!mine && ((s.phase === "play" && s.judge !== me.id && !s.played[me.id]) || (s.phase === "judge" && (s.special === "all" ? s.votes[me.id] === undefined : s.judge === me.id)));
  useEffect(() => {
    if (!WEB) return;
    document.title = turn ? "Tocca a te" : "Shame on Cards";
    return () => { document.title = "Shame on Cards"; };
  }, [turn]);
  if (!s || !mine) {
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: 16, gap: 16, width: "100%", maxWidth: 520, alignSelf: "center" }}>
        <Panel style={{ alignItems: "center" }}>
          <View><Avatar face={me.face} size={76} /></View>
          <Title style={{ textAlign: "center" }}>{s ? "Sto prendendo posto…" : me.host ? "Guardo chi c'è…" : "Cerco la stanza…"}</Title>
          <T style={{ textAlign: "center" }}>{notice || (s && s.players.length >= 10 ? "Il tavolo è pieno: ci stanno al massimo 10 giocatori." : me.host ? "Se il tavolo è già aperto ti siedi, altrimenti lo apri tu." : "Un attimo.")}</T>
        </Panel>
        <Button label="Torna indietro" onPress={() => leave()} />
      </View>
    );
  }
  return (
    <View style={{ flex: 1, paddingTop: inset.top }}>
      {notice ? <View accessibilityLiveRegion="polite" style={{ backgroundColor: "#3B2A86", padding: 10 }}><T style={{ textAlign: "center", fontSize: 14, lineHeight: 19 }}>{notice}</T></View> : null}
      <Top s={s} meId={me.id} openMenu={() => setMenu(true)} />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>{s.pause ? <Alone s={s} who={s.pause.who} me={me} /> : <Table key={step} s={s} />}</KeyboardAvoidingView>
      {s.phase === "play" && s.special !== "none" ? (
        <Splash key={"x" + s.round}>
          <Logo size={110} color={C.lime} />
          <Title size={38} style={{ color: C.lime, textAlign: "center" }}>{TWIST[s.special][0]}</Title>
          <T kind="mid" style={{ textAlign: "center", fontSize: 18, lineHeight: 25 }}>{TWIST[s.special][1]}</T>
        </Splash>
      ) : null}
      {s.phase === "result" ? <ReactionLayer /> : null}
      {s.phase === "end" || (s.phase === "result" && s.winner === me.id) ? <Confetti key={step} /> : null}
      {menu ? <Menu s={s} host={me.host} close={() => setMenu(false)} /> : null}
    </View>
  );
}

/** Rimasti in uno: tutto fermo. Si aspetta, si va avanti con i finti o si chiude. */
function Alone({ s, who, me }: { s: State; who: string; me: { id: string; host: boolean } }) {
  return (
    <View style={{ flex: 1, justifyContent: "center", padding: 16, width: "100%", maxWidth: 520, alignSelf: "center" }}>
      <Panel style={{ alignItems: "center" }}>
        <View><Logo size={84} /></View>
        <Title style={{ textAlign: "center" }}>{who ? `Abbiamo perso ${who}` : "Al tavolo ci sei solo tu"}</Title>
        <T style={{ textAlign: "center" }}>La partita è ferma e il tempo non scorre: se {who || "qualcuno"} torna, si riprende da qui. Oppure vai avanti con i finti: si fa a turno, giudicano anche loro.</T>
        <Button main label="Vai avanti con i finti" onPress={() => send({ t: "solo" })} style={{ alignSelf: "stretch", minHeight: 56 }} />
        <Button label="Chiudi la stanza" onPress={() => confirmLeave(s, me)} style={{ alignSelf: "stretch" }} />
      </Panel>
    </View>
  );
}

function Top({ s, meId, openMenu }: { s: State; meId: string; openMenu: () => void }) {
  const { ends } = useSession();
  const { wide, tiny, k } = useScreen();
  const inGame = s.phase !== "lobby" && s.phase !== "end";
  const slim = tiny && inGame; // una riga sola: giocatori e menu
  const busy = s.phase === "play";
  const title = (
    <View style={wide ? { width: 230 } : { flex: 1 }}>
      <Title size={18}>Shame on Cards</Title>
      {inGame ? <T style={{ fontSize: 14, lineHeight: 19, color: s.special === "none" ? C.dim : C.lime }}>Turno {s.round}{s.special === "none" ? `, si vince a ${s.goal}` : `: ${TWIST[s.special][0].toLowerCase()}`}</T> : null}
    </View>
  );
  const button = (
    <Pressable testID="menu" accessibilityRole="button" accessibilityLabel="Menu" onPress={() => { tap(); openMenu(); }} style={{ width: 46, height: 46, borderRadius: 15, backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, alignItems: "center", justifyContent: "center", gap: 4 }}>
      {[0, 1, 2].map((i) => <View key={i} style={{ width: 18, height: 2, borderRadius: 1, backgroundColor: C.ink }} />)}
    </Pressable>
  );
  const seats = inGame ? (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={wide ? { flexGrow: 0, maxWidth: "100%" } : { marginLeft: -16, marginRight: slim ? 0 : -16, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 5, gap: 10 }}>
      {s.players.map((p) => {
        const judge = p.id === s.judge;
        const done = busy && !!s.played[p.id];
        return (
          <View key={p.id} testID="player" accessible accessibilityLabel={`${p.name}, ${p.score} punti${judge ? ", giudice" : done ? ", ha giocato" : ""}`} style={{ width: 58, alignItems: "center", opacity: !p.on ? 0.35 : busy && !judge && !done ? 0.6 : 1 }}>
            <View>
              <Avatar face={p.face} bot={p.bot} size={42} />
              <View style={{ position: "absolute", right: -7, top: -3 }}><Pop value={p.score}><View style={{ minWidth: 21, height: 21, borderRadius: 11, paddingHorizontal: 5, backgroundColor: judge ? C.lime : done ? C.violet : "#3A3A4A", alignItems: "center", justifyContent: "center" }}>
                <T kind="bold" style={{ fontSize: 13, lineHeight: 17, color: judge ? C.text : C.ink }}>{p.score}</T>
              </View></Pop></View>
            </View>
            <T style={{ fontSize: 13, lineHeight: 17, textAlign: "center", color: judge ? C.lime : p.id === meId ? C.ink : C.dim }}>{judge ? "Giudice" : p.id === meId ? "Tu" : p.name.length > 8 ? p.name.slice(0, 7) + "…" : p.name}</T>
          </View>
        );
      })}
    </ScrollView>
  ) : null;
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: wide ? 12 : 6, paddingBottom: 8, gap: 8, width: "100%", maxWidth: wide ? 1200 * (inGame ? k : 1) + 32 : 620, alignSelf: "center" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        {slim ? <View style={{ flex: 1 }}>{seats}</View> : title}
        {wide ? <View style={{ flex: 1, alignItems: "center" }}>{seats}</View> : null}
        {wide ? <View style={{ width: 230, alignItems: "flex-end" }}>{button}</View> : button}
      </View>
      {wide || slim ? null : seats}
      <View style={{ width: "100%", maxWidth: 620, alignSelf: "center" }}>
        {busy && s.seconds && !s.pause ? <TimeBar key={s.round} until={ends} total={s.seconds} alarm={s.judge !== meId && !s.played[meId]} /> : null}
        {s.phase === "judge" && s.api && !s.pause ? <LastCall key={"j" + s.round} until={s.players.find((p) => p.id === s.judge)?.bot ? 0 : ends} alarm={s.judge === meId || (s.special === "all" && s.votes[meId] === undefined)} /> : null}
      </View>
    </View>
  );
}

const Pill = ({ label, testID, onPress }: { label: string; testID: string; onPress: () => void }) => (
  <Pressable testID={testID} accessibilityRole="button" onPress={() => { tap(); onPress(); }} style={st.bet}><T kind="bold" style={{ fontSize: 14, lineHeight: 19 }}>{label}</T></Pressable>
);
function Flag({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable testID="flag" accessibilityRole="button" aria-selected={on} onPress={() => { tap(); onPress(); }} hitSlop={6} style={[st.flag, on ? { backgroundColor: "#4A1530", borderColor: C.pink } : null]}>
      <T kind="mid" style={{ fontSize: 14, lineHeight: 18, color: on ? C.pink : C.dim }}>{label}</T>
    </Pressable>
  );
}
function NextButton({ until, onPress }: { until: number; onPress: () => void }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  return <Button main label={`Avanti (${Math.max(0, Math.min(RESULT_SECONDS, Math.ceil((until - now) / 1000)))})`} onPress={onPress} style={{ flex: 1 }} />;
}

function Table({ s }: { s: State }) {
  const { me, ends, acked, tips } = useSession();
  const inset = useSafeAreaInsets();
  const { width, height, wide, low, tiny, k } = useScreen();
  const press = wide ? "Clicca" : "Tocca";
  const keys: Keys = {}; // tasti rapidi di questo momento della partita
  const [picked, setPicked] = useState<number[]>([]);
  const [best, setBest] = useState(-1);
  const [bet, setBet] = useState(false);
  const [own, setOwn] = useState("");
  // Risposta immediata al tocco: poi si aspetta che chi ospita confermi la mossa numero "sent".
  const [sent, setSent] = useState(0);
  const busy = sent > acked;
  const [launch, setLaunch] = useState(false);
  const [armed, setArmed] = useState(false);
  const [gone, setGone] = useState<{ cards: number[]; q: number }>({ cards: [], q: 0 });
  const [copied, setCopied] = useState(false);
  const [all, setAll] = useState(false); // elenco completo delle carte
  const [focus, setFocus] = useState<number>();
  const [turned, setTurned] = useState<number[]>([]); // scoperte da me, prima ancora che lo sappiano gli altri
  useEffect(() => {
    if (!launch || busy) return;
    const t = setTimeout(() => setLaunch(false), 900); // confermata ma non accettata: la carta torna in mano
    return () => clearTimeout(t);
  }, [launch, busy]);
  const [sizes, setSizes] = useState({ view: 0, twist: 0, wait: 0 }); // altezze vere, per far stare la frase
  const size = (k: keyof typeof sizes) => (e: LayoutChangeEvent) => { const h = Math.floor(e.nativeEvent.layout.height); setSizes((o) => (o[k] === h ? o : { ...o, [k]: h })); };
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const spots = useRef<Record<number, number>>({});
  const wait = useMemo(() => WAITING[Math.floor(Math.random() * WAITING.length)], []);
  const mine = s.players.find((p) => p.id === me.id)!;
  const who = (id: string | null) => s.players.find((p) => p.id === id)?.name ?? "Qualcuno";
  const inside = (id: string) => (s.players.find((p) => p.id === id)?.bot ? by(who(id)) : who(id)); // dentro una frase: "fai ridere il Caso"
  const dummy = !!s.players.find((p) => p.id === s.judge)?.bot; // giudica un finto: le carte le scopre chi vuole
  const text = (cards: number[] = []) => cards.map((c) => answerText(s, c));
  const judge = s.judge === me.id;
  const vote = s.special === "all";
  const write = s.special === "write";
  const q = ask(s.question, s.star);
  const need = blanks(q);
  const round = s.round;
  const sel = picked.filter((c) => mine.hand.includes(c));
  const take = (c: number) => (sel.includes(c) ? sel : need === 1 ? [c] : sel.length < need ? [...sel, c] : sel);
  const choose = (c: number) => { play("select"); setPicked(sel.includes(c) ? sel.filter((x) => x !== c) : take(c)); };
  const opened = judge || dummy ? [...s.open, ...turned.filter((i) => !s.open.includes(i))] : s.open;
  const allOpen = opened.length === s.order.length;
  const lastOpen = opened.at(-1);
  // Il giudice che legge non deve essere sorpreso dal tempo: ogni suo tocco lo fa ripartire.
  const awake = (i: number) => {
    if (!s.api && opened.includes(i)) return; // le versioni vecchie non sanno che farsene
    send({ t: "open", i });
    if (s.api) stretch(JUDGE_MS);
  };

  // Ogni carta scoperta: suono, voce sul telefono del giudice e scorrimento per tutti.
  const shown = useRef(opened.length);
  useEffect(() => {
    if (s.phase !== "judge" || opened.length <= shown.current || lastOpen === undefined) return;
    shown.current = opened.length;
    play("reveal");
    if (judge) say(sentence(q, text(s.played[s.order[lastOpen]])));
    if (!wide) scroll.current?.scrollTo({ y: Math.max(0, (spots.current[lastOpen] ?? 0) - 60), animated: true });
  });
  // Sul monitor le risposte si stendono sul tavolo, sul telefono fanno la fila.
  const room = Math.min(1200 * k, width - 32);
  const spread = (n: number) => (n === 1 ? 1 : n === 2 || n === 4 || room < 1100 ? 2 : 3);
  const lay = (n: number, list: ReactNode) => (wide ? <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 14 }}>{list}</View> : list);
  const slot = (n: number) => (wide ? { width: Math.min(620 * k, Math.floor((room - 14 * (spread(n) - 1)) / spread(n))) } : null);
  const flat = wide ? { minHeight: 96 * k, justifyContent: "center" as const } : null; // coperte e scoperte alte uguali: niente balla mentre si girano
  const replyText = [st.replyText, wide ? { fontSize: 18 * k, lineHeight: 25 * k } : null];

  let body = null;
  let dock = null;
  let bar = null;

  if (s.phase === "lobby") {
    const humans = s.players.filter((p) => p.on && !p.bot).length;
    const asked = s.players.filter((p) => p.bot).length;
    const bots = wanted(humans, asked); // in pochi i finti entrano da soli
    body = <Lobby s={s} host={me.host} meId={me.id} face={me.face} />;
    if (me.host) bar = <Button main={humans > 1} label={humans < 2 ? "Gioca contro i finti" : bots > asked ? "Si comincia, con due finti" : "Si comincia"} disabled={!enoughCards(s, humans + bots)} onPress={() => send({ t: "start" })} style={{ flex: 1, minHeight: 56 }} />;
  } else if (s.phase === "end") {
    const rank = [...s.players].sort((a, b) => b.score - a.score);
    const tie = rank.length > 1 && rank[1].score === rank[0].score;
    const top = rank[0];
    const prizes = awards(s);
    const series = s.players.reduce((n, p) => n + (p.won ?? 0), 0); // partite già decise a questo tavolo
    const lines = s.history.map((h) => ({ ...h, line: sentence(ask(h.q, h.star), text(h.cards)) }));
    const proof = "Shame on Cards, le frasi della vergogna:\n\n" + lines.map((h) => `• ${h.line} (${h.name})`).join("\n") + (prizes.length ? "\n\nPremi della critica:\n" + prizes.map((a) => `• ${a.title}: ${a.who} (${a.why})`).join("\n") : "");
    const column = wide ? { flex: 1, maxWidth: 480 } : null;
    body = (
      <View style={wide ? { flexDirection: "row", justifyContent: "center", alignItems: "flex-start", gap: 14 } : { gap: 14 }}>
        <Panel style={[{ alignItems: "center" }, column]}>
          <Rays size={210} color={top.bot ? "#A9A9B8" : "#FFD27A"}>{top.bot ? null : <View style={{ marginBottom: -10, zIndex: 1 }}><Crown size={50} /></View>}<Avatar face={top.face} bot={top.bot} size={92} /></Rays>
          <Title size={25} style={{ textAlign: "center" }}>{tie ? "Pareggio in cima" : top.bot ? `Ha vinto ${by(top.name)}. Vergogna${s.solo ? "ti" : "tevi"}.` : top.name + " ha il gusto peggiore"}</Title>
          {s.dry ? <T style={{ textAlign: "center" }}>Le carte sono finite, quindi si chiude qui: niente ripetizioni.</T> : null}
          <View style={{ alignSelf: "stretch", gap: 10, marginTop: 6 }}>
            {rank.map((p, i) => (
              <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Avatar face={p.face} bot={p.bot} size={36} />
                <View style={{ flex: 1, gap: 5 }}>
                  <T kind="bold" style={{ lineHeight: 19, color: i ? C.ink : C.lime }}>{p.name}{p.won && series > 1 ? <T style={{ fontSize: 14, lineHeight: 19, color: C.dim }}>{"  "}{p.won === 1 ? "1 partita vinta stasera" : `${p.won} partite vinte stasera`}</T> : null}</T>
                  <View style={{ height: 6, borderRadius: 3, width: `${Math.max(3, (p.score / Math.max(1, top.score)) * 100)}%`, backgroundColor: i ? C.violet : C.lime }} />
                </View>
                <Title size={20}>{p.score}</Title>
              </View>
            ))}
          </View>
        </Panel>
        {prizes.length ? (
          <Panel style={column}>
            <Title>Premi della critica</Title>
            {prizes.map((a) => (
              <View key={a.title} style={{ borderTopWidth: 1, borderColor: C.line, paddingTop: 10 }}>
                <T style={{ color: C.dim, fontSize: 14, lineHeight: 20 }}>{a.title}</T>
                <T kind="bold" style={{ fontSize: 18 }}>{a.who}</T>
                <T style={{ color: C.dim, fontSize: 14, lineHeight: 20 }}>{a.why}</T>
              </View>
            ))}
          </Panel>
        ) : null}
        {lines.length ? (
          <Panel style={column}>
            <Title>Le frasi della vergogna</Title>
            {lines.map((h, i) => <View key={i} style={{ borderTopWidth: 1, borderColor: C.line, paddingTop: 10 }}><T kind="mid">{h.line}</T><T style={{ color: C.dim, fontSize: 14, lineHeight: 20 }}>{h.name}</T></View>)}
            <Button label={copied ? "Copiate negli appunti" : copies ? "Copia le prove" : "Condividi le prove"} onPress={() => void shareText(proof).then((ok) => ok && setCopied(true))} />
          </Panel>
        ) : null}
      </View>
    );
    bar = me.host ? (
      <>
        <Button main label="Rivincita" onPress={() => send({ t: "again", go: true })} style={{ flex: 3, minHeight: 56 }} />
        <Button label="Regole" onPress={() => send({ t: "again" })} style={{ flex: 2, minHeight: 56 }} />
      </>
    ) : <T style={{ flex: 1, textAlign: "center", color: C.dim }}>{who(s.host)} può far partire la rivincita.</T>;
  } else if (s.phase === "play") {
    const played = s.played[me.id];
    const waiting = judge || played;
    const back = () => { play("flip"); setPicked([]); setLaunch(false); setBet(false); send({ t: "unplay", round }); };
    const missing = s.players.filter((p) => p.on && p.id !== s.judge && !s.played[p.id]).length;
    // La frase si misura sulle risposte più lunghe in mano: qualunque carta si scelga, ci sta.
    const worst = judge ? [] : played ? text(played) : write ? [own.length > 40 ? own : "una risposta lunga quanto basta a far danno"] : text(mine.hand).sort((a, b) => b.length - a.length).slice(0, need);
    body = (
      <View style={{ flexGrow: 1, justifyContent: "center", gap: 16 }}>
        {s.special !== "none" && !low ? ( // sugli schermi bassi basta l'annuncio a inizio turno: il posto serve alla frase
          <View onLayout={size("twist")} style={st.twist}>
            <Title size={18} style={{ color: C.lime, textAlign: "center" }}>{TWIST[s.special][0]}</Title>
            <T style={{ textAlign: "center", fontSize: 14, lineHeight: 19 }}>{TWIST[s.special][1]}</T>
          </View>
        ) : null}
        {armed ? <View pointerEvents="none" style={st.drop}><T kind="bold" style={{ color: C.text, fontSize: 15, lineHeight: 20 }}>{take(sel[0]).length < need ? "Lascia: sarà la prima" : "Lascia e la giochi"}</T></View> : null}
        <FitCard kind={waiting ? "wait" : "play"} sizes={FITS(wide, k)} height={wide ? 190 * k : waiting ? 230 : 190} worst={sentence(q, worst)}
          room={sizes.view && sizes.view - 30 - (sizes.twist ? sizes.twist + 16 : 0) - (waiting ? sizes.wait + 16 : 0)}
        ><Filled question={q} cards={judge ? [] : write && !played ? (own.trim() ? [own.trim()] : []) : text(played ?? sel)} /></FitCard>
        {waiting ? (
          <View onLayout={size("wait")} style={{ gap: 14 }}>
            <Title size={20} style={{ textAlign: "center" }}>{judge ? "Stavolta giudichi tu" : write ? "Risposta consegnata" : "Carta giocata"}</Title>
            <T style={{ textAlign: "center", color: C.dim }}>{missing === 1 ? "Ne manca solo uno. Sapete chi è." : `Ne mancano ${missing}. ${wait}`}</T>
            {played && write && s.api ? <Button label="Riscrivila" onPress={back} style={{ alignSelf: "center", paddingHorizontal: 22 }} /> : null}
          </View>
        ) : null}
      </View>
    );
    if (waiting && !write) dock = (
      <View style={[st.foot, { paddingBottom: inset.bottom + 16 }]}>
        {played && s.api ? <Pill testID="unplay" label={need > 1 ? "Riprendi le carte" : "Riprendi la carta"} onPress={back} /> : null}
        <Pill testID="all" label="Guarda le tue carte" onPress={() => setAll(true)} />
      </View>
    );
    if (!waiting) {
      const go = (cards: number[]) => {
        learned();
        setSent(send(write ? { t: "write", text: own, round, bet } : { t: "play", cards, round, bet }));
      };
      const ready = write ? own.trim().length > 0 : sel.length === need;
      const toss = !write && sel.length === 1 && canToss(s, mine);
      const wager = mine.score > 0 ? (
        <Pressable testID="bet" accessibilityRole="switch" aria-checked={bet} onPress={() => { tap(); setBet(!bet); }} style={[st.bet, bet ? st.betOn : null]}>
          <T kind="bold" style={{ fontSize: 14, lineHeight: 19, color: bet ? C.text : C.ink }}>{bet ? "Scommesso 1 punto" : "Scommetti 1 punto"}</T>
        </Pressable>
      ) : null;
      const regret = !write && !busy && !!mine.undo && mine.hand.includes(mine.undo.got);
      const crowded = !!wager || regret;
      const label = write ? "Scrivi la tua risposta" : need > 1 ? "Scegli 2 carte, in ordine" : vote ? "Fai ridere tutti" : tiny && s.special === "double" ? "Turno da 2 punti" : `Fai ridere ${inside(s.judge)}`;
      const line = (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: crowded || !(wide || write) ? "space-between" : "center", gap: 10, paddingHorizontal: 16, width: "100%", maxWidth: 620, alignSelf: "center" }}>
          {regret ? (
            <Pressable testID="undo" accessibilityRole="button" accessibilityLabel={"Annulla lo scarto di " + answerText(s, mine.undo!.out)} onPress={() => { tap(); play("flip"); setPicked([]); send({ t: "untoss", round }); }} style={[st.bet, { borderColor: C.violet, flexShrink: 1 }]}>
              <T kind="bold" style={{ fontSize: 14, lineHeight: 19 }}>Annulla scarto</T>
            </Pressable>
          ) : null}
          {regret && wager ? null : <T kind="mid" style={{ flexShrink: 1, fontSize: 15, lineHeight: 20, color: C.dim }}>{label}</T>}
          {wager}
          {wide || write ? null : crowded ? (
            <Pressable testID="all" accessibilityRole="button" accessibilityLabel="Vedi tutte le carte insieme" onPress={() => { tap(); setAll(true); }} style={[st.bet, { width: 42, paddingHorizontal: 0, alignItems: "center" }]}>
              <View style={{ width: 17, height: 17, flexDirection: "row", flexWrap: "wrap", gap: 3 }}>{[0, 1, 2, 3].map((i) => <View key={i} style={{ width: 7, height: 7, borderRadius: 2, backgroundColor: C.ink }} />)}</View>
            </Pressable>
          ) : <Pill testID="all" label="Vedi tutte" onPress={() => setAll(true)} />}
        </View>
      );
      if (!write) ordered(s, mine).filter((c) => mine.hand.includes(c)).forEach((c, i) => { keys[i + 1] = () => choose(c); });
      dock = write ? (
        <View style={{ gap: 10, paddingVertical: 12, width: "100%", maxWidth: 652, alignSelf: "center" }}>
          {line}
          <TextInput testID="own" autoFocus={wide} blurOnSubmit={WEB || undefined} onSubmitEditing={WEB ? () => own.trim() && go([]) : undefined} accessibilityLabel="La tua risposta" value={own} onChangeText={setOwn} maxLength={80} multiline placeholder="Es. Il segreto di zia Pina" placeholderTextColor="#8A8A9A" style={{ marginHorizontal: 16, minHeight: 76, maxHeight: 120, borderWidth: 1, borderColor: C.violet, borderRadius: 16, padding: 14, backgroundColor: "#0E0E15", color: C.ink, fontFamily: F.mid, fontSize: 18, textAlignVertical: "top" }} />
        </View>
      ) : (
        <View>
          {line}
          {tips < 3 && !low ? <T style={{ textAlign: "center", fontSize: 13, lineHeight: 18, color: C.dim, paddingHorizontal: 16 }}>{wide && WEB ? "Puoi anche trascinarla in su, oppure usare i numeri e Invio." : "Puoi anche trascinarla in su e lasciarla."}</T> : null}
          <Hand s={s} mine={mine} sel={sel} need={need} gone={gone.q > acked ? gone.cards : []} launch={launch} focus={focus} onArm={setArmed} onChoose={choose}
            onGrab={(c) => { play("select"); setPicked(take(c)); }}
            completes={(c) => { const full = take(c).length === need && take(c).includes(c); if (full) { play("flip"); setLaunch(true); } return full; }}
            onFling={(c) => go(take(c))} />
        </View>
      );
      const free = !busy && !launch;
      const drop = (cards: number[], a: Parameters<typeof send>[0]) => { setPicked([]); setGone({ cards, q: send(a) }); };
      const commit = () => {
        play("flip");
        if (write) return go([]);
        setLaunch(true);
        setTimeout(() => go(sel), 170); // il tempo di vederla volare via
      };
      if (ready && free) keys.Enter = commit;
      bar = (
        <>
          <Button main disabled={!ready || !free} label={!free ? "La sto calando…" : ready ? "Gioca" : write ? "Scrivi qualcosa" : need > 1 ? "Scegli 2 carte" : "Scegli una carta"} onPress={commit} style={{ flex: 3, minHeight: 56 }} />
          {toss && free ? <Button label="Scarta" onPress={() => { play("flip"); drop(sel, { t: "toss", card: sel[0], round }); }} style={{ flex: 2, minHeight: 56, paddingHorizontal: 6 }} /> : !write && mine.swap && canSwap(s) && free ? <Button label="Cambia mano" onPress={() => { play("deal"); drop(mine.hand, { t: "swap", round }); }} style={{ flex: 2, minHeight: 56, paddingHorizontal: 6 }} /> : null}
        </>
      );
    }
  } else if (s.phase === "judge") {
    const voted = s.votes[me.id] !== undefined;
    const missing = s.players.filter((p) => p.on && !p.bot && s.votes[p.id] === undefined).length;
    body = (
      <>
        <QuestionCard width={wide ? 620 * k : 460} height={110} font={wide ? 21 * k : 18}><Filled question={q} /></QuestionCard>
        <T kind="mid" style={{ textAlign: "center" }}>{vote ? (voted ? (missing === 1 ? "Voto dato. Ne manca uno." : `Voto dato. Ne mancano ${missing}.`) : "Votate la migliore. La vostra non vale.") : judge ? press + (allOpen ? " la risposta che merita il punto" : " le carte per scoprirle") : dummy ? (allOpen ? `Decide ${inside(s.judge)}. A occhi chiusi, come sempre.` : `${press} le carte per scoprirle. Poi decide ${inside(s.judge)}.`) : who(s.judge) + (allOpen ? " sta decidendo" : " sta scoprendo le carte")}</T>
        {lay(s.order.length, s.order.map((id, i) => {
          const open = opened.includes(i);
          const can = vote ? !voted && id !== me.id : judge || (dummy && !open);
          const touch = () => {
            tap();
            if (!open) { setTurned([...turned, i]); return dummy ? void send({ t: "open", i }) : awake(i); }
            // Prima di averle viste tutte, ritoccare una carta la fa rileggere.
            if (!vote && !allOpen) { say(sentence(q, text(s.played[id]))); return awake(i); }
            play("select");
            setBest(i);
            if (judge) awake(i);
          };
          if (can) keys[i + 1] = touch;
          if ((judge || dummy) && !open) keys.Enter ??= touch; // Invio scopre la prossima
          return (
            <View key={id} style={slot(s.order.length)} onLayout={(e) => { spots.current[i] = e.nativeEvent.layout.y; }}>
              <Pressable testID={open ? "reply" : "covered"} accessibilityRole="button" aria-disabled={!can} aria-selected={best === i} disabled={!can} onPress={touch}>
                <Flip
                  open={open}
                  back={<View style={[st.reply, st.covered, wide ? { minHeight: 96 * k } : null]}><Logo size={38} color={can ? "#C5A6FF" : "#6E5FA0"} tongue={can ? "#FF4D8D" : "#7A3558"} /><T kind="bold">{can ? press + " per scoprire" : "Carta coperta"}</T><View style={{ width: 38 }} /></View>}
                  front={
                    <LinearGradient colors={best === i ? FOIL : ["#F4F4F8", "#F4F4F8"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[st.reply, flat, best === i ? st.best : null]}>
                      <T kind="mid" style={replyText}><Filled question={q} cards={text(s.played[id])} /></T>
                      {vote && id === me.id ? <T style={{ color: "#5B5B6B", fontSize: 14, lineHeight: 19 }}>La tua</T> : null}
                    </LinearGradient>
                  }
                />
              </Pressable>
            </View>
          );
        }))}
      </>
    );
    if (!judge && !vote) dock = <View style={[st.foot, { paddingBottom: inset.bottom + 16 }]}><Pill testID="all" label="Guarda le tue carte" onPress={() => setAll(true)} /></View>;
    if (judge && !allOpen) bar = <Button main disabled label="Scoprile tutte" onPress={() => {}} style={{ flex: 1, minHeight: 56 }} />;
    else if (vote ? !voted : judge) {
      const decide = () => setSent(send({ t: vote ? "vote" : "pick", i: best, round }));
      if (best >= 0 && !busy) keys.Enter = decide;
      bar = <Button main disabled={best < 0 || busy} label={best < 0 ? "Scegli la migliore" : vote ? "Vota questa" : "Vince questa"} onPress={decide} style={{ flex: 1, minHeight: 56 }} />;
    }
  } else {
    const w = s.players.find((p) => p.id === s.winner);
    const points = s.gain === 1 ? "il punto" : `${s.gain} punti`;
    const broke = s.bets.filter((id) => id !== s.winner);
    const flag = (id: string) => (s.played[id] ?? []).filter(isStock).map((card, k, l) => {
      const on = s.bad.includes(card);
      return <Flag key={card} on={on} label={on ? "Bocciata, non esce più" : l.length > 1 ? `Boccia la ${k + 1}ª carta` : "Questa fa schifo"} onPress={() => send({ t: "bad", card, on: !on })} />;
    });
    const badQ = s.badQ.includes(s.question);
    body = (
      <>
        <QuestionCard width={wide ? 620 * k : 460} height={140} font={wide ? 24 * k : 21}><Filled question={q} cards={text(s.played[s.winner ?? ""])} /></QuestionCard>
        <View style={{ alignItems: "center", gap: 8 }}>
          {w ? <Rays size={150} color={w.bot ? "#A9A9B8" : "#FFD27A"}>{w.bot ? null : <View style={{ marginBottom: -7, zIndex: 1 }}><Crown /></View>}<Avatar face={w.face} bot={w.bot} size={64} /></Rays> : null}
          <Title size={22} style={{ textAlign: "center" }}>{s.winner === me.id ? (s.gain === 1 ? "Punto tuo. Vergognati." : `${s.gain} punti tuoi. Vergognati.`) : w?.bot && !s.solo ? `Battuti d${by(w.name, true)}. Complimenti.` : who(s.winner) + ` si prende ${points}`}</Title>
          {s.bets.includes(s.winner ?? "") ? <T style={{ textAlign: "center", color: C.lime }}>Scommessa vinta.</T> : null}
          {broke.length ? <T style={{ textAlign: "center", color: C.pink }}>{broke.map(who).join(", ")}: scommessa persa, un punto in meno.</T> : null}
          {s.tie ? <T style={{ textAlign: "center", color: C.dim }}>Voti pari: ha deciso il caso.</T> : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 }}>
            {flag(s.winner ?? "")}
            <Flag on={badQ} label={badQ ? "Frase bocciata" : "Frase moscia"} onPress={() => send({ t: "badQ", on: !badQ, round })} />
          </View>
          {s.fate ? <T style={{ textAlign: "center", color: C.dim }}>{who(s.judge)} non dava segni di vita: ha deciso il caso.</T> : null}
        </View>
        <ReactionBar />
        {lay(s.order.length - 1, s.order.filter((id) => id !== s.winner).map((id) => (
          <View key={id} style={[st.reply, { backgroundColor: C.panel, borderColor: C.line, borderWidth: 1 }, slot(s.order.length - 1)]}>
            <T kind="mid" style={wide ? { fontSize: 16 * k, lineHeight: 23 * k } : null}><Filled question={q} cards={text(s.played[id])} /></T>
            <T style={{ color: C.dim, fontSize: 14, lineHeight: 20 }}>{who(id)}{s.players.find((p) => p.id === id)?.auto ? ", scelta dal caso a tempo scaduto" : ""}</T>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{flag(id)}</View>
          </View>
        )))}
      </>
    );
    if (judge || me.host) {
      keys.Enter = () => { send({ t: "next", round }); };
      bar = <NextButton until={ends} onPress={keys.Enter} />;
    }
  }
  useKeys(keys);

  const choosing = s.phase === "play" && !judge && !write && !s.played[me.id];
  // Sul monitor il tasto sta sotto alle risposte, non in fondo allo schermo: il mouse ringrazia.
  const near = wide && (s.phase === "judge" || s.phase === "result");
  const row = bar ? <View style={{ flex: near ? undefined : 1, width: near ? "100%" : undefined, flexDirection: "row", alignItems: "center", alignSelf: "center", gap: 10, maxWidth: 560 }}>{bar}</View> : null;
  return (
    <>
      <ScrollView ref={scroll} onLayout={size("view")} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingTop: near ? Math.max(10, Math.min(140, (height - 650) / 4)) : 10, paddingBottom: 20 + (bar || dock ? 0 : inset.bottom) }}>
        <Enter style={{ flexGrow: 1, gap: 14, width: "100%", maxWidth: wide ? 1200 * (s.phase === "lobby" || s.phase === "end" ? 1 : k) : 620, alignSelf: "center" }}>{body}{near && row ? <View style={{ paddingTop: 8 }}>{row}</View> : null}</Enter>
      </ScrollView>
      {dock}
      {row && !near ? <View style={[st.bar, { paddingBottom: inset.bottom + (tiny ? 8 : 12) }, tiny ? { paddingTop: 8 } : null, wide ? st.barWide : null]}>{row}</View> : null}
      {all ? (
        <AllCards s={s} mine={mine} sel={sel} close={() => setAll(false)}
          note={choosing ? (need > 1 ? "Scegline due, nell'ordine in cui vanno lette." : "Toccane una per sceglierla.") : judge ? "Stavolta giudichi tu: queste le giochi al prossimo turno." : "Per questo turno hai già dato. Le altre ti aspettano."}
          onPick={choosing ? (c) => { const next = sel.includes(c) ? 0 : take(c).length; choose(c); setFocus(c); if (next === need) setAll(false); } : undefined} />
      ) : null}
    </>
  );
}

const st = StyleSheet.create({
  twist: { alignSelf: "center", borderWidth: 1.5, borderColor: C.lime, backgroundColor: "#1B2210", borderRadius: 16, borderCurve: "continuous", paddingHorizontal: 18, paddingVertical: 10 },
  drop: { position: "absolute", top: -4, alignSelf: "center", zIndex: 3, borderRadius: 99, backgroundColor: C.lime, paddingHorizontal: 18, paddingVertical: 8 },
  foot: { flexDirection: "row", justifyContent: "center", flexWrap: "wrap", gap: 10, paddingHorizontal: 16, paddingTop: 10 },
  bet: { minHeight: 40, justifyContent: "center", borderRadius: 99, borderWidth: 1, borderColor: C.line, backgroundColor: C.panel, paddingHorizontal: 14 },
  betOn: { backgroundColor: C.lime, borderColor: C.lime },
  flag: { minHeight: 38, justifyContent: "center", borderRadius: 99, borderWidth: 1, borderColor: C.line, paddingHorizontal: 14 },
  reply: { backgroundColor: "#F4F4F8", borderRadius: 16, borderCurve: "continuous", borderWidth: 2, borderColor: "transparent", padding: 16, gap: 4 },
  replyText: { color: C.text, fontSize: 18, lineHeight: 25 },
  covered: { backgroundColor: "#1D1D29", borderColor: "#4A3C7A", minHeight: 84, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  best: { borderColor: C.violet, boxShadow: "0 0 22px rgba(139,92,255,0.7)" },
  barWide: { backgroundColor: "transparent", borderTopWidth: 0, paddingBottom: 22 },
  bar: { flexDirection: "row", justifyContent: "center", paddingHorizontal: 16, paddingTop: 12, backgroundColor: "#0D0D14", borderTopWidth: 1, borderColor: C.line },
});
