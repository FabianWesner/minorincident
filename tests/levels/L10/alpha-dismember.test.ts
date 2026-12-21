import { expect, test } from 'vitest';
import { emptyInput } from '../../../src/core/InputFrame';
import { l10PursuitOf } from '../../../src/levels/L10/services';
import { canGrab } from '../../../src/sim/body/bodyState';
import type { DamageEvent } from '../../../src/sim/combat/Damage';
import { hitZone } from '../../../src/sim/combat/hitZone';
import { severFor } from '../../../src/sim/combat/severRules';
import { decodeSave } from '../../../src/sim/progression/Save';
import { keyed } from '../../../src/sim/world/AgentKeys';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import { readFixture } from '../../../tools/qa/fixture-io';
import { loadLevel } from '../../../tools/sim-runner/load';

function directRocket(mega: EntitySnapshot, attackId: number): DamageEvent {
  return {
    sourceId: 1,
    targetId: mega.id,
    attackId,
    actionId: 'weapon.rocket-launcher',
    origin: { x: mega.transform.x - 0.3, z: mega.transform.z },
    direction: { x: 1, z: 0 },
    base: 180,
    multiplier: 1,
    radius: 5,
    type: 'explosive',
    direct: true,
    knockback: 0,
    stagger: 0,
  };
}

test('the pursuit survives until the cure, loses an arm in phase two and only loses its head on the final kill', async () => {
  const decoded = decodeSave(JSON.stringify(readFixture('tests/fixtures/saves/qa/l10-dispersal-console.json.gz').campaign));
  if (decoded.status !== 'ok') throw Error('decode');
  const w = await loadLevel('L10', 1, decoded.save);
  try {
    const mission = w.systems.missions!;
    mission.loadResume(decoded.save.levelResume!);
    const pursuit = l10PursuitOf(w)!,
      mega = pursuit.entity()!,
      b = mega.infected!;
    const courier = w.entities.get(1)!,
      damage = w.requireCombat().damage;
    const advance = () => {
      w.applyInput(emptyInput(), 'keyboard');
      w.update();
    };
    let id = 10000;
    const rocket = (part?: 'head' | 'armL') => {
      const hit = directRocket(mega, ++id);
      if (part) {
        const limit = id + 1000;
        for (; id < limit; hit.attackId = ++id) {
          const zone = hitZone(w.seed, w.tick, hit, mega, courier);
          if (severFor(w.seed, w.tick, hit, mega, zone, 1, true, keyed(courier).key).includes(part)) break;
        }
        expect(id).toBeLessThan(limit);
      }
      return hit;
    };
    // Test a guaranteed lethal head roll in every admission window, independent
    // of the armour and HP floor that normally prevent a kill in those windows.
    const lethalPattern = () => {
      const hit = rocket('head');
      const admitted = w.hooks.hitAdmission!(w, { type: 'damage.screening', tick: w.tick, hit, targetId: mega.id })?.hit ?? hit;
      const zone = hitZone(w.seed, w.tick, admitted, mega, courier);
      return severFor(w.seed, w.tick, admitted, mega, zone, 1, true, keyed(courier).key);
    };
    mission.state.states['cure-installed'] = false;
    expect(lethalPattern()).toEqual([]);
    mega.health.current = mega.health.max;
    for (let i = 0; i < 12; i++) damage.apply(rocket());
    expect(mega.health.current).toBeGreaterThanOrEqual(mega.health.max * 0.5);
    expect(mega.body!.missing).toEqual([]);

    mission.state.states['cure-installed'] = true;
    mega.health.current = mega.health.max;
    advance();
    expect(b.megaPhase).toBe(1);
    expect(lethalPattern()).not.toContain('head');
    const direct = mega.health.max * 0.1;
    const first = rocket('armL');
    expect(damage.apply(first)).toBe(direct);
    expect(damage.apply(first)).toBe(0);
    expect(mega.body!.missing).toEqual([]);
    damage.apply(rocket());
    damage.apply(rocket());
    advance();
    expect(b.megaPhase).toBe(2);
    expect(lethalPattern()).not.toContain('head');
    const armoured = damage.apply(rocket('armL'));
    expect(armoured).toBeGreaterThan(0);
    expect(armoured).toBeLessThan(direct);
    expect(mega.body!.missing).toEqual([]);
    (mega.levelActor ??= {}).l10Finale = { armourBroken: true };
    for (let i = 0; i < 3; i++) expect(damage.apply(rocket('armL'))).toBe(direct);
    expect(mega.body!.missing).toContain('armL');
    expect(canGrab(mega)).toBe(false);
    expect(mega.body!.missing).not.toContain('head');
    advance();
    expect(b.megaPhase).toBe(2);
    expect(damage.apply(rocket('head'))).toBe(direct);
    expect(mega.body!.missing).not.toContain('head');
    advance();
    expect(b.megaPhase).toBe(3);
    expect(lethalPattern()).toContain('head');
    expect(mega.body!.missing).toContain('armL');
    expect(mission.state.states['mega-dead']).toBeFalsy();
    while (mega.health.current > direct) {
      expect(damage.apply(rocket('head'))).toBe(direct);
      expect(mega.body!.missing).not.toContain('head');
    }
    damage.apply(rocket('head'));
    expect(mega.body!.missing).toContain('head');
    expect(b.recoverAt).toBe(-1);
    advance();
    advance();
    expect(pursuit.state.mode).toBe('dead');
    expect(mission.state.states['mega-dead']).toBe(true);
    expect(mission.state.states['cure-released']).toBeFalsy();
  } finally {
    w.dispose();
  }
}, 30_000);
