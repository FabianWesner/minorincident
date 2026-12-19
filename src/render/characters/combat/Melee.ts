import { Quaternion, Vector3 } from 'three';
import { catalog } from '../../../data/actions/catalog';
import type { SurvivorState } from '../../../data/survivor';
import type { EntitySnapshot } from '../../../sim/world/types';
import { LimbIK } from '../LimbIK';
import { ease, pulse } from '../motion/pose';
import type { CharacterRig } from '../rig';
import type { JointOffsets } from './JointOffsets';
import type { Hit } from './Impact';

export const swingStyles: Record<string, 'chop' | 'haft' | 'two-handed' | 'slice' | 'bare' | 'jab'> = {
  'weapon.fire-axe': 'chop',
  'weapon.shovel': 'haft',
  'weapon.bat': 'two-handed',
  'weapon.nail-bat': 'two-handed',
  'weapon.machete': 'slice',
  'weapon.katana': 'slice',
  'weapon.fists': 'bare',
  'weapon.kick': 'bare',
  'weapon.knife': 'jab',
  'weapon.police-baton': 'jab',
};

type Swing = NonNullable<SurvivorState['attack']>;
const grips = new WeakMap<CharacterRig, LimbIK>();
const point = new Vector3(),
  pole = new Vector3(),
  orientation = new Quaternion();

/** Follow the grip during windup and contact. Slide the guiding hand down the axe haft. */
export function supportStrike(rig: CharacterRig, attack: Swing, time: number) {
  const style = swingStyles[attack.actionId];
  const axe = style === 'chop' || style === 'haft';
  if (!axe && style !== 'two-handed') return;
  const weight = ease(attack.started, attack.activeAt, time) * ease(attack.endsAt, attack.recoveryAt, time);
  if (!weight) return;
  let ik = grips.get(rig);
  if (!ik) grips.set(rig, (ik = new LimbIK(rig.armL, rig.foreArmL, rig.handL)));
  const socket = rig.weaponSocketR;
  socket.getWorldQuaternion(orientation);
  point.set(0.082 + (axe ? 0.13 * (1 - weight) : 0), 0, 0).applyQuaternion(orientation);
  point.add(socket.getWorldPosition(pole));
  pole.set(0, -1, -0.5).applyQuaternion(rig.root.getWorldQuaternion(orientation));
  ik.solve(point, pole, rig.handL.getWorldQuaternion(orientation), weight);
}

/** Accents over the existing combo clips. Contact stays at activeAt, even for an interrupted chain. */
export function meleePose(e: EntitySnapshot, tick: number, hit: Hit | undefined, out: JointOffsets) {
  const story = e.civilian?.story;
  const npc = story?.clip === 'swing';
  const attack = e.survivor?.attack;
  if (!npc && (!attack || !['swing', 'kick'].includes(e.survivor!.animation))) return;
  const started = npc ? story.start : attack!.started;
  const ally = e.civilian?.ally;
  const id = npc ? (ally?.actionId ?? 'weapon.' + (story.prop ?? ally?.weapon ?? 'fists')) : attack!.actionId;
  if (!npc && (catalog[id]?.category !== 'melee' || attack?.style === 'roundhouse')) return;
  const connected = !!hit && hit.tick >= started && hit.tick <= tick;
  const contact = npc ? (ally?.strikeAt ?? (connected ? hit.tick : started + 7)) : attack!.activeAt;
  const end = npc ? Math.min(started + 32, ally?.nextAttack ?? Infinity) : attack!.endsAt;
  if (tick >= end || tick < started) return;
  const combo = npc ? (ally?.hits ?? 0) % 2 : attack!.combo;
  const reverse = combo % 2 ? -1 : 1;
  const wind = contact > started ? pulse(started - 1, started + (contact - started) * 0.46, contact, tick) : 0;
  const t = (tick - contact) / Math.max(1, end - contact);
  const through = pulse(0, 0.31, 0.94, t);
  const check = connected ? pulse(0, 0.15, 0.44, t) : 0;
  const miss = connected ? 0 : through;
  const style = swingStyles[id];
  const chop = style === 'chop' || style === 'haft';
  const slice = style === 'slice';
  const bare = style === 'bare';
  const stab = style === 'jab';
  const arc = chop ? 0.1 : slice ? 0.38 : bare || stab ? 0.12 : 0.26;
  const wrench = chop && connected ? pulse(0.2, 0.52, 0.84, t) : 0;
  const twist = reverse * arc * (miss - wind - check * 0.65 + 0.45 * through);
  out.add('torso', -twist * 0.26, twist, chop ? 0.17 * wind - 0.24 * through + 0.22 * wrench : -0.11 * miss);
  out.add('head', 0, -0.65 * twist, 0.1 * miss);
  out.add(
    'armR',
    slice ? reverse * 0.36 * (wind - through) : 0,
    twist * 0.65,
    (chop ? 0.48 : stab ? -0.28 : 0.13) * wind - (slice ? 0.31 : 0.16) * through + 0.22 * check,
  );
  out.add('foreArmR', 0, 0, 0.3 * wrench + (stab ? 0.38 : 0.16) * wind + 0.14 * check);
  out.add('armL', 0.17 * wind, 0, bare ? 0.34 * (wind + through) : -twist * 0.4);
}
