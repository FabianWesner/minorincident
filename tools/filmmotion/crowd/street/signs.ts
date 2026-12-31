// What an ally does by the script between two fights, on the film figure: beckons, forces a door, keeps people back.
import type { EntitySnapshot } from '../../../../src/sim/world/types';
import { pryHeight, pryReach } from '../../../../src/render/characters/motion/prying';
import { tools, type ActionName } from '../../core/actions';
import type { Figure } from '../../core/figure';
import type { WeaponName } from '../../core/weapons';
import type { Holder } from './guns';

const signs: Record<string, ActionName | undefined> = { 'npc-wave-in': 'beckon', 'ff-pry': 'pry', 'npc-stand-back': 'halt' };
/** Whether the film figure has a move for this ally's part in a scene. */
export const signed = (e: EntitySnapshot) => (e.civilian?.ally && e.civilian.story ? signs[e.civilian.story.clip] : undefined);

export class Signs {
  private doing?: ActionName;
  /** Set down anew it is another figure, that does nothing yet. */
  private of?: Figure;
  /** Tick when the next beckoning wave may start after a rest. */
  private nextWave = 0;
  /** Where both hands are on the bar. */
  private readonly at = [0, 0, 0];
  /** Every tick. `own`: what he carries, laid down while the bar is in his hands. `foe`: how far off is whom he watches: until that one is close he goes on calling people in. */
  step(d: Holder, e: EntitySnapshot, now: number, own?: WeaponName, foe = 0) {
    const f = d.figure, i = f.intent, a = e.civilian?.ally, calls = signed(e) === 'beckon' && foe > 3.5, fights = !a || (a.targetId && !calls) || (a.strikeAt ?? 0) > now;
    const sign = f.mode === 'up' && !fights && Math.hypot(i.vx, i.vz) < 0.5 ? signed(e) : undefined;
    if (f !== this.of) { this.of = f; this.doing = undefined; this.nextWave = 0; if (own) d.hold(own); }
    if (this.doing && sign !== this.doing) {
      if (f.actor.name === this.doing) f.actor.stop();
      if (this.doing === 'pry' && own) d.hold(own);
      this.doing = undefined;
    }
    if (!sign) return;
    if (sign === 'pry') {
      const far = pryReach(now, e.civilian!.story!.start);
      this.at[0] = i.x + Math.sin(i.yaw) * far; this.at[1] = pryHeight; this.at[2] = i.z + Math.cos(i.yaw) * far;
    }
    if (sign === 'beckon') {
      if (this.doing === 'beckon' && f.actor.name === 'beckon') return;
      if (this.doing === 'beckon') { this.doing = undefined; this.nextWave = now + 180; return; }
      if (now < this.nextWave) return;
    } else if (this.doing && f.actor.name) return;
    if (!this.doing && sign === 'pry') d.hold('none');
    this.doing = sign;
    f.act(sign, sign === 'beckon' ? 0.55 : 0.35, sign === 'pry' ? this.at : undefined, tools.none);
  }
}
