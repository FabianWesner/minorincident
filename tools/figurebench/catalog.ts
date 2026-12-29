import bakes from '../../src/assets/civilianBakes.json' with { type: 'json' };
import { alphaLookAssets } from '../../src/data/alphaLooks';
import { animalInfected } from '../../src/data/infected';

export const tiers = ['lod0', 'lod1', 'lod2'] as const;
export type Tier = (typeof tiers)[number];
export const solo = ['corgi.trellis', 'hound-brown', 'hound-cream', 'hound-black', 'courier-male.trellis'];
// A real turned pedestrian stays on CivilianBatch, including its portrait UVs.
// Healthy pet dogs use NpcView's three hounds instead of the legacy amb.dog.
export const cast = Object.keys(bakes)
  .filter(k => k.includes(':lod0') && !k.startsWith('amb.dog') && !(k.startsWith('npc.') && k.endsWith(':infected')))
  .map(k => k.split(':')[0]);
export function species(id: string) {
  const key = id.split('.')[1]?.replace('-k9', '');
  return animalInfected.some(d => d.id === 'infected.' + key) ? key : undefined;
}
function group(id: string) {
  if (solo.includes(id)) return id.startsWith('courier') ? 'Story' : 'Companions';
  if (id.startsWith('amb.')) return 'Zoo';
  if (species(id)) return 'Infected animals';
  if (alphaLookAssets.includes(id)) return 'Alphas';
  if (id.startsWith('inf.')) return 'Infected';
  if (/firefighter|guard|police|paramedic|pilot/.test(id)) return 'Responders';
  return /civilian|shelter/.test(id) ? 'Residents' : 'Story';
}
export const figures = [...cast, ...solo, 'inf.dog-k9', ...cast.filter(id => id.startsWith('npc.')).map(id => 'turned.' + id)]
  .map(key => {
    const id = key.replace(/^turned\./, '');
    const name = id
      .replace(/^(amb|inf|npc)\./, '')
      .replace('.trellis', '')
      .replace(/[.-]/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase());
    return { key, id, name, group: key.startsWith('turned.') ? 'Turned' : group(id), turned: key !== id };
  })
  .sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
export type Figure = (typeof figures)[number];
