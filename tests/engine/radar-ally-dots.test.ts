/** PO 2026-12-21: squad Bravo's reinforcement soldiers show as ally dots on the radar. */
import { expect, test, vi } from 'vitest';
import { SurvivorRadar } from '../../src/ui/SurvivorRadar';

test('SurvivorRadar draws a flagged fighting ally as an ally dot and keeps unflagged people off the radar', () => {
  const created: {
    dataset: Record<string, string>;
    style: { setProperty: (name: string, value: string) => void };
    hidden: boolean;
    className: string;
    attrs: Record<string, string>;
    setAttribute: (name: string, value: string) => void;
  }[] = [];
  vi.stubGlobal('document', {
    createElement: () => {
      const element = {
        dataset: {},
        style: { setProperty: () => {} },
        hidden: false,
        className: '',
        attrs: {} as Record<string, string>,
        setAttribute(name: string, value: string) {
          element.attrs[name] = value;
        },
      };
      created.push(element);
      return element;
    },
  });
  try {
    const map = { append: () => {} };
    const radar = new SurvivorRadar(map as never);
    const ally = {
        id: 2,
        faction: 'civilian',
        health: { current: 120 },
        transform: { x: 2, z: 3 },
        civilian: { state: 'calm', ally: { role: 'soldier', radar: true } },
      },
      bystander = {
        id: 3,
        faction: 'civilian',
        health: { current: 120 },
        transform: { x: 4, z: 5 },
        civilian: { state: 'calm' },
      };
    radar.update({ iterate: () => [ally, bystander].values() } as never, 0, 0, 1, 0);
    const pin = created.find(element => element.attrs['data-entity-id'] === '2');
    expect(pin, 'flagged ally pin').toBeDefined();
    expect(pin!.hidden).toBe(false);
    expect(pin!.attrs['aria-label']).toBe('Ally');
    expect(created.some(element => element.attrs['data-entity-id'] === '3'), 'bystander stays off the radar').toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});
