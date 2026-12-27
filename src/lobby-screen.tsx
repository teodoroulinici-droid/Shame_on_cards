import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { Pressable, Switch, TextInput, View } from "react-native";
import { Avatar } from "./avatar";
import { PACKS } from "./cards";
import { enoughCards, MAX_EXTRA, MAX_PLAYERS, State, wanted } from "./engine";
import { inviteLink, showCode } from "./crypto";
import { QR } from "./qr";
import { useScreen } from "./screen";
import { forgive, newCode, send, setFace, useSession } from "./session";
import { copies, shareText } from "./share";
import { play } from "./sound";
import { C, F } from "./theme";
import { Help } from "./menu";
import { Button, Note, Panel, T, tap, Title } from "./ui";

const invitation = (code: string) =>
  `Si gioca a Shame on Cards. Lascia la dignità a casa.\n\nEntra da qui, dal telefono o dal PC:\n${inviteLink(code)}`;

function Choice({ values, value, name, onPick }: { values: number[]; value: number; name: (n: number) => string; onPick: (n: number) => void }) {
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      {values.map((n) => <Button key={n} main={n === value} selected={n === value} label={name(n)} onPress={() => onPick(n)} style={{ flex: 1 }} />)}
    </View>
  );
}
function Toggle({ title, note, on, locked, onChange }: { title: string; note: string; on: boolean; locked: boolean; onChange: (on: boolean) => void }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 58, borderTopWidth: 1, borderColor: C.line, paddingVertical: 6 }}>
      <View style={{ flex: 1 }}>
        <T kind="bold">{title}</T>
        <T style={{ fontSize: 14, lineHeight: 19, color: C.dim }}>{note}</T>
      </View>
      <Switch accessibilityLabel={title} value={on} disabled={locked} onValueChange={(v) => { tap(); onChange(v); }} trackColor={{ true: C.violet, false: "#3A3A48" }} thumbColor="#FFFFFF" />
    </View>
  );
}

export function Lobby({ s, host, meId, face }: { s: State; host: boolean; meId: string; face: number }) {
  const { banned, recent } = useSession();
  const [text, setText] = useState("");
  const { wide, height } = useScreen();
  const [open, setOpen] = useState(wide && height >= 900); // sul monitor lo spazio c'è
  const [copied, setCopied] = useState(false);
  const [help, setHelp] = useState(false);
  const owner = s.players.find((p) => p.id === s.host)?.name;
  const alone = s.players.filter((p) => !p.bot).length === 1;
  // Chi apre una stanza nuova vede prima il QR; se ci si conosce già, prima chi è arrivato. Si decide all'ingresso, così niente si sposta mentre qualcuno inquadra.
  const [crew] = useState(() => !host || !alone || recent?.code === s.code);
  const ghosts = s.players.filter((p) => p.bot).length;
  const people = s.players.length - ghosts;
  const toggle = (i: number, on: boolean) => {
    const packs = on ? [...s.packs, i].sort() : s.packs.filter((p) => p !== i);
    if (packs.length) send({ t: "set", packs });
  };
  const add = () => {
    if (text.trim().length < 2) return;
    send({ t: "add", text });
    play("pop");
    setText("");
  };
  const invite = (
    <Panel style={{ alignItems: "center", gap: 10 }}>
      <T kind="mid" style={{ color: C.dim }}>Fate inquadrare questo QR</T>
      <QR text={inviteLink(s.code)} size={200} />
      <View testID="room-code" accessible accessibilityLabel={"Codice " + s.code.split("").join(" ")}>
        <Title size={21} style={{ letterSpacing: 1, color: "#C9B4FF" }}>{showCode(s.code)}</Title>
      </View>
      <T style={{ color: C.dim, fontSize: 14, lineHeight: 20, textAlign: "center" }}>Il codice è anche la chiave che cifra la partita: datelo solo a chi gioca.</T>
      {copies ? null : <Button main label="Manda l'invito" onPress={() => void shareText(invitation(s.code))} style={{ alignSelf: "stretch" }} />}
      <View style={{ flexDirection: "row", gap: 10, alignSelf: "stretch" }}>
        <Button main={copies} label={copied ? "Copiato" : "Copia invito"} onPress={() => { Clipboard.setStringAsync(invitation(s.code)).then(() => setCopied(true)).catch(() => {}); }} style={{ flex: 1 }} />
        {host && alone ? <Button label="Altro codice" onPress={() => { play("flip"); setCopied(false); newCode(); }} style={{ flex: 1 }} /> : null}
      </View>
    </Panel>
  );
  const table = (
    <Panel>
      <Title>A tavola: {s.players.length} su {MAX_PLAYERS}</Title>
      <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 12, columnGap: 8 }}>
        {s.players.map((p) => (
          <Pressable key={p.id} testID="player" disabled={p.id !== meId} accessibilityLabel={p.id === meId ? p.name + ", tocca per cambiare faccia" : p.name} onPress={() => { tap(); play("pop"); setFace((face + 1 + Math.floor(Math.random() * 214)) % 216); }} style={{ width: 66, alignItems: "center", gap: 4, opacity: p.on ? 1 : 0.4 }}>
            <Avatar face={p.face} bot={p.bot} size={54} />
            <T style={{ fontSize: 13, lineHeight: 17, textAlign: "center", color: p.id === meId ? C.lime : C.ink }}>{p.name}</T>
          </Pressable>
        ))}
      </View>
      {host ? null : <Note>Aspettiamo che {owner} faccia partire la partita.</Note>}
      <Button label="Come si gioca" onPress={() => setHelp(true)} />
      {help ? <Help close={() => setHelp(false)} /> : null}
    </Panel>
  );
  const ours = (
    <Panel>
      <Title>Le vostre carte ({s.extra.length})</Title>
      <T style={{ color: C.dim, fontSize: 14, lineHeight: 20 }}>Nomi, figuracce, tormentoni del gruppo. Può aggiungerle chiunque. Ognuna esce una volta sola finché resta la stanza: per la rivincita aggiungetene di nuove. Quando la chiudi, spariscono.</T>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <TextInput testID="extra" accessibilityLabel="Nuova carta" value={text} onChangeText={setText} maxLength={70} placeholder="Es. La cucina di Marco" placeholderTextColor="#8A8A9A" returnKeyType="done" submitBehavior="submit" blurOnSubmit={false} onSubmitEditing={add} editable={s.extra.length < MAX_EXTRA} style={{ flex: 1, minWidth: 0, minHeight: 50, borderWidth: 1, borderColor: "#55556A", borderRadius: 14, paddingHorizontal: 14, backgroundColor: "#0E0E15", color: C.ink, fontFamily: F.mid, fontSize: 16 }} />
        <Button label="Aggiungi" onPress={add} disabled={text.trim().length < 2} />
      </View>
      {s.extra.map((t) => (
        <View key={t} style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#F4F4F8", borderRadius: 12, paddingLeft: 14, minHeight: 46 }}>
          <T kind="mid" style={{ flex: 1, color: C.text, fontSize: 15, lineHeight: 20, paddingVertical: 8 }}>{t}</T>
          {host ? <Pressable accessibilityRole="button" accessibilityLabel={"Elimina " + t} onPress={() => { tap(); send({ t: "del", text: t }); }} style={{ width: 46, height: 46, alignItems: "center", justifyContent: "center" }}><T kind="bold" style={{ color: "#5B5B6B" }}>✕</T></Pressable> : null}
        </View>
      ))}
    </Panel>
  );
  const rules = (
    <Panel style={{ gap: 10 }}>
      <Pressable accessibilityRole="button" aria-expanded={open} onPress={() => { tap(); setOpen(!open); }} style={{ flexDirection: "row", alignItems: "center", minHeight: 44 }}>
        <View style={{ flex: 1 }}>
          <Title>Regole</Title>
          <T style={{ color: C.dim, fontSize: 14, lineHeight: 20 }}>{s.packs.length} mazzi su {PACKS.length}, a {s.goal} punti, {s.seconds ? s.seconds + " secondi" : "senza tempo"}</T>
        </View>
        <T kind="bold" style={{ color: "#C5A6FF" }}>{open ? "Chiudi" : host ? "Modifica" : "Vedi"}</T>
      </Pressable>
      {open ? (
        <>
          <View>
            {PACKS.map((p, i) => <Toggle key={p.name} title={p.name} note={p.note} on={s.packs.includes(i)} locked={!host} onChange={(on) => toggle(i, on)} />)}
          </View>
          <T kind="bold">Si vince a {s.goal} punti</T>
          {host ? <Choice values={[3, 5, 7, 10]} value={s.goal} name={String} onPick={(goal) => send({ t: "set", goal })} /> : null}
          <T kind="bold">{s.seconds ? `${s.seconds} secondi per scegliere` : "Nessun limite di tempo"}</T>
          {host ? <Choice values={[45, 90, 0]} value={s.seconds} name={(n) => (n ? String(n) : "Senza")} onPick={(seconds) => send({ t: "set", seconds })} /> : null}
        </>
      ) : null}
      <Toggle title="Turni speciali" note="Ogni tanto cambia una regola: il punto vale doppio, giudicate tutti insieme, o la risposta la inventate voi." on={s.twists} locked={!host} onChange={(on) => send({ t: "set", twists: on })} />
      <View style={{ borderTopWidth: 1, borderColor: C.line, paddingTop: 10, gap: 8 }}>
        <T kind="bold">Giocatori finti{host ? "" : ": " + (ghosts || "nessuno")}</T>
        <T style={{ fontSize: 14, lineHeight: 19, color: C.dim }}>Il Caso, la Sfiga e il Karma buttano giù carte a occhi chiusi. Se vincono, fatevi due domande. In due, se scegli zero, ne entra comunque un paio. Se non viene nessuno, giochi contro tutti e tre e a turno giudicano anche loro.</T>
        {host ? <Choice values={[0, 1, 2, 3]} value={ghosts} name={(n) => (n ? String(n) : "Zero")} onPick={(ghost) => send({ t: "set", ghost })} /> : null}
      </View>
      {host && banned ? (
        <View style={{ borderTopWidth: 1, borderColor: C.line, paddingTop: 12, gap: 8 }}>
          <T style={{ color: C.dim, fontSize: 14, lineHeight: 20 }}>{banned === 1 ? "Una carta bocciata, non esce più." : `${banned} carte bocciate, non escono più.`} Vale solo qui da te.</T>
          <Button label="Riammettile tutte" onPress={forgive} />
        </View>
      ) : null}
      {enoughCards(s, people + wanted(people, ghosts)) ? null : <Note>Troppo poche carte per tutti: aggiungi un mazzo o abbassa i punti.</Note>}
    </Panel>
  );
  if (wide)
    return (
      <View style={{ flexDirection: "row", gap: 14, alignItems: "flex-start" }}>
        <View style={{ width: 340 }}>{invite}</View>
        <View style={{ flex: 1, gap: 14 }}>{table}{ours}</View>
        <View style={{ width: 390 }}>{rules}</View>
      </View>
    );
  return (
    <View style={{ gap: 14 }}>
      {crew ? table : invite}
      {crew ? invite : table}
      {ours}
      {rules}
    </View>
  );
}
