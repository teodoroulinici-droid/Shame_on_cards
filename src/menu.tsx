import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Switch, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { askFirst } from "./ask-first";
import { showCode } from "./crypto";
import { State } from "./engine";
import { useScreen, WEB } from "./screen";
import { leave, passAndLeave, send, setPrefs, useSession } from "./session";
import { hush, play } from "./sound";
import { C } from "./theme";
import { Button, T, tap, Title } from "./ui";

export function confirmLeave(s: State | null, me: { id: string; host: boolean }) {
  const go = () => { hush(); leave(); };
  const pass = () => { hush(); passAndLeave(); };
  const others = company(s, me.id);
  // Nessuno da abbandonare e niente da perdere: si esce e basta.
  if (!s || (me.host && !others && s.phase === "lobby" && !s.extra.length)) return go();
  if (me.host && others)
    return askFirst("Vuoi uscire?", "La partita la tieni tu. Puoi lasciarla a un altro oppure chiuderla per tutti.", [
      { text: "Resta", style: "cancel" },
      { text: "Chiudi per tutti", style: "destructive", onPress: go },
      { text: "Esci, loro continuano", onPress: pass },
    ]);
  askFirst(me.host ? "Chiudere la stanza?" : "Vuoi uscire?", me.host ? "Si perdono la partita e le carte che avete scritto." : "Perderai le tue carte e i tuoi punti.", [
    { text: "Resta", style: "cancel" },
    { text: me.host ? "Chiudi" : "Esci", style: "destructive", onPress: go },
  ]);
}
const company = (s: State | null, id: string) => !!s?.players.some((p) => p.on && !p.bot && p.id !== id);

/** Foglio che sale dal basso; sul monitor una finestra al centro. Se il contenuto non ci sta, scorre. */
export function Sheet({ children, close }: { children: React.ReactNode; close: () => void }) {
  const inset = useSafeAreaInsets();
  const { height, wide } = useScreen();
  return (
    <Modal transparent animationType={wide ? "fade" : "slide"} onRequestClose={close}>
      <View style={wide ? { flex: 1, alignItems: "center", justifyContent: "center" } : { flex: 1, justifyContent: "flex-end" }}>
        <Pressable accessibilityLabel="Chiudi" onPress={close} style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.6)" }]} />
        <View style={[{ backgroundColor: C.panel, borderColor: C.line, maxHeight: height * (wide ? 0.92 : 0.86) }, wide ? { width: 520, borderRadius: 26, borderWidth: 1 } : { borderTopLeftRadius: 26, borderTopRightRadius: 26, borderTopWidth: 1 }]}>
          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: (wide ? 0 : inset.bottom) + 20, gap: 14, width: "100%", maxWidth: 560, alignSelf: "center" }}>{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const HELP: [string, string][] = [
  ["Il giro", "A turno uno fa il giudice. Gli altri completano la frase con una carta. Il giudice le scopre e premia la peggiore, cioè la migliore."],
  ["Giocare", "Tocca una carta e poi Gioca, oppure trascinala verso l'alto e lasciala. Finché gli altri stanno scegliendo puoi riprenderla."],
  ["Scarta", "Una volta per turno: scegli una carta che non ti piace e pescane un'altra. Se ci ripensi, Annulla scarto."],
  ["Cambia mano", "Una volta a partita: butti tutto e ne peschi sette nuove."],
  ["Scommetti", "Se hai almeno un punto puoi puntarlo. Se vinci ne prendi uno in più, se perdi lo saluti."],
  ["Turni speciali", "Arrivano a sorpresa. Doppio o niente vale 2 punti, in Tutti giudici si vota insieme, in Scrivila tu la risposta la inventi."],
  ["Questa fa schifo", "Nella pausa boccia una carta o una frase: non esce più."],
];
const KEYS: [string, string] = ["Con la tastiera", "I numeri scelgono la carta, Invio la gioca o conferma, Esc apre il menu."];
export const Help = ({ close }: { close: () => void }) => (
  <Sheet close={close}>
    <Title>Come si gioca</Title>
    {(WEB ? [...HELP, KEYS] : HELP).map(([title, text]) => (
      <View key={title} style={{ gap: 2 }}>
        <T kind="bold" style={{ color: "#C9B4FF" }}>{title}</T>
        <T>{text}</T>
      </View>
    ))}
    <Button main label="Ho capito" onPress={close} />
  </Sheet>
);

const Row = ({ title, note, on, set }: { title: string; note: string; on: boolean; set: (v: boolean) => void }) => (
  <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 50 }}>
    <View style={{ flex: 1 }}><T kind="bold">{title}</T><T style={{ fontSize: 14, lineHeight: 19, color: C.dim }}>{note}</T></View>
    <Switch accessibilityLabel={title} value={on} onValueChange={set} trackColor={{ true: C.violet, false: "#3A3A48" }} thumbColor="#FFFFFF" />
  </View>
);

export function Menu({ s, host, close }: { s: State; host: boolean; close: () => void }) {
  const { prefs, me } = useSession();
  const [out, setOut] = useState(false);
  const [help, setHelp] = useState(false);
  const others = s.players.filter((p) => !p.bot && p.id !== me.id);
  const kick = (id: string, name: string) =>
    askFirst(`Espellere ${name}?`, "Perde carte e punti, e da lì non rientra in questa stanza.", [{ text: "Annulla", style: "cancel" }, { text: "Espelli", style: "destructive", onPress: () => send({ t: "kick", id }) }]);
  const canSkip = host && (s.phase === "play" || s.phase === "judge");
  if (help) return <Help close={() => setHelp(false)} />;
  return (
    <Sheet close={close}>
      <Title>Stanza {showCode(s.code)}</Title>
      <View style={{ gap: 8 }}>
        <T kind="bold">Suoni</T>
        <View style={{ flexDirection: "row", gap: 10 }}>
          {["Spenti", "Bassi", "Pieni"].map((label, volume) => (
            <Button key={label} label={label} main={prefs.volume === volume} selected={prefs.volume === volume} onPress={() => { setPrefs({ volume }); setTimeout(() => play("reveal"), 40); }} style={{ flex: 1 }} />
          ))}
        </View>
      </View>
      {WEB ? null : <Row title="Vibrazione" note="Tocchi, turni e punti" on={prefs.buzz} set={(buzz) => { setPrefs({ buzz }); tap(); }} />}
      <Row title="Voce del giudice" note="Quando giudichi tu, legge le risposte ad alta voce" on={prefs.voice} set={(voice) => { setPrefs({ voice }); if (!voice) hush(); }} />
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Button label="Come si gioca" onPress={() => setHelp(true)} style={{ flex: 1 }} />
        {host && others.length ? <Button label={out ? "Ho cambiato idea" : "Espelli qualcuno"} onPress={() => setOut(!out)} style={{ flex: 1 }} /> : null}
      </View>
      {out ? (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{others.map((p) => <Button key={p.id} label={"Fuori " + p.name} onPress={() => kick(p.id, p.name)} />)}</View>
          <T style={{ color: C.dim, fontSize: 14, lineHeight: 20 }}>Se è un estraneo che ha avuto il codice, chiudete la stanza e apritene un'altra: chi ha il codice può ancora leggere la partita.</T>
        </View>
      ) : null}
      {canSkip ? <Button label={s.phase === "play" && Object.keys(s.played).length >= 2 ? "Procedi senza chi manca" : "Salta questo turno"} onPress={() => { close(); send({ t: "skip", round: s.round }); }} /> : null}
      <Button label={!host ? "Esci dalla partita" : company(s, me.id) ? "Esci o chiudi la stanza" : "Chiudi la stanza"} onPress={() => { close(); confirmLeave(s, me); }} />
      <Button main label="Torna al gioco" onPress={close} />
    </Sheet>
  );
}
