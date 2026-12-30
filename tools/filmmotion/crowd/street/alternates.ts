import type { FilmFigure } from '../../../../src/render/characters/film/figureTable';

type Pair = Pick<FilmFigure, 'file' | 'turned'>;
const body = (p: Pair, infected: boolean) => infected && p.turned ? p.turned : p.file;

export function alternates(ready: Set<string>, reserve?: ReadonlyMap<string, Pair>) {
  const fixed = new Map<number, { original: string; replacement: Pair }>();
  const substitutions: { id: number; requested: string; used: string }[] = [];
  const complete = (p: Pair) => ready.has(p.file) && (!p.turned || ready.has(p.turned));
  function choose(id: number, pair: Pair, infected: boolean, admitting?: FilmFigure) {
    // A cure can give an anonymous infected a new civilian model. A turn keeps the same pair.
    const previous = fixed.get(id);
    if (previous?.original === pair.file) return body(previous.replacement, infected);
    const requested = body(pair, infected);
    let replacement: Pair | undefined;
    if (reserve) {
      if (!complete(pair)) replacement = reserve.get(pair.file) ?? reserve.get(requested);
    } else if (admitting?.also && !infected && !ready.has(requested)) {
      // The distance scanner must not fix somebody's clothes. At first admission
      // choose only a complete pair from this exact role and keep it for life.
      replacement = [admitting, ...admitting.also].find(complete);
    }
    if (!replacement) return requested;
    fixed.set(id, { original: pair.file, replacement });
    const event = { id, requested, used: body(replacement, infected) };
    substitutions.push(event);
    console.info('[film substitution]', JSON.stringify(event));
    return event.used;
  }
  return { choose, substitutions };
}
