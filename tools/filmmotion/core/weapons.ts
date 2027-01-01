// The game's weapons, for whoever holds one: what kind it is, how big, how heavy, and where hands, shoulder and target belong.
// Lengths in metres of the game's own model (barrel or blade along +X, up +Y), measured from its point `grip`, where the right hand
// sits; `scale` as the game draws it. Everything else (how it is carried, raised, held at the cheek) the body decides: hold.ts, actions.ts.
export type Weapon = {
  /** One hand, two hands on a handle, two hands and a shoulder, both hands on one grip, or gone after the throw. */
  kind: 'one' | 'two' | 'long' | 'pistol' | 'thrown';
  /** Forward extent and radial clearance of the carried model, in metres. */
  extent?: [number, number];
  /** Half as thick as its handle, where both hands are round it. */
  round?: number;
  /** How far the left hand closes round the fore-end, 0 to 1: a wide one lies in the palm. */
  closes?: number;
  /** Travel of the right fist up a heavy shaft at rest, model metres. */
  slide?: number;
  /** The cutting edge runs along the model’s negative Z side. */
  blade?: boolean;
  /** File in public/assets/models. */
  model: string;
  scale: number; kg: number;
  /** Its handle runs along the model's Y: the model is laid along X where it is loaded, every number here is told as if it were. */
  stands?: boolean;
  reversed?: boolean;
  /** What meets the target: the muzzle, or the middle of what strikes. Along, up. */
  hit: [number, number];
  /** The right hand sits here instead of at the model's own `grip`. */
  grip?: [number, number];
  /** How far the edge stands out below the handle: it goes ahead in a blow. */
  edge?: number;
  /** The ends of what is bent, where they stand off the line of the handle. */
  bent?: [number, number][];
  /** How far it goes on behind the right hand, below 0. */
  back?: number;
  /** Metres of room the line of the handle needs from the head, for a blade wider than most. */
  wide?: number;
  /** Left hand on a handle, along it. On a long gun: from here to there under the fore-end, and its underside. */
  second?: number; fore?: [number, number, number];
  /** Middle of the butt plate. */
  butt?: [number, number];
  /** Lowest and highest point beside the head and in front of the body, and half its width. */
  box?: [number, number, number];
  /** How it is filled: a new magazine at this place, or shells pushed in there. */
  feed?: { how: 'magazine' | 'shells'; at: [number, number] };
  /** The hand on the fore-end works it after each shot, by so much. */
  pump?: number;
  /** Carried upright before the body, or it would spill or trail. */
  upright?: boolean;
  /** Kick of one shot, 1: the pistol. */
  kick?: number;
};
export const weapons = {
  bat: { kind: 'two', round: 0.031, wide: 0.15, extent: [0.753, 0.06], model: 'wpn.baseball-bat', scale: 1, kg: 1, hit: [0.62, 0], second: -0.095 },
  axe: { kind: 'two', round: 0.031, slide: 0.225, extent: [0.833, 0.236], model: 'wpn.fire-axe', scale: 1, kg: 2.7, grip: [-0.32, 0.236], hit: [0.7, 0], edge: 0.2, second: -0.12 },
  crowbar: { kind: 'two', wide: 0.143, slide: 0.21, extent: [0.642, 0.255], model: 'wpn.crowbar', scale: 0.9, kg: 2, stands: true, grip: [0.18, 0.058], hit: [0.6, -0.08], edge: 0.1, bent: [[-0.17, 0.1], [0.5, -0.2], [0.6, -0.18]], second: -0.1 },
  baton: { kind: 'one', extent: [0.534, 0.047], model: 'wpn.police-baton', scale: 0.8, kg: 0.7, hit: [0.46, 0], back: -0.3 },
  machete: { kind: 'one', extent: [0.836, 0.091], blade: true, model: 'wpn.machete', scale: 1, kg: 0.7, hit: [0.6, 0], back: -0.15 },
  pistol: { kind: 'pistol', model: 'wpn.pistol', scale: 0.7, kg: 1, hit: [0.258, 0.116], feed: { how: 'magazine', at: [-0.02, -0.07] }, kick: 1 },
  'nail-gun': { kind: 'pistol', model: 'wpn.nail-gun', scale: 0.55, kg: 2, hit: [0.498, 0.242], feed: { how: 'magazine', at: [0.06, -0.1] }, kick: 0.4 },
  rifle: { kind: 'long', model: 'wpn.assault-rifle', scale: 0.65, kg: 3.5, hit: [0.569, 0.154], butt: [-0.31, 0.12], fore: [0.21, 0.36, 0.105], box: [-0.06, 0.2, 0.045], feed: { how: 'magazine', at: [0.18, -0.02] }, kick: 0.45 },
  smg: { kind: 'long', model: 'wpn.smg', scale: 0.65, kg: 3, hit: [0.59, 0.208], butt: [-0.24, 0.12], fore: [0.27, 0.4, 0.135], box: [-0.06, 0.28, 0.05], feed: { how: 'magazine', at: [0.18, 0.02] }, kick: 0.35 },
  shotgun: { kind: 'long', model: 'wpn.shotgun', scale: 0.65, kg: 3.4, hit: [0.857, 0.132], butt: [-0.36, -0.08], fore: [0.36, 0.6, 0.011], box: [-0.12, 0.17, 0.05], feed: { how: 'shells', at: [0.18, -0.01] }, pump: 0.1, kick: 1.3 },
  'hunting-rifle': { kind: 'long', model: 'wpn.hunting-rifle', scale: 0.65, kg: 4, hit: [0.946, 0.088], butt: [-0.37, 0.015], fore: [0.3, 0.5, 0], box: [-0.07, 0.24, 0.05], feed: { how: 'shells', at: [0.15, 0.08] }, kick: 1.2 },
  'machine-gun': { kind: 'long', model: 'wpn.machine-gun', scale: 0.55, kg: 9, hit: [1.044, 0.155], butt: [-0.44, 0.03], fore: [0.45, 0.62, 0.057], box: [-0.1, 0.25, 0.08], feed: { how: 'magazine', at: [0.3, 0] }, kick: 0.4 },
  flamethrower: { kind: 'long', model: 'wpn.flamethrower', scale: 0.65, kg: 7, hit: [0.865, 0.12], butt: [-0.3, 0.12], fore: [0.36, 0.5, 0.04], box: [-0.12, 0.24, 0.07], feed: { how: 'magazine', at: [0.1, -0.08] }, kick: 0.05 },
  'rocket-launcher': { kind: 'long', model: 'wpn.rocket-launcher', scale: 0.8, kg: 7, hit: [0.718, 0.196], butt: [-0.3, 0.06], fore: [0.34, 0.46, 0.088], closes: 0.3, box: [-0.04, 0.33, 0.12], kick: 1.5 },
  molotov: { kind: 'thrown', model: 'thr.molotov', scale: 0.65, kg: 0.8, hit: [0, 0], upright: true },
  grenade: { kind: 'thrown', model: 'thr.frag-grenade', scale: 0.65, kg: 0.4, hit: [0, 0] },
  'pipe-bomb': { kind: 'thrown', model: 'thr.pipe-bomb', scale: 0.69, kg: 0.6, hit: [0, 0] },
  flashbang: { kind: 'thrown', model: 'thr.flashbang', scale: 0.65, kg: 0.4, hit: [0, 0] },
  knife: { kind: 'one', extent: [0.45, 0.058], blade: true, model: 'wpn.knife', scale: 1, kg: 0.35, hit: [0.45, 0], back: -0.105 },
  katana: { kind: 'two', round: 0.033, extent: [1.081, 0.09], model: 'wpn.katana', scale: 1, kg: 1.2, hit: [1.08, 0.065], second: -0.115 },
  shovel: { kind: 'two', slide: 0.215, extent: [0.744, 0.153], model: 'wpn.shovel', scale: 1, kg: 2, hit: [0.744, 0], back: -0.42, wide: 0.17, second: -0.12, stands: true, reversed: true },
  'nail-bat': { kind: 'two', round: 0.031, extent: [0.805, 0.164], model: 'wpn.nail-bat', scale: 1, kg: 1.4, hit: [0.804, 0], second: -0.11 },
  'firecracker-lure': { kind: 'thrown', model: 'thr.firecracker-lure', scale: 0.65, kg: 0.2, hit: [0, 0] },
  'smoke-grenade': { kind: 'thrown', model: 'thr.smoke-grenade', scale: 0.65, kg: 0.4, hit: [0, 0] },
} satisfies Record<string, Weapon>;
export type WeaponName = keyof typeof weapons;
/** How large somebody's own weapons are drawn, instead of `scale`. */
export type Arms = Partial<Record<WeaponName, number>>;
const own = new Map<string, Weapon>();
/** The weapon as somebody with these arms holds it: always the same object for the same size. */
export function held(name: WeaponName, arms?: Arms): Weapon {
  const scale = arms?.[name], w: Weapon = weapons[name];
  if (!scale || scale === w.scale) return w;
  const key = `${name} ${scale}`;
  return own.get(key) ?? own.set(key, { ...w, scale }).get(key)!;
}
