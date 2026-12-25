import { useKeepAwake } from "expo-keep-awake";
import { useEffect, useState } from "react";
import { Alert, BackHandler, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { blanks, QUESTIONS } from "./cards";
import { canSwap, enoughCards, State } from "./engine";
import { Lobby } from "./lobby-screen";
import { leave, send, useSession } from "./session";
import { C } from "./theme";
import { AnswerCard, Button, Enter, Filled, Note, Panel, QuestionCard, T, tap, Title } from "./ui";

function Clock({ until }: { until: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  return <Title size={23} style={{ color: C.pink, fontVariant: ["tabular-nums"] }}>{`${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`}</Title>;
}

function confirmLeave(host: boolean) {
  const text = host ? "Hai creato tu la stanza: se esci, la partita finisce per tutti." : "Perderai le tue carte e i tuoi punti.";
  if (process.env.EXPO_OS === "web") return leave();
  Alert.alert("Vuoi uscire?", text, [{ text: "Resta", style: "cancel" }, { text: "Esci", style: "destructive", onPress: leave }]);
}

export function TableScreen() {
  useKeepAwake();
  const { state: s, me, notice } = useSession();
  const inset = useSafeAreaInsets();
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      confirmLeave(me.host);
      return true;
    });
    return () => sub.remove();
  }, [me.host]);

  const mine = s?.players.find((p) => p.id === me.id);
  if (!s || !mine) {
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: 16, gap: 16 }}>
        <Panel>
          <Title>{s ? "Sto prendendo posto…" : "Cerco la stanza " + me.code + "…"}</Title>
          <T>{notice || (s && s.players.length >= 10 ? "Il tavolo è pieno: ci stanno al massimo 10 giocatori." : "Un attimo di pazienza.")}</T>
        </Panel>
        <Button label="Annulla" onPress={leave} />
      </View>
    );
  }
  return (
    <View style={{ flex: 1, paddingTop: inset.top }}>
      {notice ? <View accessibilityLiveRegion="polite" style={{ backgroundColor: "#3B2A86", padding: 10 }}><T style={{ textAlign: "center", fontSize: 14, lineHeight: 19 }}>{notice}</T></View> : null}
      <Table key={s.phase + s.round} s={s} />
    </View>
  );
}

function Table({ s }: { s: State }) {
  const { me, roundEnds } = useSession();
  const inset = useSafeAreaInsets();
  const [picked, setPicked] = useState<number[]>([]);
  const [best, setBest] = useState(-1);
  const mine = s.players.find((p) => p.id === me.id)!;
  const name = (id: string | null) => s.players.find((p) => p.id === id)?.name ?? "Qualcuno";
  const judge = s.judge === me.id;
  const q = QUESTIONS[s.question];
  const need = blanks(q);
  const round = s.round;
  const inGame = s.phase !== "lobby" && s.phase !== "end";
  const sel = picked.filter((c) => mine.hand.includes(c));
  const choose = (c: number) => setPicked(sel.includes(c) ? sel.filter((x) => x !== c) : need === 1 ? [c] : sel.length < need ? [...sel, c] : sel);
  const allOpen = s.open.length === s.order.length;

  let body = null;
  let bar = null;

  if (s.phase === "lobby") {
    const n = s.players.filter((p) => p.on).length;
    body = <Lobby s={s} host={me.host} />;
    if (me.host) bar = <Button main label={n < 3 ? `Servono almeno 3 giocatori (${n})` : "Si comincia"} disabled={n < 3 || !enoughCards(s)} onPress={() => send({ t: "start" })} style={{ flex: 1 }} />;
  } else if (s.phase === "end") {
    const rank = [...s.players].sort((a, b) => b.score - a.score);
    const tie = rank.length > 1 && rank[1].score === rank[0].score;
    body = (
      <Panel>
        <Title size={24}>{tie ? "Pareggio in cima" : rank[0].name + " ha il gusto peggiore"}</Title>
        {s.dry ? <T>Le carte sono finite, quindi si chiude qui: niente ripetizioni.</T> : null}
        {rank.map((p, i) => (
          <View key={p.id} style={{ flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderColor: C.line, paddingTop: 12 }}>
            <T kind="bold" style={{ fontSize: 18, color: i ? C.ink : C.lime }}>{p.name}</T>
            <T kind="bold" style={{ fontSize: 18, color: i ? C.ink : C.lime }}>{p.score}</T>
          </View>
        ))}
      </Panel>
    );
    if (me.host) bar = <Button main label="Un'altra partita" onPress={() => send({ t: "again" })} style={{ flex: 1 }} />;
  } else if (s.phase === "play") {
    const waiting = judge || s.played[me.id];
    body = (
      <>
        <QuestionCard foot="Shame on Cards" height={waiting ? 230 : 216}><Filled question={q} cards={judge ? [] : s.played[me.id] ?? sel} /></QuestionCard>
        {waiting ? (
          <Note>{judge ? "Sei il giudice. Goditi l'attesa mentre gli altri scelgono." : "Carta giocata. Aspettiamo gli altri."}</Note>
        ) : (
          <View>
            <View style={st.pill}><T kind="mid" style={{ fontSize: 15, lineHeight: 20 }}>{need > 1 ? "Scegli le tue 2 carte migliori, in ordine" : "Scegli la tua carta migliore"}</T></View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingLeft: 20, paddingRight: 34, paddingTop: 24, paddingBottom: 20 }}>
              {mine.hand.map((c, i) => <AnswerCard key={c} card={c} index={i} order={sel.indexOf(c)} showOrder={need > 1} onPress={() => choose(c)} />)}
            </ScrollView>
          </View>
        )}
      </>
    );
    if (!waiting) {
      const ready = sel.length === need;
      bar = (
        <>
          <Button main disabled={!ready} label={ready ? "Gioca" : need > 1 ? "Scegli 2 carte" : "Scegli una carta"} onPress={() => send({ t: "play", cards: sel, round })} style={{ flex: 3 }} />
          {mine.swap && canSwap(s) ? <Button label="Cambia mano" onPress={() => { setPicked([]); send({ t: "swap", round }); }} style={{ flex: 2 }} /> : null}
        </>
      );
    }
  } else if (s.phase === "judge") {
    body = (
      <>
        <QuestionCard foot="Shame on Cards" width={440} height={150}><Filled question={q} /></QuestionCard>
        <Note>{judge ? (allOpen ? "Tocca la risposta che merita il punto." : "Scopri le carte una alla volta e leggile ad alta voce.") : name(s.judge) + (allOpen ? " sta decidendo." : " sta scoprendo le risposte.")}</Note>
        {s.order.map((id, i) => {
          const open = s.open.includes(i);
          const can = judge && (!open || allOpen);
          return (
            <Pressable key={id} testID={open ? "reply" : "covered"} accessibilityRole="button" accessibilityState={{ disabled: !can, selected: best === i }} disabled={!can} onPress={() => { tap(); open ? setBest(i) : send({ t: "open", i }); }} style={[st.reply, open ? null : st.covered, best === i ? st.best : null]}>
              {open ? <T kind="mid" style={st.replyText}><Filled question={q} cards={s.played[id]} /></T> : <T kind="bold" style={{ textAlign: "center" }}>{judge ? "Tocca per scoprire" : "Carta coperta"}</T>}
            </Pressable>
          );
        })}
      </>
    );
    if (judge && allOpen) bar = <Button main disabled={best < 0} label={best < 0 ? "Scegli la migliore" : "Vince questa"} onPress={() => send({ t: "pick", i: best, round })} style={{ flex: 1 }} />;
  } else {
    body = (
      <>
        <QuestionCard foot={"Punto a " + name(s.winner)} width={440} height={170}><Filled question={q} cards={s.played[s.winner ?? ""]} /></QuestionCard>
        <Title size={22} style={{ textAlign: "center" }}>{s.winner === me.id ? "Punto tuo. Vergognati." : name(s.winner) + " si prende il punto"}</Title>
        {s.order.filter((id) => id !== s.winner).map((id) => (
          <View key={id} style={st.reply}>
            <T kind="mid" style={st.replyText}><Filled question={q} cards={s.played[id]} /></T>
            <T style={{ color: "#5B5B6B", fontSize: 14, lineHeight: 20 }}>{name(id)}{s.players.find((p) => p.id === id)?.auto ? ", scelta dal caso a tempo scaduto" : ""}</T>
          </View>
        ))}
      </>
    );
    if (judge || me.host) bar = <Button main label="Avanti" onPress={() => send({ t: "next", round })} style={{ flex: 1 }} />;
  }

  const canSkip = me.host && (s.phase === "play" || s.phase === "judge");
  return (
    <>
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 10, paddingBottom: 24 + (bar ? 0 : inset.bottom) }}>
        <Enter style={{ gap: 14, width: "100%", maxWidth: 620, alignSelf: "center" }}>
          {inGame ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: 1, borderColor: C.line, paddingBottom: 10 }}>
              <View style={{ flex: 1 }}>
                <Title size={18}>Shame on Cards</Title>
                <T style={{ fontSize: 14, lineHeight: 20, color: C.dim }}>Stanza {s.code} · Turno {s.round}{"\n"}Tu: {mine.score} su {s.goal} · Giudice: {name(s.judge)}</T>
              </View>
              {judge ? <View style={st.tag}><T kind="bold" style={{ color: C.lime, fontSize: 14, lineHeight: 19 }}>Giudice</T></View> : null}
              {s.phase === "play" && s.seconds ? <Clock until={roundEnds} /> : null}
            </View>
          ) : null}
          {s.phase === "end" ? null : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
              {s.players.map((p) => (
                <View key={p.id} testID="player" style={[st.chip, s.played[p.id] && s.phase === "play" ? { borderColor: C.violet } : null, inGame && p.id === s.judge ? { borderColor: C.lime } : null, p.on ? null : { opacity: 0.45 }]}>
                  <T style={{ fontSize: 14, lineHeight: 19 }}>{p.name}{inGame ? " · " + p.score : ""}{p.on ? "" : " (assente)"}{s.phase === "play" && s.played[p.id] ? " ✓" : ""}</T>
                </View>
              ))}
            </ScrollView>
          )}
          {body}
          <View style={{ flexDirection: "row", justifyContent: "center", gap: 10, marginTop: 6 }}>
            {canSkip ? <Button label={s.phase === "play" && Object.keys(s.played).length >= 2 ? "Procedi senza chi manca" : "Salta turno"} onPress={() => send({ t: "skip", round })} /> : null}
            <Button label="Esci" onPress={() => confirmLeave(me.host)} />
          </View>
        </Enter>
      </ScrollView>
      {bar ? <View style={[st.bar, { paddingBottom: inset.bottom + 12 }]}>{bar}</View> : null}
    </>
  );
}

const st = StyleSheet.create({
  chip: { borderWidth: 1, borderColor: C.line, backgroundColor: C.panel, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 5 },
  tag: { borderWidth: 1.5, borderColor: C.lime, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 4 },
  pill: { alignSelf: "center", borderWidth: 1, borderColor: C.line, backgroundColor: C.panel, borderRadius: 99, paddingHorizontal: 16, paddingVertical: 8 },
  reply: { backgroundColor: "#F4F4F8", borderRadius: 16, borderCurve: "continuous", borderWidth: 2, borderColor: "transparent", padding: 16, gap: 4 },
  replyText: { color: C.text, fontSize: 18, lineHeight: 25 },
  covered: { backgroundColor: "#1D1D29", borderColor: C.line, minHeight: 64, justifyContent: "center" },
  best: { backgroundColor: "#EADFFF", borderColor: C.violet, boxShadow: "0 0 22px rgba(139,92,255,0.7)" },
  bar: { flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingTop: 12, backgroundColor: "#0D0D14", borderTopWidth: 1, borderColor: C.line },
});
