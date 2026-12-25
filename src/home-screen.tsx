import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { KeyboardAvoidingView, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ANSWERS, QUESTIONS } from "./cards";
import { createRoom, joinRoom, useSession } from "./session";
import { C, F, FOIL } from "./theme";
import { Button, Note, Panel, QuestionCard, T, Title } from "./ui";

const input = { minHeight: 50, borderWidth: 1, borderColor: "#55556A", borderRadius: 14, paddingHorizontal: 14, backgroundColor: "#0E0E15", color: C.ink, fontFamily: F.mid, fontSize: 17 } as const;

const Fan = ({ side, text }: { side: 1 | -1; text: string }) => (
  <View style={{ position: "absolute", top: 34, alignSelf: "center", transform: [{ translateX: side * 84 }, { rotate: side * 14 + "deg" }] }}>
    <LinearGradient colors={FOIL} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 160, height: 220, borderRadius: 18, padding: 14 }}>
      <T kind="bold" style={{ color: C.text, fontSize: 14, lineHeight: 18, width: 78, alignSelf: side > 0 ? "flex-end" : "flex-start", textAlign: side > 0 ? "right" : "left" }}>{text}</T>
    </LinearGradient>
  </View>
);

export function HomeScreen() {
  const { me } = useSession();
  const inset = useSafeAreaInsets();
  const [name, setName] = useState(me.name);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const go = (join: boolean) => {
    const n = name.trim();
    if (!n) return setError("Scrivi prima il tuo nome.");
    if (!join) return void createRoom(n);
    if (!/^[A-Z]{5}$/.test(code)) return setError("Il codice è di 5 lettere.");
    joinRoom(n, code);
  };
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingTop: inset.top + 12, paddingBottom: inset.bottom + 24, gap: 16, width: "100%", maxWidth: 560, alignSelf: "center" }}>
        <View style={{ height: 290, justifyContent: "center" }}>
          <Fan side={-1} text="Una lasagna senziente" />
          <Fan side={1} text="Un bidet emotivo" />
          <QuestionCard width={186} height={228}>
            <Title size={22}>Shame on Cards</Title>
            {"\n\n"}La serata la rovina <T kind="bold" style={{ color: C.violet }}>______</T>.
          </QuestionCard>
        </View>
        <Panel>
          <Title>Siediti a tavola</Title>
          {error ? <Note>{error}</Note> : null}
          <T kind="mid">Come ti chiami?</T>
          <TextInput accessibilityLabel="Il tuo nome" testID="name" style={input} value={name} onChangeText={setName} maxLength={14} autoCorrect={false} returnKeyType="done" />
          <T kind="mid">Codice della stanza</T>
          <TextInput accessibilityLabel="Codice della stanza" testID="code" style={input} value={code} onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z]/g, ""))} maxLength={5} autoCapitalize="characters" autoCorrect={false} placeholder="5 lettere" placeholderTextColor="#8A8A9A" onSubmitEditing={() => go(true)} />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button main label="Entra" onPress={() => go(true)} style={{ flex: 1 }} />
            <Button label="Crea stanza" onPress={() => go(false)} style={{ flex: 1 }} />
          </View>
        </Panel>
        <Panel>
          <Title>Come si gioca</Title>
          <T>A turno uno fa il giudice. Gli altri completano la frase con una delle loro carte. Il giudice scopre le risposte e premia la peggiore, cioè la migliore.</T>
          <T style={{ color: C.dim, fontSize: 14, lineHeight: 20 }}>Da 3 a 10 giocatori. {ANSWERS.length} risposte e {QUESTIONS.length} frasi, nessuna ripetuta nella stessa partita. Serve internet: nomi e carte giocate passano da un server pubblico, quindi usa un soprannome.</T>
        </Panel>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
