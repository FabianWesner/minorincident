/** Distances tested around a corpse and the earliest ring at which a resting pose is accepted. */
export interface CorpseSearchProfile {
  readonly groundRadii: readonly number[];
  readonly vehicleRadii: readonly number[];
  readonly acceptAfterRing: number;
  /** Height above the original ground accepted before searching farther. */
  readonly acceptedHeight?: number;
}

const vehicleRadii = Array.from({ length: 31 }, (_, ring) => ring * 0.2);
const groundRadii = (spacing: number) => Array.from({ length: 21 }, (_, ring) => ring <= 5 ? ring * 0.2 : 1 + (ring - 5) * spacing);
export const defaultCorpseSearch: CorpseSearchProfile = { groundRadii: groundRadii(0.3), vehicleRadii, acceptAfterRing: 5 };
