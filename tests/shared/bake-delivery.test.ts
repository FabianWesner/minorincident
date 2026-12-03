import { expect, test, vi } from 'vitest';
import { awaitBakeDelivery } from '../../src/render/crowd/bakeDelivery';

test('shipped crowd bakes respect the loading wait budget', async () => {
  vi.useFakeTimers();
  try {
    let deliver!: (value: string) => void;
    const delivery = new Promise<string>(resolve => { deliver = resolve; });
    const within = awaitBakeDelivery(delivery, 10);
    await vi.advanceTimersByTimeAsync(9); deliver('ready');
    await expect(within).resolves.toBe('ready');
    const late = awaitBakeDelivery(new Promise<string>(() => {}), 10);
    await vi.advanceTimersByTimeAsync(10);
    await expect(late).resolves.toBeUndefined();
    await expect(awaitBakeDelivery(Promise.resolve('cached'), Infinity)).resolves.toBe('cached');
    expect(vi.getTimerCount()).toBe(0);
  } finally { vi.useRealTimers(); }
});
