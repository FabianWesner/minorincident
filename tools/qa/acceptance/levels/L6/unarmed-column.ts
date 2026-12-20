/** Supplemental mortal playthrough. Move ahead of the column and kick into a closing pack.
 * Does not replace or modify any of the L6-13 routes or their pass criteria. */
import { LevelSixBot } from '../../../../../src/debug/bot/levels/L6/bot';
import { Walker } from '../../../../../src/sim/bot/Walker';
import { preset } from '../../../../../src/sim/progression/Campaign';
import { loadLevel } from '../../../../sim-runner/load';
import { followFrustum } from '../../frustum';
import { fistsCompletionPass } from './fists-route';

const tier = process.argv[2] === 'low' ? 'low' : 'high';
const campaign = preset('L6-default');
campaign.settings.quality = tier;
campaign.racks = { LEFT: ['weapon.fists'], RIGHT: ['weapon.kick'] };
campaign.ownedActions = ['weapon.fists', 'weapon.kick'];
const w = await loadLevel('L6', 1, campaign, 0, { quality: tier });
try {
  const bot = new LevelSixBot(w, 'evade-only'),
    walker = new Walker();
  const attacks = new Set<string>(),
    offered = new Set<string>();
  const m = w.systems.missions!,
    ai = w.requireInfected();
  w.events.on('combat.attack', ev => {
    if (ev.type === 'combat.attack' && ev.sourceId === 1) attacks.add(ev.actionId);
  });
  const circuit = [
    [18, 6],
    [18, -8],
    [-7, -8],
    [-7, 7],
  ];
  let next = 0,
    furthest = 0;
  for (let i = 0; i < 900 * 60 && !bot.finished; i++) {
    followFrustum(w, 1.5);
    const input = bot.sample();
    const p = w.entities.get(1)!,
      s = m.state.l6!;
    for (const side of ['LEFT', 'RIGHT'] as const) {
      for (const slot of w.systems.combat!.runner.loadout.state[side].rack) offered.add(slot.id);
    }
    const { x, z } = p.transform;
    furthest = Math.max(furthest, x);
    if (p.health.current > 0 && m.state.phase === 'playing') {
      if (s.phase === 'retreat' && s.leaderX < 240) {
        // Waiting west of the leader while across the room calls the group to a stop.
        // Take the inside of the first bend and stay close enough to cover the next gate.
        const target = { x: s.leaderX + (s.leaderZ < 13 ? 2 : 5), z: 15 };
        input.move = walker.step(w, target, 0.5, 'front') ?? { x: 0, z: 0 };
      } else if (['shelter', 'first', 'fails'].includes(s.phase)) {
        const [tx, tz] = circuit[next];
        if (Math.hypot(tx - x, tz - z) < 1.2) next = (next + 1) % circuit.length;
        input.move = walker.step(w, { x: tx, z: tz }, 0.8, 'orbit' + next) ?? { x: 0, z: 0 };
      }
      const close = ai.active.filter(
        e =>
          e.health.current > 0 &&
          !e.hidden &&
          !e.pendingAdmission &&
          Math.hypot(x - e.transform.x, z - e.transform.z) < 6 &&
          ai.nav.visible(p.transform, e.transform, 0),
      );
      if (close.length) {
        const intention = input.move;
        let best = -Infinity;
        for (let k = 0; k < 16; k++) {
          const dx = Math.cos((k * Math.PI) / 8),
            dz = Math.sin((k * Math.PI) / 8);
          const target = { x: x + dx, z: z + dz };
          if (!ai.nav.visible(p.transform, target, 0.35) || !ai.nav.clear(target.x, target.z, 0.35)) continue;
          const clearance = Math.min(...close.map(e => Math.hypot(target.x - e.transform.x, target.z - e.transform.z)));
          const score = Math.min(clearance, 2.5) + (dx * intention.x + dz * intention.z) * (s.phase === 'retreat' ? 1.25 : 0.6);
          if (score > best) {
            best = score;
            input.move = { x: dx, z: dz };
          }
        }
        let reach = 1.8;
        for (const e of close) {
          const dx = e.transform.x - x,
            dz = e.transform.z - z,
            d = Math.hypot(dx, dz);
          if (d >= reach || !d) continue;
          reach = d;
          input.aimSource = 'keyboard';
          input.aim = { x: dx / d, z: dz / d };
          input.right.held = true;
        }
      }
    }
    w.applyInput(input, 'keyboard');
    w.update();
  }
  const result = {
    tier,
    completed: ['result', 'progression'].includes(m.state.phase),
    stats: m.state.stats,
    furthest,
    offered: [...offered],
    attacks: [...attacks],
  };
  console.log(JSON.stringify(result));
  if (!fistsCompletionPass(result)) process.exitCode = 1;
} finally {
  w.dispose();
}
