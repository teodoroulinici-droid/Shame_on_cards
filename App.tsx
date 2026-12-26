import { Orbitron_800ExtraBold } from "@expo-google-fonts/orbitron/800ExtraBold";
import { Rubik_400Regular } from "@expo-google-fonts/rubik/400Regular";
import { Rubik_500Medium } from "@expo-google-fonts/rubik/500Medium";
import { Rubik_600SemiBold } from "@expo-google-fonts/rubik/600SemiBold";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { AppState, Linking, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { HomeScreen } from "./src/home-screen";
import { findCode } from "./src/crypto";
import { warmUp } from "./src/sound";
import { Aurora } from "./src/fx";
import { boot, setInvite, useSession, wake } from "./src/session";
import { TableScreen } from "./src/table-screen";
import { C } from "./src/theme";

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function App() {
  const [loaded, failed] = useFonts({ Orbitron_800ExtraBold, Rubik_400Regular, Rubik_500Medium, Rubik_600SemiBold });
  const { booted, me } = useSession();
  const ready = booted && (loaded || failed);
  useEffect(() => {
    const invited = (url?: string | null) => {
      const code = url && findCode(url);
      if (code) setInvite(code);
    };
    warmUp();
    boot().then(() => Linking.getInitialURL()).then(invited).catch(() => {});
    const link = Linking.addEventListener("url", (e) => invited(e.url));
    const sub = AppState.addEventListener("change", (s) => s === "active" && wake());
    return () => { sub.remove(); link.remove(); };
  }, []);
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  return (
    <SafeAreaProvider>
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <StatusBar style="light" />
        <Aurora />
        {ready ? me.code ? <TableScreen /> : <HomeScreen /> : null}
      </View>
    </SafeAreaProvider>
  );
}
