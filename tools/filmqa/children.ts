// Who must never be wounded, as far as files say it: `unharmed` anywhere in the recipe (or in its `traits`), a child's body or a child's motion, also through `from`.
// The page adds what it sees itself (inpage.js): `unharmed` on the sheet, or a body as small as a child's. Nothing ever unlocks: any one reason is enough.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** What a recipe says that matters here. */
type Recipe = { body?: { base?: string }; motion?: { sheet?: string }; from?: unknown };
/** The page's own objects, as far as the lock needs them. */
type Body = { die?: unknown; sheet?: { unharmed?: unknown }; s?: { height: number } };
type Doll = { who: string; figure: Body; skeleton?: { height: number }; cut?: unknown; puppet?: { shot?: unknown; f: Body } };
type Page = { lab?: { me: Doll; foe?: Doll; lose?: (...a: unknown[]) => unknown }; qaLock?: { off: boolean; stopped: number }; qaUnharmed: Record<string, string> };
const at = (p: string) => fileURLToPath(new URL(p, import.meta.url)), read = <T = Recipe>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;
const says = (x: unknown): boolean => Array.isArray(x) ? x.some(v => v === 'unharmed' || says(v)) : !!x && typeof x === 'object' && Object.entries(x).some(([k, v]) => (k === 'unharmed' ? !!v : says(v)));
export function children(): Record<string, string> {
  const all: Record<string, Recipe[]> = {}, found: Record<string, string> = {}, put = (n: string, x: Recipe) => (all[n] ??= []).push(x);
  for (const [n, x] of Object.entries(read<Record<string, Recipe>>(at('../filmmotion/cast.json')))) put(n, x);
  const own = at('../filmfig/figures/');
  for (const f of readdirSync(own)) if (f.endsWith('.json')) put(f.slice(0, -5), read(own + f));
  for (const home of ['/Users/wesner/Workspace/mi-pixar/figures/', '/Users/wesner/Workspace/mi-pixar/qa/candidates/'])
    if (existsSync(home)) for (const n of readdirSync(home)) if (existsSync(`${home}${n}/${n}.json`)) put(n, read(`${home}${n}/${n}.json`));
  const why = (n: string, seen: string[] = []): string => {
    for (const x of all[n] ?? []) {
      if (says(x)) return 'unharmed';
      if (x.body?.base === 'child' || x.motion?.sheet === 'child') return "child's body";
      const up = typeof x.from === 'string' && !seen.includes(x.from) ? why(x.from, [...seen, n]) : '';
      if (up) return `${up}, from ${x.from}`;
    }
    return '';
  };
  for (const n of Object.keys(all)) { const w = why(n); if (w) found[n] = w; }
  return found;
}
/**
 * Runs in the page, right after it is ready: whatever kills, cuts, shoots or wounds throws for a figure that must not be harmed, however it was chosen, also after a reset and for scripts that never call qa.who.
 * The lock sits in the classes, not on one figure. Reasons: the sheet's or recipe's `unharmed`, a child's body, or a body as small as a child's (the smallest adult is 1.45 m).
 * `qaLock.off` is only for the check without pictures that proves the page itself does not harm him (kid.js); qa.shot refuses to draw while it is set.
 */
const lock = () => {
  const w = window as unknown as Page, { lab } = w;
  if (w.qaLock) return;
  if (!lab?.me?.figure?.die || !lab.me.cut || !lab.me.puppet?.shot) throw Error('harm lock: no figure in the page, or its parts have other names now. Without the lock nothing may be tested');
  const on = { off: false, stopped: 0 }; w.qaLock = on;
  const why = (figure?: Body, doll?: Doll): string => { const d = doll ?? [lab.me, lab.foe].find(x => x?.figure === figure), who = d?.who; return (figure?.sheet?.unharmed ? 'unharmed' : '') || (who && w.qaUnharmed[who]) || (((figure?.s ?? d?.skeleton)?.height ?? 9) < 1.33 && "child's size") || ''; };
  const guard = <T extends object>(o: T, name: string, of: (self: T) => [Body, Doll?], when: (a: unknown[]) => boolean = () => true) => {
    let p = o as Record<string, unknown>; while (p && !Object.prototype.hasOwnProperty.call(p, name)) p = Object.getPrototypeOf(p);
    if (!p || p === Object.prototype) throw Error('harm lock: ' + name + ' is not there any more');
    const own = p[name] as (...a: unknown[]) => unknown;
    p[name] = function (this: T, ...a: unknown[]) { const [f, d] = of(this), y = !on.off && when(a) && why(f, d); if (y) { on.stopped++; throw Error(`NEVER HARMED: ${d?.who ?? [lab.me, lab.foe].find(x => x?.figure === f)?.who ?? 'a child'} (${y}), stopped: ${name}`); } return own.apply(this, a); };
  };
  const { me } = lab;
  for (const n of ['die', 'cut', 'blast', 'wound']) guard(me.figure, n, x => [x]);
  guard(me.figure, 'fall', x => [x], a => !!a[2]); // only the fall of a dead one
  guard(me, 'cut', x => [x.figure, x]); guard(me.puppet!, 'shot', x => [x.f]);
  if (lab.lose) { const lose = lab.lose; lab.lose = (...a: unknown[]) => { if (!on.off && why(lab.me.figure, lab.me)) { on.stopped++; throw Error(`NEVER HARMED: ${lab.me.who}, stopped: lose`); } return lose.apply(lab, a); }; }
};
/** To run in the page once it is ready, before inpage.js and before any script of one's own: `await page.evaluate(locked())`. */
export const locked = () => `globalThis.__name ??= f => f; window.qaUnharmed = ${JSON.stringify(children())}; (${lock.toString()})();`;
