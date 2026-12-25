import { Share, Switch, View } from "react-native";
import { PACKS } from "./cards";
import { enoughCards, State } from "./engine";
import { send } from "./session";
import { C } from "./theme";
import { Button, Note, Panel, T, tap, Title } from "./ui";

function Choice({ values, value, name, onPick }: { values: number[]; value: number; name: (n: number) => string; onPick: (n: number) => void }) {
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      {values.map((n) => <Button key={n} main={n === value} selected={n === value} label={name(n)} onPress={() => onPick(n)} style={{ flex: 1 }} />)}
    </View>
  );
}

export function Lobby({ s, host }: { s: State; host: boolean }) {
  const owner = s.players.find((p) => p.id === s.host)?.name;
  const toggle = (i: number, on: boolean) => {
    const packs = on ? [...s.packs, i].sort() : s.packs.filter((p) => p !== i);
    if (packs.length) send({ t: "set", packs });
  };
  return (
    <View style={{ gap: 16 }}>
      <Panel>
        <T kind="mid" style={{ color: C.dim }}>Codice della stanza</T>
        <Title size={44} style={{ letterSpacing: 5, color: "#C9B4FF" }}>{s.code}</Title>
        <Button main label="Invita gli amici" onPress={() => void Share.share({ message: `Si gioca a Shame on Cards! Apri l'app ed entra con il codice ${s.code}` }).catch(() => {})} />
      </Panel>
      {host ? null : <Note>Aspettiamo che {owner} faccia partire la partita.</Note>}
      <Panel style={{ gap: 4 }}>
        <Title style={{ marginBottom: 6 }}>Mazzi in tavola</Title>
        {PACKS.map((p, i) => (
          <View key={p.name} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 58, borderTopWidth: 1, borderColor: C.line }}>
            <View style={{ flex: 1 }}>
              <T kind="bold">{p.name}</T>
              <T style={{ fontSize: 14, lineHeight: 19, color: C.dim }}>{p.note}</T>
            </View>
            <Switch accessibilityLabel={p.name} value={s.packs.includes(i)} disabled={!host} onValueChange={(on) => { tap(); toggle(i, on); }} trackColor={{ true: C.violet, false: "#3A3A48" }} thumbColor="#FFFFFF" />
          </View>
        ))}
      </Panel>
      <Panel>
        <T kind="bold">Si vince a {s.goal} punti</T>
        {host ? <Choice values={[3, 5, 7]} value={s.goal} name={String} onPick={(goal) => send({ t: "set", goal })} /> : null}
        <T kind="bold">{s.seconds ? `${s.seconds} secondi per scegliere` : "Nessun limite di tempo"}</T>
        {host ? <Choice values={[45, 90, 0]} value={s.seconds} name={(n) => (n ? String(n) : "Senza")} onPick={(seconds) => send({ t: "set", seconds })} /> : null}
        {enoughCards(s) ? null : <Note>Troppo poche carte per tutti: aggiungi un mazzo o abbassa i punti.</Note>}
      </Panel>
    </View>
  );
}
