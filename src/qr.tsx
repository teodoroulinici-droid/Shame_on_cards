import { CameraView, useCameraPermissions } from "expo-camera";
import { useEffect, useRef, useState } from "react";
import { Linking, Modal, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path, Rect } from "react-native-svg";
import { findCode } from "./crypto";
import { drawQR, readyQR } from "./qr-code";
import { buzz } from "./sound";
import { C } from "./theme";
import { Button, Panel, T, Title } from "./ui";

export function QR({ text, size }: { text: string; size: number }) {
  const [art, setArt] = useState(() => readyQR(text));
  // Prima si mostra la stanza, poi il QR: chi lo inquadra ci mette comunque di più.
  useEffect(() => {
    if (art?.text === text) return;
    const t = setTimeout(() => setArt(drawQR(text)), 80);
    return () => clearTimeout(t);
  }, [text, art]);
  const { d, n } = art?.text === text ? art : { d: "", n: 39 };
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="QR per entrare nella stanza" style={{ borderRadius: 18, overflow: "hidden" }}>
      <Svg width={size} height={size} viewBox={`0 0 ${n} ${n}`}>
        <Rect width={n} height={n} fill="#FFFFFF" />
        <Path d={d} fill="#0B0B12" />
      </Svg>
    </View>
  );
}

export function Scanner({ onCode, close }: { onCode: (code: string) => void; close: () => void }) {
  const inset = useSafeAreaInsets();
  const [access, ask] = useCameraPermissions();
  const [wrong, setWrong] = useState(false);
  const done = useRef(false);
  return (
    <Modal animationType="slide" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: inset.top + 16, paddingBottom: inset.bottom + 16, paddingHorizontal: 16, gap: 16 }}>
        <Title size={22}>Inquadra il QR della stanza</Title>
        {access?.granted ? (
          <View style={{ flex: 1, borderRadius: 24, overflow: "hidden", borderWidth: 2, borderColor: C.violet }}>
            <CameraView
              style={{ flex: 1 }}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={({ data }) => {
                if (done.current) return;
                const code = findCode(data);
                if (!code) return setWrong(true);
                done.current = true;
                buzz("good");
                onCode(code);
              }}
            />
          </View>
        ) : (
          <View style={{ flex: 1, justifyContent: "center" }}>
            <Panel>
              <T>La fotocamera serve solo a leggere il QR. Non salva niente: ha visto di peggio.</T>
              {access ? <Button main label={access.canAskAgain ? "Consenti la fotocamera" : "Apri le impostazioni"} onPress={() => void (access.canAskAgain ? ask() : Linking.openSettings())} /> : null}
            </Panel>
          </View>
        )}
        {wrong ? <T style={{ textAlign: "center", color: C.pink }}>Questo QR non è di una stanza.</T> : null}
        <Button label="Annulla" onPress={close} />
      </View>
    </Modal>
  );
}
