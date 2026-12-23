import type { EntitySnapshot } from '../sim/world/types';
import { assetView } from '../assets/viewTraits';
import { dogCoat, dogCoats } from '../data/dogAppearance';
import { pedestrianTwins } from '../data/npcs';
import { appearanceSample } from '../data/crowdAppearance';
import { lookOf } from '../sim/world/AgentKeys';

/** Outbreak dressing can assign a random civilian to a living infected
 * specimen before its first draw. Explicit native models take precedence over
 * that generated look only. Real residents keep their identity after turning. */
export function residentAppearance(e: EntitySnapshot) {
  return e.appearance?.bornInfected && e.infected?.model?.startsWith('inf.') ? undefined : e.appearance;
}

export function crowdVariant(e: EntitySnapshot) {
  return residentAppearance(e)?.asset ?? e.infected?.model ?? e.infected?.variant;
}

/** The body drawn for a person's look: the same one alive, seated, turned and dead. */
export function residentBody(e: EntitySnapshot, look: string): string {
  const twin = pedestrianTwins[look];
  return twin && appearanceSample(lookOf(e), 7) % 2 ? twin : look;
}

export function usesCivilianBody(e: EntitySnapshot) {
  const appearance = residentAppearance(e);
  return appearance?.entityId === e.id && !assetView(appearance.asset)?.roleModel;
}

/** Additional street outfits share their donor's binds and clip palette.
 * Keep the gameplay model and the identity of the fitted surface separate. */
export const outfitRigs: Readonly<Record<string, string>> = {
  'inf.construction-worker': 'inf.firefighter',
  'inf.baseball-cap': 'inf.delivery-driver',
  'inf.college-student': 'inf.cashier',
  'inf.skater': 'inf.jogger',
  'inf.sprinter': 'inf.jogger',
  'inf.teen-skater': 'inf.jogger',
};

const streetLooks: Readonly<Record<string, readonly string[]>> = {
  'inf.common-worker': ['inf.construction-worker'],
  'inf.delivery-driver': ['inf.baseball-cap'],
  'inf.cashier': ['inf.college-student'],
  'inf.jogger': ['inf.teen-skater', 'inf.skater'],
};

export function streetOutfit(asset: string, seed: number) {
  const options = streetLooks[asset];
  return options?.[seed % (options.length + 1)] ?? asset;
}

/** Coats share a pose rig, but their vertex colours live in distinct bakes. */
export function crowdBakeId(def: { id: string; asset: string }) {
  return dogCoat(def.id) || outfitRigs[def.id] ? def.id : def.asset;
}
// A resident keeps the same fitted surface when they turn. Only the
// animation bake keeps the complete NPC id (including its namespace).
export function crowdSkinName(bakeId: string) {
  return bakeId.replace(/^npc\./, '');
}

export function crowdBakeVariants(id: string, registry: { has(name: string): boolean }) {
  const skins = dogCoats.flatMap(coat => {
    const variant = id + '.' + coat;
    return coat && dogCoat(variant) && registry.has('skin.' + variant) ? [variant] : [];
  });
  const outfits = Object.keys(outfitRigs).filter(name => outfitRigs[name] === id && registry.has('skin.' + name));
  return [id, ...skins, ...outfits];
}

/** Converted variant textures keep the same runtime identity as palette variants. */
export function isCrowdVariant(
  asset: { id: string; status: string; category: string; textureMode?: string; crowdSkin?: boolean },
  nativeAssets: ReadonlySet<string>,
): boolean {
  return (
    (asset.status === 'integrated' || asset.status === 'final') &&
    asset.category === 'infected' &&
    asset.crowdSkin === true &&
    !nativeAssets.has(asset.id)
  );
}

/** Default role assets keep their asset identity; remapped brains keep their established batch identity. */
export function crowdModelKey(def: { id: string; asset: string }): string {
  return def.asset === def.id.replace(/^infected\./, 'inf.') ? def.asset : def.id;
}

export function registerCrowdModel(aliases: Map<string, string>, def: { id: string; asset: string }): string {
  const key = crowdModelKey(def);
  aliases.set(def.id, key);
  aliases.set(def.asset, key);
  return key;
}
