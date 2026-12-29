// How somebody moves whose recipe names no sheet: read from the body alone, so that nobody has to tune a new figure.
// Three things count: how tall it is, how far apart its hip joints are for the length of its legs (clothes do not count), and its weight.
import { attitudes, type Sheet, type Speed } from './characters';
import { ease } from './math';
import { youth, type Skeleton } from './skeleton';

/** Share of each attitude in this body; what is left is an ordinary person. */
export function nature(s: Skeleton) {
  const breadth = s.hipSide / (s.thigh + s.shin), dense = s.total / s.height ** 3;
  const child = youth(s.height, s.thigh + s.shin + s.ankle), giant = ease(1.85, 2.3, s.height), rest = 1 - Math.max(child, giant);
  // Fat is weight on a broad frame. A broad or solid frame without fat takes a little of the giant's calm.
  const stout = rest * ease(20.5, 27, dense) * ease(0.19, 0.25, breadth), solid = 0.12 * ease(0.15, 0.24, breadth) + 0.12 * ease(15, 22, dense);
  return { child, giant: Math.max(giant, (rest - stout) * solid), stout };
}
/** The sheet of a figure that leaves it to its body. Whatever the recipe names stays. */
export function fit(sheet: Sheet, s: Skeleton): Sheet {
  if (!sheet.byBody) return sheet;
  const { byBody: named, ...rest } = sheet, own = rest as Sheet, by = Object.entries(nature(s)), left = 1 - by.reduce((a, [, w]) => a + w, 0), out = { ...own } as Record<string, unknown>;
  const [first, most] = by.reduce((a, b) => (b[1] > a[1] ? b : a)), main = attitudes[most > 0.5 ? first : 'person'], person = attitudes.person;
  const blend = (get: (x: Sheet) => number) => by.reduce((a, [n, w]) => a + w * get(attitudes[n]), left * get(person));
  for (const k of Object.keys(person) as (keyof Sheet)[]) {
    // Also what somebody changed on the way, a test pose for one, is named.
    if (named.includes(k) || (own[k] !== person[k] && !['kg', 'speed', 'habits', 'fight'].includes(k))) continue;
    const v = person[k];
    if (k === 'speed') out.speed = Object.fromEntries((Object.keys(person.speed) as (keyof Speed)[]).map(n => [n, own.own?.includes(n) ? own.speed[n] : blend(x => x.speed[n])]));
    // How a weapon is carried and with which hand was searched for each attitude: nothing lies in between.
    else if (typeof v === 'number' && k !== 'tool' && k !== 'kg') out[k] = blend(x => x[k] as number);
    else if (Array.isArray(v) && typeof v[0] === 'number' && k !== 'carry') out[k] = v.map((_, i) => blend(x => (x[k] as number[])[i]));
    else if (!['persona', 'voice', 'kg'].includes(k)) out[k] = main[k];
  }
  // The other attitudes bring habits of their own; an ordinary person has those of its persona.
  if (!named.includes('habits') && !main.habits.length) out.habits = own.habits;
  out.kg = s.total;
  return out as Sheet;
}
