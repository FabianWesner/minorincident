/** Landing damage provenance is owned and interpreted by L10. */
declare module '../../../sim/combat/Damage' {
  interface DamageEvent {
    thrownFall?: boolean;
  }
}
export {};
