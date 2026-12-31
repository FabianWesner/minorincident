import { snapToClear } from '../../../core/findClear';
/**
 * L3 cast: the scheduled officers, the soldiers, the waiting survivors, corpses and fires, and the handgun pickup.
 * Functions of the LevelThreeCollapse controller (src/levels/L3/LevelThreeCollapse.ts).
 */
import { armyAllies } from '../../../data/allyRoster';
import { l3, l3ArmyOffset, l3WeaponPickup } from '../data';
import { l3Dressing } from '../layout';
import { allyState } from '../../../sim/npc/types';
import type { CivilianActivity, Point } from '../../../sim/npc/types';
import { spawnCorpse } from '../../../sim/missions/kit/props';
import { dAtan2 } from '../../../core/deterministicMath';
import { type LevelThreeCollapse, weak } from '../LevelThreeCollapse';
import { livingSquadSpeaker } from './squad';

// ---------------------------------------------------------------------------------------------------------- setup
export function schedule(at: Point, facing: Point, kind: CivilianActivity['activity'] = 'look'): CivilianActivity[] {
  return [{ activity: kind, anchor: 'l3/yard', target: at, facing, ticks: 60 * 60 }];
}

export function spawnOfficer(controller: LevelThreeCollapse, at: Point, facing: Point, post: boolean): number {
  const o = controller.outbreak(),
    p = snapToClear(controller.world.systems.infected!.nav, at, 0.35);
  const id = o.spawnPedestrian(p, {
    role: 'officer',
    model: 'npc.police-officer',
    tint: '#2f4858',
    tier: 'average',
    schedule: schedule(p, facing, post ? 'look' : 'chat'),
  });
  const e = controller.world.entities.get(id)!;
  e.civilian!.ally = { ...allyState('officer', p, true), gun: weak(l3.officers.gun), runSpeed: l3.officers.moveMs };
  e.health = { current: l3.officers.hp, max: l3.officers.hp };
  e.transform.yaw = -dAtan2(facing.z - p.z, facing.x - p.x);
  return id;
}

export function spawnOfficers(controller: LevelThreeCollapse): void {
  const s = controller.s;
  // Six at their posts, four of them behind the sandbags at the street gate; the squad (with the sergeant) by the armory, briefing.
  const posts: [string, Point][] = [
    ['l3-post-1', { x: -132, z: -22 }],
    ['l3-post-2', { x: -118, z: -2 }],
    ['l3-post-3', { x: -118, z: 2 }],
    ['l3-post-4', { x: -118, z: 6 }],
    ['l3-post-5', { x: -157, z: -10 }],
    ['l3-post-6', { x: -118, z: -6 }],
  ];
  for (const [name, facing] of posts) s.officerIds.push(spawnOfficer(controller, controller.anchor(name), facing, true));
  const yard = controller.anchor('l3-yard');
  for (let i = 1; i <= l3.officers.squad.size; i++) {
    const id = spawnOfficer(
      controller,
      controller.anchor(i === 1 ? 'l3-sergeant' : `l3-squad-${i}`),
      i === 1 ? controller.anchor('l3-armory') : yard,
      false,
    );
    s.officerIds.push(id);
    s.squadIds.push(id);
  }
}

/** Section 5.10: the soldiers cover the last 20 m before the zone line (coverM) with the L4 HMG stats (PO e50f3a53, kept
 * strong); outside that band the pursuing horde is the police squad's fight, so it can reach the line. */
export function spawnSoldiers(controller: LevelThreeCollapse): void {
  const o = controller.outbreak();
  for (let i = 1; i <= l3.soldiers.count; i++) {
    const p = snapToClear(controller.world.systems.infected!.nav, controller.anchor(`l3-soldier-${i}`), 0.35);
    const id = o.spawnPedestrian(p, {
      role: 'soldier',
      model: 'npc.national-guard',
      tint: '#4b5a3a',
      tier: 'average',
      schedule: schedule(p, { x: l3.map.zoneX - 30, z: 0 }),
    });
    const e = controller.world.entities.get(id)!;
    e.civilian!.ally = {
      ...allyState('soldier', p, true),
      gun: { ...l3.soldiers.gun },
      weapon: 'rifle',
      cover: { x: l3.map.zoneX, z: 0 },
      range: l3.soldiers.coverM,
      engaged: true,
    };
    e.civilian!.floorY = l3.soldiers.deckY;
    e.transform.y = l3.soldiers.deckY + 0.7;
    e.health = { current: l3.soldiers.hp, max: l3.soldiers.hp };
    e.appearance!.handProp = 'rifle';
    e.transform.yaw = Math.PI;
    controller.s.soldierIds.push(id);
  }
  // The mounted gun: an HMG nest behind the sandbags at the zone line (the L4 HMG post, ground level).
  const p = snapToClear(controller.world.systems.infected!.nav, controller.anchor('l3-hmg'), 0.35);
  const id = o.spawnPedestrian(p, {
    role: 'soldier',
    model: 'npc.national-guard',
    tint: '#4b5a3a',
    tier: 'average',
    schedule: schedule(p, { x: l3.map.zoneX - 30, z: 0 }),
  });
  const e = controller.world.entities.get(id)!;
  e.civilian!.ally = {
    ...allyState('soldier', p, true),
    gun: { ...armyAllies.hmg },
    weapon: 'hmg',
    cover: { x: l3.map.zoneX, z: 0 },
    range: l3.soldiers.coverM,
    engaged: true,
  };
  e.health = { current: l3.soldiers.hp, max: l3.soldiers.hp };
  e.transform.yaw = Math.PI;
  controller.s.soldierIds.push(id);
}

/** Evacuees already checked in at the bus: visible, idle and outside the outbreak target roster. */
export function spawnWaitingSurvivors(controller: LevelThreeCollapse): void {
  for (let i = 0; i < 5; i++) {
    const p = snapToClear(controller.world.systems.infected!.nav, { x: 149 + l3ArmyOffset + (i % 3) * 1.3, z: 3.1 + Math.floor(i / 3) * 0.9 }, 0.35);
    const id = controller.outbreak().spawnPedestrian(p, { schedule: schedule(p, controller.anchor('l3-zone')) });
    const e = controller.world.entities.get(id)!;
    (controller.s.waitingIds ??= []).push(id);
    e.transform.yaw = -Math.PI / 2;
  }
}

/** W2/W3 dead bystanders (and a fallen officer on the Boulevard): pedestrians already finished, never targets. */
export function spawnCorpses(controller: LevelThreeCollapse): void {
  const o = controller.outbreak();
  for (const d of l3Dressing)
    if (d.entity && d.kind === 'corpse') {
      const p = snapToClear(controller.world.systems.infected!.nav, { x: d.x, z: d.z }, 0.35);
      spawnCorpse(controller.world, o, p, {
        model: d.assetId,
        yaw: d.yaw,
        ...(d.assetId === 'npc.police-officer' ? { role: 'officer', tint: '#2f4858' } : {}),
        schedule: schedule(p, p),
      });
    }
}

/** Fires (E27 hazards: flame cards, light pool, smoke column) on the wrecks and deep inside the blocks. They burn all level. */
export function spawnFires(controller: LevelThreeCollapse): void {
  for (const d of l3Dressing)
    if (d.entity && (d.kind === 'fire' || d.kind === 'smoke'))
      controller.world.systems.hazards?.spawn('fire', { x: d.x, z: d.z }, { radius: 1.1 * (d.scale ?? 1), duration: 3600 });
}

/** The handgun joins the carried weapons (RIGHT rack) and is selected: no magazine, no reload, the fire rate is the limit. */
export function takeHandgun(controller: LevelThreeCollapse): void {
  const combat = controller.world.systems.combat,
    s = controller.s;
  if (!combat || s.handgunAt) return;
  s.handgunAt = Math.max(1, controller.world.tick);
  const left = combat.runner.loadout.state.LEFT.rack.map(r => r.id),
    right = combat.runner.loadout.state.RIGHT.rack.map(r => r.id).filter(id => id !== l3WeaponPickup);
  combat.setLoadout(left, [l3WeaponPickup, ...right].slice(0, Math.max(2, combat.rackCapacity)));
  combat.runner.loadout.state.selectedSide = 'RIGHT';
  controller.world.events.emit({
    type: 'pickup.collected',
    tick: controller.world.tick,
    sourceId: 1,
    pickupId: 0,
    side: 'RIGHT',
    actionId: l3WeaponPickup,
    replaced: null,
  });
  controller.world.events.emit({ type: 'l3.handgun', tick: controller.world.tick });
  controller.mission.radio(livingSquadSpeaker(controller.world) ? 'L3.handgun' : 'L3.handgun.alone');
}
