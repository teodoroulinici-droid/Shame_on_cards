import { useKeepAwake } from "expo-keep-awake";
import { LinearGradient } from "expo-linear-gradient";
import { ComponentRef, useEffect, useMemo, useRef, useState } from "react";
import { Alert, BackHandler, KeyboardAvoidingView, Modal, Pressable, ScrollView, Share, StyleSheet, Switch, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "./avatar";
import { blanks, QUESTIONS } from "./cards";
import { showCode } from "./crypto";
import { Confetti, Flip, ReactionBar, ReactionLayer, TimeBar } from "./effects";
import { answerText, canSwap, enoughCards, RESULT_SECONDS, State } from "./engine";
import { Lobby } from "./lobby-screen";
import { leave, send, setPrefs, useSession } from "./session";
import { buzz, hush, play, say } from "./sound";
import { C, FOIL } from "./theme";
import { AnswerCard, Button, Enter, Filled, Note, Panel, QuestionCard, sentence, T, tap, Title } from "./ui";

const WAITING = [
  "Gli altri stanno scegliendo come farsi disprezzare.",
  "Il tempo passa. Per tutti, purtroppo.",
  "Qualcuno sta leggendo le carte ad alta voce. Fate finta di niente.",
  "Pazienza. È una virtù, come la rassegnazione.",
  "Sembra una riunione, ma con meno danni.",
  "Nessuna fretta. La fine arriva comunque.",
];

function confirmLeave(host: boolean) {
  const go = () => { hush(); leave(); };
  if (process.env.EXPO_OS === "web") return go();
  Alert.alert("Vuoi uscire?", host ? "Hai creato tu la stanza: se esci, la partita finisce per tutti." : "Perderai le tue carte e i tuoi punti.", [
    { text: "Resta", style: "cancel" },
    { text: "Esci", style: "destructive", onPress: go },
  ]);
}

function Menu({ s, host, close }: { s: State; host: boolean; close: () => void }) {
  const { prefs } = useSession();
  const inset = useSafeAreaInsets();
  const canSkip = host && (s.phase === "play" || s.phase === "judge");
  const Row = ({ title, note, on, set }: { title: string; note: string; on: boolean; set: (v: boolean) => void }) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 54 }}>
      <View style={{ flex: 1 }}><T kind="bold">{title}</T><T style={{ fontSize: 14, lineHeight: 19, color: C.dim }}>{note}</T></View>
      <Switch accessibilityLabel={title} value={on} onValueChange={set} trackColor={{ true: C.violet, false: "#3A3A48" }} thumbColor="#FFFFFF" />
    </View>
  );
  return (
    <Modal transparent animationType="slide" onRequestClose={close}>
      <Pressable accessibilityLabel="Chiudi il menu" onPress={close} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.6)" }} />
      <View style={{ backgroundColor: C.panel, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, paddingBottom: inset.bottom + 20, gap: 12 }}>
        <Title>Stanza {showCode(s.code)}</Title>
        <Row title="Suoni" note="Carte, punti, sconfitte" on={prefs.sound} set={(sound) => setPrefs({ sound })} />
        <Row title="Voce del giudice" note="Quando giudichi tu, il telefono legge le risposte" on={prefs.voice} set={(voice) => { setPrefs({ voice }); if (!voice) hush(); }} />
        {canSkip ? <Button label={s.phase === "play" && Object.keys(s.played).length >= 2 ? "Procedi senza chi manca" : "Salta questo turno"} onPress={() => { close(); send({ t: "skip", round: s.round }); }} /> : null}
        <Button label={host ? "Chiudi la stanza" : "Esci dalla partita"} onPress={() => { close(); confirmLeave(host); }} />
        <Button main label="Torna al gioco" onPress={close} />
      </View>
    </Modal>
  );
}

export function TableScreen() {
  useKeepAwake();
  const { state: s, me, notice } = useSession();
  const inset = useSafeAreaInsets();
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      confirmLeave(me.host);
      return true;
    });
    return () => sub.remove();
  }, [me.host]);

  // Suoni ai cambi di fase, una volta sola.
  const step = s ? s.phase + s.round : "";
  const before = useRef("");
  useEffect(() => {
    if (!s || before.current === step) return;
    const first = !before.current;
    before.current = step;
    if (first) return;
    if (s.phase === "play") { hush(); play("flip"); buzz("warn"); }
    if (s.phase === "result") {
      const won = s.winner === me.id;
      const ghost = s.players.find((p) => p.id === s.winner)?.bot;
      play(ghost ? "lose" : "win");
      buzz(won ? "good" : "light");
    }
    if (s.phase === "end") play("win");
  }, [step, s, me.id]);

  const mine = s?.players.find((p) => p.id === me.id);
  if (!s || !mine) {
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: 16, gap: 16, width: "100%", maxWidth: 520, alignSelf: "center" }}>
        <Panel style={{ alignItems: "center" }}>
          <Avatar face={me.face} size={76} />
          <Title style={{ textAlign: "center" }}>{s ? "Sto prendendo posto…" : "Cerco la stanza…"}</Title>
          <T style={{ textAlign: "center" }}>{notice || (s && s.players.length >= 10 ? "Il tavolo è pieno: ci stanno al massimo 10 giocatori." : "Un attimo.")}</T>
        </Panel>
        <Button label="Torna indietro" onPress={leave} />
      </View>
    );
  }
  return (
    <View style={{ flex: 1, paddingTop: inset.top }}>
      {notice ? <View accessibilityLiveRegion="polite" style={{ backgroundColor: "#3B2A86", padding: 10 }}><T style={{ textAlign: "center", fontSize: 14, lineHeight: 19 }}>{notice}</T></View> : null}
      <Top s={s} meId={me.id} openMenu={() => setMenu(true)} />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}><Table key={step} s={s} /></KeyboardAvoidingView>
      <ReactionLayer />
      {s.phase === "end" || (s.phase === "result" && s.winner === me.id) ? <Confetti key={step} /> : null}
      {menu ? <Menu s={s} host={me.host} close={() => setMenu(false)} /> : null}
    </View>
  );
}

function Top({ s, meId, openMenu }: { s: State; meId: string; openMenu: () => void }) {
  const { roundEnds } = useSession();
  const inGame = s.phase !== "lobby" && s.phase !== "end";
  const busy = s.phase === "play";
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 8, gap: 8, width: "100%", maxWidth: 620, alignSelf: "center" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Title size={18}>Shame on Cards</Title>
          {inGame ? <T style={{ fontSize: 14, lineHeight: 19, color: C.dim }}>Turno {s.round}, si vince a {s.goal}</T> : null}
        </View>
        <Pressable testID="menu" accessibilityRole="button" accessibilityLabel="Menu" onPress={() => { tap(); openMenu(); }} style={{ width: 46, height: 46, borderRadius: 15, backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, alignItems: "center", justifyContent: "center", gap: 4 }}>
          {[0, 1, 2].map((i) => <View key={i} style={{ width: 18, height: 2, borderRadius: 1, backgroundColor: C.ink }} />)}
        </Pressable>
      </View>
      {inGame ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 5, gap: 10 }}>
          {s.players.map((p) => {
            const judge = p.id === s.judge;
            const done = busy && !!s.played[p.id];
            return (
              <View key={p.id} testID="player" accessible accessibilityLabel={`${p.name}, ${p.score} punti${judge ? ", giudice" : done ? ", ha giocato" : ""}`} style={{ width: 58, alignItems: "center", opacity: !p.on ? 0.35 : busy && !judge && !done ? 0.6 : 1 }}>
                <View>
                  <Avatar face={p.face} bot={p.bot} size={42} />
                  <View style={{ position: "absolute", right: -7, top: -3, minWidth: 21, height: 21, borderRadius: 11, paddingHorizontal: 5, backgroundColor: judge ? C.lime : done ? C.violet : "#3A3A4A", alignItems: "center", justifyContent: "center" }}>
                    <T kind="bold" style={{ fontSize: 13, lineHeight: 17, color: judge ? C.text : C.ink }}>{p.score}</T>
                  </View>
                </View>
                <T style={{ fontSize: 13, lineHeight: 17, textAlign: "center", color: judge ? C.lime : p.id === meId ? C.ink : C.dim }}>{judge ? "Giudice" : p.id === meId ? "Tu" : p.name.length > 8 ? p.name.slice(0, 7) + "…" : p.name}</T>
              </View>
            );
          })}
        </ScrollView>
      ) : null}
      {busy && s.seconds ? <TimeBar key={s.round} until={roundEnds} total={s.seconds} alarm={s.judge !== meId && !s.played[meId]} /> : null}
    </View>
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
  const { me, roundEnds } = useSession();
  const inset = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [picked, setPicked] = useState<number[]>([]);
  const [best, setBest] = useState(-1);
  // Risposta immediata al tocco: il tasto si blocca finché il tavolo conferma.
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const t = setTimeout(() => setBusy(false), 5000);
    return () => clearTimeout(t);
  }, [busy]);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const spots = useRef<Record<number, number>>({});
  const wait = useMemo(() => WAITING[Math.floor(Math.random() * WAITING.length)], []);
  const mine = s.players.find((p) => p.id === me.id)!;
  const name = (id: string | null) => s.players.find((p) => p.id === id)?.name ?? "Qualcuno";
  const text = (cards: number[] = []) => cards.map((c) => answerText(s, c));
  const judge = s.judge === me.id;
  const q = QUESTIONS[s.question];
  const need = blanks(q);
  const long = q.t.length > 80;
  const round = s.round;
  const sel = picked.filter((c) => mine.hand.includes(c));
  const choose = (c: number) => setPicked(sel.includes(c) ? sel.filter((x) => x !== c) : need === 1 ? [c] : sel.length < need ? [...sel, c] : sel);
  const allOpen = s.open.length === s.order.length;
  const lastOpen = s.open.at(-1);

  // Ogni carta scoperta: suono, voce sul telefono del giudice e scorrimento per tutti.
  const opened = useRef(s.open.length);
  useEffect(() => {
    if (s.phase !== "judge" || s.open.length <= opened.current || lastOpen === undefined) return;
    opened.current = s.open.length;
    play("flip");
    if (judge) say(sentence(q, text(s.played[s.order[lastOpen]])));
    scroll.current?.scrollTo({ y: Math.max(0, (spots.current[lastOpen] ?? 0) - 60), animated: true });
  });

  let body = null;
  let dock = null;
  let bar = null;

  if (s.phase === "lobby") {
    const humans = s.players.filter((p) => p.on && !p.bot).length;
    const n = s.players.filter((p) => p.on).length;
    body = <Lobby s={s} host={me.host} meId={me.id} face={me.face} />;
    if (me.host) bar = <Button main label={n < 3 ? (humans === 2 ? "Manca uno, o fate giocare il Caso" : `Servono almeno 3 giocatori (${n})`) : humans < 2 ? "Serve almeno un amico vero" : "Si comincia"} disabled={n < 3 || humans < 2 || !enoughCards(s)} onPress={() => send({ t: "start" })} style={{ flex: 1, minHeight: 56 }} />;
  } else if (s.phase === "end") {
    const rank = [...s.players].sort((a, b) => b.score - a.score);
    const tie = rank.length > 1 && rank[1].score === rank[0].score;
    const top = rank[0];
    const lines = s.history.map((h) => ({ ...h, line: sentence(QUESTIONS[h.q], text(h.cards)) }));
    body = (
      <>
        <Panel style={{ alignItems: "center" }}>
          <Avatar face={top.face} bot={top.bot} size={92} />
          <Title size={25} style={{ textAlign: "center" }}>{tie ? "Pareggio in cima" : top.bot ? "Ha vinto il Caso. Vergognatevi." : top.name + " ha il gusto peggiore"}</Title>
          {s.dry ? <T style={{ textAlign: "center" }}>Le carte sono finite, quindi si chiude qui: niente ripetizioni.</T> : null}
          <View style={{ alignSelf: "stretch", gap: 10, marginTop: 6 }}>
            {rank.map((p, i) => (
              <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Avatar face={p.face} bot={p.bot} size={36} />
                <View style={{ flex: 1, gap: 5 }}>
                  <T kind="bold" style={{ lineHeight: 19, color: i ? C.ink : C.lime }}>{p.name}</T>
                  <View style={{ height: 6, borderRadius: 3, width: `${Math.max(3, (p.score / Math.max(1, top.score)) * 100)}%`, backgroundColor: i ? C.violet : C.lime }} />
                </View>
                <Title size={20}>{p.score}</Title>
              </View>
            ))}
          </View>
        </Panel>
        {lines.length ? (
          <Panel>
            <Title>Le frasi della vergogna</Title>
            {lines.map((h, i) => <View key={i} style={{ borderTopWidth: 1, borderColor: C.line, paddingTop: 10 }}><T kind="mid">{h.line}</T><T style={{ color: C.dim, fontSize: 14, lineHeight: 20 }}>{h.name}</T></View>)}
            <Button label="Condividi le prove" onPress={() => void Share.share({ message: "Shame on Cards, le frasi della vergogna:\n\n" + lines.map((h) => `• ${h.line} (${h.name})`).join("\n") }).catch(() => {})} />
          </Panel>
        ) : null}
      </>
    );
    bar = me.host ? <Button main label="Un'altra partita" onPress={() => send({ t: "again" })} style={{ flex: 1, minHeight: 56 }} /> : <T style={{ flex: 1, textAlign: "center", color: C.dim }}>{name(s.host)} può far partire la rivincita.</T>;
  } else if (s.phase === "play") {
    const played = s.played[me.id];
    const waiting = judge || played;
    const missing = s.players.filter((p) => p.on && p.id !== s.judge && !s.played[p.id]).length;
    body = (
      <View style={{ flexGrow: 1, justifyContent: "center", gap: 16 }}>
        <QuestionCard small={long || height < 700} height={waiting ? 230 : height < 700 ? 130 : 190} width={waiting ? 330 : 300}><Filled question={q} cards={judge ? [] : text(played ?? sel)} /></QuestionCard>
        {waiting ? (
          <View style={{ gap: 14 }}>
            <Title size={20} style={{ textAlign: "center" }}>{judge ? "Stavolta giudichi tu" : "Carta giocata"}</Title>
            <T style={{ textAlign: "center", color: C.dim }}>{missing === 1 ? "Ne manca solo uno. Sapete chi è." : `Ne mancano ${missing}. ${wait}`}</T>
            <ReactionBar />
          </View>
        ) : null}
      </View>
    );
    if (!waiting) {
      const ready = sel.length === need;
      dock = (
        <View>
          <T kind="mid" style={{ textAlign: "center", fontSize: 15, lineHeight: 20, color: C.dim }}>{need > 1 ? "Scegli 2 carte, in ordine" : `Fai ridere ${name(s.judge)}`}</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingLeft: 20, paddingRight: 34, paddingTop: 20, paddingBottom: 16, flexGrow: 1, justifyContent: "center" }}>
            {mine.hand.map((c, i) => <AnswerCard key={c} text={answerText(s, c)} index={i} order={sel.indexOf(c)} showOrder={need > 1} onPress={() => choose(c)} />)}
          </ScrollView>
        </View>
      );
      bar = (
        <>
          <Button main disabled={!ready || busy} label={busy ? "La sto calando…" : ready ? "Gioca" : need > 1 ? "Scegli 2 carte" : "Scegli una carta"} onPress={() => { play("flip"); setBusy(true); send({ t: "play", cards: sel, round }); }} style={{ flex: 3, minHeight: 56 }} />
          {mine.swap && canSwap(s) && !busy ? <Button label="Cambia mano" onPress={() => { setPicked([]); play("flip"); send({ t: "swap", round }); }} style={{ flex: 2, minHeight: 56 }} /> : null}
        </>
      );
    }
  } else if (s.phase === "judge") {
    body = (
      <>
        <QuestionCard width={460} height={110} small><Filled question={q} /></QuestionCard>
        <T kind="mid" style={{ textAlign: "center" }}>{judge ? (allOpen ? "Tocca la risposta che merita il punto" : "Tocca le carte per scoprirle") : name(s.judge) + (allOpen ? " sta decidendo" : " sta scoprendo le carte")}</T>
        {s.order.map((id, i) => {
          const open = s.open.includes(i);
          const can = judge && (!open || allOpen);
          return (
            <View key={id} onLayout={(e) => { spots.current[i] = e.nativeEvent.layout.y; }}>
              <Pressable testID={open ? "reply" : "covered"} accessibilityRole="button" accessibilityState={{ disabled: !can, selected: best === i }} disabled={!can} onPress={() => { tap(); if (open) { setBest(i); } else send({ t: "open", i }); }}>
                <Flip
                  open={open}
                  back={<View style={[st.reply, st.covered]}><T kind="bold" style={{ textAlign: "center" }}>{judge ? "Tocca per scoprire" : "Carta coperta"}</T></View>}
                  front={
                    <LinearGradient colors={best === i ? FOIL : ["#F4F4F8", "#F4F4F8"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[st.reply, best === i ? st.best : null]}>
                      <T kind="mid" style={st.replyText}><Filled question={q} cards={text(s.played[id])} /></T>
                    </LinearGradient>
                  }
                />
              </Pressable>
            </View>
          );
        })}
      </>
    );
    if (judge && allOpen) bar = <Button main disabled={best < 0 || busy} label={best < 0 ? "Scegli la migliore" : "Vince questa"} onPress={() => { setBusy(true); send({ t: "pick", i: best, round }); }} style={{ flex: 1, minHeight: 56 }} />;
    else if (!judge) dock = <View style={{ paddingVertical: 10, paddingBottom: inset.bottom + 10 }}><ReactionBar /></View>;
  } else {
    const w = s.players.find((p) => p.id === s.winner);
    body = (
      <>
        <QuestionCard width={460} height={140}><Filled question={q} cards={text(s.played[s.winner ?? ""])} /></QuestionCard>
        <View style={{ alignItems: "center", gap: 8 }}>
          {w ? <Avatar face={w.face} bot={w.bot} size={64} /> : null}
          <Title size={22} style={{ textAlign: "center" }}>{s.winner === me.id ? "Punto tuo. Vergognati." : w?.bot ? "Battuti dal Caso. Complimenti." : name(s.winner) + " si prende il punto"}</Title>
          {s.fate ? <T style={{ textAlign: "center", color: C.dim }}>{name(s.judge)} non dava segni di vita: ha deciso il Caso.</T> : null}
        </View>
        <ReactionBar />
        {s.order.filter((id) => id !== s.winner).map((id) => (
          <View key={id} style={[st.reply, { backgroundColor: C.panel, borderColor: C.line, borderWidth: 1 }]}>
            <T kind="mid"><Filled question={q} cards={text(s.played[id])} /></T>
            <T style={{ color: C.dim, fontSize: 14, lineHeight: 20 }}>{name(id)}{s.players.find((p) => p.id === id)?.auto ? ", scelta dal caso a tempo scaduto" : ""}</T>
          </View>
        ))}
      </>
    );
    if (judge || me.host) bar = <NextButton until={roundEnds} onPress={() => send({ t: "next", round })} />;
  }

  return (
    <>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 20 + (bar || dock ? 0 : inset.bottom) }}>
        <Enter style={{ flexGrow: 1, gap: 14, width: "100%", maxWidth: 620, alignSelf: "center" }}>{body}</Enter>
      </ScrollView>
      {dock}
      {bar ? <View style={[st.bar, { paddingBottom: inset.bottom + 12 }]}>{bar}</View> : null}
    </>
  );
}

const st = StyleSheet.create({
  reply: { backgroundColor: "#F4F4F8", borderRadius: 16, borderCurve: "continuous", borderWidth: 2, borderColor: "transparent", padding: 16, gap: 4 },
  replyText: { color: C.text, fontSize: 18, lineHeight: 25 },
  covered: { backgroundColor: "#1D1D29", borderColor: "#4A3C7A", minHeight: 72, justifyContent: "center" },
  best: { borderColor: C.violet, boxShadow: "0 0 22px rgba(139,92,255,0.7)" },
  bar: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 12, backgroundColor: "#0D0D14", borderTopWidth: 1, borderColor: C.line },
});
