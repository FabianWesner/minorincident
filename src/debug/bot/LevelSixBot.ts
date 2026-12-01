import { strikeAt } from './helpers';
import { LevelSixSubway } from '../../levels/L6/LevelSixSubway';
import { l6 } from '../../levels/L6/data';
import { emptyInput, type InputFrame } from '../../input/InputFrame';
import type { SimWorld } from '../../sim/world/SimWorld';
import { Walker } from './Walker';
export type L6Profile = 'complete' | 'typical' | 'newbie' | 'evade-only' | 'idle' | 'early-close';
/** Ordinary inputs only: defend the rear, collect injured people, close clear gates, walk to Northgate. */
export class LevelSixBot {
  finished = false;
  private readonly walker = new Walker();
  private shotgunTarget = 0;
  private preparedWeapon = false;
  private earlyCloseRetreatWeapon = false;
  constructor(
    private readonly w: SimWorld,
    readonly profile: L6Profile = 'complete',
  ) {}
  sample(): InputFrame {
    const w = this.w,
      m = w.missions!,
      s = m.state.l6,
      f = emptyInput(),
      p = w.entities.get(1)!.transform;
    this.finished = m.state.phase === 'result' || m.state.phase === 'progression';
    if (this.finished || !s) return f;
    if (m.state.phase === 'briefing') m.begin();
    if (m.state.phase === 'cinematic') {
      f.interact = true;
      return f;
    }
    if (m.state.phase === 'retry') {
      m.restore();
      this.walker.reset();
      this.shotgunTarget = 0;
      this.preparedWeapon = false;
      this.earlyCloseRetreatWeapon = false;
      return f;
    }
    if (this.profile === 'idle' || w.entities.get(1)!.health.current <= 0) return f;
    // Let the authored shelter breach engage during the shelter objectives;
    // the MG comes out for the long tunnel retreat.
    if (!this.preparedWeapon && this.profile === 'complete') {
      const index = w.entities.get(1)!.weapons?.RIGHT.rack.findIndex(slot => slot.id === 'weapon.handgun') ?? -1;
      if (index >= 0) f.selectedSlot = { side: 'RIGHT', index };
      this.preparedWeapon = true;
    }
    if (this.profile === 'early-close' && !this.preparedWeapon) {
      const index = w.entities.get(1)!.weapons?.RIGHT.rack.findIndex(slot => slot.id === 'weapon.handgun') ?? -1;
      if (index >= 0) f.selectedSlot = { side: 'RIGHT', index };
      this.preparedWeapon = true;
    }
    if (this.profile === 'early-close' && s.phase === 'retreat' && !this.earlyCloseRetreatWeapon) {
      const index = w.entities.get(1)!.weapons?.RIGHT.rack.findIndex(slot => slot.id === 'weapon.army-mg') ?? -1;
      if (index >= 0) f.selectedSlot = { side: 'RIGHT', index };
      this.earlyCloseRetreatWeapon = true;
    }
    const typical = this.profile === 'typical';
    const go = (target: { x: number; z: number }, stop: number, key: string) => {
      const dir = this.walker.step(w, target, stop, key);
      if (dir) f.move = dir;
      return !dir;
    };
    const friends = s.survivors.filter(r => r.status === 'following');
    const fights = this.profile !== 'evade-only';
    const exposed = fights
      ? s.survivors.filter(r => r.status === 'shelter' || r.status === 'following').map(r => w.entities.get(r.id)!)
      : [];
    const biteRisk = (e: (typeof exposed)[number]) =>
      exposed.some(v => Math.hypot(e.transform.x - v.transform.x, e.transform.z - v.transform.z) < 1.6) ? 0 : 1;
    // A visible bite on the group is an immediate rescue even beyond the newbie's normal 16 m threat scan.
    // The existing bite-priority ordering was ineffective there despite the machine gun reaching the victim.
    const enemies = w
      .infected!.active.filter(
        e =>
          e.health.current > 0 &&
          !e.infectionRise &&
          !e.hidden &&
          w.combat!.query.shotVisible(p, e.transform, e.id) &&
          Math.hypot(e.transform.x - p.x, e.transform.z - p.z) < (this.profile === 'newbie' && biteRisk(e) > 0 ? 16 : typical ? 21 : 22),
      )
      .sort(
        (a, b) =>
          biteRisk(a) - biteRisk(b) ||
          Math.hypot(a.transform.x - p.x, a.transform.z - p.z) - Math.hypot(b.transform.x - p.x, b.transform.z - p.z),
      );
    if (this.profile === 'complete' && s.phase === 'fails' && w.tick < s.breach2At + 225) {
      go({ x: -9, z: -4 }, 0.6, 'breach-courier');
      return f;
    }
    if (this.profile === 'early-close' && s.phase === 'fails' && Math.hypot(p.x + 9, p.z + 4) > 1) {
      go({ x: -9, z: -4 }, 0.6, 'breach-courier');
      return f;
    }
    // Close each reachable hatch while advancing. Keep the movement toward the
    // switch active during ordinary combat so the adversarial route defends as
    // it closes, instead of walking through incoming attacks without firing.
    let closingHatch = false;
    if (this.profile === 'early-close' && (s.phase === 'retreat' || s.phase === 'exit')) {
      const sw = [...w.entities.iterate()]
        .filter(e => e.archetype === 'l6.entry-switch' && e.interactable?.enabled)
        .map(e => ({ e, distance: Math.hypot(e.transform.x - p.x, e.transform.z - p.z) }))
        .filter(row => row.e.transform.x >= p.x - 3)
        .sort((a, b) => a.e.transform.x - b.e.transform.x)[0];
      if (sw && sw.distance <= l6.hatch.promptM) {
        closingHatch = true;
        f.interact = true;
        if (!enemies[0]) return f;
      }
    }
    // Close a cleared gate from the valid interaction spot before pursuing another distant target.
    const closeGate =
      fights &&
      s.gates.find(
        g =>
          !g.closedAt &&
          p.x > g.x + 1 &&
          Math.hypot(p.x - LevelSixSubway.gateWait(g.x).x, p.z - LevelSixSubway.gateWait(g.x).z) < 1.7 &&
          friends.every(r => w.entities.get(r.id)!.transform.x > g.x + 2),
      );
    if (closeGate && (!enemies[0] || Math.hypot(enemies[0].transform.x - p.x, enemies[0].transform.z - p.z) > 2.2)) {
      if (!typical || w.tick % 180 >= 36) f.interact = true;
      return f;
    }
    // Cover a crossing from the authored waiting spot rather than planting in the opening until the last follower arrives.
    const crossing =
      fights &&
      s.phase === 'retreat' &&
      s.gates.find(
        g => !g.closedAt && p.x > g.x - 0.5 && p.x < g.x + 4 && !friends.every(r => w.entities.get(r.id)!.transform.x > g.x + 2),
      );
    if (
      crossing &&
      Math.hypot(p.x - LevelSixSubway.gateWait(crossing.x).x, p.z - LevelSixSubway.gateWait(crossing.x).z) > 1 &&
      (!enemies[0] || Math.hypot(enemies[0].transform.x - p.x, enemies[0].transform.z - p.z) > 2.2)
    ) {
      go(LevelSixSubway.gateWait(crossing.x), 0.8, `wait-${crossing.id}`);
      return f;
    }
    if (fights && enemies[0] && (this.profile !== 'newbie' || w.tick % 60 < 45) && (!typical || w.tick % 60 < 45)) {
      const e = enemies[0],
        d = Math.hypot(e.transform.x - p.x, e.transform.z - p.z);
      const rack = w.entities.get(1)!.weapons?.RIGHT.rack ?? [],
        shotgun = rack.findIndex(slot => slot.id === 'weapon.shotgun');
      // Counter armor or a riot shield with the carried shotgun, keeping that weapon
      // through the exchange so knockback cannot oscillate the selector.
      if ((e.archetype === 'infected.armored' || e.combat?.shield) && e.infected!.state === 'attack') this.shotgunTarget = e.id;
      if ((w.entities.get(this.shotgunTarget)?.health.current ?? 0) <= 0) this.shotgunTarget = 0;
      const closeArmor = !!this.shotgunTarget && d <= 8 && shotgun >= 0,
        side = closeArmor ? 'RIGHT' : d < 2.2 ? 'LEFT' : 'RIGHT';
      const mg = rack.findIndex(slot => slot.id === (s.phase === 'retreat' ? 'weapon.army-mg' : 'weapon.handgun')),
        index = closeArmor ? shotgun : mg;
      if (side === 'RIGHT' && index >= 0) f.selectedSlot = { side: 'RIGHT', index };
      strikeAt(f, e, side, p);
      if (typical && w.tick % 180 < 30 && d > 5) {
        const angle = 0.3,
          x = f.aim!.x,
          z = f.aim!.z;
        f.aim = { x: x * Math.cos(angle) - z * Math.sin(angle), z: x * Math.sin(angle) + z * Math.cos(angle) };
        f.aimPoint = { x: e.transform.x + f.aim.x * 2.6, z: e.transform.z + f.aim.z * 2.6 };
      }
      // Keep covering the column while retreating; replenishing pursuers must not pin the courier in place.
      if (s.phase !== 'retreat' && s.phase !== 'exit') return f;
    }
    if (closingHatch) return f;
    if (s.phase === 'shelter' || s.phase === 'first' || s.phase === 'fails') {
      go({ x: 0, z: 4 }, 0.6, 'shelter');
      return f;
    }
    if (fights) {
      // Only turn back for an actual attack on a straggler. Distance alone
      // used to send the courier repeatedly across the tunnel to fetch a
      // follower whose catch-up route was already closing the gap.
      const lag = friends
        .filter(r => r.straggler && !r.rejoined)
        .find(r =>
          w.infected!.active.some(e => {
            const brain = e.infected!;
            return (
              e.health.current > 0 &&
              !e.hidden &&
              brain.state === 'attack' &&
              (brain.targetId || brain.human?.targetId || brain.heardTargetId) === r.id
            );
          }),
        );
      if (lag) {
        const at = w.entities.get(lag.id)!.transform;
        if (!lag.collected) {
          go(at, 2, `rescue-${lag.id}`);
          return f;
        }
        if (p.x - at.x > 5) return f;
      }
      const gate = s.gates.find(g => !g.closedAt && p.x < g.x + 8 && friends.every(r => w.entities.get(r.id)!.transform.x > g.x + 2));
      if (gate) {
        if (go(LevelSixSubway.gateWait(gate.x), 0.4, `gate-${gate.id}`)) f.interact = true;
        return f;
      }
      const tail = friends.length ? Math.min(...friends.map(r => w.entities.get(r.id)!.transform.x)) : s.leaderX;
      if (p.x > tail + (this.profile === 'newbie' ? 4 : 6)) return f;
    }
    const destination =
      s.leaderZ < 14
        ? { x: 6, z: 15 }
        : p.x >= 246 && p.x < 249.1
          ? { x: 250, z: 15 }
          : s.leaderX < 252
            ? { x: Math.max(25, s.leaderX - 3), z: 15 }
            : { x: 273, z: p.x < 246 ? l6.exit.approachZ : l6.tunnel.z };
    f.walk = this.profile === 'newbie';
    go(destination, 0.8, 'retreat');
    return f;
  }
}
