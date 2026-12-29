import { boot, expect, test, testUrl } from './fixtures';

// PO 12-17 (screenshot): the radio caption box touched the weapon bar on the left edge. The caption must keep a
// margin of at least MARGIN px to the weapon bar, the vitals/companion panels, the radar and the objective tracker,
// at every viewport and caption length.
const MARGIN = 12;
const VIEWPORTS = [
  { name: 'desktop-16x9', width: 1920, height: 1080 },
  { name: 'ultrawide-21x9', width: 2560, height: 1080 },
  { name: 'four-three', width: 1024, height: 768 },
  { name: 'laptop-1280x720', width: 1280, height: 720 },
  { name: 'phone-portrait', width: 390, height: 844 },
];
const LINES = [
  'Sam (radio): “Stay low.”',
  'Sam (radio): “That’s the Mega Alpha. It tracked the sample from the Annex. It won’t stop until it gets to you.”',
  'Sam (radio): “That’s the Mega Alpha. It tracked the sample from the Annex. It won’t stop until it gets to you. Keep moving, stay off the open road, and do not let it corner you against the fence line before the others arrive.”',
];
const OTHERS = ['.hud-weapon-rack', '.hud-vitals', '.hud-companion', '.hud-survivor-card', '.hud-tracker', '.mission-minimap', '.hud-minimap', '.hud-radar', '.onboarding'];

for (const vp of VIEWPORTS) {
  test(`caption keeps ${MARGIN}px from the HUD panels at ${vp.name} @smoke`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await boot(page, testUrl + '&ui=1');
    await page.evaluate(async () => {
      const a = window.__SS__!;
      await a.loadLevel('L10', { seed: 1 });
      a.pause();
      if (a.missions.state()!.phase === 'briefing') a.missions.begin();
      await a.step(5);
    });
    const found: Record<string, unknown>[] = [];
    for (const [i, text] of LINES.entries()) {
      const hits = await page.evaluate(
        ({ text, OTHERS, MARGIN }) => {
          const sub = document.querySelector<HTMLElement>('.mission-subtitle')!;
          sub.hidden = false;
          sub.textContent = text;
          const box = sub.getBoundingClientRect();
          const out: Record<string, unknown>[] = [];
          for (const sel of OTHERS)
            for (const el of document.querySelectorAll<HTMLElement>(sel)) {
              const r = el.getBoundingClientRect();
              if (el.hidden || r.width < 2 || r.height < 2 || getComputedStyle(el).visibility === 'hidden' || getComputedStyle(el).display === 'none') continue;
              const gapX = Math.max(r.left - box.right, box.left - r.right);
              const gapY = Math.max(r.top - box.bottom, box.top - r.bottom);
              if (Math.max(gapX, gapY) < MARGIN)
                out.push({ sel, gapX: Math.round(gapX), gapY: Math.round(gapY), box: [box.left, box.top, box.right, box.bottom].map(Math.round), other: [r.left, r.top, r.right, r.bottom].map(Math.round) });
            }
          if (box.left < 0 || box.right > innerWidth || box.bottom > innerHeight) out.push({ sel: 'viewport', box: [box.left, box.top, box.right, box.bottom].map(Math.round) });
          return out;
        },
        { text, OTHERS, MARGIN },
      );
      found.push(...hits.map(h => ({ line: i, ...h })));
      if (i === 1) await page.screenshot({ path: `test-results/hud/caption-${vp.name}.png`, scale: 'css' });
    }
    expect(found, JSON.stringify(found)).toEqual([]);
  });
}
