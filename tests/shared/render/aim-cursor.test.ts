import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { AimCursor, aimCursorAllowed, type AimCursorConditions } from '../../../src/ui/AimCursor';

class FakeClassList {
  private readonly names = new Set<string>();
  add(...names: string[]): void {
    for (const name of names) this.names.add(name);
  }
  remove(...names: string[]): void {
    for (const name of names) this.names.delete(name);
  }
  toggle(name: string, force?: boolean): boolean {
    const on = force ?? !this.names.has(name);
    if (on) this.names.add(name);
    else this.names.delete(name);
    return on;
  }
  contains(name: string): boolean {
    return this.names.has(name);
  }
}
class FakeElement extends EventTarget {
  readonly dataset: Record<string, string | undefined> = {};
  readonly style: Record<string, string> = {};
  readonly classList = new FakeClassList();
  readonly attributes = new Map<string, string>();
  readonly children: FakeElement[] = [];
  hidden = false;
  className = '';
  constructor(readonly tag: string) {
    super();
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
  }
  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  append(...nodes: FakeElement[]): void {
    this.children.push(...nodes);
  }
  remove(): void {}
}
const all = (root: FakeElement): FakeElement[] => [root, ...root.children.flatMap(all)];
const findTestId = (root: FakeElement, id: string): FakeElement => {
  const found = all(root).find(element => element.dataset.testid === id);
  if (!found) throw new Error(`missing test id ${id}`);
  return found;
};

function mount() {
  const document = Object.assign(new EventTarget(), {
    body: new FakeElement('body'),
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
    pointerLockElement: null as FakeElement | null,
  });
  const window = new EventTarget();
  vi.stubGlobal('document', document);
  vi.stubGlobal('window', window);
  const canvas = new FakeElement('canvas');
  const cursor = new AimCursor(canvas as unknown as HTMLElement, document.body as unknown as HTMLElement);
  const root = cursor.root as unknown as FakeElement;
  const laser = root.children.find(child => child.getAttribute('class') === 'aim-cursor-laser')!;
  const line = laser.children[0];
  const marker = findTestId(root, 'aim-cursor-marker');
  const move = (x: number, y: number, pointerType = 'mouse') =>
    canvas.dispatchEvent(
      Object.assign(new Event('pointermove', { cancelable: true }), { clientX: x, clientY: y, pointerType }),
    );
  return { document, canvas, cursor, root, laser, line, marker, move };
}

afterEach(() => vi.unstubAllGlobals());

test('aim cursor is allowed only in live mouse gameplay', () => {
  const base: AimCursorConditions = {
    screen: 'game',
    touchUi: false,
    scheme: 'mouse-keyboard',
    cinematic: false,
    campaignOpen: false,
    paused: false,
    missionPhase: 'playing',
  };
  expect(aimCursorAllowed(base)).toBe(true);
  expect(aimCursorAllowed({ ...base, missionPhase: null })).toBe(true);
  for (const screen of ['title', 'character', 'levels', 'pause', 'settings', 'credits', 'upgrades', 'rack', 'loading'])
    expect(aimCursorAllowed({ ...base, screen }), screen).toBe(false);
  for (const missionPhase of ['briefing', 'retry', 'result', 'progression', 'cinematic'])
    expect(aimCursorAllowed({ ...base, missionPhase }), missionPhase).toBe(false);
  expect(aimCursorAllowed({ ...base, touchUi: true }), 'touch device').toBe(false);
  expect(aimCursorAllowed({ ...base, scheme: 'touch' }), 'touch input scheme').toBe(false);
  expect(aimCursorAllowed({ ...base, cinematic: true }), 'cinematic').toBe(false);
  expect(aimCursorAllowed({ ...base, campaignOpen: true }), 'campaign dialog').toBe(false);
  expect(aimCursorAllowed({ ...base, paused: true }), 'paused').toBe(false);
});

test('aim marker exists, follows the pointer with zero lag, hides in menus/touch and owns the canvas cursor', () => {
  const { document, canvas, cursor, root, laser, line, marker, move } = mount();
  expect(root.hidden).toBe(true);
  expect(laser.getAttribute('hidden')).toBe('');
  // Every part needs its class: without the styles nothing replaces the system pointer the canvas hides.
  for (const part of all(root))
    if (part.dataset.testid?.startsWith('aim-cursor')) expect(part.className).toBe(part.dataset.testid);
  expect(canvas.classList.contains('aim-cursor-canvas')).toBe(false);

  // Inactive (menus/touch) ignores pointer motion.
  move(90, 70);
  expect(root.hidden).toBe(true);
  expect(marker.style.transform).toBeUndefined();

  cursor.setActive(true);
  move(120, 80);
  expect(root.hidden).toBe(false);
  expect(marker.style.transform).toBe('translate3d(120px, 80px, 0)');
  expect(canvas.classList.contains('aim-cursor-canvas')).toBe(true);
  move(320.5, 200);
  expect(marker.style.transform).toBe('translate3d(320.5px, 200px, 0)');

  // Touch pointers never show the mouse marker.
  move(50, 50, 'touch');
  expect(marker.style.transform).toBe('translate3d(320.5px, 200px, 0)');

  // Laser line runs from the selected firearm's muzzle to the marker only while supplied.
  cursor.setLaser({ x: 40, y: 52 });
  expect(laser.getAttribute('hidden')).toBeNull();
  expect(line.getAttribute('x1')).toBe('40');
  expect(line.getAttribute('y1')).toBe('52');
  expect(line.getAttribute('x2')).toBe('320.5');
  expect(line.getAttribute('y2')).toBe('200');
  cursor.setLaser(null);
  expect(laser.getAttribute('hidden')).toBe('');

  canvas.dispatchEvent(new Event('pointerleave'));
  expect(root.hidden).toBe(true);
  expect(canvas.classList.contains('aim-cursor-canvas')).toBe(false);

  move(200, 100);
  expect(root.hidden).toBe(false);
  document.pointerLockElement = canvas;
  document.dispatchEvent(new Event('pointerlockchange'));
  expect(root.hidden).toBe(true);
  expect(canvas.classList.contains('aim-cursor-canvas')).toBe(false);
  move(210, 110);
  expect(root.hidden).toBe(true);

  document.pointerLockElement = null;
  document.dispatchEvent(new Event('pointerlockchange'));
  move(220, 120);
  expect(root.hidden).toBe(false);

  cursor.setActive(false);
  expect(root.hidden).toBe(true);
  expect(canvas.classList.contains('aim-cursor-canvas')).toBe(false);
  move(230, 130);
  expect(root.hidden).toBe(true);
});

test('aim cursor CSS keeps cursor:none on the game canvas only and honours reduced motion', () => {
  const css = readFileSync('src/ui/aimCursor.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(match => ({
    selector: match[1].trim(),
    body: match[2].replace(/\s+/g, ' ').trim(),
  }));
  expect(rules.filter(rule => /cursor\s*:\s*none/.test(rule.body)).map(rule => rule.selector)).toEqual([
    '#game > canvas.aim-cursor-canvas',
  ]);
  const laser = rules.find(rule => rule.selector === '.aim-cursor-laser')!;
  expect(Number(/opacity:\s*([\d.]+)/.exec(laser.body)![1])).toBeGreaterThanOrEqual(0.25);
  expect(Number(/opacity:\s*([\d.]+)/.exec(laser.body)![1])).toBeLessThanOrEqual(0.35);
  const core = rules.find(rule => rule.selector === '.aim-cursor-core')!;
  expect(core.body).toContain('background: #ff3b2f');
  expect(core.body).toMatch(/border:\s*[\d.]+px solid #140d0e/);
  const glow = rules.find(rule => rule.selector === '.aim-cursor-glow')!;
  const glowWidth = Number(/width:\s*(\d+)px/.exec(glow.body)![1]);
  expect(glowWidth).toBeGreaterThanOrEqual(24);
  expect(glowWidth).toBeLessThanOrEqual(32);
  const keyframes = /@keyframes aim-cursor-pulse\s*\{[\s\S]*?\n\}/.exec(css)?.[0] ?? '';
  const scale = Number(/to\s*\{\s*transform:\s*scale\(([\d.]+)\)/.exec(keyframes)?.[1] ?? 0);
  expect(scale).toBeGreaterThan(1);
  expect(scale).toBeLessThanOrEqual(1.1);
  expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.aim-cursor-pulse\s*\{[^}]*animation:\s*none/);
});
