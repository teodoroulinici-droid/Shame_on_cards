import { LinearGradient } from "expo-linear-gradient";
import { ReactNode, useEffect, useRef } from "react";
import { AccessibilityInfo, Animated, Pressable, StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from "react-native";
import { Card } from "./cards";
import { buzz } from "./sound";
import { C, F, FOIL, HOLO, PAPER } from "./theme";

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
      style={({ pressed }) => [s.button, main ? s.buttonMain : null, { opacity: disabled ? 0.45 : pressed ? 0.75 : 1 }, style]}
    >
      {main ? <LinearGradient colors={["#6A3DF0", "#A14BEA"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} /> : null}
      <T kind="bold" style={{ textAlign: "center" }}>{label}</T>
    </Pressable>
  );
}

export const Panel = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[s.panel, style]}>{children}</View>;
export const Note = ({ children }: { children: ReactNode }) => (
  <View accessibilityLiveRegion="polite" style={s.note}><T kind="mid">{children}</T></View>
);

/** Carta con la frase, dentro la cornice olografica. */
export function QuestionCard({ children, foot, height = 250, width = 290, small }: { children: ReactNode; foot?: string; height?: number; width?: number; small?: boolean }) {
  return (
    <View style={[s.glow, { width: "100%", maxWidth: width }]}>
      <LinearGradient colors={HOLO} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.holo}>
        <View style={[s.question, { minHeight: height }]}>
          <T kind="bold" style={small ? { fontSize: 18, lineHeight: 25 } : { fontSize: 21, lineHeight: 29 }}>{children}</T>
          {foot ? <T kind="mid" style={{ fontSize: 13, color: C.dim }}>{foot}</T> : null}
        </View>
      </LinearGradient>
    </View>
  );
}

const lower = (t: string) => (/^(Dio|Satana)\b/.test(t) ? t : t[0].toLowerCase() + t.slice(1));
/** La stessa frase come testo semplice, per la voce e per la condivisione. */
export function sentence(question: Card, cards: string[]) {
  let i = 0;
  return question.t.replace(/___/g, (_, at: number) => {
    const c = cards[i++] ?? "";
    const before = question.t.slice(0, at);
    return !before.trim() || /[.?]\s*"?\s*$/.test(before) ? c : lower(c);
  });
}
/** Frase con le risposte al posto degli spazi. */
export function Filled({ question, cards = [] }: { question: Card; cards?: string[] }) {
  const parts = question.t.split("___");
  let before = "";
  return parts.map((part, i) => {
    before += part;
    if (i === parts.length - 1) return <Text key={i}>{part}</Text>;
    const start = !before.trim() || /[.?]\s*"?\s*$/.test(before);
    const card = cards[i];
    const text = card === undefined ? "______" : start ? card : lower(card);
    before += text;
    return (
      <Text key={i}>
        {part}
        <Text style={card === undefined ? { color: C.violet } : s.fill}>{text}</Text>
      </Text>
    );
  });
}

export function AnswerCard({ text, index, order, onPress, showOrder }: { text: string; index: number; order: number; onPress: () => void; showOrder: boolean }) {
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
          <Text maxFontSizeMultiplier={1.15} style={[s.answerText, /\S{12}/.test(text) || text.length > 58 ? { fontSize: 13.5, lineHeight: 17.5 } : null]}>{text}</Text>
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
  button: { minHeight: 50, borderRadius: 14, borderCurve: "continuous", borderWidth: 1, borderColor: C.line, backgroundColor: "#20202C", paddingHorizontal: 14, paddingVertical: 10, justifyContent: "center", overflow: "hidden" },
  buttonMain: { borderColor: "#C5A6FF" },
  panel: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 20, borderCurve: "continuous", padding: 20, gap: 12 },
  note: { backgroundColor: "#201A35", borderWidth: 1, borderColor: "#5A43A8", borderRadius: 14, borderCurve: "continuous", paddingVertical: 12, paddingHorizontal: 16 },
  glow: { alignSelf: "center", borderRadius: 24, boxShadow: "0 0 30px rgba(160,123,255,0.45)" },
  holo: { borderRadius: 24, borderCurve: "continuous", padding: 8 },
  question: { borderRadius: 17, borderCurve: "continuous", backgroundColor: C.dark, padding: 20, justifyContent: "space-between", gap: 16 },
  fill: { textDecorationLine: "underline", textDecorationColor: C.violet },
  answer: { width: 146, height: 186, borderRadius: 14, borderCurve: "continuous", borderWidth: 1, borderColor: "#B9B9C6", padding: 14, paddingRight: 22, boxShadow: "-4px 3px 12px rgba(0,0,0,0.5)" },
  answerOn: { borderWidth: 2, borderColor: C.violet, padding: 13, paddingRight: 21, boxShadow: "0 0 22px rgba(139,92,255,0.85)" },
  answerText: { fontFamily: F.bold, fontSize: 15, lineHeight: 19, color: C.text },
  order: { position: "absolute", left: 12, bottom: 12, width: 28, height: 28, borderRadius: 14, backgroundColor: C.violet, alignItems: "center", justifyContent: "center" },
});
