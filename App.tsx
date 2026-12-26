import { Orbitron_800ExtraBold } from "@expo-google-fonts/orbitron/800ExtraBold";
import { Rubik_400Regular } from "@expo-google-fonts/rubik/400Regular";
import { Rubik_500Medium } from "@expo-google-fonts/rubik/500Medium";
import { Rubik_600SemiBold } from "@expo-google-fonts/rubik/600SemiBold";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { AppState, Linking, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AskLayer } from "./src/ask-first";
import { findCode } from "./src/crypto";
import { Aurora, Logo } from "./src/fx";
import { HomeScreen } from "./src/home-screen";
import { WEB } from "./src/screen";
import { boot, pause, session, setInvite, useSession, wake } from "./src/session";
import { warmUp } from "./src/sound";
import { claimTab } from "./src/tab";
import { TableScreen } from "./src/table-screen";
import { C } from "./src/theme";
import { Button, Panel, T, Title } from "./src/ui";

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function App() {
  const [loaded, failed] = useFonts({ Orbitron_800ExtraBold, Rubik_400Regular, Rubik_500Medium, Rubik_600SemiBold });
  const { booted, me } = useSession();
  const [elsewhere, setElsewhere] = useState(false); // il gioco è già aperto in un'altra scheda del browser
  const fonts = loaded || !!failed;
  const ready = booted && fonts;
  const start = async (steal: boolean) => {
    const mine = await claimTab(steal, () => { pause(); setElsewhere(true); });
    setElsewhere(!mine);
    if (mine) await boot();
  };
  useEffect(() => {
    const invited = (url?: string | null) => {
      const code = url && findCode(url);
      if (code) setInvite(code);
      // Il codice non resta nell'indirizzo: ricaricando la pagina riporterebbe in una stanza vecchia.
      if (code && WEB) history.replaceState(null, "", location.pathname + location.search);
    };
    warmUp();
    start(false).then(() => Linking.getInitialURL()).then(invited).catch(() => {});
    const link = Linking.addEventListener("url", (e) => invited(e.url));
    const sub = AppState.addEventListener("change", (s) => s === "active" && wake());
    if (!WEB) return () => { sub.remove(); link.remove(); };
    const pasted = () => invited(location.href);
    // Chiudere per sbaglio la scheda di chi tiene la partita la lascerebbe a metà per tutti.
    const hold = (e: BeforeUnloadEvent) => {
      const { me, state } = session();
      if (me.host && state && state.phase !== "lobby" && state.players.some((p) => p.on && !p.bot && p.id !== me.id)) e.preventDefault();
    };
    window.addEventListener("hashchange", pasted);
    window.addEventListener("beforeunload", hold);
    return () => { sub.remove(); link.remove(); window.removeEventListener("hashchange", pasted); window.removeEventListener("beforeunload", hold); };
    // solo all'avvio
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  return (
    <SafeAreaProvider>
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <StatusBar style="light" />
        <Aurora />
        {ready ? me.code ? <TableScreen /> : <HomeScreen /> : elsewhere && fonts ? (
          <View style={{ flex: 1, justifyContent: "center", padding: 16, width: "100%", maxWidth: 480, alignSelf: "center" }}>
            <Panel style={{ alignItems: "center" }}>
              <View><Logo size={84} /></View>
              <Title style={{ textAlign: "center" }}>Il gioco è in un'altra scheda</Title>
              <T style={{ textAlign: "center" }}>Una mano sola alla volta. Se vuoi continuare da qui, di là si ferma.</T>
              <Button main label="Gioca qui" onPress={() => void start(true)} style={{ alignSelf: "stretch" }} />
            </Panel>
          </View>
        ) : null}
        <AskLayer />
      </View>
    </SafeAreaProvider>
  );
}
