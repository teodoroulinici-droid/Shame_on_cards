import { requireOptionalNativeModule } from "expo";

export type Sfx = { load(name: string, path: string): unknown; play(name: string, volume: number, rate: number): boolean };
/** Effetti sonori già in memoria. Su Android è il nostro modulo (modules/sfx), su iPhone non c'è. */
export const sfx = requireOptionalNativeModule<Sfx>("Sfx");
