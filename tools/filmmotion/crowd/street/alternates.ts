import { Neighbours } from './wardrobe';
import type { EntitySnapshot } from '../../../../src/sim/world/types';
import palettes from '../../../filmfig/kit/palettes.json' with { type: 'json' };
import type { FilmFigure } from '../../../../src/render/characters/film/figureTable';

type Pair = Pick<FilmFigure, 'file' | 'turned'>;
const body = (p: Pair, infected: boolean) => infected && p.turned ? p.turned : p.file;

export function alternates(ready: Set<string>, reserve?: ReadonlyMap<string, Pair>) {
  const group = new Neighbours();
  const residents = new Set<number>();
  const tones = new Map<number, number>();
  const colours = Object.keys(palettes.townspeople).length;
  const fixed = new Map<number, { original: string; replacement: Pair }>();
  const substitutions: { id: number; requested: string; used: string }[] = [];
  const complete = (p: Pair) => ready.has(p.file) && (!p.turned || ready.has(p.turned));
  function choose(id: number, pair: Pair, infected: boolean, admitting?: FilmFigure, person?: EntitySnapshot) {
    // A cure can give an anonymous infected a new civilian model. A turn keeps the same pair.
    const previous = fixed.get(id);
    if (previous && (previous.original === pair.file || (infected && previous.replacement.turned))) return body(previous.replacement, infected);
    const requested = body(pair, infected);
    let replacement: Pair | undefined;
    if (reserve) {
      if (!complete(pair)) replacement = reserve.get(pair.file) ?? reserve.get(requested);
    } else if (admitting?.also && !infected && !ready.has(requested)) {
      // The distance scanner must not fix somebody's clothes. At first admission
      // choose only a complete pair from this exact role and keep it for life.
      replacement = [admitting, ...admitting.also].find(complete);
    }
    if (admitting && person && (replacement || ready.has(requested))) {
      // The forecast nominates the same file as before. Only use another
      // pair when both its bodies are already resident.
      const options = (admitting.also ? [admitting, ...admitting.also] : []).filter(complete);
      const choice = group.choose(person, (replacement ?? pair).file, options.map(p => p.file), colours);
      if (!infected && !person.civilian?.ally) residents.add(id);
      tones.set(id, choice.tone);
      const selected = options.find(p => p.file === choice.file);
      if (!replacement && (selected || pair.turned)) {
        const keep = selected ?? pair;
        fixed.set(id, { original: pair.file, replacement: keep });
        return body(keep, infected);
      }
    }
    if (!replacement) return requested;
    fixed.set(id, { original: pair.file, replacement });
    const event = { id, requested, used: body(replacement, infected) };
    substitutions.push(event);
    console.info('[film substitution]', JSON.stringify(event));
    return event.used;
  }
  return { choose, substitutions, tones, residents };
}
