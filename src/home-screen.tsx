import * as Clipboard from "expo-clipboard";
import { LinearGradient } from "expo-linear-gradient";
import { ComponentRef, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Linking, Pressable, ScrollView, TextInput, View } from "react-native";
import { DOWNLOAD, useUpdate, VERSION } from "./update";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "./avatar";
import { ANSWERS, QUESTIONS } from "./cards";
import { cleanCode, CODE_LENGTH, findCode, showCode } from "./crypto";
import { Scanner } from "./qr";
import { Help } from "./menu";
import { backToTable, createRoom, forgetTable, joinRoom, setFace, setInvite, useSession } from "./session";
import { useScreen, WEB } from "./screen";
import { play } from "./sound";
import { C, F, FOIL } from "./theme";
import { Button, Note, Panel, QuestionCard, T, tap, Title } from "./ui";

const Fan = ({ side, text }: { side: 1 | -1; text: string }) => (
  <View style={{ position: "absolute", top: 38, alignSelf: "center", transform: [{ translateX: side * 84 }, { rotate: side * 14 + "deg" }] }}>
    <LinearGradient colors={FOIL} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 150, height: 190, borderRadius: 18, padding: 14 }}>
      <T kind="bold" style={{ color: C.text, fontSize: 14, lineHeight: 18, width: 74, alignSelf: side > 0 ? "flex-end" : "flex-start", textAlign: side > 0 ? "right" : "left" }}>{text}</T>
    </LinearGradient>
  </View>
);

/** "Anna", "Anna e Marco", "Anna, Marco e altri 3". */
const list = (names: string[]) => names.length > 3 ? `${names.slice(0, 2).join(", ")} e altri ${names.length - 2}` : names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : names[0];

export function HomeScreen() {
  const update = useUpdate();
  const { me, notice, invite, recent } = useSession();
  const inset = useSafeAreaInsets();
  const { wide } = useScreen();
  const [name, setName] = useState(me.name);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [scan, setScan] = useState(false);
  const [help, setHelp] = useState(false);
  const nameField = useRef<ComponentRef<typeof TextInput>>(null);

  const named = () => {
    const n = name.trim();
    if (!n) {
      setError("Prima il nome. Serve anche per la lapide.");
      nameField.current?.focus();
    }
    return n;
  };
  const enter = (c: string) => {
    setCode(c);
    setError("");
    const n = named();
    if (n) joinRoom(n, c);
  };
  const type = (t: string) => {
    const c = findCode(t) ?? cleanCode(t); // si può incollare anche l'invito intero
    setCode(c);
    setError("");
    if (c.length === CODE_LENGTH && c !== code) enter(c);
  };
  const paste = async () => {
    const c = findCode(await Clipboard.getStringAsync().catch(() => ""));
    if (c) enter(c);
    else setError("Negli appunti non c'è un invito. Copia prima il messaggio che ti hanno mandato.");
  };
  // Invito aperto da un link o dal QR con la fotocamera del telefono.
  useEffect(() => {
    if (!invite) return;
    setInvite("");
    setCode(invite);
    const n = name.trim();
    if (n) joinRoom(n, invite);
    else setError("Invito ricevuto. Scrivi il tuo nome ed entra.");
  }, [invite, name]);
  const invited = code.length === CODE_LENGTH;
  const hero = (
    <View style={{ height: 268, justifyContent: "center" }}>
      <Fan side={-1} text="Una bara in saldo" />
      <Fan side={1} text="Il parroco con la playlist trap" />
      <QuestionCard width={182} height={188}>
        <Title size={22}>Shame on Cards</Title>
        {"\n"}La serata la rovina <T kind="bold" style={{ color: C.violet }}>_____</T>.
      </QuestionCard>
    </View>
  );
  const form = (
    <>
      {update ? (
        <Panel style={{ borderColor: C.lime }}>
          <Title size={18}>È uscita la versione {update}</Title>
          <T style={{ color: C.dim }}>Si installa sopra a quella che hai. Meglio averla tutti uguale prima di giocare.</T>
          <Button main label="Scarica l'aggiornamento" onPress={() => void Linking.openURL(DOWNLOAD).catch(() => {})} />
        </Panel>
      ) : null}
      <Panel>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <Pressable testID="face" accessibilityRole="button" accessibilityLabel="Cambia faccia" onPress={() => { tap(); play("pop"); setFace(Math.floor(Math.random() * 216)); }} style={({ pressed }) => ({ alignItems: "center", gap: 2, transform: [{ scale: pressed ? 0.92 : 1 }] })}>
            <Avatar face={me.face} size={64} />
            <T style={{ fontSize: 13, lineHeight: 18, color: C.dim }}>Cambia</T>
          </Pressable>
          <View style={{ flex: 1, gap: 6 }}>
            <T kind="mid">Come ti chiami?</T>
            <TextInput ref={nameField} accessibilityLabel="Il tuo nome" testID="name" value={name} onChangeText={(t) => { setName(t); setError(""); }} maxLength={14} autoCorrect={false} returnKeyType="done" autoFocus={WEB && wide && !me.name} onSubmitEditing={() => invited && enter(code)} placeholder="Nome o soprannome" placeholderTextColor="#8A8A9A" style={{ minHeight: 50, borderWidth: 1, borderColor: "#55556A", borderRadius: 14, paddingHorizontal: 14, backgroundColor: "#0E0E15", color: C.ink, fontFamily: F.mid, fontSize: 17 }} />
          </View>
        </View>
        {error || notice ? <Note>{error || notice}</Note> : null}
        {invited ? <Button main label="Entra nella stanza" onPress={() => enter(code)} style={{ minHeight: 58 }} /> : null}
        {recent ? (
          <View style={{ borderWidth: 1, borderColor: "#5A43A8", backgroundColor: "#191430", borderRadius: 16, borderCurve: "continuous", padding: 14, gap: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <T kind="bold">Il solito tavolo</T>
                <T style={{ fontSize: 14, lineHeight: 19, color: C.dim }}>Con {list(recent.names)}. Chi arriva prima lo apre, gli altri si siedono. Niente codici.</T>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Dimentica questo tavolo" onPress={() => { tap(); forgetTable(); }} hitSlop={6} style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}><T kind="bold" style={{ color: C.dim }}>✕</T></Pressable>
            </View>
            <Button main={!invited} label="Torna al tavolo" onPress={() => { const n = named(); if (n) backToTable(n); }} style={{ minHeight: 56 }} />
          </View>
        ) : null}
        <Button main={!recent && !invited} label="Crea una stanza" onPress={() => { const n = named(); if (n) createRoom(n); }} style={{ minHeight: 58 }} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ flex: 1, height: 1, backgroundColor: C.line }} />
          <T style={{ color: C.dim, fontSize: 14 }}>oppure entra con un invito</T>
          <View style={{ flex: 1, height: 1, backgroundColor: C.line }} />
        </View>
        <View style={{ flexDirection: "row", gap: 10 }}>
          {WEB ? null : <Button label="Inquadra il QR" onPress={() => { if (named()) setScan(true); }} style={{ flex: 1 }} />}
          <Button label="Incolla invito" onPress={() => void paste()} style={{ flex: 1 }} />
        </View>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <TextInput accessibilityLabel="Codice della stanza, 12 caratteri" testID="code" value={showCode(code)} onChangeText={type} autoCapitalize="characters" autoCorrect={false} autoComplete="off" placeholder="ABCD-EFGH-JKMN" placeholderTextColor="#8A8A9A" style={{ flex: 1, minWidth: 0, minHeight: 54, borderWidth: 1, borderColor: code ? C.violet : "#55556A", borderRadius: 14, paddingHorizontal: 12, backgroundColor: "#0E0E15", color: C.ink, fontFamily: F.bold, fontSize: 18, letterSpacing: 1, textAlign: "center" }} />
        </View>
        {code && code.length < CODE_LENGTH ? <T style={{ color: C.dim, fontSize: 14, lineHeight: 19, textAlign: "center" }}>Ancora {CODE_LENGTH - code.length}. Nel codice non ci sono mai I, L, O, 0 e 1.</T> : null}
      </Panel>
    </>
  );
  const about = (
    <>
      <T style={{ color: C.dim, fontSize: 14, lineHeight: 20, textAlign: "center" }}>
        A turno uno giudica, gli altri completano la frase con una carta. Vince la peggiore. Da 2 a 10 persone, {ANSWERS.length} risposte e {QUESTIONS.length} frasi, mai due volte nella stessa partita.{"\n"}Le partite sono cifrate: le legge solo chi ha l'invito.{"\n"}Versione {VERSION}
      </T>
      <Button label="Come si gioca" onPress={() => setHelp(true)} />
    </>
  );
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={wide ? { flexGrow: 1, justifyContent: "center", paddingVertical: 24 } : { padding: 16, paddingTop: inset.top + 8, paddingBottom: inset.bottom + 24, gap: 14, width: "100%", maxWidth: 520, alignSelf: "center" }}>
        {wide ? (
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 64 }}>
            <View style={{ width: 430, gap: 20 }}>
              <View style={{ height: 372, justifyContent: "center", transform: [{ scale: 1.35 }] }}>{hero}</View>
              {about}
            </View>
            <View style={{ width: 460, gap: 14 }}>{form}</View>
          </View>
        ) : (
          <>
            {hero}
            {form}
            {about}
          </>
        )}
      </ScrollView>
      {help ? <Help close={() => setHelp(false)} /> : null}
      {scan ? <Scanner close={() => setScan(false)} onCode={(c) => { setScan(false); enter(c); }} /> : null}
    </KeyboardAvoidingView>
  );
}
