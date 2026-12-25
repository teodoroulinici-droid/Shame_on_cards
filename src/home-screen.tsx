import { LinearGradient } from "expo-linear-gradient";
import { ComponentRef, useRef, useState } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "./avatar";
import { ANSWERS, QUESTIONS } from "./cards";
import { createRoom, joinRoom, setFace, useSession } from "./session";
import { play } from "./sound";
import { C, F, FOIL } from "./theme";
import { Button, Note, Panel, QuestionCard, T, tap, Title } from "./ui";

const Fan = ({ side, text }: { side: 1 | -1; text: string }) => (
  <View style={{ position: "absolute", top: 24, alignSelf: "center", transform: [{ translateX: side * 84 }, { rotate: side * 14 + "deg" }] }}>
    <LinearGradient colors={FOIL} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 150, height: 190, borderRadius: 18, padding: 14 }}>
      <T kind="bold" style={{ color: C.text, fontSize: 14, lineHeight: 18, width: 74, alignSelf: side > 0 ? "flex-end" : "flex-start", textAlign: side > 0 ? "right" : "left" }}>{text}</T>
    </LinearGradient>
  </View>
);

export function HomeScreen() {
  const { me, notice } = useSession();
  const inset = useSafeAreaInsets();
  const [name, setName] = useState(me.name);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const nameField = useRef<ComponentRef<typeof TextInput>>(null);

  const named = () => {
    const n = name.trim();
    if (!n) {
      setError("Prima il nome. Serve anche per la lapide.");
      nameField.current?.focus();
    }
    return n;
  };
  const type = (t: string) => {
    const c = t.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
    setCode(c);
    setError("");
    if (c.length < 4) return;
    const n = named();
    if (n) joinRoom(n, c); // al quarto carattere si entra, senza altri tasti
  };
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingTop: inset.top + 8, paddingBottom: inset.bottom + 24, gap: 14, width: "100%", maxWidth: 520, alignSelf: "center" }}>
        <View style={{ height: 244, justifyContent: "center" }}>
          <Fan side={-1} text="Una bara in saldo" />
          <Fan side={1} text="Il parroco con la playlist trap" />
          <QuestionCard width={182} height={188}>
            <Title size={22}>Shame on Cards</Title>
            {"\n\n"}La serata la rovina <T kind="bold" style={{ color: C.violet }}>_____</T>.
          </QuestionCard>
        </View>
        <Panel>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <Pressable testID="face" accessibilityRole="button" accessibilityLabel="Cambia faccia" onPress={() => { tap(); play("pop"); setFace(Math.floor(Math.random() * 216)); }} style={({ pressed }) => ({ alignItems: "center", gap: 2, transform: [{ scale: pressed ? 0.92 : 1 }] })}>
              <Avatar face={me.face} size={64} />
              <T style={{ fontSize: 13, lineHeight: 18, color: C.dim }}>Cambia</T>
            </Pressable>
            <View style={{ flex: 1, gap: 6 }}>
              <T kind="mid">Come ti chiami?</T>
              <TextInput ref={nameField} accessibilityLabel="Il tuo nome" testID="name" value={name} onChangeText={(t) => { setName(t); setError(""); }} maxLength={14} autoCorrect={false} returnKeyType="done" placeholder="Nome o soprannome" placeholderTextColor="#8A8A9A" style={{ minHeight: 50, borderWidth: 1, borderColor: "#55556A", borderRadius: 14, paddingHorizontal: 14, backgroundColor: "#0E0E15", color: C.ink, fontFamily: F.mid, fontSize: 17 }} />
            </View>
          </View>
          {error || notice ? <Note>{error || notice}</Note> : null}
          <Button main label="Crea una stanza" onPress={() => { const n = named(); if (n) createRoom(n); }} style={{ minHeight: 58 }} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ flex: 1, height: 1, backgroundColor: C.line }} />
            <T style={{ color: C.dim, fontSize: 14 }}>oppure entra con il codice</T>
            <View style={{ flex: 1, height: 1, backgroundColor: C.line }} />
          </View>
          <Pressable accessible={false} onPress={() => field.current?.focus()} style={{ flexDirection: "row", justifyContent: "center", gap: 10 }}>
            {[0, 1, 2, 3].map((i) => (
              <View key={i} style={{ flex: 1, maxWidth: 68, height: 64, borderRadius: 16, borderCurve: "continuous", borderWidth: 2, borderColor: code.length === i ? C.violet : code[i] ? "#C5A6FF" : C.line, backgroundColor: "#0E0E15", alignItems: "center", justifyContent: "center" }}>
                <Title size={28}>{code[i] ?? ""}</Title>
              </View>
            ))}
            <TextInput ref={field} accessibilityLabel="Codice della stanza, 4 lettere" testID="code" value={code} onChangeText={type} autoCapitalize="characters" autoCorrect={false} autoComplete="off" caretHidden maxLength={4} style={{ position: "absolute", inset: 0, opacity: 0.02, color: "transparent", fontSize: 16 }} />
          </Pressable>
        </Panel>
        <T style={{ color: C.dim, fontSize: 14, lineHeight: 20, textAlign: "center" }}>
          A turno uno giudica, gli altri completano la frase con una carta. Vince la peggiore. Da 3 a 10 persone, {ANSWERS.length} risposte e {QUESTIONS.length} frasi, mai due volte nella stessa partita.{"\n"}Nomi e carte passano da un server pubblico: usate soprannomi.
        </T>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
