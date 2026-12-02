/**
 * Tick-field descriptors and the one checkpoint rebase rule.
 *
 * Simulation state stores absolute deadlines and stamps (`world.tick` values). When a checkpoint taken at tick T is
 * restored at a later tick, every such value is shifted by `delta = now - T` so each keeps its age or remaining time.
 * Each state type exports a `TickFields` descriptor beside its definition that names its tick fields once; `rebaseTicks`
 * walks a value with that descriptor. One rule for every field: a tick value is shifted iff `0 < v < MAX_SAFE_INTEGER`
 * (0 and negative values are "unset", `Number.MAX_SAFE_INTEGER` is "forever"). The sim clock starts at tick 1
 * (`SimWorld.tick`), so 0 is never a real stamp. `notTick` marks a tick-named field that is not an absolute tick (a
 * duration, a count); the coverage test (tests/engine/tick-fields.test.ts) accepts it.
 */

/** `tick`: an absolute sim tick (rebased by the one rule); `notTick`: tick-named but not a tick (never rebased). */
export type TickRule = 'tick' | 'notTick';

/** A nested spec is applied only when its holder value is truthy (an absent component or list is not rebased). */
export type TickSpec<V> =
  | TickRule
  | (NonNullable<V> extends readonly (infer E)[]
      ? { readonly each: TickSpec<E> }
      : NonNullable<V> extends object
        ? { readonly obj: TickFields<NonNullable<V>> } | { readonly values: TickSpec<NonNullable<V>[keyof NonNullable<V>]> }
        : never);

/** Descriptor of one state type: field name to rule or nested spec. */
export type TickFields<T> = { readonly [K in keyof T]?: TickSpec<T[K]> };

/** Typed identity helper: `const fooTicks = tickFields<Foo>({ until: 'tick' })`. */
export const tickFields = <T>(fields: TickFields<T>): TickFields<T> => fields;

type Holder = Record<string | number, unknown>;
export type AnyTickSpec = TickRule | { readonly each?: AnyTickSpec; readonly obj?: AnyTickFields; readonly values?: AnyTickSpec };
/** Any descriptor, untyped (seams hold descriptors of differently typed snapshots). */
export type AnyTickFields = Readonly<Record<string, AnyTickSpec | undefined>>;

/** The one rule: a set, finite deadline or stamp moves; unset (≤ 0) and "forever" values stay. */
export function rebaseTick(v: number, delta: number): number {
  return v > 0 && v < Number.MAX_SAFE_INTEGER ? v + delta : v;
}

function apply(holder: Holder, key: string | number, spec: AnyTickSpec, delta: number): void {
  const value = holder[key];
  if (spec === 'tick') {
    if (typeof value === 'number') holder[key] = rebaseTick(value, delta);
    return;
  }
  if (spec === 'notTick' || !value) return;
  if (spec.obj) rebaseTicks(value, spec.obj as TickFields<unknown>, delta);
  else if (spec.each) {
    const list = value as Holder & { length: number };
    for (let i = 0; i < list.length; i++) apply(list, i, spec.each, delta);
  } else if (spec.values) for (const k of Object.keys(value)) apply(value as Holder, k, spec.values, delta);
}

/** Shift every tick field of `value` named by `fields` by `delta` under the one rule. */
export function rebaseTicks<T>(value: T, fields: TickFields<T>, delta: number): void {
  if (!delta) return;
  const holder = value as Holder,
    specs = fields as AnyTickFields;
  for (const key in specs) if (specs[key]) apply(holder, key, specs[key], delta);
}
