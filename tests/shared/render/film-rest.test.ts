import { expect, test } from 'vitest';
import { staysOriginal } from '../../../src/debug/filmFigures';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import { looksInfected } from '../../../tools/filmmotion/crowd/street/appear';
import { worn } from '../../../tools/filmmotion/crowd/street/who';
import { played } from '../../../tools/filmmotion/crowd/street/rest';

test('a scripted adult lurker has a film gait and takes the turned side of the same pair', () => {
  const civilian = { adult: true, eyesGlow: true, story: { clip: 'shamble' } };
  const body = { civilian } as unknown as EntitySnapshot;
  expect(played(body)).toBe(true);
  expect(looksInfected(body)).toBe(true);
  civilian.adult = false;
  expect(looksInfected(body)).toBe(false);
  civilian.adult = true;
  civilian.story.clip = 'npc-cower';
  expect(looksInfected(body)).toBe(false);
  expect(staysOriginal({ ...body, passengerOf: 73 })).toBe(false);
});

test('scenery seat numbers select a valid palette just like positive actor numbers', () => {
  const colours = { hair: '#654321', skin: '#baa090' };
  const expected = worn('trial-kid', false, 15, colours);
  expect(expected).toBeDefined();
  expect(worn('trial-kid', false, -15, colours)).toEqual(expected);
});
