import { describe, expect, it } from 'vitest';
import { voiceSigns, voiceSignTuning, heardAt } from '../../../src/levels/L5/voiceSigns';
import { l5, l5Survivors } from '../../../src/levels/L5/data';
import type { L5State } from '../../../src/levels/L5/state';
import { compassFrom, voiceSignPlacement } from '../../../src/ui/VoiceSignRadar';

const every = l5.survivors.cueEveryS * 60;
const rings = Object.fromEntries(l5Survivors.map(s => [s.key, { x: s.ringAt[0], z: s.ringAt[1] }]));
const ring = (key: string) => rings[key];
function state(): L5State {
  return {
    phase: 'search',
    searchAt: 100,
    survivors: l5Survivors.map((s, i) => ({ key: s.key, id: 10 + i, status: 'hidden', foundAt: 0, cueAt: 0, lostAt: 0, hold: 0 })),
    cue: null,
  } as unknown as L5State;
}
const row = (s: L5State, key: string) => s.survivors.find(r => r.key === key)!;

describe('L5 voice signs on the radar', () => {
  it('shows nothing before anything is heard and outside the search', () => {
    const s = state();
    expect(voiceSigns(s, ring, 200, { x: 0, z: 0 })).toEqual([]);
    s.phase = 'cellar';
    row(s, 'rosa').cueAt = 500;
    expect(voiceSigns(s, ring, 200, { x: 0, z: 0 })).toEqual([]);
  });

  it('keeps a heard sign at the hiding place until the survivor is found, pulsing only while the call sounds', () => {
    const s = state();
    row(s, 'rosa').cueAt = 1000 + every;
    s.cue = { key: 'rosa', x: rings.rosa.x, z: rings.rosa.z, until: 1000 + l5.survivors.pingS * 60, text: '' };
    expect(heardAt(row(s, 'rosa'))).toBe(1000);
    const sounding = voiceSigns(s, ring, 1010, { x: 0, z: 0 });
    expect(sounding).toEqual([{ key: 'rosa', ...rings.rosa, kind: 'heard', active: true }]);
    // Long after the ping, far away: still marked (not active).
    const later = voiceSigns(s, ring, 9000, { x: -60, z: -40 });
    expect(later).toEqual([{ key: 'rosa', ...rings.rosa, kind: 'heard', active: false }]);
    row(s, 'rosa').status = 'following';
    row(s, 'rosa').foundAt = 9100;
    expect(voiceSigns(s, ring, 9200, { x: 0, z: 0 }).some(v => v.key === 'rosa')).toBe(false);
  });

  it('drops the mark when a hidden survivor is lost', () => {
    const s = state();
    row(s, 'sam').cueAt = 2000;
    row(s, 'sam').status = 'dead';
    expect(voiceSigns(s, ring, 3000, { x: 0, z: 0 })).toEqual([]);
  });

  it('hints the nearest unheard hiding place only after the first-rescue route and a quiet spell', () => {
    const s = state();
    const quiet = voiceSignTuning.hintAfterS * 60;
    // Route still open (Mia hidden): no hint, however long.
    expect(voiceSigns(s, ring, 100 + quiet * 5, { x: 0, z: 0 })).toEqual([]);
    for (const key of l5.firstRescue.route) Object.assign(row(s, key), { status: 'following', foundAt: 5000, cueAt: 4000 });
    expect(voiceSigns(s, ring, 5000 + quiet - 1, { x: 0, z: 0 })).toEqual([]);
    const at = { x: 50, z: 40 };
    const hint = voiceSigns(s, ring, 5000 + quiet, at);
    expect(hint).toEqual([{ key: 'rosa', ...rings.rosa, kind: 'hint', active: false }]);
    // A heard (still hidden) survivor carries its own mark; the hint stops.
    row(s, 'sam').cueAt = 5000 + quiet + every;
    expect(voiceSigns(s, ring, 5000 + quiet + 10, at).map(v => v.kind)).toEqual(['heard']);
  });

  it('places in-range marks at their position and clamps far marks and hints to the edge', () => {
    expect(voiceSignPlacement({ x: 15, z: 0, kind: 'heard' }, 0, 0)).toEqual({ left: 72, top: 50, clamped: false });
    expect(voiceSignPlacement({ x: 0, z: -90, kind: 'heard' }, 0, 0)).toEqual({ left: 50, top: 6, clamped: true });
    expect(voiceSignPlacement({ x: 10, z: 0, kind: 'hint' }, 0, 0)).toEqual({ left: 94, top: 50, clamped: true });
  });

  it('names compass directions north-up (X east, Z south)', () => {
    expect(compassFrom(0, 0, 10, 0)).toBe('east');
    expect(compassFrom(0, 0, 0, -10)).toBe('north');
    expect(compassFrom(0, 0, -10, 10)).toBe('south-west');
    expect(compassFrom(0, 0, 10, -10)).toBe('north-east');
  });
});
