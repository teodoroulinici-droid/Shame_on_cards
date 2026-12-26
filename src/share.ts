import * as Clipboard from "expo-clipboard";
import { Share } from "react-native";
import { WEB } from "./screen";

/** Sul telefono c'è il foglio di condivisione. Sul PC no: si copia, e si incolla dove serve. */
const sheet = !WEB || (typeof navigator !== "undefined" && !!navigator.share && matchMedia("(pointer: coarse)").matches);
export const copies = !sheet;
/** true se il testo è finito negli appunti. */
export async function shareText(message: string) {
  if (sheet) return void (await Share.share({ message }).catch(() => {}));
  return Clipboard.setStringAsync(message).catch(() => false);
}
