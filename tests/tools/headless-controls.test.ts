// Headless game front door (tools/headless): the player's control vocabulary must produce the same InputFrame fields the
// browser's InputSystem sends, and the typed commands must parse into the protocol. Pure, no world.
import { describe, expect, test } from 'vitest';
import { ControlMapper, bearingOf, compassOf, keyAxes, screenToWorld, validateControls } from '../../tools/headless/controls';
import { formatObservation, parseCommand } from '../../tools/headless/text';
import type { Observation } from '../../tools/headless/observation';

const onFoot = { player: { x: 0, z: 0 }, driving: false };
const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

describe('ControlMapper', () => {
  test('compass words and vectors are world-space stick directions', () => {
    const m = new ControlMapper();
    const north = m.frame({ move: 'N' }, onFoot, true).move;
    close(north.x, 0);
    close(north.z, -1);
    const ne = m.frame({ move: 'NE' }, onFoot, true).move;
    close(ne.x, Math.SQRT1_2);
    close(ne.z, -Math.SQRT1_2);
    // A vector longer than 1 is clamped like a stick; a shorter one keeps its deflection.
    const long = m.frame({ move: { x: 3, z: 4 } }, onFoot, true).move;
    close(Math.hypot(long.x, long.z), 1);
    const half = m.frame({ move: { x: 0.5, z: 0 } }, onFoot, true).move;
    close(half.x, 0.5);
    expect(m.frame({ move: 'stop' }, onFoot, true).move).toEqual({ x: 0, z: 0 });
  });

  test('keyboard keys follow the gameplay camera (W = screen up = north-west) and also send drive axes', () => {
    expect(keyAxes('WD')).toEqual({ x: 1, y: -1 });
    const w = screenToWorld(0, -1);
    close(w.x, -Math.SQRT1_2);
    close(w.z, -Math.SQRT1_2);
    const d = screenToWorld(1, 0);
    close(d.x, Math.SQRT1_2);
    close(d.z, -Math.SQRT1_2);
    const f = new ControlMapper().frame({ keys: 'WA' }, onFoot, true);
    close(Math.hypot(f.move.x, f.move.z), 1);
    // W = throttle +1, A = steer +1 (the vehicle's own left), as InputSystem.sampleDriving.
    expect(f.drive).toEqual({ throttle: 1, steer: 1 });
    // Opposite keys cancel like held keys.
    expect(new ControlMapper().frame({ keys: 'WS' }, onFoot, true).move).toEqual({ x: 0, z: 0 });
  });

  test('moveTo heads for the point and stops within half a metre', () => {
    const m = new ControlMapper();
    const f = m.frame({ moveTo: { x: 10, z: 0 } }, onFoot, true);
    close(f.move.x, 1);
    close(f.move.z, 0);
    expect(m.frame({ moveTo: { x: 0.3, z: 0 } }, onFoot, true).move).toEqual({ x: 0, z: 0 });
  });

  test('LMB attack: down on the first tick, held after, up on release; the cursor owns the facing for 0.45 s', () => {
    const m = new ControlMapper();
    const first = m.frame({ aim: { x: 0, z: -5 }, attack: true }, onFoot, true);
    expect(first.left).toEqual({ down: true, held: true, up: false });
    expect(first.mouseAttack).toBe(true);
    expect(first.aimPoint).toEqual({ x: 0, z: -5 });
    expect(first.aimSource).toBe('pointer');
    close(first.aim!.z, -1);
    expect(first.strafe).toBe(true);
    const held = m.frame({ attack: true }, onFoot, false);
    expect(held.left).toEqual({ down: false, held: true, up: false });
    expect(held.aimPoint).toEqual({ x: 0, z: -5 });
    const released = m.frame({}, onFoot, false);
    expect(released.left).toEqual({ down: false, held: false, up: true });
    expect(released.mouseAttack).toBeUndefined();
    expect(released.aimSource).toBe('pointer');
    for (let i = 0; i < 30; i++) m.frame({}, onFoot, false);
    const idle = m.frame({}, onFoot, false);
    expect(idle.aimSource).toBe('assist');
    expect(idle.aim).toBeNull();
    expect(idle.strafe).toBeUndefined();
  });

  test('Space attacks with aim assist', () => {
    const f = new ControlMapper().frame({ assist: true }, onFoot, true);
    expect(f.activeAttack).toBe(true);
    expect(f.left.down).toBe(true);
    expect(f.aimSource).toBe('assist');
    expect(f.aim).toBeNull();
  });

  test('one-shot keys act on the first tick only; holding E is an edge plus interactHeld', () => {
    const m = new ControlMapper();
    const controls = { interact: true, weapon: 3, swap: true, cycle: true, lure: true };
    const first = m.frame(controls, onFoot, true);
    expect(first).toMatchObject({
      interact: true,
      selectedWeaponKey: 3,
      swapLast: true,
      selector: 1,
      selectorActive: true,
      corgiLure: true,
    });
    const second = m.frame(controls, onFoot, false);
    expect(second.interact).toBe(false);
    expect(second.selectedWeaponKey).toBeUndefined();
    expect(second.selector).toBe(0);
    const hold1 = m.frame({ holdInteract: true }, onFoot, false);
    expect(hold1.interact).toBe(true);
    expect(hold1.interactHeld).toBe(true);
    const hold2 = m.frame({ holdInteract: true }, onFoot, false);
    expect(hold2.interact).toBe(false);
    expect(hold2.interactHeld).toBe(true);
  });
});

describe('ControlMapper in vehicles and on respawn', () => {
  test('driving: no walking vector, drive axes, handbrake on RIGHT, boost on LEFT, moveTo steers', () => {
    const m = new ControlMapper();
    const car = { player: { x: 0, z: 0 }, driving: true, vehicleYaw: 0 };
    const f = m.frame({ drive: { throttle: 1, steer: -0.5 }, handbrake: true, boost: true }, car, true);
    expect(f.move).toEqual({ x: 0, z: 0 });
    expect(f.drive).toEqual({ throttle: 1, steer: -0.5 });
    expect(f.right.held).toBe(true);
    expect(f.left.held).toBe(true);
    expect(f.mouseAttack).toBeUndefined();
    // Straight ahead along yaw 0 (+x in the sim's convention): full throttle, no steer.
    const ahead = m.frame({ moveTo: { x: 20, z: 0 } }, car, true).drive!;
    expect(ahead.throttle).toBe(1);
    close(ahead.steer, 0);
    // A point to the north (-z) is to the car's left: positive steer.
    expect(m.frame({ moveTo: { x: 0, z: -20 } }, car, true).drive!.steer).toBeGreaterThan(0);
    // Weapon keys are ignored in a car, as on the keyboard.
    expect(m.frame({ weapon: 2 }, car, true).selectedWeaponKey).toBeUndefined();
  });

  test('release drops held buttons (respawn)', () => {
    const m = new ControlMapper();
    m.frame({ attack: true, aim: { x: 1, z: 0 } }, onFoot, true);
    m.release();
    expect(m.frame({ attack: true }, onFoot, false).left.down).toBe(true);
  });
});

describe('validation and bearings', () => {
  test('unknown or malformed controls are rejected', () => {
    expect(() => validateControls({ jump: true })).toThrow(/unknown control/);
    expect(() => validateControls({ move: 'UP' })).toThrow(/compass/);
    expect(() => validateControls({ keys: 'WQ' })).toThrow(/keys/);
    expect(() => validateControls({ weapon: 11 })).toThrow(/1..10/);
    expect(() => validateControls({ aim: { x: 1 } })).toThrow(/aim/);
    expect(validateControls(undefined)).toEqual({});
  });
  test('compass and bearing are clockwise from north (-z)', () => {
    expect(compassOf(0, -1)).toBe('N');
    expect(compassOf(1, 0)).toBe('E');
    expect(compassOf(-1, 1)).toBe('SW');
    expect(compassOf(0, 0)).toBeNull();
    expect(bearingOf(0, -1)).toBe(0);
    expect(bearingOf(1, 0)).toBe(90);
    expect(bearingOf(0, 1)).toBe(180);
    expect(bearingOf(-1, 0)).toBe(270);
  });
});

describe('typed commands', () => {
  test('parse into protocol requests', () => {
    expect(parseCommand('load L3 seed=2 checkpoint=gate gear=3')).toEqual({
      cmd: 'load',
      level: 'L3',
      seed: 2,
      checkpoint: 'gate',
      gearTier: 3,
    });
    expect(parseCommand('move ne 90 walk')).toEqual({ cmd: 'step', controls: { move: 'NE', walk: true }, ticks: 90 });
    expect(parseCommand('move 0.5,-1')).toEqual({ cmd: 'step', controls: { move: { x: 0.5, z: -1 } }, ticks: 30 });
    expect(parseCommand('keys wd 10')).toEqual({ cmd: 'step', controls: { keys: 'WD' }, ticks: 10 });
    expect(parseCommand('goto 10 -4')).toEqual({ cmd: 'step', controls: { moveTo: { x: 10, z: -4 } }, ticks: 600, until: ['arrive'] });
    expect(parseCommand('attack 3 4 ticks=12 until=combat.kill')).toEqual({
      cmd: 'step',
      controls: { aim: { x: 3, z: 4 }, attack: true },
      ticks: 12,
      until: ['combat.kill'],
    });
    expect(parseCommand('e')).toEqual({ cmd: 'step', controls: { interact: true }, ticks: 2 });
    expect(parseCommand('drive 1 -1 45')).toEqual({ cmd: 'step', controls: { drive: { throttle: 1, steer: -1 } }, ticks: 45 });
    expect(parseCommand('bot 300')).toEqual({ cmd: 'bot', ticks: 300 });
    expect(parseCommand('{"cmd":"observe"}')).toEqual({ cmd: 'observe' });
    expect(parseCommand('json {"cmd":"speed"}')).toEqual({ cmd: 'speed' });
    expect(parseCommand('# comment')).toBeNull();
    expect(() => parseCommand('fly')).toThrow(/unknown command/);
    expect(() => parseCommand('goto 1')).toThrow(/z/);
  });

  test('observations read as a few lines with the objective, health and threats', () => {
    const o: Observation = {
      tick: 600,
      time: 10,
      level: 'L2',
      phase: 'playing',
      objective: {
        step: 'gate',
        text: 'Open the gate',
        target: { x: 5, z: -5 },
        distance: 7.1,
        dir: 'NE',
        bearing: 45,
        ring: { progress: 40 },
      },
      optional: [],
      checkpoint: null,
      failure: null,
      story: null,
      cues: null,
      prompt: { id: 9, label: 'Gate', progress: 0.4 },
      player: {
        x: 0,
        z: 0,
        y: 0,
        yaw: 0,
        hp: 80,
        max: 100,
        dead: false,
        vehicle: null,
        weapon: { id: 'weapon.bat', key: 2, side: 'LEFT', category: 'melee', selected: true },
        weapons: [{ id: 'weapon.bat', key: 2, side: 'LEFT', category: 'melee', selected: true }],
      },
      actors: [
        { id: 40, role: 'enemy', type: 'infected.walker', x: 2, z: 0, d: 2, dir: 'E', bearing: 90, hp: 30, max: 30, state: 'chase' },
      ],
      counts: { enemies: 1, allies: 0 },
      open: { N: 20, NE: 3.5, E: 0.5, SE: 20, S: 20, SW: 20, W: 20, NW: 12 },
      stats: { kills: 1, deaths: 0, damage: 20 },
      events: [{ t: 590, e: 'player.damaged', amount: 10 }],
      done: null,
    };
    const text = formatObservation(o);
    expect(text).toContain('Objective [gate]: Open the gate · 7 m NE');
    expect(text).toContain('in ring 40%');
    expect(text).toContain('HP 80/100');
    expect(text).toContain('weapon.bat (key 2)');
    expect(text).toContain('#40 enemy infected.walker 2 m E hp 30/30 chase');
    expect(text).toContain('player.damaged amount=10');
    expect(text).toContain('Open: N 20 NE 3.5 E 0.5');
  });
});
