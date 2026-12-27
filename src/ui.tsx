import { LinearGradient } from "expo-linear-gradient";
import { ReactNode, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Pressable, StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from "react-native";
import { Card } from "./cards";
import { Holo, Logo } from "./fx";
import { pieces } from "./grammar";
import { WEB } from "./screen";
import { buzz } from "./sound";
import { C, F } from "./theme";

export const tap = () => buzz();

export function T({ children, style, kind = "body" }: { children: ReactNode; style?: StyleProp<TextStyle>; kind?: keyof typeof F }) {
  return <Text maxFontSizeMultiplier={1.4} style={[{ fontFamily: F[kind], color: C.ink, fontSize: 16, lineHeight: 23 }, style]}>{children}</Text>;
}
export const Title = ({ children, size = 20, style }: { children: ReactNode; size?: number; style?: StyleProp<TextStyle> }) => (
  <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} style={[{ fontFamily: F.title, color: C.ink, fontSize: size, lineHeight: size * 1.25 }, style]}>{children}</Text>
);

export function Button({ label, onPress, main, disabled, style, selected }: {
  label: string; onPress: () => void; main?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>; selected?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      aria-disabled={!!disabled} aria-selected={selected}
      disabled={disabled}
      onPress={() => { tap(); onPress(); }}
      style={({ pressed, ...mouse }) => [s.button, main ? s.buttonMain : null, { opacity: disabled ? 0.45 : 1, transform: [{ scale: pressed ? 0.96 : 1 }] }, main && !disabled ? s.buttonGlow : null, WEB && !disabled && "hovered" in mouse && mouse.hovered ? s.buttonOver : null, style]}
    >
      <LinearGradient colors={main ? ["#6A3DF0", "#A14BEA", "#D457C8"] : ["#2A2A3A", "#1A1A25"]} start={{ x: 0, y: 0 }} end={main ? { x: 1, y: 0.4 } : { x: 0, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 13 }]} />
      {main ? <LinearGradient colors={["rgba(255,255,255,0.28)", "rgba(255,255,255,0)"]} style={s.gloss} /> : null}
      <T kind="bold" style={{ textAlign: "center" }}>{label}</T>
    </Pressable>
  );
}

export const Panel = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => (
  <View style={[s.panel, style]}>
    <LinearGradient pointerEvents="none" colors={["#1F1D30", "#12121A"]} style={[StyleSheet.absoluteFill, { borderRadius: 19 }]} />
    {children}
  </View>
);
export const Note = ({ children }: { children: ReactNode }) => (
  <View accessibilityLiveRegion="polite" style={s.note}><T kind="mid">{children}</T></View>
);

const lines = (font: number, tight?: boolean) => ({ fontSize: font, lineHeight: Math.round(font * (tight ? 1.34 : 1.38)) });
/** Carta con la frase, dentro la cornice olografica. */
export function QuestionCard({ children, height = 250, width = 290, font = 21, tight }: { children: ReactNode; height?: number; width?: number; font?: number; tight?: boolean }) {
  return (
    <View testID="frase" style={[s.glow, { width: "100%", maxWidth: width }]}>
      <Holo width={tight ? 6 : 8}>
        <View style={[s.question, { minHeight: height }, tight ? { padding: 14 } : null]}>
          <LinearGradient pointerEvents="none" colors={["#1D1A2B", "#0D0D12"]} style={[StyleSheet.absoluteFill, { borderRadius: 16 }]} />
          <T kind="bold" style={lines(font, tight)}>{children}</T>
          {tight ? null : <View><Logo size={26} /></View>}
        </View>
      </Holo>
    </View>
  );
}

export type Fit = { font: number; width: number; tight?: boolean };
const EDGE = { loose: 28, tight: 20 }; // cornice più margine, per lato
const FOOT = 42; // faccina in fondo alla carta e il suo spazio
const before: Record<string, { i: number; room: number }> = {}; // l'ultima misura buona: il turno dopo parte già da quella
/**
 * Carta che sta sempre tutta nello schermo. Prova di nascosto ogni misura con la frase più lunga che può venirne fuori (worst)
 * e usa la prima che entra in "room": così non si taglia niente, e il testo non cambia misura mentre si scelgono le carte.
 */
export function FitCard({ children, worst, room, height, sizes, kind }: { children: ReactNode; worst: string; room: number; height: number; sizes: Fit[]; kind: string }) {
  const [tall, setTall] = useState<number[]>([]);
  const needs = (i: number) => tall[i] + (sizes[i].tight ? EDGE.tight * 2 : EDGE.loose * 2 + FOOT);
  const known = room > 0 && sizes.every((_, i) => tall[i] > 0);
  const fits = known ? sizes.findIndex((_, i) => needs(i) <= room) : before[kind]?.i ?? 0;
  const pick = fits < 0 ? sizes.length - 1 : Math.min(fits, sizes.length - 1);
  const size = sizes[pick], space = known ? room : before[kind]?.room ?? 0;
  useEffect(() => { if (known) before[kind] = { i: pick, room }; }, [known, kind, pick, room]);
  return (
    <View style={{ width: "100%", alignSelf: "center" }}>
      <View aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden pointerEvents="none" style={{ height: 0, overflow: "hidden" }}>
        {/* Fuori dal flusso: dentro un contenitore alto zero Android misurerebbe alto zero anche il testo. */}
        <View style={{ position: "absolute", top: 0, left: 0, right: 0, alignItems: "center" }}>
          {sizes.map((z, i) => (
            <View key={i} style={{ width: "100%", maxWidth: z.width, paddingHorizontal: z.tight ? EDGE.tight : EDGE.loose }}>
              <View onLayout={(e) => { const h = Math.ceil(e.nativeEvent.layout.height); setTall((t) => { if (t[i] === h) return t; const n = [...t]; n[i] = h; return n; }); }}>
                <T kind="bold" style={lines(z.font, z.tight)}>{worst}</T>
              </View>
            </View>
          ))}
        </View>
      </View>
      <QuestionCard {...size} height={Math.max(0, Math.min(height, space ? space - (size.tight ? 12 : 16) : height))}>{children}</QuestionCard>
    </View>
  );
}

/** La stessa frase come testo semplice, per la voce e per la condivisione. */
export const sentence = (question: Card, cards: string[]) => pieces(question.t, cards).map((p) => p.text).join("");
/** Frase con le risposte al posto degli spazi. */
export function Filled({ question, cards = [] }: { question: Card; cards?: string[] }) {
  return pieces(question.t, cards).map((p, i) => (
    <Text key={i} style={p.card ? (p.text === "______" ? { color: C.violet } : s.fill) : undefined}>{p.text}</Text>
  ));
}

/** Entrata morbida quando cambia la fase, ferma se il telefono chiede meno animazioni. */
export function Enter({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((still) => {
      if (!live) return;
      if (still) a.setValue(1);
      else Animated.timing(a, { toValue: 1, duration: 260, useNativeDriver: true }).start();
    });
    return () => { live = false; };
  }, [a]);
  return <Animated.View style={[{ opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }, style]}>{children}</Animated.View>;
}

const s = StyleSheet.create({
  button: { minHeight: 50, borderRadius: 14, borderCurve: "continuous", borderWidth: 1, borderColor: C.line, backgroundColor: "#20202C", paddingHorizontal: 14, paddingVertical: 10, justifyContent: "center" },
  buttonOver: { filter: "brightness(1.18)" },
  buttonGlow: { boxShadow: "0 4px 18px rgba(150,80,240,0.45)" },
  gloss: { position: "absolute", left: 0, right: 0, top: 0, height: "50%", borderTopLeftRadius: 13, borderTopRightRadius: 13 },
  buttonMain: { borderColor: "#C5A6FF" },
  panel: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 20, borderCurve: "continuous", padding: 20, gap: 12 },
  note: { backgroundColor: "#201A35", borderWidth: 1, borderColor: "#5A43A8", borderRadius: 14, borderCurve: "continuous", paddingVertical: 12, paddingHorizontal: 16 },
  glow: { alignSelf: "center", borderRadius: 24, boxShadow: "0 0 34px rgba(160,123,255,0.5), 0 14px 40px rgba(0,0,0,0.55)" },
  question: { borderRadius: 17, borderCurve: "continuous", backgroundColor: C.dark, padding: 20, justifyContent: "space-between", gap: 16 },
  fill: { textDecorationLine: "underline", textDecorationColor: C.violet },
});
