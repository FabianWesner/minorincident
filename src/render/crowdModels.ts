import { dogCoat, dogCoats } from '../data/dogAppearance';

/** Coats share a pose rig, but their vertex colours live in distinct bakes. */
export function crowdBakeId(def: { id: string; asset: string }) {
  return dogCoat(def.id) ? def.id : def.asset;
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
  return [id, ...skins];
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
