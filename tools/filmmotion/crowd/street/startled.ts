import type { RoutineProps } from '../../../../src/render/npc/RoutineProps';
import type { Rest } from '../../core/repose';
import type { One } from './moves';

/** Notice the light first, then flinch at the bell. Keep scripted dialogue and occupied hands. */
export function startled({ e, mood }: One, r: Rest, alarm: NonNullable<RoutineProps['alarm']>) {
  if (!mood || r.does === 'lie' || mood.pain > 0.1) return;
  const { wits, courage, expression } = r.nature, t = e.transform, { source } = alarm;
  const distance = Math.hypot(source.x - t.x, source.z - t.z);
  const age = alarm.age - Math.round(3 + 22 * (1 - wits) + distance * 0.3);
  if (distance > 42 || age < 0 || age > 124 - 40 * courage) return;
  mood.watch = [source.x, t.y + 1.5, source.z];
  const jump = Math.max(0, 1 - age / 45) * (0.4 + 0.45 * expression);
  mood.fear = Math.max(mood.fear, 0.7 - 0.42 * courage + 0.28 * jump);
  mood.cower = Math.max(mood.cower, jump * (1 - 0.65 * courage));
  mood.relief = 0;
  if (r.thing !== undefined || r.grips || r.seat) return;
  r.does = courage < 0.42 || (alarm.bell && age < 68 - 33 * courage) ? 'hug' : 'glance';
  r.said = age / 60;
}
