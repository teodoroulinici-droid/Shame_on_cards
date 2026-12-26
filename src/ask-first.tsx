import { useSyncExternalStore } from "react";
import { Alert, Modal, Pressable, View } from "react-native";
import { WEB } from "./screen";
import { C } from "./theme";
import { Button, T, Title } from "./ui";

export type Choice = { text: string; style?: "cancel" | "destructive"; onPress?: () => void };
let open: { title: string; text: string; choices: Choice[] } | null = null;
const subs = new Set<() => void>();
const put = (q: typeof open) => {
  open = q;
  subs.forEach((f) => f());
};
/** Domanda prima di un passo che non si annulla: la finestra di sistema sul telefono, la nostra nel browser. */
export const askFirst = (title: string, text: string, choices: Choice[]) => (WEB ? put({ title, text, choices }) : Alert.alert(title, text, choices));

/** Va messa una volta sola, sopra a tutto. */
export function AskLayer() {
  const q = useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => open, () => open);
  if (!q) return null;
  const pick = (c?: Choice) => {
    put(null);
    c?.onPress?.();
  };
  const stay = q.choices.find((c) => c.style === "cancel");
  return (
    <Modal transparent animationType="fade" onRequestClose={() => pick(stay)}>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20 }}>
        <Pressable accessibilityLabel="Chiudi" onPress={() => pick(stay)} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.7)" }} />
        <View style={{ width: "100%", maxWidth: 420, backgroundColor: C.panel, borderRadius: 24, borderWidth: 1, borderColor: C.line, padding: 22, gap: 12 }}>
          <Title>{q.title}</Title>
          <T style={{ marginBottom: 6 }}>{q.text}</T>
          {q.choices.filter((c) => c !== stay).map((c) => <Button key={c.text} label={c.text} onPress={() => pick(c)} />)}
          {stay ? <Button main label={stay.text} onPress={() => pick(stay)} /> : null}
        </View>
      </View>
    </Modal>
  );
}
