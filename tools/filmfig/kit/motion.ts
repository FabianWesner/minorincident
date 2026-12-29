// The motion values a figure ends up with, and where each comes from: node --import tsx kit/motion.ts FIG.json [FIG.glb]
// Without a sheet all comes from the body and what the recipe names. With the sheet `person` the recipe has to name everything that makes the character: the neutral sheet must never fill a gap in silence.
import { readFileSync } from 'node:fs';
import { attitudes, character, paces, type Motion, type Sheet, type Speed } from '../../filmmotion/core/characters';
import { fit, nature as mixture } from '../../filmmotion/core/nature';
import { readGlb, skeletonOf } from '../../filmmotion/measure';

/** What makes somebody this person. With the sheet `person` each of them has to be in the recipe; the other sheets are a nature of their own. */
const nature = ['cadence', 'stance', 'crouch', 'hunch', 'poke', 'shrug', 'elbow', 'armsOut', 'free', 'tilt', 'lounge', 'restless', 'breath', 'arms', 'shoulders', 'hips', 'sway', 'bounce', 'lift', 'steady', 'nerves', 'fist', 'neck', 'loose'] as const;
const [json, glb] = process.argv.slice(2), m = JSON.parse(readFileSync(json, 'utf8')).motion as Motion, set = m.set ?? {};
const lack = [...(['persona', 'voice', ...(m.sheet === 'person' ? ['kg'] as const : [])] as const).filter(k => !m[k]), ...(m.sheet === 'person' ? [...(m.habits ? [] : ['habits']), ...nature.filter(k => !(k in set)).map(k => 'set.' + k)] : [])];
if (lack.length) {
  console.error(`motion: the recipe lacks ${lack.join(', ')}.${m.sheet === 'person' ? `\nThe sheet person has: ${JSON.stringify(Object.fromEntries(nature.filter(k => lack.includes('set.' + k)).map(k => [k, attitudes.person[k]])))}. Take these on purpose, choose others, or leave "sheet" out: then the body decides.` : ''}`);
  process.exit(1);
}
const show = (v: unknown) => (typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : JSON.stringify(v, (_, x) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 : x))), line = (t: string, L: [string, unknown][]) => L.length && console.log(`  ${t}: ${L.map(([k, v]) => `${k} ${show(v)}`).join(', ')}`);
const raw = character(m), body = glb ? skeletonOf(readGlb(glb), raw.kg) : undefined, s = body ? fit(raw, body) : raw, source = m.sheet ? `the sheet ${m.sheet}` : body ? 'the body' : 'the sheet person, until there is a body to read';
console.log(`motion: ${m.sheet ? `sheet ${m.sheet}` : 'from the body'}, ${m.kg ? `${m.kg} kg` : body ? `${Math.round(body.total)} kg (body)` : 'weight from the body'}, ${s.persona}, voice ${s.voice}, habits ${s.habits.join(' ')}${m.traits ? ', ' + m.traits.join(' ') : ''}`);
if (body && !m.sheet) line('this body is', [...Object.entries(mixture(body)), ['height', body.height]]);
const rest = Object.keys(s).filter(k => !['kg', 'persona', 'voice', 'habits', 'speed', 'own', 'fight', 'heavy', 'undead', 'single'].includes(k)) as (keyof Sheet)[];
line('from the recipe', rest.filter(k => k in set).map(k => [k, s[k]]));
line(`from ${source}`, rest.filter(k => !(k in set) && (k as string) !== 'byBody').map(k => [k, s[k]]));
console.log(`  hunts with ${s.fight.hunt.join(' ')} every ${s.fight.wait} s (${m.fight ? 'recipe' : m.sheet ? 'sheet' : 'body'})`);
if (body) {
  // Height of the hip joint above the sole, along the legs.
  const leg = body.thigh + body.shin + body.ankle, v = paces(s, leg);
  line(`speeds on a leg of ${Math.round(leg * 100)} cm`, (Object.keys(v) as (keyof Speed)[]).map(k => [k + (s.own?.includes(k) ? ' (recipe)' : ' (leg)'), v[k]]));
}
