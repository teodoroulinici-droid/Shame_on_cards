import { LinearGradient } from "expo-linear-gradient";
import { ComponentRef, ReactNode, useEffect, useRef, useState } from "react";
import { Animated, PanResponder, Pressable, ScrollView, StyleSheet, Text, View, ViewStyle } from "react-native";
import { ANSWERS, PACKS } from "./cards";
import { answerText, isStock, Player, State } from "./engine";
import { Logo } from "./fx";
import { useScreen, WEB } from "./screen";
import { buzz } from "./sound";
import { C, F, FOIL, PAPER } from "./theme";
import { T, tap } from "./ui";

const FLING = 96; // quanto bisogna trascinare in su per giocare
const AWAY = WEB ? -900 : -560;
const CARD = { w: 146, h: 186 };
/** Posto di una carta nel ventaglio del monitor: si vedono tutte, quelle ai lati un po' girate e più in basso. */
const seat = (i: number, n: number, k: number, width: number) => {
  const t = i - (n - 1) / 2;
  const gap = Math.min(-14 * k, (Math.min(width - 90, 1560) - n * CARD.w * k) / Math.max(1, n - 1));
  return { space: i ? gap : 0, turn: t * 2.4, low: t * t * 3.2 * k };
};
/** Posto di una carta nella striscia del telefono, appena storta. */
const strip = (i: number) => ({ space: 0, turn: i % 2 ? 2 : -2.5, low: i % 2 ? 5 : 0 });
type Seat = ReturnType<typeof seat>;

// Ordine in cui questo telefono ha mostrato le carte: ognuna resta dov'era, anche da un turno all'altro.
let memo = { match: "", order: [] as number[] };
export const ordered = (s: State, p: Player) => {
  const order = memo.match === s.match ? [...memo.order] : [];
  const news = p.hand.filter((c) => !order.includes(c));
  for (const c of news) {
    // Quella pescata con lo scarto prende il posto della scartata, le altre arrivano davanti.
    const spot = p.undo?.got === c ? order.indexOf(p.undo.out) : -1;
    if (spot >= 0) order.splice(spot + 1, 0, c);
  }
  return [...news.filter((c) => !order.includes(c)), ...order];
};
function useHand(s: State, p: Player) {
  const known = useRef(memo.match === s.match ? memo.order : p.hand).current; // viste prima di questo turno
  const order = ordered(s, p);
  useEffect(() => {
    memo = { match: s.match, order };
  });
  const hand = order.filter((c) => p.hand.includes(c));
  const news = hand.filter((c) => !known.includes(c));
  // Se è cambiata quasi tutta la mano, evidenziarla non dice niente.
  return { hand, fresh: new Set(news.length <= 3 ? news : []) };
}

type CardProps = {
  text: string; tag: string; index: number; order: number; fresh: boolean; showOrder: boolean; k: number; at: Seat; wide: boolean;
  launch: boolean; // la giocata è partita: se la carta è scelta, vola via
  onPress: () => void;
  onGrab: () => void; // presa in mano: diventa quella scelta
  completes: () => boolean; // lanciata: true se così la giocata è completa
  onFling: () => void; // è uscita dallo schermo
  onArm: (armed: boolean) => void;
};

function HandCard(p: CardProps) {
  const on = p.order >= 0;
  const [over, setOver] = useState(false); // il mouse ci è sopra
  const lift = useRef(new Animated.Value(0)).current;
  const deal = useRef(new Animated.Value(0)).current;
  const drag = useRef(new Animated.Value(0)).current;
  const now = useRef(p);
  now.current = p;
  const armed = useRef(false);
  const flying = useRef(false);

  useEffect(() => {
    Animated.spring(lift, { toValue: on ? 1 : over ? 0.6 : 0, useNativeDriver: true, speed: 30, bounciness: 7 }).start();
  }, [on, over, lift]);
  // Le carte arrivano una dopo l'altra, come distribuite.
  useEffect(() => {
    Animated.spring(deal, { toValue: 1, delay: p.fresh ? 120 : p.index * 30, useNativeDriver: true, speed: 16, bounciness: 6 }).start();
    // solo all'arrivo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const away = (then?: () => void) => {
    flying.current = true;
    Animated.timing(drag, { toValue: AWAY, duration: 170, useNativeDriver: true }).start(then);
  };
  const home = () => {
    flying.current = false;
    Animated.spring(drag, { toValue: 0, useNativeDriver: true, speed: 22, bounciness: 8 }).start();
  };
  useEffect(() => {
    if (p.launch && on && !flying.current) away();
    if (!p.launch && flying.current) home(); // giocata rifiutata: la carta torna in mano
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.launch, on]);

  const drop = (go: boolean) => {
    if (armed.current) now.current.onArm(false);
    armed.current = false;
    if (go && now.current.completes()) away(() => now.current.onFling());
    else home();
  };
  const pan = useRef(
    PanResponder.create({
      // Solo i movimenti decisi verso l'alto: quelli di lato restano allo scorrimento della mano.
      onMoveShouldSetPanResponderCapture: (_, g) => !now.current.launch && g.dy < -10 && Math.abs(g.dy) > Math.abs(g.dx) * 1.4,
      onPanResponderGrant: () => now.current.onGrab(),
      onPanResponderMove: (_, g) => {
        drag.setValue(Math.min(0, g.dy));
        const go = g.dy < -FLING;
        if (go === armed.current) return;
        armed.current = go;
        if (go) buzz();
        now.current.onArm(go);
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, g) => drop(g.dy < -FLING || (g.dy < -45 && g.vy < -0.9)),
      onPanResponderTerminate: () => drop(false),
    }),
  ).current;

  return (
    <Animated.View
      {...pan.panHandlers}
      style={[s.live, {
        marginLeft: p.at.space, marginRight: p.wide ? 0 : -14, zIndex: on ? 3 : over ? 2 : 1, elevation: on ? 8 : 3,
        opacity: drag.interpolate({ inputRange: [AWAY, AWAY * 0.6, 0], outputRange: [0, 1, 1], extrapolate: "clamp" }),
        transform: [
          { translateY: deal.interpolate({ inputRange: [0, 1], outputRange: [p.fresh ? -260 : 260, 0] }) },
          { translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [p.at.low, p.wide ? -30 * p.k : -13] }) },
          { translateY: drag },
          { rotate: lift.interpolate({ inputRange: [0, 1], outputRange: [p.at.turn + "deg", "0deg"] }) },
          { scale: drag.interpolate({ inputRange: [-200, 0], outputRange: [1.08, 1], extrapolate: "clamp" }) },
        ],
      }]}
    >
      <Pressable testID="card" accessibilityRole="button" accessibilityLabel={p.text + (p.fresh ? ", carta nuova" : "")} aria-selected={on} onHoverIn={() => setOver(true)} onHoverOut={() => setOver(false)} onPress={() => { tap(); p.onPress(); }}>
        <Face text={p.text} tag={p.tag} on={on} k={p.k}>
          {on && p.showOrder ? <View style={s.order}><T kind="bold" style={{ fontSize: 14, lineHeight: 18 }}>{p.order + 1}</T></View> : p.fresh ? (
            <View style={s.fresh}><Text maxFontSizeMultiplier={1} style={{ fontFamily: F.bold, fontSize: 11, color: C.text }}>Nuova</Text></View>
          ) : null}
        </Face>
      </Pressable>
    </Animated.View>
  );
}
function Face({ text, tag, on, k, children }: { text: string; tag: string; on?: boolean; k: number; children?: ReactNode }) {
  const font = k * (/\S{15}/.test(text) ? 11.5 : /\S{12}/.test(text) || text.length > 58 ? 13.5 : 15);
  const pad = 14 * k - (on ? 1 : 0); // il bordo della scelta è più spesso: il testo non deve spostarsi
  return (
    <LinearGradient colors={on ? FOIL : PAPER} start={{ x: 0, y: 0 }} end={on ? { x: 1, y: 1 } : { x: 0, y: 1 }} style={[s.card, on ? s.cardOn : null, { width: CARD.w * k, height: CARD.h * k, padding: pad, paddingRight: pad + 8 }]}>
      <Text maxFontSizeMultiplier={1.15} style={[s.text, { fontSize: font, lineHeight: font * 1.29 }]}>{text}</Text>
      <View style={s.tag}>
        <Logo size={20} color={on ? C.violet : "#9A9AAC"} tongue={on ? "#FF4D8D" : "#C4C4D0"} />
        <Text maxFontSizeMultiplier={1} numberOfLines={1} style={{ flex: 1, fontFamily: F.mid, fontSize: 11, color: "#77778A" }}>{tag}</Text>
      </View>
      {children}
    </LinearGradient>
  );
}
/** Carta coperta, al posto di quella che sta arrivando. */
const Back = ({ at, k, wide }: { at: Seat; k: number; wide: boolean }) => (
  <View style={{ marginLeft: at.space, marginRight: wide ? 0 : -14, transform: [{ translateY: at.low }, { rotate: at.turn + "deg" }] }}>
    <LinearGradient colors={["#241C45", "#12101F"]} style={[s.card, { width: CARD.w * k, height: CARD.h * k, borderColor: "#5A43A8", alignItems: "center", justifyContent: "center" }]}><Logo size={58 * k} /></LinearGradient>
  </View>
);
const tagOf = (c: number) => (isStock(c) ? PACKS[ANSWERS[c].p].name : "Roba vostra");

export function Hand({ s: state, mine, sel, need, gone, launch, onChoose, onGrab, completes, onFling, onArm }: {
  s: State; mine: Player; sel: number[]; need: number;
  gone: number[]; // lasciate andare, in attesa delle nuove
  launch: boolean;
  onChoose: (c: number) => void; onGrab: (c: number) => void; completes: (c: number) => boolean; onFling: (c: number) => void; onArm: (armed: boolean) => void;
}) {
  const { hand, fresh } = useHand(state, mine);
  const { wide, k, width } = useScreen();
  const strap = useRef<ComponentRef<typeof ScrollView>>(null);
  // Finestra stretta e mouse: la rotella scorre la mano di lato.
  useEffect(() => {
    if (!WEB || wide) return;
    const el = strap.current?.getScrollableNode?.() as HTMLElement | undefined;
    const roll = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
      e.preventDefault();
      el!.scrollLeft += e.deltaY;
    };
    el?.addEventListener("wheel", roll, { passive: false });
    return () => el?.removeEventListener("wheel", roll);
  }, [wide]);
  const cards = hand.map((c, i) => {
    const at = wide ? seat(i, hand.length, k, width) : strip(i);
    return gone.includes(c) ? <Back key={"b" + c} at={at} k={k} wide={wide} /> : (
      <HandCard key={c} text={answerText(state, c)} tag={tagOf(c)} index={i} order={sel.indexOf(c)} fresh={fresh.has(c)} showOrder={need > 1} launch={launch} k={k} at={at} wide={wide}
        onPress={() => onChoose(c)} onGrab={() => onGrab(c)} completes={() => completes(c)} onFling={() => onFling(c)} onArm={onArm} />
    );
  });
  if (wide) return <View style={[s.fan, { paddingTop: 16 * k, paddingBottom: 40 * k }]}>{cards}</View>;
  return (
    <ScrollView ref={strap} horizontal showsHorizontalScrollIndicator={false} style={WEB ? s.tall : { overflow: "visible", flexGrow: 0 }} contentContainerStyle={[s.row, WEB ? s.tallRow : null]}>
      {cards}
    </ScrollView>
  );
}

let raised: boolean | null = null; // si ricorda se la mano era aperta; su un monitor alto lo è già
/** Mano in attesa: spunta dal basso, si può leggere e scorrere. Un tocco la alza o la abbassa. */
export function Peek({ s: state, mine, inset, children }: { s: State; mine: Player; inset: number; children?: ReactNode }) {
  const { wide, k, width, height } = useScreen();
  const [up, setUp] = useState(raised ?? (wide && height >= 800));
  const h = useRef(new Animated.Value(up ? 1 : 0)).current;
  const toggle = () => {
    tap();
    raised = !up;
    setUp(!up);
    Animated.spring(h, { toValue: up ? 0 : 1, useNativeDriver: false, speed: 18, bounciness: 4 }).start();
  };
  const cards = ordered(state, mine).filter((c) => mine.hand.includes(c));
  if (!cards.length) return null;
  const faces = cards.map((c, i) => {
    const at = wide ? seat(i, cards.length, k, width) : strip(i);
    return (
      <Pressable key={c} accessibilityLabel={answerText(state, c)} onPress={toggle} style={{ marginLeft: at.space, marginRight: wide ? 0 : -14, transform: [{ translateY: wide ? at.low : 0 }, { rotate: at.turn + "deg" }] }}>
        <Face text={answerText(state, c)} tag={tagOf(c)} k={k} />
      </Pressable>
    );
  });
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: children ? "space-between" : "center", gap: 10, paddingHorizontal: 16, width: "100%", maxWidth: 620, alignSelf: "center" }}>
        {children}
        <Pressable testID="peek" accessibilityRole="button" aria-expanded={up} onPress={toggle} style={{ minHeight: 46, justifyContent: "center", paddingHorizontal: 6, flexShrink: 1 }}>
          <T kind="mid" style={{ fontSize: 14, lineHeight: 19, color: C.dim }}>{up ? "Abbassa le tue carte" : "Guarda le tue carte"}</T>
        </Pressable>
      </View>
      <Animated.View style={{ height: h.interpolate({ inputRange: [0, 1], outputRange: [58 * k + inset, (wide ? 250 * k : 214) + inset] }), overflow: "hidden" }}>
        {wide ? <View style={[s.fan, { paddingTop: 10 }]}>{faces}</View> : <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[s.row, { paddingTop: 10 }]}>{faces}</ScrollView>}
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  fan: { flexDirection: "row", justifyContent: "center" },
  // Nel browser una striscia che scorre di lato taglia sempre ciò che esce in alto. Allora la si fa alta,
  // sopra al resto ma trasparente ai tocchi: la carta trascinata resta visibile e sotto si può premere tutto.
  tall: { marginTop: -420, flexGrow: 0, pointerEvents: "none" },
  tallRow: { paddingTop: 440, pointerEvents: "none" },
  live: WEB ? { pointerEvents: "auto", touchAction: "pan-x" } as ViewStyle : {},
  row: { paddingLeft: 20, paddingRight: 34, paddingTop: 20, paddingBottom: 16, flexGrow: 1, justifyContent: "center" },
  card: { borderRadius: 14, borderCurve: "continuous", borderWidth: 1, borderColor: "#B9B9C6", boxShadow: "-4px 3px 12px rgba(0,0,0,0.5)" },
  cardOn: { borderWidth: 2, borderColor: C.violet, boxShadow: "0 0 22px rgba(139,92,255,0.85)" },
  text: { fontFamily: F.bold, color: C.text },
  tag: { position: "absolute", left: 12, right: 20, bottom: 10, flexDirection: "row", alignItems: "center", gap: 6 },
  order: { position: "absolute", right: 20, bottom: 34, width: 28, height: 28, borderRadius: 14, backgroundColor: C.violet, alignItems: "center", justifyContent: "center" },
  fresh: { position: "absolute", right: 18, bottom: 34, borderRadius: 99, backgroundColor: C.lime, paddingHorizontal: 8, paddingVertical: 3 },
});
