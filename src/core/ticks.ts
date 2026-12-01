/**
 * Tick-field descriptors and the one generic checkpoint rebase walker.
 *
 * Simulation state stores absolute deadlines (`world.tick` values). When a checkpoint taken at tick T is restored at a
 * later tick, every such deadline is shifted by `delta = now - T`. Each state type exports a `TickFields` descriptor
 * beside its definition that names its tick fields and the guard under which a field is shifted; `rebaseTicks` walks a
 * value with that descriptor. Wave 4 P1 reproduces the former hand-written `+= delta` lists exactly, guard by guard
 * (design: docs/process/core-systems-design.md §7); `'skip'` marks a tick field a site does not rebase today (flip F7
 * decides it), `'manual'` one the site still shifts by hand because its guard reads another field.
 */

/**
 * How one numeric field is shifted:
 * - `always`: unconditionally (`v += d`)
 * - `truthy`: when non-zero (`if (v) v += d`; 0 is the "unset" sentinel)
 * - `defined`: when not undefined (`if (v !== undefined) v += d`)
 * - `nonNull`: when not null (`if (v !== null) v += d`)
 * - `notNullish`: when neither null nor undefined (`if (v != null) v += d`)
 * - `gt0`: when greater than zero (`if (v > 0) v += d`)
 * - `gte0`: when not negative (`if (v >= 0) v += d`; -1 is the "unset" sentinel)
 * - `belowMax`: when non-zero and not `Number.MAX_SAFE_INTEGER` ("forever")
 * - `manual`: shifted by the calling site itself (its guard reads another field); the walker leaves it alone
 * - `skip`: a tick field this descriptor deliberately does not rebase today (recorded omission, decided in flip F7)
 */
export type TickRule = 'always' | 'truthy' | 'defined' | 'nonNull' | 'notNullish' | 'gt0' | 'gte0' | 'belowMax' | 'manual' | 'skip';

/** A nested spec is applied only when its holder value is truthy (an absent component or list is not rebased). */
export type TickSpec<V> =
  | TickRule
  | (NonNullable<V> extends readonly (infer E)[]
      ? { readonly each: TickSpec<E> }
      : NonNullable<V> extends object
        ? { readonly obj: TickFields<NonNullable<V>> } | { readonly values: TickSpec<NonNullable<V>[keyof NonNullable<V>]> }
        : never);

/** Descriptor of one state type: field name to rule or nested spec, applied in declaration order. */
export type TickFields<T> = { readonly [K in keyof T]?: TickSpec<T[K]> };

/** Typed identity helper: `const fooTicks = tickFields<Foo>({ until: 'truthy' })`. */
export const tickFields = <T>(fields: TickFields<T>): TickFields<T> => fields;

type Holder = Record<string | number, unknown>;
export type AnyTickSpec =
  | TickRule
  | { readonly each?: AnyTickSpec; readonly obj?: Readonly<Record<string, AnyTickSpec>>; readonly values?: AnyTickSpec };

function shift(holder: Holder, key: string | number, rule: TickRule, delta: number): void {
  const v = holder[key] as number;
  switch (rule) {
    case 'always':
      break;
    case 'truthy':
      if (!v) return;
      break;
    case 'defined':
      if (v === undefined) return;
      break;
    case 'nonNull':
      if (v === null) return;
      break;
    case 'notNullish':
      if (v === null || v === undefined) return;
      break;
    case 'gt0':
      if (!(v > 0)) return;
      break;
    case 'gte0':
      if (!(v >= 0)) return;
      break;
    case 'belowMax':
      if (!v || v === Number.MAX_SAFE_INTEGER) return;
      break;
    default:
      return;
  }
  holder[key] = v + delta;
}

function apply(holder: Holder, key: string | number, spec: AnyTickSpec, delta: number): void {
  if (typeof spec === 'string') return shift(holder, key, spec, delta);
  const value = holder[key];
  if (!value) return;
  if (spec.obj) rebaseTicks(value, spec.obj as TickFields<unknown>, delta);
  else if (spec.each) {
    const list = value as Holder & { length: number };
    for (let i = 0; i < list.length; i++) apply(list, i, spec.each, delta);
  } else if (spec.values) for (const k of Object.keys(value)) apply(value as Holder, k, spec.values, delta);
}

/** Shift every tick field of `value` named by `fields` by `delta`, each under its own guard, in declaration order. */
export function rebaseTicks<T>(value: T, fields: TickFields<T>, delta: number): void {
  const holder = value as Holder,
    specs = fields as Readonly<Record<string, AnyTickSpec>>;
  for (const key in specs) apply(holder, key, specs[key], delta);
}
