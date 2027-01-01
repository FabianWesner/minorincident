/**
 * Level 1 v2 tuning table (specs/epic-19-level-1-stop-the-outbreak.md, section 5 and AC): the L1-only keys. Data only: no
 * imports, no logic. Campaign-wide AI, civilian, speed, corgi, bicycle and toy tuning lives in src/data/campaignTuning.ts.
 * Units: metres, seconds, m/s, degrees.
 */
export const l1v2 = {
  /** Section 5.6 / AC14. */
  combat: {
    unarmedDamage: [9, 9],
    batDamage: 30,
    batFinisherDamage: 30,
  },
  /** Beat 9 house: `doorM` the front-door distance band from the garage door; the walk out lives in HouseEmergence. */
  house: { count: 10, staggerS: [1.5, 4], firstAfterS: 0.5, doorM: [6, 25] },
  /** PO 10-15 #4b: keep every resident, but at most `maxPursuers` pursue the courier within `playerRadiusM` of the garage; the excess within `divertRadiusM` wait `holdM` behind it. */
  forecourt: { maxPursuers: 3, playerRadiusM: 20, divertRadiusM: 32, holdM: 16 },
  /** PO 10-10: small groups across Juniper, the western loop and Larch, with shared Elm Street approaches to the restored station.
   * Planned as the courier leaves the Annex for the bat; only clear off-screen ground admits a resident. */
  street: {
    size: 3,
    leashM: 5,
    /** Nobody of them comes into being nearer to her than this, metres. */
    clearM: 18,
    groups: [
      [14, 24],
      [14, 10],
      [-66, 38],
      [2, 30],
      [-14, 30],
      [-30, 24],
      [-30, 4],
      [-30, -16],
      [-38, 30],
      [50, 24],
      [66, 4],
      [50, -12],
      [-56, 30],
    ],
  },
  /** Section 3 beats 4 to 6 / AC07, AC19. */
  accident: {
    calmS: [4, 6],
    blastShakeS: 1.5,
    exitDelayS: [8, 10],
    /** First staff row behind the annex front door (m); the technician waits 1.6 m inside, in front of them. */
    staffInsideM: 2.4,
    /** Event offsets from the flicker (t = 0). */
    eventAtS: { flicker: 0, blast: 1.5, ringing: 1.7, smoke: 2.9, screams: 3.5, infectedExit: 9 },
  },
  /** Section 5.12 / AC21. */
  sound: { calmDropDb: 12, calmDropWithinS: 3, chaosMaxInfected: 30 },
} as const;
