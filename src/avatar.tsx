import Svg, { Circle, G, Path, Rect } from "react-native-svg";

const TONES = ["#8FF0D2", "#8FB4FF", "#C79BFF", "#FF9ED8", "#FFD27A", "#C6F432"];
const EYES = [
  "M11 15l7 7M18 15l-7 7M30 15l7 7M37 15l-7 7", // andati
  "M11 19h7M30 19h7", // indifferenti
  "M11 21q3.5-6 7 0M30 21q3.5-6 7 0", // beati
  "M11 15l7 4M37 15l-7 4M14.5 21v.1M33.500 21v.1", // cattivi
  "M14.5 15v7M33.5 15v7", // sbarrati
  "M11 19h7M30 15l7 7M37 15l-7 7", // uno sì e uno no
];
const MOUTHS = [
  "M14 32q10 8 20 0", "M15 34h18", "M15 36q9-8 18 0", "M14 33l4-3 4 5 4-5 4 5 4-3", "M20 33a4 4 0 1 0 8 0a4 4 0 1 0-8 0", "M15 32q9 5 18-2",
];
/** I giocatori finti sono dadi: Caso, Sfiga e Karma. */
const PIPS = [[[15, 15], [33, 15], [24, 24], [15, 33], [33, 33]], [[24, 24]], [[15, 33], [24, 24], [33, 15]]];
/** Faccia al neon: 6 occhi, 6 bocche, 6 colori. */
export function Avatar({ face, size = 40, bot }: { face: number; size?: number; bot?: boolean }) {
  const color = TONES[Math.floor(face / 36) % 6];
  const mouth = Math.floor(face / 6) % 6;
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Rect x={2} y={2} width={44} height={44} rx={14} fill="#111116" stroke={bot ? "#A9A9B8" : color} strokeWidth={2.6} />
      {bot ? (
        <G fill="#F4F4F8">
          {PIPS[face % 3].map(([x, y]) => <Circle key={x + "-" + y} cx={x} cy={y} r={3.4} />)}
        </G>
      ) : (
        <G stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none">
          {mouth === 5 ? <Path d="M22 34v3a4 4 0 0 0 8 0v-4" fill="#FF4D8D" stroke="#FF4D8D" strokeWidth={1.5} /> : null}
          <Path d={EYES[face % 6]} />
          <Path d={MOUTHS[mouth]} />
        </G>
      )}
    </Svg>
  );
}
