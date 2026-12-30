/** What healthy people do at rest in the first minutes of a level, for as far as the player can see them: in seconds of people within 16 m of her. The scripted bot plays natively.
 *   node --import tsx tools/qa/rest-census.ts [--seconds 180] [L1 L2 ...] */
import '../../src/levels/install';
import { levelIds, type LevelId } from '../../src/sim/level/level';
import { runLevel } from '../sim-runner/levels';
import { lookModelOf } from '../../src/render/npc/civilian/shared';
import { learn, staysOriginal } from '../../src/debug/filmFigures';
import { signed } from '../filmmotion/crowd/street/signs';
import { played } from '../filmmotion/crowd/street/rest';
import type { RoutineProps } from '../../src/render/npc/RoutineProps';
import type { SimWorld } from '../../src/sim/root/SimWorld';

learn(signed, played);
/** The staging of the levels' views is not asked here: nothing in it needs the crowd's body but a weapon. */
const props = { preferred: new Map() } as unknown as RoutineProps;
const args = process.argv.slice(2), n = args.indexOf('--seconds'), seconds = n < 0 ? 180 : Number(args.splice(n, 2)[1]);
for (const id of (args.length ? args : levelIds) as LevelId[]) {
  const does = new Map<string, { s: number; who: Map<number, string> }>();
  let near = 0, old = 0;
  let ticks = 0;
  await runLevel(id, 'complete', 1, seconds * 60, 'auto', undefined, undefined, 0, {
    quality: 'high',
    onTick: (world: SimWorld) => {
      if (ticks++ % 15 || ticks > seconds * 60) return;
      const her = world.entities.get(1)!.transform;
      for (const e of world.entities.iterate()) {
        const c = e.civilian;
        if (!c || e.hidden || e.infected || c.pet || c.enclosureAnimal || e.health.current <= 0 || Math.hypot(e.transform.x - her.x, e.transform.z - her.z) > 16) continue;
        const step = c.schedule?.[c.scheduleStep ?? 0], calm = c.state === 'calm' || c.state === 'alarmed';
        const stays = staysOriginal(e, world, props);
        near += 0.25; if (stays) old += 0.25;
        const at = [stays && 'OLD BODY', c.state, c.ally && `ally ${c.ally.role}${c.ally.weapon === 'hmg' ? ' hmg' : ''}`, c.story && `story ${c.story.clip}${c.story.prop ? ` with ${c.story.prop}` : ''}`, calm && step && `${step.activity}${step.seat ? ' on a seat' : ''}${step.prop ? ` with ${step.prop}` : ''}`,
          e.appearance?.handProp && `holds ${e.appearance.handProp}`, c.adult === false && 'child', e.passengerOf !== undefined && 'rides'].filter(Boolean).join(', ');
        const d = does.get(at) ?? does.set(at, { s: 0, who: new Map() }).get(at)!;
        d.s += 0.25; d.who.set(e.id, lookModelOf(e) ?? e.archetype);
      }
    },
  });
  console.log(`${id}: ${old.toFixed(0)} of ${near.toFixed(0)} s of people near her in the crowd's body`);
  console.log(`${id}, ${Math.min(ticks, seconds * 60) / 60} s`);
  for (const [at, { s, who }] of [...does].sort((a, b) => b[1].s - a[1].s)) console.log(`  ${s.toFixed(0).padStart(5)} s  ${at}: ${who.size} (${[...who].slice(0, 5).map(([i, w]) => `${i} ${w}`).join(', ')})`);
}
process.exit(0);
