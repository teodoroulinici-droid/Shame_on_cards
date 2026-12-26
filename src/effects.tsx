import { ReactNode, useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { onReaction, react, REACTIONS } from "./session";
import { play } from "./sound";
import { C, HOLO } from "./theme";
import { tap } from "./ui";

type Fly = { key: number; i: number; x: number };
let count = 0;

function Flying({ i, x, height, done }: { i: number; x: number; height: number; done: () => void }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(a, { toValue: 1, duration: 2100, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(done);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const mid = [0, 0.15, 0.7, 1];
  return (
    <Animated.View style={{
      position: "absolute", bottom: 90, left: x, opacity: a.interpolate({ inputRange: mid, outputRange: [0, 1, 1, 0] }),
      transform: [
        { translateY: a.interpolate({ inputRange: [0, 1], outputRange: [0, -height * 0.62] }) },
        { translateX: a.interpolate({ inputRange: [0, 0.3, 0.65, 1], outputRange: [0, 16, -14, 8] }) },
        { scale: a.interpolate({ inputRange: mid, outputRange: [0.4, 1.25, 1, 0.9] }) },
      ],
    }}>
      <Text style={{ fontSize: 40 }}>{REACTIONS[i]}</Text>
    </Animated.View>
  );
}
/** Strato sopra al tavolo in cui volano le reazioni di tutti. */
export function ReactionLayer() {
  const { width, height } = useWindowDimensions();
  const [list, setList] = useState<Fly[]>([]);
  useEffect(() => onReaction((i) => {
    play("pop");
    setList((l) => [...l.slice(-24), { key: ++count, i, x: 20 + Math.random() * (width - 90) }]);
  }), [width]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {list.map((f) => <Flying key={f.key} i={f.i} x={f.x} height={height} done={() => setList((l) => l.filter((o) => o.key !== f.key))} />)}
    </View>
  );
}
export const ReactionBar = () => (
  <View style={{ flexDirection: "row", justifyContent: "center", gap: 6 }}>
    {REACTIONS.map((e, i) => (
      <Pressable key={e} accessibilityRole="button" accessibilityLabel={"Reazione " + e} onPress={() => { tap(); react(i); }} style={({ pressed }) => ({ width: 52, height: 48, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, transform: [{ scale: pressed ? 0.88 : 1 }] })}>
        <Text style={{ fontSize: 24 }}>{e}</Text>
      </Pressable>
    ))}
  </View>
);

const BITS = Array.from({ length: 34 }, (_, i) => ({ x: Math.random(), d: 1500 + Math.random() * 1500, wait: Math.random() * 350, spin: Math.random() * 900 - 450, w: 7 + (i % 3) * 3, color: HOLO[i % HOLO.length], sway: Math.random() * 90 - 45 }));
export function Confetti() {
  const { width, height } = useWindowDimensions();
  const a = useRef(BITS.map(() => new Animated.Value(0))).current;
  useEffect(() => {
    Animated.parallel(a.map((v, i) => Animated.timing(v, { toValue: 1, duration: BITS[i].d, delay: BITS[i].wait, easing: Easing.in(Easing.quad), useNativeDriver: true }))).start();
  }, [a]);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
      {BITS.map((b, i) => (
        <Animated.View key={i} style={{ position: "absolute", top: -20, left: b.x * width, width: b.w, height: b.w * 1.6, borderRadius: 2, backgroundColor: b.color, transform: [
          { translateY: a[i].interpolate({ inputRange: [0, 1], outputRange: [0, height + 60] }) },
          { translateX: a[i].interpolate({ inputRange: [0, 1], outputRange: [0, b.sway] }) },
          { rotate: a[i].interpolate({ inputRange: [0, 1], outputRange: ["0deg", b.spin + "deg"] }) },
        ] }} />
      ))}
    </View>
  );
}

/** Carta che si gira quando il giudice la scopre. */
export function Flip({ open, front, back }: { open: boolean; front: ReactNode; back: ReactNode }) {
  const [shown, setShown] = useState(open);
  const a = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (open === shown) return;
    Animated.timing(a, { toValue: 0, duration: 110, useNativeDriver: true }).start(() => {
      setShown(open);
      Animated.spring(a, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 9 }).start();
    });
  }, [open, shown, a]);
  return <Animated.View style={{ transform: [{ perspective: 900 }, { rotateX: a.interpolate({ inputRange: [0, 1], outputRange: ["88deg", "0deg"] }) }] }}>{shown ? front : back}</Animated.View>;
}

/** Il giudice ha tempo, ma non per sempre: la barra compare solo negli ultimi 20 secondi. Lo spazio c'è già, così niente si sposta sotto il dito. */
export function LastCall({ until, alarm }: { until: number; alarm: boolean }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const ms = until - Date.now() - 20000;
    setOn(until > 0 && ms <= 0);
    if (ms <= 0) return;
    const t = setTimeout(() => setOn(true), ms);
    return () => clearTimeout(t);
  }, [until]);
  return <View style={{ height: 20, justifyContent: "center" }}>{on ? <TimeBar until={until} total={20} alarm={alarm} /> : null}</View>;
}
/** Barra del tempo che si accorcia; negli ultimi secondi ticchetta. */
export function TimeBar({ until, total, alarm }: { until: number; total: number; alarm: boolean }) {
  const [now, setNow] = useState(Date.now);
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  const bar = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const ms = Math.max(0, until - Date.now());
    bar.setValue(Math.min(1, ms / (total * 1000)));
    const run = Animated.timing(bar, { toValue: 0, duration: ms, easing: Easing.linear, useNativeDriver: true });
    run.start();
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => { run.stop(); clearInterval(t); };
  }, [until, total, bar]);
  const hot = alarm && left <= 5 && left > 0;
  useEffect(() => {
    if (hot) { play("tick"); tap(); }
  }, [hot, left]);
  return (
    <View accessibilityRole="timer" accessibilityLabel={left + " secondi"} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: "#262633", overflow: "hidden" }}>
        <Animated.View style={{ height: 6, borderRadius: 3, backgroundColor: hot ? "#FF4D6D" : C.pink, transformOrigin: "left", transform: [{ scaleX: bar }] }} />
      </View>
      <Text maxFontSizeMultiplier={1.2} style={{ width: 34, textAlign: "right", color: hot ? "#FF7A92" : C.pink, fontFamily: "Orbitron_800ExtraBold", fontSize: 15, fontVariant: ["tabular-nums"] }}>{left}</Text>
    </View>
  );
}
