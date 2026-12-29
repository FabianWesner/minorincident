/** Scripted level moods (06 §2), adapted from Bruno DayCycles.js (MIT), commit 41046b5. */
import { worldLook, type WorldLook } from './worldLook';
export const moonRimColor = '#b9c6ff';
export interface TimeOfDayPreset {
  sun: string;
  intensity: number;
  polar: number;
  azimuth: number;
  shadow: string;
  sky: string;
  fog: string;
  fogNear: number;
  fogFar: number;
  /** The sun is still up (sunset): practical lights are firelight and infected sight keeps its day range. */
  sunUp?: boolean;
  /** E25 practical-light weight of the light field (0 = daylight, the pass is skipped). */
  practical?: number;
  /** E25 night readability: survivor/infected rim strength and the player's light-field aura (§6 2). */
  rim?: number;
  /** Reflected colour on character silhouettes. Unset retains the cool night edge. */
  rimColor?: string;
  aura?: number;
  /** Extra silhouette separation for settled bodies in this preset only. */
  corpseRim?: number;
  /** Survivor surface fill, independent of the ground light-field aura. */
  heroFill?: number;
  /** Courier-only rim, widened with camera distance for a legible silhouette. */
  heroRim?: number;
  /** Night route read (E31-AC16): moon-pale sheen added to asphalt (0 = none). */
  roadLift?: number;
  /** Authored route sheen; comparable luminance keeps navigation contrast stable. */
  roadColor?: string;
  /** Render-only atmosphere; live look edits take precedence, with no extra post pass. */
  look?: Partial<WorldLook>;
  /** Ambient life counts; `glow` multiplies the dust colour (HDR embers/fireflies), `rise` makes dust climb. */
  ambient?: { leaf: number; dust: number; bird: number; glow?: number; rise?: boolean; beamDust?: boolean };
  /** Sparse insects around powered outdoor lamps, high tier only. */
  lampInsects?: boolean;
  /** Visible low-beam cones and dust motes in the driven vehicle's headlights (L9 night drive). */
  headlightBeams?: boolean;
  /** The sunset grade fades with the story's gloom target (LevelPresentation.gloom). */
  storyGloom?: boolean;
  /** Underground: the spot lamp replaces the sun (its own shadow source, off on the low tier) and the emergency-darkness grade applies. */
  underground?: boolean;
  /** Shadow filter: 'soft-open-ground' (soft open-ground moonlight), 'active' (moving-light night); default the stable filter. */
  shadowFilter?: 'soft-open-ground' | 'active';
  /** Grass keeps the live look value on every palette sheet. */
  liveGrass?: boolean;
  /** City night: health bars use their night gain. */
  cityNight?: boolean;
  /** The look file authors this preset's sun, fog and sky (they override the preset values). */
  authoredLook?: boolean;
  /** Projected leaf coverage of direct sunlight. */
  canopyShade?: number;
  /** Night threat grade on infected. */
  nightThreat?: boolean;
  /** The shadow light list stays fixed when promoted lights come and go (no program rebuilds). Required for every preset whose
   * practical field can reach night strength (>= 0.5) in play, also when a level raises it at runtime; otherwise each promotion
   * and handback swaps the scene's light list and three rebuilds every material graph (Lighting keeps the list stable after the
   * first promotion as a fallback, which still costs that first rebuild). */
  stableShadows?: boolean;
  /** Another preset's reflection environment to prepare at load (the preset the level changes to in play). */
  prewarmEnvironment?: string;
}
const golden: TimeOfDayPreset = {
  sun: '#ffdb9a',
  intensity: 1.15,
  polar: 1.15,
  azimuth: -1.0,
  shadow: '#66548d',
  sky: '#eeb888',
  fog: '#e5b39e',
  fogNear: 55,
  fogFar: 140,
  practical: 0.25,
};
const presets = {
  // The suburban morning (E19 L1, the default Scene Lab light; the look file authors its sun, fog and sky).
  morning: {
    authoredLook: true,
    sun: worldLook.sun,
    intensity: worldLook.sunIntensity,
    polar: 0.78,
    azimuth: -0.7,
    shadow: worldLook.shadow,
    sky: worldLook.sky,
    fog: worldLook.fog,
    fogNear: 65,
    fogFar: 170,
    canopyShade: 0.57,
    look: {
      sun: '#ffcf98',
      sunIntensity: 1.72,
      sunPolar: 1.09,
      sunAzimuth: 2.26,
      shadow: '#898fd2',
      shadowNormalBias: 0.036,
      shadowRadius: 2.15,
      asphalt: '#6e6470',
      sidewalk: '#e1c4ae',
      grass: '#92ae50',
      grassRoot: '#689041',
      grassTip: '#b7ce59',
      grassHeight: 0.26,
      foliage: '#779b3e',
      foliageDark: '#3a7044',
      foliageLight: '#afc948',
      blossomPeach: '#ffb999',
      blossomPink: '#f67a91',
      haze: '#ffbd8b',
      hazeStart: 1.03,
      hazeEnd: 1.68,
      hazeAmount: 0.32,
      skyAmbient: '#d8e6ff',
      groundAmbient: '#f6bc97',
      vignette: 0.21,
      bloomThreshold: 0.77,
      bloomRadius: 0.35,
      bloomStrength: 0.29,
      gradeAmount: 0.74,
      gradeContrast: 1.075,
      gradeSaturation: 1.12,
      gradeShadow: '#d3c7ef',
      gradeHighlight: '#ffe2b8',
      cloudScale: 14,
      cloudShadow: 0.18,
      cloudSpeed: 0.68,
      dofAmount: 0.0055,
      dofStart: 0.21,
      dofEnd: 0.49,
    },
    ambient: { leaf: 100, dust: 100, bird: 3, glow: 1.4 },
  },
  // E20 high noon: overhead sun, short shadows, clear sky.
  midday: {
    sun: '#ffe6ba',
    intensity: 1.53,
    polar: 0.54,
    azimuth: -1.42,
    shadow: '#8e8db7',
    sky: '#c4cee1',
    fog: '#e5c4a2',
    fogNear: 52,
    fogFar: 148,
    canopyShade: 0.45,
    practical: 0.18,
    rim: 0.088,
    rimColor: '#ff9960',
    heroRim: 0.09,
    look: {
      skyAmbient: '#cadfff',
      groundAmbient: '#d7b490',
      bounce: '#c47a48',
      vignette: 0.2,
      bloomThreshold: 0.92,
      bloomStrength: 0.22,
      gradeShadow: '#b7c1ed',
      gradeHighlight: '#fff2de',
      gradeAmount: 0.78,
      gradeContrast: 1.12,
      gradeSaturation: 1.12,
      haze: '#ffd0a1',
      hazeStart: 1.29,
      hazeEnd: 1.72,
      hazeAmount: 0.27,
      cloudShadow: 0.47,
      cloudScale: 12,
      shadowRadius: 2.15,
      dust: '#ffaf63',
      dofAmount: 0.005,
      dofStart: 0.24,
      dofEnd: 0.54,
    },
    ambient: { leaf: 17, dust: 182, bird: 2, glow: 2.05, rise: true },
  },
  // E21 late afternoon: lower, warmer sun (polar 1.08 rad, hue ~37 deg), long shadows (~5x midday's), harsher light, smoke-warm haze.
  'smoky-afternoon': {
    sun: '#ffd7a3',
    intensity: 1.32,
    polar: 1.08,
    azimuth: -0.75,
    shadow: '#7076ac',
    sky: '#947c83',
    fog: '#8a748a',
    fogNear: 52,
    fogFar: 140,
    practical: 0.34,
    rim: 0.115,
    rimColor: '#ffae6e',
    heroRim: 0.13,
    look: {
      skyAmbient: '#b1b6d0',
      groundAmbient: '#bc997b',
      vignette: 0.21,
      bloomStrength: 0.18,
      bloomThreshold: 0.92,
      leaf: '#aaa292',
      petal: '#bdb6a4',
      dust: '#cdbfb0',
      gradeShadow: '#8a7a8c',
      gradeHighlight: '#ffd0a5',
      gradeAmount: 0.38,
      gradeContrast: 1.12,
      gradeSaturation: 0.93,
      haze: '#b87854',
      hazeAmount: 0.34,
      hazeStart: 1.21,
      hazeEnd: 1.72,
      hazeHeight: 9,
      cloudShadow: 0.45,
      cloudScale: 8,
      cloudSpeed: 1.8,
    },
    ambient: { leaf: 40, dust: 152, bird: 0, glow: 1.1, rise: true },
  },
  // E22 clean late afternoon (a city the outbreak has not reached): clear air (fog far = smoky-afternoon + 25 m), saturated warm-neutral sun, polar 1.2 rad (between smoky-afternoon and sunset).
  'clear-afternoon': {
    // L4's siege raises the practical field to night strength (fires after the line break, the cellar bulb), so practicals
    // are promoted in play: without a stable light list every sun/spot handoff rebuilt ~100 programs (PO 12-17: 200-470 ms
    // frames, "Game is hanging").
    stableShadows: true,
    sun: '#ffe0ae',
    intensity: 1.3,
    polar: 1.2,
    azimuth: -0.85,
    shadow: '#636081',
    sky: '#b4d1df',
    fog: '#dbd1c1',
    fogNear: 62,
    fogFar: 165,
    practical: 0.12,
    look: {
      skyAmbient: '#b5cde4',
      groundAmbient: '#d2b58d',
      bounce: '#ad9b70',
      vignette: 0.08,
      bloomStrength: 0.2,
      gradeShadow: '#b0c4f0',
      gradeHighlight: '#fff3df',
      gradeAmount: 0.7,
      gradeContrast: 1.1,
      gradeSaturation: 1.2,
      haze: '#cfe4f6',
      hazeAmount: 0.14,
      cloudShadow: 0.45,
      cloudScale: 12,
    },
    ambient: { leaf: 10, dust: 40, bird: 3, glow: 1.3 },
  },
  golden,
  // E23 sunset (PO: dark red, orange, increasingly gloomy): the sun sits on the horizon (polar 1.48 rad, hue ~19 deg) at 0.65x clear-afternoon (the low sun leaves roofs and ground in core shadow, so the shadow tint is bright: dusky rose beneath the ash, never black) and the level fades it further (gloom ramp); red-to-violet sky, long shadows, fires carry the image.
  sunset: {
    sunUp: true,
    stableShadows: true,
    storyGloom: true,
    sun: '#ff7a38',
    intensity: 0.85,
    polar: 1.48,
    azimuth: -1.4,
    shadow: '#6e536e',
    sky: '#514366',
    fog: '#a76762',
    fogNear: 34,
    fogFar: 105,
    practical: 0.8,
    rim: 0.4,
    aura: 0.25,
    look: {
      skyAmbient: '#a9a4c3',
      groundAmbient: '#bb7965',
      vignette: 0.1,
      bloomStrength: 0.2,
      gradeShadow: '#7e7a88',
      gradeHighlight: '#ff9a60',
      gradeAmount: 0.9,
      gradeContrast: 1.14,
      gradeSaturation: 0.55,
      haze: '#8a8282',
      hazeAmount: 0.45,
      hazeHeight: 8,
      leaf: '#a49c9b',
      petal: '#77706f',
      dust: '#ff9a52',
    },
    ambient: { leaf: 70, dust: 24, bird: 0, glow: 2.4, rise: true },
  },
  subway: {
    underground: true,
    prewarmEnvironment: 'city-night',
    stableShadows: true,
    nightThreat: true,
    sun: '#9fb4ff',
    intensity: 0,
    polar: 1.55,
    azimuth: 2.2,
    shadow: '#252830',
    sky: '#0c1016',
    fog: '#181d25',
    fogNear: 30,
    fogFar: 85,
    practical: 1,
    rim: 0.25,
    aura: 1.3,
    look: {
      skyAmbient: '#8fabc2',
      groundAmbient: '#8a8077',
      vignette: 0.08,
      bloomStrength: 0.16,
      gradeShadow: '#4e6676',
      gradeHighlight: '#ffa640',
      gradeAmount: 0.85,
      gradeContrast: 1.1,
      gradeSaturation: 0.9,
      haze: '#26282c',
      hazeAmount: 0.28,
      beamStrength: 2.6,
      dust: '#dcc79a',
    },
    ambient: { leaf: 0, dust: 115, bird: 0, glow: 0.45, beamDust: true },
  },
  // Northgate night: the shared air keeps the L6 exit -> L7 handover continuous; W6 fires/ash supply the ruined-city contrast.
  'city-night': {
    stableShadows: true,
    nightThreat: true,
    cityNight: true,
    sun: '#9fb4ff',
    intensity: 0.38,
    polar: 1.55,
    azimuth: 2.2,
    shadow: '#39365f',
    sky: '#1b263f',
    fog: '#4b5268',
    fogNear: 45,
    fogFar: 120,
    practical: 1,
    rim: 0.4,
    aura: 0.45,
    heroFill: 0.8,
    heroRim: 0.22,
    look: {
      skyAmbient: '#99adc9',
      groundAmbient: '#8e7c83',
      vignette: 0.1,
      bloomStrength: 0.2,
      gradeShadow: '#7a6080',
      gradeHighlight: '#ffa060',
      gradeAmount: 0.75,
      gradeContrast: 1.12,
      gradeSaturation: 0.95,
      haze: '#a0503a',
      hazeAmount: 0.45,
      hazeHeight: 12,
      beamStrength: 2,
      dust: '#ff8638',
    },
    ambient: { leaf: 0, dust: 80, bird: 0, glow: 3, rise: true },
  },
  /** Open crossing: retain the journey's moonlight, with air clear enough for 150 m sight lines. `roadLift`: E31-AC16 night route read (the asphalt road is a pale moonlit band, 3:1 against the verge). */
  'moonlit-crossing': {
    shadowFilter: 'soft-open-ground',
    stableShadows: true,
    nightThreat: true,
    sun: '#c6d3f2',
    intensity: 0.6,
    polar: 1.12,
    azimuth: 3.0,
    shadow: '#141a2c',
    sky: '#0d1727',
    fog: '#2b3c52',
    fogNear: 200,
    fogFar: 1400,
    practical: 1,
    rim: 0.4,
    aura: 0.45,
    heroFill: 1.2,
    roadLift: 1.2,
    roadColor: '#bbbdc0',
    headlightBeams: true, // world-fill (PO #34 "pale purple road ribbon"): a dimmer, neutral lift (AC16 re-measured)
    // E31 art addendum: a low moon (~26 deg) in the north (screen upper right), so trees/poles/fences throw long soft
    // shadows south across the east-west lanes (screen lower left, clear of the casters' own silhouettes); the ground takes the moon fully (coreLightEdge), only turned-away walls
    // fall into core shade. The burning city glows warm from the east (glow*), growing as the route nears it.
    // look-l9b (PO 10-19: "washed-out pale lilac haze, no night contrast"): a dark base with a silver key, deep blue shadows and a
    // contrasty grade; the pools (headlights, lanterns, flares, fires) and the burning-city glow carry the frame.
    look: {
      skyAmbient: '#7f98b8',
      groundAmbient: '#55505a',
      vignette: 0.1,
      bloomStrength: 0.5,
      gradeShadow: '#22355e',
      gradeHighlight: '#d6e2f2',
      gradeAmount: 0.55,
      gradeContrast: 1.12,
      gradeSaturation: 0.8,
      haze: '#56708c',
      hazeAmount: 0,
      hazeHeight: 5,
      leaf: '#7b838d',
      petal: '#5f6670',
      dust: '#d6ff8c',
      groundBreakup: 0.4,
      roadNeutral: 0.85,
      // l9-night-look (QA 13j: "an empty black void around the APC"): a softer grade (contrast 1.34 -> 1.12, amount .75 -> .55)
      // stops crushing the verges to black, bloom .5 gives the flares/fires a halo, stronger breakup gives the open ground texture, a brighter moon (.38 -> .6) and city glow lift the silhouettes.
      // All uniforms: no new shader graph.
      coreLightEdge: 0.45,
      shadowRadius: 3,
      glow: '#ff3a10',
      glowAmount: 0.4,
      glowStart: -60,
      glowEnd: 640,
      glowDirX: 1,
      glowDirZ: 0,
      beamStrength: 1.4,
    },
    ambient: { leaf: 24, dust: 70, bird: 0, glow: 3.2 },
  },
  /** L10 night run (E32): the L9 moonlight with a darker shadow tint (dark verges), a brighter horizon haze for building silhouettes and the asphalt `roadLift`, so R1-R6 read at 3:1 (E31-AC16) while the night stays night. */
  // look-l9b recipe (orchestrator 10-20: "pale purple road fills a third of every frame, lane stripes glow"): dark moonlit base,
  // neutral grey asphalt (roadNeutral) with a silver lift sized by the AC16 numbers, deep-blue grade, warm practicals carry the frame.
  'night-run': {
    shadowFilter: 'active',
    liveGrass: true,
    stableShadows: true,
    nightThreat: true,
    sun: '#c6d3f2',
    intensity: 0.38,
    polar: 1.02,
    azimuth: 2.35,
    shadow: '#141a2c',
    sky: '#0d1727',
    fog: '#2b3c52',
    fogNear: 200,
    fogFar: 1400,
    practical: 1,
    rim: 0.4,
    aura: 0.45,
    roadLift: 1.6,
    roadColor: '#bbbdc0', // world-fill: same luminance as #aebfd3, no blue-lilac cast (R3 has no AC16 headroom for a darker lift)
    // gradeHighlight one step off L9's (#d6e2f2): the merged look-l10b/road-life preset had the same grade signature as L9 (@E25 atmosphere 2).
    look: {
      grass: '#66583f',
      grassRoot: '#4d4330',
      grassTip: '#9b845a',
      foliage: '#6d624d',
      foliageDark: '#403c32',
      foliageLight: '#88765b',
      skyAmbient: '#7f98b8',
      groundAmbient: '#55505a',
      vignette: 0.16,
      bloomStrength: 0.3,
      gradeShadow: '#22355e',
      gradeHighlight: '#d4e0f0',
      gradeAmount: 0.75,
      gradeContrast: 1.34,
      gradeSaturation: 0.55,
      haze: '#48527c',
      hazeAmount: 0,
      beamStrength: 2.4,
      dust: '#c8d8ff',
      leaf: '#746952',
      petal: '#5f6670',
      groundBreakup: 0.4,
      roadNeutral: 0.85,
    },
    ambient: { leaf: 30, dust: 40, bird: 0, glow: 1.6 },
  },
  /** E30 intact zoo at night: cool moonlight, powered warm practicals; no mandatory blackout. */
  'zoo-night': {
    stableShadows: true,
    nightThreat: true,
    sun: '#afc5ed',
    intensity: 0.38,
    polar: 1.55,
    azimuth: 2.2,
    shadow: '#343e57',
    sky: '#182f3b',
    fog: '#36505c',
    fogNear: 45,
    fogFar: 120,
    practical: 1,
    rim: 0.4,
    corpseRim: 0.65,
    aura: 0.45,
    heroFill: 0.8,
    lampInsects: true,
    look: {
      skyAmbient: '#9dbfce',
      groundAmbient: '#8d987c',
      vignette: 0.08,
      bloomStrength: 0.2,
      gradeShadow: '#3f7f86',
      gradeHighlight: '#ffd88a',
      gradeAmount: 0.75,
      gradeContrast: 1.05,
      gradeSaturation: 1.12,
      haze: '#3a6e58',
      hazeAmount: 0.42,
      hazeHeight: 4,
      beamStrength: 2.6,
      dust: '#c6ff66',
    },
    ambient: { leaf: 0, dust: 45, bird: 0, glow: 3 },
  },
  /** Night segments without fires (L4 blackout blocks, scripted night beats): moonlight only, practicals carry the scene. */
  night: {
    stableShadows: true,
    nightThreat: true,
    sun: '#8fa6ff',
    intensity: 0.2,
    polar: 0.7,
    azimuth: 2.4,
    shadow: '#2f2d55',
    sky: '#141c33',
    fog: '#26304d',
    fogNear: 42,
    fogFar: 115,
    practical: 1,
    rim: 0.45,
    aura: 0.5,
  },
} satisfies Record<string, TimeOfDayPreset>;
export type TimeOfDay = keyof typeof presets;
export const timeOfDay: Record<TimeOfDay, TimeOfDayPreset> = presets;
/** Names the moods had until 2026-12 (the first level that used each); saves and Scene Lab specs may still carry them. */
const formerNames: ReadonlyMap<string, TimeOfDay> = new Map([
  ['L1', 'morning'],
  ['L2', 'midday'],
  ['L3', 'smoky-afternoon'],
  ['L4', 'clear-afternoon'],
  ['L5', 'sunset'],
  ['L6', 'city-night'],
]);
/** A stored preset name under its current name (former names map to their mood; anything else is returned as is). */
export function currentTimeOfDay<T>(name: T): T | TimeOfDay {
  return (typeof name === 'string' && formerNames.get(name)) || name;
}
