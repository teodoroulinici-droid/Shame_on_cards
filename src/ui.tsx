import { LinearGradient } from "expo-linear-gradient";
import { ReactNode, useEffect, useRef } from "react";
import { AccessibilityInfo, Animated, Pressable, StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from "react-native";
import { Card } from "./cards";
import { Holo, Logo } from "./fx";
import { pieces } from "./grammar";
import { buzz } from "./sound";
import { C, F, FOIL, PAPER } from "./theme";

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
      accessibilityState={{ disabled: !!disabled, selected }}
      disabled={disabled}
      onPress={() => { tap(); onPress(); }}
      style={({ pressed }) => [s.button, main ? s.buttonMain : null, { opacity: disabled ? 0.45 : 1, transform: [{ scale: pressed ? 0.96 : 1 }] }, main && !disabled ? s.buttonGlow : null, style]}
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

/** Carta con la frase, dentro la cornice olografica. */
export function QuestionCard({ children, foot, height = 250, width = 290, small }: { children: ReactNode; foot?: string; height?: number; width?: number; small?: boolean }) {
  return (
    <View style={[s.glow, { width: "100%", maxWidth: width }]}>
      <Holo>
        <View style={[s.question, { minHeight: height }]}>
          <LinearGradient pointerEvents="none" colors={["#1D1A2B", "#0D0D12"]} style={[StyleSheet.absoluteFill, { borderRadius: 16 }]} />
          <T kind="bold" style={small ? { fontSize: 18, lineHeight: 25 } : { fontSize: 21, lineHeight: 29 }}>{children}</T>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Logo size={26} />
            {foot ? <T kind="mid" style={{ fontSize: 13, lineHeight: 18, color: C.dim }}>{foot}</T> : null}
          </View>
        </View>
      </Holo>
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

export function AnswerCard({ text, tag, index, order, onPress, showOrder }: { text: string; tag: string; index: number; order: number; onPress: () => void; showOrder: boolean }) {
  const on = order >= 0;
  const lift = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(lift, { toValue: on ? 1 : 0, useNativeDriver: true, speed: 30, bounciness: 7 }).start();
  }, [on, lift]);
  // Le carte arrivano una dopo l'altra, come distribuite.
  const deal = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(deal, { toValue: 1, delay: index * 45, useNativeDriver: true, speed: 16, bounciness: 6 }).start();
  }, [deal, index]);
  const tilt = index % 2 ? "2deg" : "-2.5deg";
  return (
    <Animated.View
      style={{
        marginRight: -14, zIndex: on ? 2 : 1, elevation: on ? 8 : 3,
        transform: [
          { translateY: deal.interpolate({ inputRange: [0, 1], outputRange: [260, 0] }) },
          { translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [index % 2 ? 5 : 0, -13] }) },
          { rotate: lift.interpolate({ inputRange: [0, 1], outputRange: [tilt, "0deg"] }) },
        ],
      }}
    >
      <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { tap(); onPress(); }}>
        <LinearGradient colors={on ? FOIL : PAPER} start={{ x: 0, y: 0 }} end={on ? { x: 1, y: 1 } : { x: 0, y: 1 }} style={[s.answer, on ? s.answerOn : null]}>
          <Text maxFontSizeMultiplier={1.15} style={[s.answerText, /\S{15}/.test(text) ? { fontSize: 11.5, lineHeight: 15.5 } : /\S{12}/.test(text) || text.length > 58 ? { fontSize: 13.5, lineHeight: 17.5 } : null]}>{text}</Text>
          <View style={s.tag}>
            <Logo size={20} color={on ? C.violet : "#9A9AAC"} tongue={on ? "#FF4D8D" : "#C4C4D0"} />
            <Text maxFontSizeMultiplier={1} numberOfLines={1} style={{ flex: 1, fontFamily: F.mid, fontSize: 11, color: "#77778A" }}>{tag}</Text>
          </View>
          {on && showOrder ? <View style={s.order}><T kind="bold" style={{ fontSize: 14, lineHeight: 18 }}>{order + 1}</T></View> : null}
        </LinearGradient>
      </Pressable>
    </Animated.View>
  );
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
  buttonGlow: { boxShadow: "0 4px 18px rgba(150,80,240,0.45)" },
  gloss: { position: "absolute", left: 0, right: 0, top: 0, height: "50%", borderTopLeftRadius: 13, borderTopRightRadius: 13 },
  tag: { position: "absolute", left: 12, right: 20, bottom: 10, flexDirection: "row", alignItems: "center", gap: 6 },
  buttonMain: { borderColor: "#C5A6FF" },
  panel: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 20, borderCurve: "continuous", padding: 20, gap: 12 },
  note: { backgroundColor: "#201A35", borderWidth: 1, borderColor: "#5A43A8", borderRadius: 14, borderCurve: "continuous", paddingVertical: 12, paddingHorizontal: 16 },
  glow: { alignSelf: "center", borderRadius: 24, boxShadow: "0 0 34px rgba(160,123,255,0.5), 0 14px 40px rgba(0,0,0,0.55)" },
  question: { borderRadius: 17, borderCurve: "continuous", backgroundColor: C.dark, padding: 20, justifyContent: "space-between", gap: 16 },
  fill: { textDecorationLine: "underline", textDecorationColor: C.violet },
  answer: { width: 146, height: 186, borderRadius: 14, borderCurve: "continuous", borderWidth: 1, borderColor: "#B9B9C6", padding: 14, paddingRight: 22, boxShadow: "-4px 3px 12px rgba(0,0,0,0.5)" },
  answerOn: { borderWidth: 2, borderColor: C.violet, padding: 13, paddingRight: 21, boxShadow: "0 0 22px rgba(139,92,255,0.85)" },
  answerText: { fontFamily: F.bold, fontSize: 15, lineHeight: 19, color: C.text },
  order: { position: "absolute", right: 20, bottom: 34, width: 28, height: 28, borderRadius: 14, backgroundColor: C.violet, alignItems: "center", justifyContent: "center" },
});
