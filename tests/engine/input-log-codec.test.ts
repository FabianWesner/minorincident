import { describe, expect, it } from 'vitest';
import { InputLogEncoder, decodeLog, schemes, MAX_CHUNK_BYTES, type LogChunkInfo } from '../../src/telemetry/codec';
import { gunzip, gzip } from '../../src/telemetry/gzip';
import { emptyInput, type InputFrame, type Scheme } from '../../src/core/InputFrame';

/** Same shape rules as Recorder: absent optional fields stay absent, so compare through JSON (drops undefined). */
const plain = (frame: InputFrame): unknown =>
  JSON.parse(JSON.stringify(frame, (_, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v)));

function randomFrames(count: number, seed = 7): { frame: InputFrame; scheme: Scheme }[] {
  let state = seed;
  const rand = (): number => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const out: { frame: InputFrame; scheme: Scheme }[] = [];
  let current: InputFrame = emptyInput();
  let scheme: Scheme = 'mouse-keyboard';
  for (let i = 0; i < count; i++) {
    const roll = rand();
    if (roll < 0.55) {
      out.push({ frame: structuredClone(current), scheme });
      continue;
    } // unchanged tick
    const next = structuredClone(current);
    const k = Math.floor(rand() * 12);
    if (k === 0) next.move = { x: rand() * 2 - 1, z: rand() * 2 - 1 };
    else if (k === 1) {
      next.aim = rand() < 0.2 ? null : { x: rand() - 0.5, z: rand() - 0.5 };
      next.aimSource = next.aim ? 'pointer' : null;
    } else if (k === 2) {
      if (rand() < 0.3) delete next.aimPoint;
      else next.aimPoint = rand() < 0.2 ? null : { x: rand() * 100 - 50, z: rand() * 100 - 50 };
    } else if (k === 3) {
      if (rand() < 0.4) delete next.moveTarget;
      else next.moveTarget = { x: Math.round(rand() * 1e4) / 100, z: -rand() * 100 };
    } else if (k === 4) {
      next.left = { down: rand() < 0.5, held: rand() < 0.5, up: rand() < 0.5 };
      next.right = { down: false, held: rand() < 0.5, up: false };
    } else if (k === 5) {
      next.selector = [-1, 0, 1][Math.floor(rand() * 3)] as -1 | 0 | 1;
      next.interact = rand() < 0.5;
      next.pause = rand() < 0.1;
    } else if (k === 6) {
      if (rand() < 0.4) delete next.attackTarget;
      else next.attackTarget = { id: 1 + Math.floor(rand() * 5000), side: rand() < 0.5 ? 'LEFT' : 'RIGHT' };
    } else if (k === 7) {
      next.drive = rand() < 0.3 ? undefined : { throttle: Math.floor(rand() * 3) - 1, steer: Math.floor(rand() * 3) - 1 };
      if (!next.drive) delete next.drive;
      next.brake = rand() < 0.5;
    } else if (k === 8) {
      for (const key of [
        'mouseAttack',
        'attackInPlace',
        'selectorActive',
        'cancelMove',
        'pointerGround',
        'pointerTarget',
        'navigation',
        'walk',
        'activeAttack',
        'orderedSelection',
        'handbrake',
        'strafe',
      ] as const) {
        const v = rand();
        if (v < 0.3) delete next[key];
        else next[key] = v < 0.65;
      }
    } else if (k === 9) {
      if (rand() < 0.5) delete next.selectedWeaponKey;
      else next.selectedWeaponKey = 1 + Math.floor(rand() * 9);
      if (rand() < 0.5) delete next.selectedActiveSlot;
      else next.selectedActiveSlot = Math.floor(rand() * 8);
      if (rand() < 0.5) delete next.selectedSlot;
      else next.selectedSlot = { side: rand() < 0.5 ? 'LEFT' : 'RIGHT', index: Math.floor(rand() * 6) };
    } else if (k === 10) {
      if (rand() < 0.5) delete next.selectorSide;
      else next.selectorSide = rand() < 0.5 ? 'LEFT' : 'RIGHT';
    } else {
      scheme = schemes[Math.floor(rand() * schemes.length)];
      next.aimSource = ([null, 'pointer', 'keyboard', 'touch', 'assist'] as const)[Math.floor(rand() * 5)];
    }
    current = next;
    out.push({ frame: structuredClone(current), scheme });
  }
  return out;
}

function encode(
  frames: { frame: InputFrame; scheme: Scheme }[],
  chunkBytes?: number,
  commands: Record<number, [Parameters<InputLogEncoder['command']>[0], number][]> = {},
): { chunks: Uint8Array[]; infos: LogChunkInfo[] } {
  const chunks: Uint8Array[] = [],
    infos: LogChunkInfo[] = [];
  const encoder = new InputLogEncoder((bytes, info) => {
    chunks.push(bytes);
    infos.push(info);
  }, chunkBytes);
  encoder.begin({ level: 'L1', seed: 5 });
  frames.forEach((f, i) => {
    for (const [kind, value] of commands[i] ?? []) encoder.command(kind, value);
    encoder.add(f.frame, f.scheme);
  });
  encoder.end();
  return { chunks, infos };
}

// Input replays (telemetry, bug reports, tools/replay) are decoded by the game, the Pages Functions and the tools.
describe('input log codec', () => {
  it('round-trips every InputFrame field and scheme exactly, with float64 precision and commands at their sample index', () => {
    const frames = randomFrames(4000);
    const { chunks } = encode(frames, undefined, {
      0: [['view', 1600 * 65536 + 900]],
      10: [['zoom', -0.123456789]],
      400: [
        ['phase', 0],
        ['zoom', 0.5],
      ],
    });
    const log = decodeLog(chunks);
    expect(log.samples).toBe(frames.length);
    expect(log.meta).toMatchObject({ level: 'L1', seed: 5 });
    for (let i = 0; i < frames.length; i++) {
      expect(plain(log.frames[i]), `sample ${i}`).toEqual(plain(frames[i].frame));
      expect(schemes[log.schemes[i]], `scheme ${i}`).toBe(frames[i].scheme);
    }
    expect(log.commands).toEqual([
      { at: 0, kind: 'view', value: 1600 * 65536 + 900 },
      { at: 10, kind: 'zoom', value: -0.123456789 },
      { at: 400, kind: 'phase', value: 0 },
      { at: 400, kind: 'zoom', value: 0.5 },
    ]);
    const frame = emptyInput();
    frame.move = { x: 0.1 + 0.2, z: -Math.PI };
    frame.aimPoint = { x: 12345.678901234, z: -0.000123456789 };
    const exact = decodeLog(encode([{ frame, scheme: 'mouse-only' }]).chunks);
    expect(exact.frames[0].move).toEqual(frame.move);
    expect(exact.frames[0].aimPoint).toEqual(frame.aimPoint);
    const keyed = { ...emptyInput(), selectedWeaponKey: 3, corgiLure: true, toggleFlashlight: true as const };
    const fresh = encode([{ frame: keyed, scheme: 'keyboard' }]).chunks;
    expect(decodeLog(fresh).frames[0]).toMatchObject({ selectedWeaponKey: 3, corgiLure: true, toggleFlashlight: true });
    const legacy = fresh.map(chunk => chunk.slice());
    const marker = new TextEncoder().encode('"weaponKeyVersion":4');
    const bytes = legacy[0];
    const offset = bytes.findIndex((_, i) => marker.every((value, j) => bytes[i + j] === value));
    expect(offset).toBeGreaterThanOrEqual(0);
    bytes[offset + marker.length - 1] = 49;
    const oldFrame = decodeLog(legacy).frames[0];
    expect(oldFrame.selectedLegacyWeaponKey).toBe(3);
    expect(oldFrame.selectedWeaponKey).toBeUndefined();
    bytes[offset + marker.length - 1] = 50;
    const positionalFrame = decodeLog(legacy).frames[0];
    expect(positionalFrame.selectedPositionWeaponKey).toBe(3);
    expect(positionalFrame.selectedWeaponKey).toBeUndefined();
    // Version 3 (pre-story key table): key 3 was the shotgun, now key 4.
    bytes[offset + marker.length - 1] = 51;
    const v3Frame = decodeLog(legacy).frames[0];
    expect(v3Frame.selectedWeaponKey).toBe(4);
    expect(v3Frame.legacyWeaponOrder).toBeUndefined();
    // s178: the replay meta carries the campaign difficulty with the campaign snapshot (replays reproduce
    // it); pre-s178 logs decode without the field and replay as simple.
    const s178: Uint8Array[] = [];
    const withDifficulty = new InputLogEncoder(bytes => s178.push(bytes));
    withDifficulty.begin({ level: 'L1', seed: 5, difficulty: 'hard', campaign: { version: 2, difficulty: 'hard' } });
    withDifficulty.add(emptyInput(), 'mouse-only');
    withDifficulty.end();
    const s178Log = decodeLog(s178);
    expect(s178Log.meta).toMatchObject({ difficulty: 'hard' });
    expect((s178Log.meta!.campaign as { difficulty?: string }).difficulty).toBe('hard');
    expect(log.meta).not.toHaveProperty('difficulty');
  });

  it('cuts independent chunks under the upload cap, decodes them in order, survives gzip and rejects gaps and garbage', async () => {
    const frames = randomFrames(30000, 3);
    const { chunks, infos } = encode(frames, 8 * 1024);
    expect(chunks.length).toBeGreaterThan(3);
    for (const info of infos) expect(info.bytes).toBeLessThan(MAX_CHUNK_BYTES);
    for (let i = 1; i < infos.length; i++) expect(infos[i].startSample).toBe(infos[i - 1].endSample);
    const log = decodeLog(await Promise.all(chunks.map(async chunk => gunzip(await gzip(chunk)))));
    expect(log.samples).toBe(frames.length);
    for (let i = 0; i < frames.length; i += 37) expect(plain(log.frames[i])).toEqual(plain(frames[i].frame));
    expect(() => decodeLog([chunks[0], chunks[2]])).toThrow(/gap/);
    expect(() => decodeLog([new Uint8Array(40)])).toThrow(/Not a replay chunk/);
  });
});
