import { CameraView, useCameraPermissions } from "expo-camera";
import qrcode from "qrcode-generator";
import { useMemo, useRef, useState } from "react";
import { Linking, Modal, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path, Rect } from "react-native-svg";
import { findCode } from "./crypto";
import { buzz } from "./sound";
import { C } from "./theme";
import { Button, Panel, T, Title } from "./ui";

export function QR({ text, size }: { text: string; size: number }) {
  const { d, n } = useMemo(() => {
    const q = qrcode(0, "M");
    q.addData(text);
    q.make();
    const n = q.getModuleCount();
    let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 3} ${y + 3}h1v1h-1z`;
    return { d, n: n + 6 };
  }, [text]);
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
