import { ticksCeil } from '../../core/maths';
export type Side = 'LEFT' | 'RIGHT';
export type StatusKind = 'burning' | 'stunned' | 'slowed' | 'pinned' | 'toxic' | 'bleeding';
export interface StatusDef {
  kind: StatusKind;
  duration: number;
  maxStacks: number;
  dps: number;
  slow: number;
}
export interface ActionEffect {
  kind: 'fire' | 'lure' | 'smoke' | 'shield' | 'adrenaline' | 'turret';
  radius: number;
  duration: number;
}
export interface ActionDef {
  /** Catalog effects persist in sim ticks; fixture actions may omit these extensions. */
  effect?: ActionEffect | null;
  pellets?: number;
  /** Continue this melee chain across pauses between individual clicks. */
  keepCombo?: boolean;
  distanceFalloff?: { start: number; end: number; minimum: number } | null;
  /** Render-only impact freeze for a connecting melee hit; absent = 50 ms. */
  hitStopMs?: number;
  /** Explicit heavy finisher/special; ordinary damage never implies a knockdown. */
  knockdown?: boolean;
  /** Crowd sweep (00 §6.2 bat roundhouse, E20 §5.3 axe): when >= `threshold` living infected stand within `radius` at
   * swing start, the same input plays a 360° roundhouse hitting every one of them in sweep order. Seconds/metres/HP;
   * knockback here is the sweep's shove (it bypasses the 0.4 m normal-hit cap but never knocks down). */
  roundhouse?: RoundhouseDef;
  /** Fire: its hits burn (lethal for good, ash), count for fire-scaled archetypes (InfectedDef.fireScale) and ignore the armored plate. */
  fire?: boolean;
  /** Fires a continuous stream of rays from the muzzle (flamethrower) instead of one ray or pellets. */
  stream?: boolean;
  /** Direct-hit (bullet) damage factor against the mega alpha and arena bosses. */
  bossDirectScale?: number;
  /** Damage factor against alphas, replacing the default (bullets 0.5, everything else 1). */
  vsAlpha?: number;
  /** A heavy firearm: its bullets never count as light flinch hits. */
  heavyFirearm?: boolean;
  /** Allowed reaction/knockback window in ticks (default: stagger window, or a short fast window for vehicles/explosions). */
  knockbackTicks?: number;
  /** Only a centred hit within `distanceM` knocks down, for `knockdownTicks`. */
  pointBlank?: { distanceM: number; knockdownTicks: number };
  /** Rocket: flies to the aim point, holds fire on a close enemy, explodes through the E27 blast and takes a fixed share of the mega
   * alpha's health once per blast. */
  rocket?: boolean;
  /** Infected it hits stay knocked down at least this many ticks. */
  infectedKnockdownTicks?: number;
  /** Blood droplets of a connecting ordinary hit (view); absent = 24. */
  hitSplash?: number;
  /** Camera shake when the courier fires it (view; a quarter with flash reduction). */
  recoilShake?: number;
  /** The courier's kick: plays the kick act and kicks physics props. */
  kick?: boolean;
  /** A special shove: keeps its authored knockback beyond the normal-hit cap and gives a heavy reaction. */
  shove?: boolean;
  /** Identifies courier melee actions for level-owned damage tuning. */
  courierMelee?: 'fists' | 'bat';
  /** Its blast floors living infected for `ticks`; authored actor cooldowns are supplied by their level. */
  floors?: { ticks: number };
  /** Splash falls off along this explosion's blast curve over flat (2D) distance. */
  splashExplosion?: string;
  /** A light blast: its explosive hits give no heavy reaction. */
  lightBlast?: boolean;
  /** Shares one rack slot with the other bomb throwables (molotov, pipe bomb): picking one up replaces the other. */
  bombSlot?: boolean;
  /** Aimed at a ground point (rocket, flame stream): a shot with an aim point skips the aim assist. */
  aimsAtPoint?: boolean;
  /** Innate to the courier (fists, kick, corgi lure): never counted as a carried weapon to switch to. */
  innate?: boolean;
  /** Hits pin infected for this many seconds (InfectedDef.nailPinS overrides). */
  pinS?: number;
  /** The bare hands (fists): what an empty hand holds; never a carried melee weapon or a carry-over. */
  bareHands?: boolean;
  /** Calls the companion (corgi lure): its own key, never a selectable rack slot. */
  companion?: boolean;
  /** Burns fuel: refills whenever the stream is idle (never a magazine reload) and stays in hand while empty. */
  fuel?: boolean;
  /** Campaign arsenal must retain this weapon. */
  requiredArsenal?: boolean;
  /** Campaign: never needs a magazine or reload, on every level. */
  bottomless?: boolean;
  /** The one weapon a motorbike rider may hold and fire. */
  motorbike?: boolean;
  /** Rank when the saved selection is unavailable (ranged weapons always rank 0; default 3; lower wins). */
  fallbackRank?: number;
  /** Sets burnable world objects alight; its hits scorch (wood takes full damage, explosive metal 30 %, the rest none). */
  ignitesProps?: boolean;
  /** An armed civilian who picks it up carries it as `handProp` with the armedCivilians `gun` stats (others: an army rifle). */
  armedCivilian?: { handProp: 'pistol' | 'shotgun' | 'hunting-rifle'; gun: 'pistol' | 'rifle' };
  /** Campaign: melee damage factor gained per owned perk upgrade (`upgrade.perk.*`). */
  perkDamage?: number;
  /** Campaign: owning `upgrade` gives its hits this status. */
  upgradeStatus?: { upgrade: string; status: StatusDef };
  /** How the held weapon and its shots are drawn (never read by the simulation). */
  view?: ActionViewTraits;
  /** How it sounds (never read by the simulation). */
  sound?: ActionSoundTraits;
  id: string;
  category: 'melee' | 'ranged' | 'throwable' | 'ability';
  sideAgnostic: true;
  damage: number;
  range: number;
  arc: number;
  spread: number;
  maxTargets: number;
  windup: number;
  active: number;
  recovery: number;
  cooldown: number;
  fireRate: number;
  magazine: number;
  reloadTime: number;
  charges: number;
  recharge: number;
  projectile: { speed: number; gravity: number; pierce: number } | null;
  splash: { radius: number; falloff: number } | null;
  fuse: number;
  knockback: number;
  stagger: number;
  status: StatusDef | null;
  noiseRadius: number;
  aimIndicator: 'line' | 'cone' | 'arc' | 'circle';
  tier: number;
  upgradeHooks: string[];
  viewAssetId: string;
  iconId: string;
}
/** View traits of an action. */
export interface ActionViewTraits {
  /** Kill dismemberment behavior. */
  dismember?: 'blade' | 'point-blank' | 'explosive';
  /** Model node its shots leave from (default `muzzle`). */
  muzzleNode?: string;
  /** Carries the switchable rifle torch under its muzzle. */
  torch?: true;
  /** Its held model is one of the melee prototypes the view config can show. */
  meleePrototype?: true;
  /** The scripted ending stows it on the back instead of in the hand. */
  endingHolster?: true;
  /** Radians about the grip in the eye-level melee pose. */
  firstPersonRoll?: number;
  /** Held model scale in the hand (default 1). */
  heldScale?: number;
  /** A throwable pickup of it shows this model (default: the generic pickup). */
  pickupAsset?: string;
  /** Holding it gives the camera the longer rocket zoom range. */
  longZoom?: true;
}
/** Sound traits of an action. */
export interface ActionSoundTraits {
  /** Authored impact cues and body layer. */
  impactCue?: string;
  meleeCue?: string;
  meleeBody?: 'wood' | 'metal' | 'punch';
  heavyMelee?: true;
  /** A pump racks the next shell this many seconds after the shot. */
  pumpAfterS?: number;
  /** Its shots leave no room tail. */
  noRoomTail?: true;
  /** Voice priority of its room tail (default the cue's). */
  tailPriority?: number;
  /** Swing sound playback rate (default 1.15). */
  swingRate?: number;
  /** Its stream plays the ignite + loop cue while it fires. */
  flameLoop?: true;
  /** Its shot hits play its impact cue per surface (`<cue>.infected`, `<cue>.hard` on props and the environment) instead of
   * the plain impact cue. */
  surfaceImpacts?: true;
}
export interface RoundhouseDef {
  threshold: number;
  radius: number;
  maxTargets: number;
  damage: number;
  knockback: number;
  /** Reaction/knockback window in ticks; absent inherits the action's `knockbackTicks`/stagger window. */
  knockbackTicks?: number;
  stagger: number;
  windup: number;
  active: number;
  recovery: number;
  cooldown: number;
  hitStopMs: number;
}
/** Ticks of an action phase or status duration (seconds): `ticksCeil` with a 1e-9 tick tolerance. */
export const actionTicks = (seconds: number): number => ticksCeil(seconds, 1e-9);
/** Boot validation is shared by fixture data and the E06 catalog. Durations are seconds. */
export function validateAction(def: ActionDef): ActionDef {
  if (!def.id || !['melee', 'ranged', 'throwable', 'ability'].includes(def.category) || def.sideAgnostic !== true)
    throw new Error('Invalid action identity');
  for (const key of [
    'damage',
    'range',
    'arc',
    'spread',
    'maxTargets',
    'windup',
    'active',
    'recovery',
    'cooldown',
    'fireRate',
    'magazine',
    'reloadTime',
    'charges',
    'recharge',
    'fuse',
    'knockback',
    'stagger',
    'noiseRadius',
    'tier',
  ] as const) {
    if (!Number.isFinite(def[key]) || def[key] < 0) throw new Error(`Invalid ${def.id}.${key}`);
  }
  for (const key of ['projectile', 'splash', 'status'] as const) if (def[key] === undefined) throw new Error(`Missing ${key}`);
  if (def.knockdown !== undefined && typeof def.knockdown !== 'boolean') throw new Error('Invalid knockdown');
  if (def.pellets !== undefined && (!Number.isInteger(def.pellets) || def.pellets < 1 || def.pellets > 32))
    throw new Error('Invalid pellets');
  if (
    def.distanceFalloff &&
    (!Number.isFinite(def.distanceFalloff.start) ||
      !Number.isFinite(def.distanceFalloff.end) ||
      def.distanceFalloff.start < 0 ||
      def.distanceFalloff.end <= def.distanceFalloff.start ||
      !Number.isFinite(def.distanceFalloff.minimum) ||
      def.distanceFalloff.minimum < 0 ||
      def.distanceFalloff.minimum > 1)
  )
    throw new Error('Invalid distance falloff');
  if (
    def.effect &&
    (!['fire', 'lure', 'smoke', 'shield', 'adrenaline', 'turret'].includes(def.effect.kind) ||
      !Number.isFinite(def.effect.radius) ||
      def.effect.radius <= 0 ||
      !Number.isFinite(def.effect.duration) ||
      def.effect.duration <= 0)
  )
    throw new Error('Invalid action effect');
  validateActionParts(def);
  return def;
}

/** The second half of `validateAction`: roundhouse, hit query, magazine, projectile, splash, status and presentation. */
function validateActionParts(def: ActionDef): void {
  const sweep = def.roundhouse;
  if (
    sweep &&
    (def.category !== 'melee' ||
      !Number.isInteger(sweep.threshold) ||
      sweep.threshold < 2 ||
      !Number.isInteger(sweep.maxTargets) ||
      sweep.maxTargets < sweep.threshold ||
      !(sweep.radius > 0) ||
      !(sweep.active > 0) ||
      [sweep.damage, sweep.knockback, sweep.stagger, sweep.windup, sweep.recovery, sweep.cooldown, sweep.hitStopMs].some(
        n => !Number.isFinite(n) || n < 0,
      ) ||
      (sweep.knockbackTicks !== undefined && (!Number.isFinite(sweep.knockbackTicks) || sweep.knockbackTicks < 0)))
  )
    throw new Error(`Invalid ${def.id}.roundhouse`);
  if (def.range === 0 || def.active === 0 || def.maxTargets < 1 || def.arc > 360 || def.spread > 180) throw new Error('Invalid hit query');
  for (const key of ['maxTargets', 'magazine', 'charges', 'tier'] as const)
    if (!Number.isInteger(def[key])) throw new Error(`Invalid integer ${key}`);
  if (def.magazine && (!def.reloadTime || !def.fireRate)) throw new Error('Magazine requires reload and fire rate');
  if (def.charges && !def.recharge) throw new Error('Charges require recharge');
  if (
    def.projectile &&
    (!Number.isFinite(def.projectile.speed) ||
      def.projectile.speed <= 0 ||
      !Number.isFinite(def.projectile.gravity) ||
      def.projectile.gravity < 0 ||
      !Number.isInteger(def.projectile.pierce) ||
      def.projectile.pierce < 0)
  )
    throw new Error('Invalid projectile');
  if (
    def.splash &&
    (!Number.isFinite(def.splash.radius) ||
      def.splash.radius <= 0 ||
      !Number.isFinite(def.splash.falloff) ||
      def.splash.falloff < 0 ||
      def.splash.falloff > 1)
  )
    throw new Error('Invalid splash');
  if (
    def.status &&
    (!['burning', 'stunned', 'slowed', 'pinned', 'toxic', 'bleeding'].includes(def.status.kind) ||
      !Number.isFinite(def.status.duration) ||
      def.status.duration <= 0 ||
      !Number.isInteger(def.status.maxStacks) ||
      def.status.maxStacks < 1 ||
      !Number.isFinite(def.status.dps) ||
      def.status.dps < 0 ||
      !Number.isFinite(def.status.slow) ||
      def.status.slow < 0 ||
      def.status.slow > 1)
  )
    throw new Error('Invalid status');
  if (
    !['line', 'cone', 'arc', 'circle'].includes(def.aimIndicator) ||
    typeof def.viewAssetId !== 'string' ||
    !def.viewAssetId ||
    typeof def.iconId !== 'string' ||
    !def.iconId ||
    !Array.isArray(def.upgradeHooks) ||
    def.upgradeHooks.some(hook => typeof hook !== 'string')
  )
    throw new Error('Invalid action presentation');
}
