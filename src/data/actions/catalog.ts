import { handgunBullet } from '../handgunBullet';
import { noiseForAction } from '../noise';
import { actions as fixtures } from './fixtures';
import { validateAction, type ActionDef } from './schema';

/** Presentation traits are keyed by action so effects and recorded cues are authored independently of names. */
const presentation: Readonly<Record<string, { view?: ActionDef['view']; sound?: ActionDef['sound'] }>> = {
  'weapon.fists': { sound: { meleeCue: 'flesh.fists' } },
  'weapon.kick': { sound: { meleeCue: 'flesh.kick', heavyMelee: true } },
  'weapon.bat': { sound: { meleeCue: 'flesh.bat', meleeBody: 'wood', heavyMelee: true } },
  'weapon.crowbar': { sound: { meleeCue: 'flesh.crowbar', meleeBody: 'metal' } },
  'weapon.machete': { view: { dismember: 'blade' }, sound: { meleeCue: 'flesh.machete', meleeBody: 'metal' } },
  'weapon.knife': { sound: { meleeCue: 'flesh.machete', meleeBody: 'metal' } },
  'weapon.katana': { view: { dismember: 'blade' }, sound: { meleeCue: 'flesh.machete', meleeBody: 'metal' } },
  'weapon.fire-axe': { view: { dismember: 'blade' }, sound: { meleeCue: 'weapon.impact.fire-axe', meleeBody: 'metal', heavyMelee: true } },
  'weapon.nail-bat': { sound: { meleeCue: 'flesh.bat', meleeBody: 'wood' } },
  'weapon.shovel': { view: { dismember: 'blade' }, sound: { meleeCue: 'flesh.crowbar', meleeBody: 'metal' } },
  'weapon.police-baton': { sound: { meleeCue: 'flesh.bat', meleeBody: 'wood' } },
  'weapon.shotgun': { view: { dismember: 'point-blank' }, sound: { impactCue: 'weapon.impact.shotgun' } },
  'weapon.rocket-launcher': { view: { dismember: 'explosive' } },
  'weapon.handgun': { sound: { impactCue: 'weapon.impact.handgun' } },
  'weapon.army-mg': { sound: { impactCue: 'weapon.impact.army-mg' } },
  'weapon.hunting-rifle': { sound: { impactCue: 'weapon.impact.hunting-rifle' } },
  'weapon.nail-gun': { sound: { impactCue: 'weapon.impact.nail-gun' } },
  'weapon.assault-rifle': { sound: { impactCue: 'weapon.impact.assault-rifle' } },
  'weapon.flamethrower': { sound: { impactCue: 'weapon.impact.flamethrower' } },
};
/** Full M1–M3 roster. Seconds/metres/HP; upgrades modify the named hooks in E13.
 * Utility actions intentionally deal no damage. E27 consumes the smoke/fire definitions. */
const base: ActionDef = { ...fixtures['weapon.bat'], effect: null, pellets: 1, distanceFalloff: null };
const melee = (
  id: string,
  asset: string,
  damage: number,
  range: number,
  arc: number,
  swing: number,
  tier: number,
  knockback = 0.3,
): ActionDef => ({
  ...base,
  id: `weapon.${id}`,
  viewAssetId: asset,
  iconId: `icon.${id}`,
  damage,
  range,
  arc,
  windup: swing * 0.2,
  active: 0.1,
  recovery: swing * 0.8 - 0.1,
  cooldown: swing,
  knockback,
  stagger: 0.2,
  tier,
});
const gun = (
  id: string,
  damage: number,
  range: number,
  fireRate: number,
  magazine: number,
  reloadTime: number,
  spread: number,
  tier = 1,
): ActionDef => ({
  ...base,
  id: `weapon.${id}`,
  category: 'ranged',
  viewAssetId: `wpn.${id}`,
  iconId: `icon.${id}`,
  damage,
  range,
  fireRate,
  magazine,
  reloadTime,
  spread,
  arc: 0,
  maxTargets: 1,
  windup: 0,
  active: 1 / 60,
  recovery: 0,
  cooldown: 0,
  knockback: 0,
  stagger: 0,
  noiseRadius: noiseForAction(`weapon.${id}`).radius,
  aimIndicator: 'line',
  tier,
  upgradeHooks: ['damage', 'magazine', 'reloadTime', 'spread'],
});
const thrown = (id: string, damage: number, radius: number, fuse: number): ActionDef => ({
  ...base,
  id: `weapon.${id}`,
  category: 'throwable',
  viewAssetId: `thr.${id === 'grenade' ? 'frag-grenade' : id}`,
  iconId: `icon.${id}`,
  damage,
  range: 12,
  arc: 0,
  maxTargets: 1000,
  windup: 0,
  active: 1 / 60,
  recovery: 0.2,
  cooldown: 0.25,
  charges: 2,
  recharge: 12,
  projectile: { speed: 12, gravity: 9.81, pierce: 0 },
  splash: { radius, falloff: 0.5 },
  fuse,
  knockback: damage ? 0.5 : 0,
  stagger: damage ? 0.5 : 0,
  noiseRadius: damage ? noiseForAction(`weapon.${id}`).radius : 0,
  aimIndicator: 'arc',
  tier: 1,
  upgradeHooks: ['damage', 'charges', 'recharge', 'radius'],
});
const ability = (
  id: string,
  radius: number,
  duration: number,
  cooldown: number,
  kind: NonNullable<ActionDef['effect']>['kind'],
): ActionDef => ({
  ...base,
  id: `ability.${id}`,
  category: 'ability',
  damage: 0,
  range: radius,
  arc: 360,
  maxTargets: 1000,
  windup: 0,
  active: 1 / 60,
  recovery: 0.2,
  cooldown,
  knockback: 0,
  stagger: 0,
  noiseRadius: 0,
  aimIndicator: 'circle',
  tier: 2,
  effect: { kind, radius, duration },
  viewAssetId: `ability.${id}`,
  iconId: `icon.${id}`,
  upgradeHooks: ['cooldown', 'duration', 'radius'],
});
export const catalog: Readonly<Record<string, ActionDef>> = Object.fromEntries(
  (
    [
      // E19 §5.6 + PO #11: unarmed 9 per hit (5 hits per 40 HP); 1.45 m reach so punches land on infected waiting at arm's length, one body per punch; per-move timing/knockback in meleeCombos.
      {
        ...melee('fists', 'wpn.fists', 9, 1.45, 80, 0.4, 0, 0.2),
        maxTargets: 1,
        stagger: 0,
        courierMelee: 'fists',
        innate: true,
        bareHands: true,
        fallbackRank: 4,
      },
      {
        ...melee('kick', 'wpn.kick', 18, 1.5, 60, 0.65, 0, 1.2),
        knockbackTicks: 30,
        knockdown: true,
        kick: true,
        shove: true,
        innate: true,
        fallbackRank: 4,
        sound: { swingRate: 0.72 },
      },
      // PO 2026-10-07 (00 §6.2): >= 3 infected within the bat's reach turn the click into a 360° roundhouse that strikes the
      // 3 nearest (12 each, <= 0.8 m shove, a stagger that breaks their bites; 0.8 s lockout, <= 1.25 per second). Tuned by
      // the crowd battery: the PO's "fight a few, not all at once" - stand vs 4-6 wins, stand vs 10 loses (l1-crowd.test).
      {
        ...fixtures['weapon.bat'],
        hitSplash: 32,
        view: { meleePrototype: true },
        sound: { swingRate: 0.8 },
        courierMelee: 'bat',
        fallbackRank: 2,
        perkDamage: 0.15,
        damage: 22,
        knockback: 0.55,
        knockbackTicks: 27,
        stagger: 0.2,
        roundhouse: {
          threshold: 3,
          radius: 2.2,
          maxTargets: 3,
          damage: 7,
          knockback: 0.75,
          knockbackTicks: 27,
          stagger: 0.3,
          windup: 0.1,
          active: 0.17,
          recovery: 0.18,
          cooldown: 0.45,
          hitStopMs: 45,
        },
      },
      {
        ...melee('crowbar', 'wpn.crowbar', 30, 1.8, 95, 0.6, 0),
        hitSplash: 28,
        view: { meleePrototype: true },
        sound: { swingRate: 0.95 },
      },
      // PO 2026-11-19 parity with the fire axe (s86 tuning basis): one hit kills an ordinary 40 HP infected
      // and the single-cut DPS matches the axe single swing (45 / 0.4 s = 112.5 vs axe 56 / 0.5 s = 112),
      // while the three-cut combo keeps its own faster feel, sounds and animations.
      { ...melee('machete', 'wpn.machete', 45, 1.8, 110, 0.4, 0, 0.2), view: { meleePrototype: true }, sound: { swingRate: 1.3 } },
      melee('knife', 'wpn.knife', 18, 1.3, 60, 0.3, 0, 0.1),
      {
        ...melee('nail-bat', 'wpn.nail-bat', 38, 2, 100, 0.55, 1),
        upgradeHooks: ['damage', 'knockback', 'status'],
        upgradeStatus: { upgrade: 'upgrade.nail-bat-bleed', status: { kind: 'bleeding', duration: 3, maxStacks: 1, dps: 5, slow: 0 } },
      },
      { ...melee('shovel', 'wpn.shovel', 40, 2.2, 110, 0.75, 1, 0.78), knockbackTicks: 30 },
      melee('police-baton', 'wpn.police-baton', 22, 1.7, 85, 0.35, 1, 0.3),
      // E20 §5.3: single swing 45 (one hit per 40 HP infected), 100°, 2.1 m, 0.75 s; the same crowd sweep as the bat, stronger: >= 3 within 2.5 m, 25 damage each, 2.5 m push, 0.8 s stagger, 1.0 s total.
      // PO 10-08 fight speed: one axe swing 0.5 s (was 0.75), the crowd sweep 0.5 s (was 1 s) at 13 per target (was 25), same crowd TTK.
      // PO 10-10: axe x1.25.
      {
        ...melee('fire-axe', 'wpn.fire-axe', 56, 2.1, 100, 0.5, 2, 1.05),
        knockbackTicks: 33,
        keepCombo: true,
        requiredArsenal: true,
        fallbackRank: 1,
        view: { endingHolster: true, firstPersonRoll: 1.05 },
        roundhouse: {
          threshold: 3,
          radius: 2.5,
          maxTargets: 1000,
          damage: 16,
          knockback: 2.02,
          knockbackTicks: 36,
          stagger: 0.8,
          windup: 0.12,
          active: 0.18,
          recovery: 0.2,
          cooldown: 0.5,
          hitStopMs: 60,
        },
      },
      melee('katana', 'wpn.katana', 48, 2.3, 130, 0.45, 2, 0.2),
      // E21 §5.2 handgun (first ranged weapon): 20 damage (2 hits per 40 HP infected), 22 m, 3 shots/s, one target per shot.
      // No ammunition system (00 §6.1): no magazine, no reload, no reserve; the fire rate is the only limit.
      // Its own id: 'weapon.pistol' stays the E05 magazine-and-reload reference gun (fixtures, tests); the campaign carries this one.
      fixtures['weapon.pistol'],
      {
        ...fixtures['weapon.pistol'],
        id: 'weapon.handgun',
        iconId: 'icon.handgun',
        range: 22,
        fireRate: 3,
        magazine: 0,
        reloadTime: 0,
        upgradeHooks: ['damage', 'spread'],
        motorbike: true,
      },
      // PO #37: a centred shell kills a 210 HP firefighter through 8 m; 300 HP Alphas take two close shells.
      {
        ...gun('shotgun', 240, 18, 2, 6, 2, 4),
        pellets: 8,
        distanceFalloff: { start: 8, end: 10, minimum: 0.1 },
        maxTargets: 8,
        knockback: 1.8,
        knockbackTicks: 24,
        stagger: 0.65,
        vsAlpha: 0.8,
        bottomless: true,
        armedCivilian: { handProp: 'shotgun', gun: 'rifle' },
        recoilShake: 0.1,
        heavyFirearm: true,
        pointBlank: { distanceM: 3, knockdownTicks: 90 },
        // The pump racks the next shell behind the blast (PO 10-15).
        sound: { pumpAfterS: 0.45 },
      },
      // Close-mid precision tool: three nails drop a standard 40 HP infected.
      {
        ...gun('nail-gun', 14, 18, 6, 24, 1.6, 1),
        noiseRadius: noiseForAction('weapon.handgun').radius / 3,
        projectile: { speed: 60, gravity: 0, pierce: 0 },
        // PO 2026-12-16: "The nail gun should have the effect that the zombie is stuck for at least 5 seconds" (was 2 s; the L10
        // route hunters had 1 s). Heavy bodies keep a shorter pin (`nailPinS` in data/infected.ts); the Mega ignores pins.
        pinS: 5,
        sound: { noRoomTail: true, surfaceImpacts: true },
      },
      gun('smg', 18, 20, 8, 30, 1.5, 2),
      // Deliberate precision rifle: one ordinary infected; two landed shots remove a 300 HP Alpha.
      {
        ...gun('hunting-rifle', 300, 40, 1, 5, 2.4, 0),
        tier: 1,
        projectile: { speed: 110, gravity: 0, pierce: 2 },
        maxTargets: 3,
        armedCivilian: { handProp: 'hunting-rifle', gun: 'rifle' },
      },
      { ...gun('assault-rifle', 26, 28, 7.5, 30, 2, 1, 2), view: { torch: true } },
      // L10 signature issue from the safe hangar: a short-range, five-ray fire cone.
      {
        ...gun('flamethrower', 15, 8, 15, 90, 5, 25, 3),
        pellets: 7,
        stagger: 0.15,
        status: { kind: 'burning', duration: 4, maxStacks: 1, dps: 35, slow: 0 },
        fire: true,
        stream: true,
        fuel: true,
        ignitesProps: true,
        bossDirectScale: 0.3,
        aimsAtPoint: true,
        view: { muzzleNode: 'flameOrigin' },
        sound: { flameLoop: true },
      },
      fixtures['weapon.machine-gun'],
      // E22 §5.3 the army's issue machine gun (the L4-L6 main weapon) shares the handgun's 20-damage per-bullet profile at 10 rounds per second,
      // 2 degrees of spread, 26 m and pierce 1 (a round passes through one infected and hits the next). No ammunition system (00 §6.1):
      // no magazine, reload or overheat. Its own id: 'weapon.machine-gun' stays the E06 magazine-and-reload reference (fixtures, balance rows, tests).
      {
        ...gun('army-mg', handgunBullet.gameplay.damage, 26, 10, 0, 0, 2, 0),
        ...handgunBullet.gameplay,
        viewAssetId: 'wpn.machine-gun',
        iconId: 'icon.army-mg',
        maxTargets: 2,
        projectile: { speed: 95, gravity: 0, pierce: 1 },
        upgradeHooks: ['damage', 'spread'],
      },
      {
        ...gun('rocket-launcher', 180, 35, 1.2, 0, 0, 0, 2),
        projectile: { speed: 18, gravity: 0, pierce: 0 },
        splash: { radius: 6, falloff: 0.6 },
        maxTargets: 1000,
        knockback: 1.2,
        stagger: 0.8,
        knockdown: true,
        upgradeHooks: ['damage', 'spread'],
        noiseRadius: noiseForAction('weapon.rocket-launcher').radius,
        rocket: true,
        aimsAtPoint: true,
        heavyFirearm: true,
        infectedKnockdownTicks: 90,
        // The rocket's room tail yields to overlapping launches and blast cores within the low-tier voice budget (F-290).
        view: { longZoom: true },
        sound: { tailPriority: 70 },
      },
      fixtures['weapon.grenade'],
      {
        ...thrown('molotov', 90, 4.5, 0),
        // PO 2026-12-01: no charge counter or recharge for the molotov.
        charges: 0,
        recharge: 0,
        splash: { radius: 4.5, falloff: 0.6 },
        knockback: 0,
        stagger: 0,
        effect: { kind: 'fire', radius: 4, duration: 8 },
        status: { kind: 'burning', duration: 2, maxStacks: 1, dps: 28, slow: 0 },
        splashExplosion: 'explosion.molotov',
        ignitesProps: true,
        lightBlast: true,
        bombSlot: true,
        view: { pickupAsset: 'thr.molotov' },
      },
      {
        ...thrown('pipe-bomb', 270, 6, 2),
        cooldown: 5,
        splash: { radius: 6, falloff: 0.6 },
        knockdown: true,
        floors: { ticks: 150 },
        bombSlot: true,
        view: { heldScale: 0.69 },
      },
      { ...thrown('firecracker-lure', 0, 15, 0), splash: null, effect: { kind: 'lure', radius: 15, duration: 5 } },
      { ...thrown('smoke-grenade', 0, 6, 0), splash: null, effect: { kind: 'smoke', radius: 6, duration: 12 } },
      { ...thrown('flashbang', 0, 7, 1), tier: 2, status: { kind: 'stunned', duration: 3, maxStacks: 1, dps: 0, slow: 0 } },
      { ...ability('corgi-lure', 15, 5, 12, 'lure'), tier: 1, innate: true, companion: true },
      { ...fixtures['ability.ground-slam'], knockdown: true, shove: true },
      ability('shield-bubble', 2.5, 4, 14, 'shield'),
      ability('adrenaline', 1, 5, 15, 'adrenaline'),
      {
        ...ability('turret', 18, 8, 20, 'turret'),
        damage: 16,
        fireRate: 5,
        noiseRadius: 25,
        upgradeHooks: ['damage', 'cooldown', 'duration'],
      },
    ] satisfies ActionDef[]
  ).map(definition => {
    const traits = presentation[definition.id];
    const def = validateAction({
      ...definition,
      ...(traits?.view && { view: { ...definition.view, ...traits.view } }),
      ...(traits?.sound && { sound: { ...definition.sound, ...traits.sound } }),
    });
    return [def.id, def];
  }),
);
/**
 * E32 §5.7 (L10-S6) mounted rotary minigun: fired from its mount (MountedGun), never carried in a rack, so it is deliberately not part of
 * `catalog` (no roster, balance, pickup or upgrade rows). 20 rounds/s at 8 each: an ordinary infected (40 HP) falls in 5 rounds (0.25 s),
 * a regular Alpha (200 HP, bullets x0.5) in 50 rounds (2.5 s of landed fire, 8 s of fire fit in the heat budget). Spin, heat and range
 * live in `src/data/minigun.ts`. Presentation (tracer, muzzle, noise cue) resolves the id through `action()`.
 */
export const mountedActions: Readonly<Record<string, ActionDef>> = {
  'weapon.rotary-minigun': validateAction({
    ...gun('rotary-minigun', 18, 35, 20, 0, 0, 2.5, 3),
    viewAssetId: 'wpn.minigun-mounted',
    iconId: 'icon.machine-gun',
    stagger: 0.1,
    upgradeHooks: [],
  }),
};
/** The action behind a hit's `actionId`, or undefined for non-action sources (infected moves, hazards, vehicles). */
export function actionTraits(id: string): ActionDef | undefined {
  return catalog[id] ?? mountedActions[id] ?? fixtures[id];
}
/** Fire spreading through the world (burning objects): scorches world objects like an igniting action, but never re-ignites them. */
export const spreadingFireId = 'environment.fire';
/** Hit source of a story release that calms infected (`DamageSystem.cure`): no hit effect, no hit sound. */
export const calmingHitSource = 'cure';
/** Non-action hit sources that draw no hit effect and play no hit sound. */
export const silentHitSources: ReadonlySet<string> = new Set([calmingHitSource]);
/** Non-action fire sources: burning hazards and environment fire. */
export const environmentalFireIds: ReadonlySet<string> = new Set(['hazard.fire', spreadingFireId]);
/** Fixture-only projectile remains available for E05 regression, outside the player roster. */
export function action(id: string): ActionDef {
  const def = catalog[id] ?? mountedActions[id] ?? fixtures[id];
  if (!def) throw new Error(`Unknown action: ${id}`);
  return def;
}

/** Damage balance keeps the E05 swept-projectile reference alongside every damaging catalog action. */
export const balanceActions = [...Object.values(catalog).filter(def => def.damage > 0), fixtures['weapon.test-projectile']];
