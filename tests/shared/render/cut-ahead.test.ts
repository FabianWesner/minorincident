import { expect, test, vi } from 'vitest';
import { CutAhead } from '../../../tools/filmmotion/crowd/street/cutAhead';
import type { Doll } from '../../../tools/filmmotion/page/doll';
import type { Stock } from '../../../tools/filmmotion/page/stock';

const doll = (x: number, undead = true) => ({
  asked: 1, lost: [], figure: { sheet: { undead }, intent: { x, z: 0 } },
}) as unknown as Doll;

test('nearby infected share preparation across admissions', () => {
  const away = vi.fn(), stay = vi.fn();
  const part = (get: () => void) => ({ get, pattern: [] });
  const head = { away: [[1, part(away)]], stay: [[1, part(stay)]] };
  const stock = { cuts: { done: new Map([['head', head]]) } } as unknown as Stock;
  const stocks = new Map([['same', stock]]);
  const actor = (d: Doll) => ({ d, who: 'same' });
  const player = doll(0, false), queue = new CutAhead();
  queue.step([actor(doll(1, false)), actor(doll(30))], stocks, player);
  expect(away).not.toHaveBeenCalled();
  for (let i = 0; i < 5; i++) queue.step([actor(doll(1)), actor(doll(2))], stocks, player);
  expect(away).toHaveBeenCalledOnce();
  expect(stay).toHaveBeenCalledOnce();
});
