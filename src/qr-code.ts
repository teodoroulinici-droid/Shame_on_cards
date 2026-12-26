import qrcode from "qrcode-generator";

export type QRArt = { text: string; d: string; n: number };
let last: QRArt | null = null;
export const readyQR = (text: string) => (last?.text === text ? last : null);
/** Disegno del QR come un unico tracciato. Calcolarlo costa, quindi l'ultimo si tiene da parte. */
export function drawQR(text: string): QRArt {
  if (last?.text === text) return last;
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  let d = "";
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (!q.isDark(y, x)) continue;
      const from = x;
      while (x + 1 < n && q.isDark(y, x + 1)) x++;
      d += `M${from + 3} ${y + 3}h${x - from + 1}v1h-${x - from + 1}z`;
    }
  return (last = { text, d, n: n + 6 });
}
