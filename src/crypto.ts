import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { pbkdf2, pbkdf2Async } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { getRandomBytes } from "expo-crypto";

/**
 * Il codice della stanza È la chiave: 12 caratteri casuali (circa 59 bit), mai inviati in rete.
 * Da lì si ricavano la chiave di cifratura e il nome del canale, che quindi non rivela il codice.
 */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // niente I, L, O, 0, 1
export const CODE_LENGTH = 12;
const utf8 = (s: string) => new TextEncoder().encode(s);

export function secretCode() {
  let out = "";
  while (out.length < CODE_LENGTH) {
    for (const b of getRandomBytes(24)) {
      // Si scartano i valori che renderebbero alcune lettere più probabili di altre.
      if (b < 248 && out.length < CODE_LENGTH) out += ALPHABET[b % ALPHABET.length];
    }
  }
  return out;
}
export const cleanCode = (t: string) => [...t.toUpperCase()].filter((c) => ALPHABET.includes(c)).join("").slice(0, CODE_LENGTH);
export const showCode = (c: string) => c.match(/.{1,4}/g)?.join("-") ?? "";
/** Pagina con il tasto per scaricare. Il codice sta dopo il #: il browser non lo manda mai al sito. */
export const inviteLink = (c: string) => "https://teodoroulinici-droid.github.io/Shame_on_cards/#" + showCode(c);
/** Trova il codice dentro un QR, un link o un messaggio intero. */
export function findCode(text: string): string | null {
  const group = `[${ALPHABET}]{4}`;
  const m = text.toUpperCase().match(new RegExp(`(?:^|[^A-Z0-9])(${group}-${group}-${group})(?![A-Z0-9])`));
  if (m) return cleanCode(m[1]);
  const bare = text.trim().toUpperCase();
  return bare.length === CODE_LENGTH && cleanCode(bare) === bare ? bare : null;
}

export type Seal = { channel: string; lock: (kind: string, text: string) => Uint8Array; open: (kind: string, data: Uint8Array) => string | null };

const SALT = utf8("shame-on-cards/stanza/v1");
const COST = { c: 2000, dkLen: 48 };
export const makeSeal = (code: string) => seal(pbkdf2(sha256, utf8(code), SALT, COST));
/** Come makeSeal, ma a piccoli passi: l'interfaccia non si blocca mentre calcola la chiave. */
export const makeSealSoftly = async (code: string) => seal(await pbkdf2Async(sha256, utf8(code), SALT, { ...COST, asyncTick: 8 }));

function seal(raw: Uint8Array): Seal {
  const key = raw.slice(0, 32);
  const channel = [...raw.slice(32)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return {
    channel,
    lock(kind, text) {
      const nonce = getRandomBytes(24);
      const body = xchacha20poly1305(key, nonce, utf8(kind)).encrypt(utf8(text));
      const out = new Uint8Array(24 + body.length);
      out.set(nonce);
      out.set(body, 24);
      return out;
    },
    /** null se il messaggio è alterato, di un'altra stanza o scritto da un estraneo. */
    open(kind, data) {
      if (data.length < 41) return null;
      try {
        return new TextDecoder().decode(xchacha20poly1305(key, data.slice(0, 24), utf8(kind)).decrypt(data.slice(24)));
      } catch {
        return null;
      }
    },
  };
}
