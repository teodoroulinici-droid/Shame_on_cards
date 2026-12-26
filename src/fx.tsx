import { LinearGradient } from "expo-linear-gradient";
import { ReactNode, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import Svg, { Circle, Defs, G, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { WEB } from "./screen";
import { HOLO } from "./theme";

let still: boolean | null = null;
/** true se il telefono chiede meno animazioni (e finché non lo sappiamo). */
export function useStill() {
  const [v, setV] = useState(still ?? true);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((x) => { still = x; setV(x); });
  }, []);
  return v;
}
const turn = (ms: number) => ({ animationDuration: ms + "ms", animationIterationCount: "infinite", animationTimingFunction: "linear", animationKeyframes: { "0%": { transform: [{ rotate: "0deg" }] }, "100%": { transform: [{ rotate: "360deg" }] } } }) as ViewStyle;
const TURNS = WEB ? StyleSheet.create({ 14000: turn(14000), 26000: turn(26000) }) : null;
/** Rotazione continua. Nel browser la fa il foglio di stile, così non tiene occupato il processore. */
function Spin({ ms, style, children }: { ms: 14000 | 26000; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const a = useRef(new Animated.Value(0)).current;
  const calm = useStill();
  useEffect(() => {
    if (calm || TURNS) return;
    a.setValue(0);
    const loop = Animated.loop(Animated.timing(a, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [a, calm, ms]);
  if (TURNS) return <View style={[style, calm ? null : TURNS[ms]]}>{children}</View>;
  return <Animated.View style={[style, { transform: [{ rotate: a.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }]}>{children}</Animated.View>;
}

/** Cornice olografica: il riflesso gira piano attorno alla carta. */
export function Holo({ children, radius = 24, width = 8 }: { children: ReactNode; radius?: number; width?: number }) {
  const [d, setD] = useState(0);
  return (
    <View onLayout={(e) => setD(Math.ceil(Math.hypot(e.nativeEvent.layout.width, e.nativeEvent.layout.height)))} style={{ borderRadius: radius, borderCurve: "continuous", padding: width, overflow: "hidden", backgroundColor: "#8FB4FF" }}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
        <Spin ms={14000} style={{ width: d, height: d }}>
          <LinearGradient colors={HOLO} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1 }} />
        </Spin>
      </View>
      {children}
    </View>
  );
}

/** Luci di fondo: viola in alto, rosa e verde acqua ai lati. */
export const Aurora = () => (
  <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    <Svg width="100%" height="100%" viewBox="0 0 100 200" preserveAspectRatio="none">
      <Defs>
        {[["v", "#6A3DF0", 0.5], ["p", "#D63FA6", 0.22], ["g", "#2BC7B0", 0.16]].map(([id, color, o]) => (
          <RadialGradient key={id} id={id as string} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color as string} stopOpacity={o as number} />
            <Stop offset="1" stopColor={color as string} stopOpacity={0} />
          </RadialGradient>
        ))}
      </Defs>
      <Rect x={-30} y={-60} width={160} height={130} fill="url(#v)" />
      <Rect x={40} y={90} width={110} height={110} fill="url(#p)" />
      <Rect x={-60} y={120} width={110} height={100} fill="url(#g)" />
    </Svg>
  </View>
);

/** La faccia dell'icona: occhi andati, sorriso storto, lingua. */
export const Logo = ({ size = 40, color = "#C5A6FF", tongue = "#FF4D8D" }: { size?: number; color?: string; tongue?: string }) => (
  <Svg width={size} height={size * 0.8} viewBox="0 0 60 48">
    <Path d="M33 34v5.500a5 5 0 0 0 10 0v-7" fill={tongue} />
    <G stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none">
      <Circle cx={16} cy={14} r={7.5} />
      <Circle cx={43} cy={14} r={7.5} />
      <Path d="M9 7l14 14M23 7L9 21M36 7l14 14M50 7L36 21" />
      <Path d="M9 30l4 2 3 5 4-3q16 3 28-5" />
    </G>
  </Svg>
);

/** Raggi che girano dietro a chi vince. */
export function Rays({ size, color, children }: { size: number; color: string; children: ReactNode }) {
  const n = 12;
  const d = Array.from({ length: n }, (_, i) => {
    const p = (k: number) => { const a = ((i + k) * 2 * Math.PI) / n; return `${50 + 50 * Math.cos(a)} ${50 + 50 * Math.sin(a)}`; };
    return `M50 50L${p(0)}L${p(0.5)}Z`;
  }).join("");
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Spin ms={26000} style={StyleSheet.absoluteFill}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Defs>
            <RadialGradient id="r" cx="50%" cy="50%" r="50%"><Stop offset="0.2" stopColor={color} stopOpacity={0.55} /><Stop offset="1" stopColor={color} stopOpacity={0} /></RadialGradient>
          </Defs>
          <Path d={d} fill="url(#r)" />
        </Svg>
      </Spin>
      <View style={{ zIndex: 1, alignItems: "center" }}>{children}</View>
    </View>
  );
}
export const Crown = ({ size = 34 }: { size?: number }) => (
  <Svg width={size} height={size * 0.7} viewBox="0 0 40 28"><Path d="M4 25L1.500 7l10 7L20 2l8.500 12 10-7L36 25z" fill="#FFD27A" stroke="#7A4E00" strokeWidth={1.5} strokeLinejoin="round" /></Svg>
);
/** Rimbalzo quando il valore cambia (punti). */
export function Pop({ value, children }: { value: number; children: ReactNode }) {
  const a = useRef(new Animated.Value(1)).current;
  const last = useRef(value);
  useEffect(() => {
    if (last.current === value) return;
    last.current = value;
    a.setValue(1.9);
    Animated.spring(a, { toValue: 1, useNativeDriver: true, speed: 8, bounciness: 16 }).start();
  }, [a, value]);
  return <Animated.View style={{ transform: [{ scale: a }] }}>{children}</Animated.View>;
}
/** Annuncio a tutto schermo, poi sparisce. Non blocca i tocchi. */
export function Splash({ children }: { children: ReactNode }) {
  const a = useRef(new Animated.Value(0)).current;
  const [gone, setGone] = useState(false);
  const calm = useStill();
  useEffect(() => {
    if (calm) return;
    Animated.sequence([
      Animated.spring(a, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 12 }),
      Animated.delay(900),
      Animated.timing(a, { toValue: 2, duration: 260, useNativeDriver: true }),
    ]).start(() => setGone(true));
  }, [a, calm]);
  if (gone || calm) return null;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(8,8,13,0.86)", alignItems: "center", justifyContent: "center", padding: 24, opacity: a.interpolate({ inputRange: [0, 0.6, 1, 2], outputRange: [0, 1, 1, 0] }) }]}>
      <Animated.View style={{ alignItems: "center", gap: 12, transform: [{ scale: a.interpolate({ inputRange: [0, 1, 2], outputRange: [0.5, 1, 1.25] }) }, { rotate: "-4deg" }] }}>{children}</Animated.View>
    </Animated.View>
  );
}
