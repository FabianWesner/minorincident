// Whom a body of the game becomes. Animals stay as they are.
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { FigureTable } from '../../../../src/render/characters/film/figureTable';
import type { EntitySnapshot } from '../../../../src/sim/world/types';
import palettes from '../../../filmfig/kit/palettes.json' with { type: 'json' };
import { turned, type Area } from '../../../filmlab/crowd';

import { lookModelOf } from '../../../../src/render/npc/civilian/shared';
import { hair } from './wardrobe';
import { ill, people } from './cast';
import { identityOf, looksInfected } from './appear';
import { casting, film } from './given';

/** What is asked of the game's own crowd and of the street's film. */
type Live = { figureKey(e: EntitySnapshot): string; definitions: Map<string, { asset: string }>; world: SimWorld };
type Street = { order?:ReturnType<typeof import('./schedule').schedule>; live: Live; crowd: { whole: number }; chosen?: ReadonlySet<string> };
const street = () => (globalThis as { film?: Street }).film;
const animal = /dog|cat|rat|corgi|crow|deer|bear|ape|gorilla|chimp|monkey|horse|tiger|lion|boar/i;
export function filmed(e: EntitySnapshot, admitting = false): string | undefined {
  if (e.id === 1) return 'heroine';
  if (!casting) return standIn(e);
  if (!person(e)) return;
  if (casting.asked) return called(e, casting.asked);
  const table = casting.table!;
  const world = street()?.live.world;
  const named = world && identityOf(world, e);
  const own = named && table[named];
  const look = named && own && film[own.file] && (!own.turned || film[own.turned]) ? named : lookOf(e);
  const entry = table[look];
  const all = entry ? [entry, ...(entry.also ?? [])] : [];
  const selected = all[e.id % all.length];
  const one = selected && film[selected.file] && (!selected.turned || film[selected.turned]) ? selected : entry;
  const sick = looksInfected(e);
  const who = one && (sick && one.turned ? one.turned : one.file);
  // In the game a person is ours only with the twin he may turn into: nobody changes hands on the way.
  if (casting.strict) {
    if (!who || !film[who] || !film[one.file] || (one.turned && !film[one.turned])) return;
    const chosen = street()?.chosen;
    if (chosen && !chosen.has(who)) return void missed(look, who);
    if (casting.original?.(e, street()?.live.world)) return;
    // A group of evacuees can have just two alternating looks. Keep the
    // forecast unchanged and let admission pick among ready adult pairs.
    let options = admitting ? entry : undefined;
    if (options && !sick && !named && e.civilian?.adult && !e.civilian.ally) {
      const other = look === 'npc.civilian-man-b.aftermath' ? table['npc.civilian-man-a.aftermath']
        : look === 'npc.civilian-woman-b.aftermath' ? table['npc.civilian-woman-a'] : undefined;
      if (other?.turned && film[other.file] && film[other.turned]) options = { ...options, also: [other] };
    }
    return street()?.order?.choose(e.id, one, sick, options, e) ?? who;
  }
  if (who && film[who]) return who;
  const other = standIn(e);
  if (!told.has(look)) {
    told.add(look);
    console.info(`[street] ${look}: ${who ? `${who} is not built` : 'no entry in figureTable.json'}, drawn as ${other}`);
  }
  return other;
}
/** The figure of somebody who only sits there as part of the place, by the look the level gives him. */
export function filmedLook(look: string, id: number): string | undefined {
  const entry = casting?.strict ? casting.table?.[look] : undefined;
  if (!entry) return;
  const all = [entry, ...(entry.also ?? [])].map(one => one.file).filter(file => film[file] && (street()?.chosen?.has(file) ?? true));
  return all[Math.abs(id) % all.length];
}
const told = new Set<string>();
/** Must not happen (tests/shared/render/film-cast.test.ts): the level shows somebody it did not say. He stays the game's. */
function missed(look: string, who: string) {
  if (told.has(who)) return;
  told.add(who);
  console.error(`[film] ${who} (${look}) is not in the cast of this level`);
}
/** The model of the game that would be drawn. */
export function lookOf(e: EntitySnapshot) {
  const own = lookModelOf(e), live = own ? undefined : street()?.live, key = live?.figureKey(e);
  return own ?? (key ? (live!.definitions.get(key)?.asset ?? key) : e.archetype);
}
/** Only the figures asked for, by turns: at the first picture those nearest to the player come first, each of them once, the ill as the ill as far as there are any near. */
const calls = new Map<number, string>();
function called(e: EntitySnapshot, asked: string[]) {
  const shown = street();
  if (!shown) return asked[e.id % asked.length];
  const body = new URLSearchParams(location.search).get('body');
  if (body) shown.crowd.whole = body === 'full' ? 1 : 1e9;
  if (shown !== from) {
    from = shown;
    calls.clear();
    const all = [...shown.live.world.entities.iterate()], her = all.find(o => o.id === 1)!.transform, far = (o: EntitySnapshot) => Math.hypot(o.transform.x - her.x, o.transform.z - her.z);
    const near = all.filter(o => o.id !== 1 && person(o) && !o.hidden && !o.corpse && o.health.current > 0 && !o.infected?.alphaType).sort((a, b) => far(a) - far(b)).slice(0, asked.length), left = [...asked];
    for (const strict of [true, false]) for (const o of near) {
      const i = calls.has(o.id) ? -1 : left.findIndex(w => !strict || film[w].ill === !!o.infected);
      if (i >= 0) calls.set(o.id, left.splice(i, 1)[0]);
    }
  }
  const same = asked.filter(w => film[w].ill === !!e.infected), of = same.length ? same : asked;
  return calls.get(e.id) ?? of[e.id % of.length];
}
let from: Street | undefined;
export const person = (e: EntitySnapshot) => (e.infected || e.civilian) && !(e.companion || e.escort || e.civilian?.pet || e.civilian?.enclosureAnimal || animal.test(e.archetype ?? ''));
/** One of the first figures. */
function standIn(e: EntitySnapshot): string | undefined {
  if (!(e.infected || e.civilian) || e.companion || e.escort || e.civilian?.pet || e.civilian?.enclosureAnimal || animal.test(e.archetype ?? '')) return;
  if (e.infected) return e.infected.alphaType || /alpha|brute|butcher|mega/i.test(e.archetype ?? '') ? 'trial-alpha' : ill[e.id % ill.length];
  const role = e.civilian!.ally?.role;
  if (role === 'soldier') return 'resident-a';
  if (role === 'officer') return 'policewoman';
  return e.civilian!.adult === false ? 'trial-kid' : people[e.id % people.length];
}

const ones = new WeakMap<FigureTable, Set<string>>();
/** Whether this file is the figure of one single person, whom everybody has to know again. */
function isOne(table: FigureTable, file: string): boolean {
  let files = ones.get(table);
  if (!files) ones.set(table, (files = new Set(Object.values(table).flatMap(f => (f.one ? [f.file, f.turned ?? f.file] : [])))));
  return files.has(file);
}

type Colours = Partial<Record<Area, string>>;
const light = (c: string) => [0.2126, 0.7152, 0.0722].reduce((s, k, i) => s + k * (parseInt(c.slice(1 + i * 2, 3 + i * 2), 16) / 255) ** 2.2, 0), made = new Map<string, Float32Array>();
/** Half as bright, and dirt over it. */
const soiled = (c: string) => '#' + [0x3d, 0x3a, 0x30].map((dirt, i) => Math.round(parseInt(c.slice(1 + i * 2, 3 + i * 2), 16) * 0.28 + dirt * 0.45 + 12).toString(16).padStart(2, '0')).join('');
/**
 * What it wears: a set of the kit's palettes by its number in the game, always the same one; who has a role wears that. `was`: the colours of its pictures.
 * Cast from the table only the ordinary crowd changes clothes, where many wear the same; everybody else, and whoever is asked for, wears the colours it was made in.
 */
export function worn(who: string, sick: boolean, id: number, was?: Colours, role = '', e = street()?.live.world.entities.get(id)) {
  if (!was || casting?.asked || who === 'brother') return;
  const tone = street()?.order?.tones.get(id);
  let hairOnly = false;
  if (casting?.table) {
    const world = street()?.live.world;
    if (world && e && identityOf(world, e)) return;
    if (isOne(casting.table, who)) return;
    // A look that is another one's figure in other colours: the Mega under the ash of the bridge.
    const look = e && casting.table[lookOf(e)]?.palette;
    if (look) return turned((palettes.looks as Record<string, Colours>)[look], was);
    const first = people.includes(who) || ill.includes(who) || who === 'trial-kid' || who === 'trial-alpha', ordinary = e && !e.infected?.alphaType && !e.civilian?.ally && (!e.infected || e.archetype === 'infected.runner' || street()?.order?.residents.has(id));
    if (!first && !ordinary) {
      if (tone === undefined || !was.hair || e?.infected?.alphaType) return;
      hairOnly = true;
    }
  }
  // In the game somebody turns before one's eyes, and then wears what he wore, soiled as the kit's ill are; the skin is that of the ill.
  const kept = sick && casting?.strict;
  const sets: Colours[] = Object.values(sick && !kept ? palettes.infected : palettes.townspeople);
  const kinds = (sick && !kept ? ill : people).length;
  // Scenery seats count down from -1, just as in filmedLook.
  const number = Math.abs(id);
  const n = tone ?? (Math.floor(number / kinds) + (number % kinds) * 7);
  const set: Colours = { ...sets[n % sets.length], ...(palettes.roles as Record<string, Colours>)[role] };
  const accent = sets[tone === undefined ? (n * 7 + 3) % sets.length : hair(n, sets.length)];
  set.hair = accent.hair;
  if (tone !== undefined && !role) set.extras = accent.extras;
  // The skin of a healthy one stays within a shade or two of its own, or the painted lips and cheeks would not belong to it.
  if (!sick && was.skin) { const own = light(was.skin), near = palettes.skins.filter(c => light(c) / own < 1.7 && own / light(c) < 1.7); set.skin = near[(n * 3 + (n >> 3)) % near.length]; }
  if (kept) for (const area of Object.keys(set) as Area[]) if (area === 'skin') delete set.skin; else if (area !== 'hair') set[area] = soiled(set[area]!);
  for (const area of (palettes.keeps as Record<string, string[]>)[who] ?? []) delete set[area as Area];
  if (hairOnly) return turned({ hair: set.hair }, was);
  const key = who + JSON.stringify(set);
  return made.get(key) ?? made.set(key, turned(set, was)).get(key)!;
}
