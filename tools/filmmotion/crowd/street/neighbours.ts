// Residents who help one another: the game says whom one strikes and when it lands (sim/outbreak/residentIntent.ts). With bare hands they push him off with all
// their weight; a bat or a crowbar they carry they use.
import type { EntitySnapshot } from '../../../../src/sim/world/types';
import { toolOf, tools } from '../../core/actions';
import type { Figure } from '../../core/figure';
import { weapons, type WeaponName } from '../../core/weapons';
import type { Holder } from './guns';

/** What somebody who is no firefighter has in hand to strike with. A piece of pipe is held and swung as the baton is. */
export const club = (e: EntitySnapshot): WeaponName | undefined => {
  const prop = e.civilian ? (e.appearance?.handProp as string | undefined) : undefined;
  return prop === 'pipe' ? 'baton' : prop === 'bat' || prop === 'crowbar' || prop === 'baton' ? prop : undefined;
};
export class Neighbour {
  private last = 0;
  private count = 0;
  private sign?: 'beckon' | 'cheer';
  /** Every tick. `aim`: the middle of whom it strikes. Gives the heading to stand in while it does. */
  step(d: Holder, e: EntitySnapshot, now: number, aim?: number[], gesture = 0) {
    const f: Figure = d.figure, own = club(e), at = e.mind?.strikeAt ?? 0;
    if (f.mode !== 'up') return;
    const holds = own && f.weapon === weapons[own];
    if (own ? !holds : f.weapon) d.hold(own ?? 'none');
    if (at > now && at !== this.last && aim) {
      this.last = at;
      f.act(own ? (this.count++ % 2 ? 'backhand' : 'forehand') : 'shove', Math.max(0.1, (at - now) / 60), aim, own && toolOf(f.weapon!));
    }
    // Waves the others along, or cheers with both fists; a blow goes before it.
    const sign = gesture ? (gesture > 1.5 ? 'cheer' : 'beckon') : undefined;
    if (this.sign && this.sign !== sign && f.actor.name === this.sign) f.actor.stop();
    this.sign = at > now ? undefined : sign;
    if (this.sign && (!f.actor.name || (f.actor.name === this.sign && f.actor.t > 0.88))) f.act(this.sign, 0.4, undefined, tools.none);
    if (!f.actor.name || !aim) return;
    const [x, , z] = f.skin.hip;
    return Math.atan2(aim[0] - x, aim[2] - z);
  }
}
