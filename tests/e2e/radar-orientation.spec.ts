import { boot, expect, test, testUrl } from './fixtures';

// radar-mirror (PO 12-18, L10 on PROD batch242: "The player is left of the checkpoint, but on the radar it shows right."):
// for the REAL game camera of each level, the direction from the courier to the objective on screen (the anchor projected
// through the camera, as the 3D ring is drawn) must match the direction of its dot from the radar centre, within 10 degrees.
// Independent of radarYaw: top-down views are compared in the ground plane (screen axes pulled back to the ground through the
// camera's own projection, which removes the pitch foreshortening); first-person lenses by the horizontal view angle.
test.use({ viewport: { width: 1280, height: 720 } });

const levels: { level: string; name: string; want: number }[] = [
  { level: 'L10', name: 'L10 river exit, three spots', want: 3 },
  { level: 'L1', name: 'L1', want: 2 },
  { level: 'L4', name: 'L4', want: 2 },
  { level: 'L6', name: 'L6 first person', want: 3 },
  { level: 'L9', name: 'L9 cab', want: 1 },
];
// Courier positions tried around the anchor (bearing, metres) until `want` of them show the anchor in front of the camera.
const candidates = [6, 9, 4].flatMap(dist => Array.from({ length: 12 }, (_, k) => ({ bearing: (k * Math.PI) / 6 + 0.25, dist })));

const deg = (rad: number) => (rad * 180) / Math.PI;
const between = (a: number, b: number) => Math.abs(deg(Math.atan2(Math.sin(a - b), Math.cos(a - b))));

for (const { level, want, name } of levels) {
  test(`radar dot matches the screen direction of the objective: ${name} @radar-orientation`, async ({ page }) => {
    test.setTimeout(180_000);
    await boot(page, `${testUrl}&ui=1`);
    await page.evaluate(
      async ({ level }) => {
        const a = window.__SS__!;
        await a.loadLevel(level, { seed: 1 });
        a.pause();
        a.missions.begin();
        a.cheats.god(true);
        await a.step(10);
        for (let i = 0; i < 8 && !a.camera.objectiveAnchor(); i++) {
          a.missions.completeObjective();
          await a.step(5);
        }
      },
      { level },
    );
    const checked: string[] = [];
    // Candidate bearings: the requested one first, then a sweep, so a blocked spot or an anchor behind the camera still yields samples.
    for (const spot of candidates) {
      if (checked.length >= want) break;
      const r = await page.evaluate(
        async ({ bearing, dist }) => {
          const a = window.__SS__!;
          const anchor = a.camera.objectiveAnchor();
          if (!anchor) return { skip: 'no anchor' };
          const target = { x: anchor.x + Math.sin(bearing) * dist, z: anchor.z + Math.cos(bearing) * dist };
          const vehicle = a.query({ kind: 'vehicle' }).find(v => v.vehicle?.driver === 1);
          a.missions.teleport(vehicle ? vehicle.id : 'player', target);
          await a.step(20);
          a.camera.follow();
          await a.step(60);
          await new Promise(r => setTimeout(r, 300));
          const p = a.query({ kind: 'player' })[0].transform;
          const lens = a.camera.lens();
          const c = a.camera.project(p.x, 0, p.z);
          const q = a.camera.project(anchor.x, 0, anchor.z);
          const pin = document.querySelector<HTMLElement>('[data-testid="minimap-objective"]')!;
          const dot = { x: parseFloat(pin.style.left) - 50, y: 50 - parseFloat(pin.style.top) };
          const W = window.innerWidth, H = window.innerHeight;
          const px = (v: number[]) => [(v[0] * W) / 2, (v[1] * H) / 2];
          const s = [px(q)[0] - px(c)[0], px(q)[1] - px(c)[1]];
          // Screen axes pulled back to the ground: how many pixels one metre moves along each world axis here.
          const ex = a.camera.project(p.x + 1, 0, p.z), ez = a.camera.project(p.x, 0, p.z + 1);
          const jx = [px(ex)[0] - px(c)[0], px(ex)[1] - px(c)[1]], jz = [px(ez)[0] - px(c)[0], px(ez)[1] - px(c)[1]];
          const det = jx[0] * jz[1] - jx[1] * jz[0];
          // ground preimage of a screen vector: solve J * g = v
          const pre = (v: number[]) => [(v[0] * jz[1] - v[1] * jz[0]) / det, (jx[0] * v[1] - jx[1] * v[0]) / det];
          const gr = pre([1, 0]), gu = pre([0, 1]);
          const nr = Math.hypot(gr[0], gr[1]), nu = Math.hypot(gu[0], gu[1]);
          const g = pre(s); // ground displacement the screen vector corresponds to
          const ground = { right: (g[0] * gr[0] + g[1] * gr[1]) / nr, up: (g[0] * gu[0] + g[1] * gu[1]) / nu };
          // First person: horizontal view angle of the anchor, from the NDC x and the lens.
          const hAngle = Math.atan(q[0] * a.camera.lens().aspect * Math.tan((lens.fovDeg * Math.PI) / 360));
          // Where the pins are DRAWN (bounding boxes) against where they are placed: the player arrow sits on the radar centre,
          // the objective dot on its left/top (PO 12-18: the arrow was swung up to 13 px off-centre by its rotation).
          const mapBox = document.querySelector('.hud-map')!.getBoundingClientRect(), boxOf = (el: Element) => el.getBoundingClientRect();
          const arrow = boxOf(document.querySelector('.hud-pin-player')!), dotBox = boxOf(pin);
          const arrowOff = Math.hypot(arrow.x + arrow.width / 2 - (mapBox.x + mapBox.width / 2), arrow.y + arrow.height / 2 - (mapBox.y + mapBox.height / 2));
          const dotOff = Math.hypot(dotBox.x + dotBox.width / 2 - (mapBox.x + (mapBox.width * parseFloat(pin.style.left)) / 100), dotBox.y + dotBox.height / 2 - (mapBox.y + (mapBox.height * parseFloat(pin.style.top)) / 100));
          return {
            arrowOff, dotOff,
            moved: Math.hypot(p.x - target.x, p.z - target.z), front: lens.firstPerson ? q[2] < 1.01 && (anchor.x - p.x) * Math.cos(p.yaw) - (anchor.z - p.z) * Math.sin(p.yaw) > 0 : q[2] < 1 && ((Math.abs(q[0]) < 0.9 && Math.abs(q[1]) < 0.9)), firstPerson: lens.firstPerson,
            dot, s, ground, hAngle, radarDist: Math.hypot(dot.x, dot.y),
          };
        },
        spot,
      );
      if ('skip' in r || (r.moved > 2 && !r.firstPerson) || !r.front || r.radarDist < 3) continue;
      expect(r.arrowOff, `${level}: player arrow centred on the radar`).toBeLessThan(2.5);
      expect(r.dotOff, `${level}: objective dot drawn where it is placed`).toBeLessThan(4);
      const radarAngle = Math.atan2(r.dot.x, r.dot.y); // from radar-up, clockwise
      const expected = r.firstPerson ? r.hAngle : Math.atan2(r.ground.right, r.ground.up);
      const label = `${level} bearing ${spot.bearing} dist ${spot.dist}: radar ${deg(radarAngle).toFixed(1)} deg vs screen ${deg(expected).toFixed(1)} deg`;
      expect(between(radarAngle, expected), label).toBeLessThan(10);
      // Same side as the screen: the dot is right of the centre exactly when the objective is right of the courier on screen.
      if (Math.abs(r.s[0]) > 30) expect(Math.sign(r.dot.x), `${label} (left/right)`).toBe(Math.sign(r.s[0]));
      checked.push(label);
    }
    console.log(checked.join('\n') || `${level}: no sample in front of the camera`);
    expect(checked.length, `${level} needs ${want} on-screen sample(s)`).toBeGreaterThanOrEqual(want);
  });
}
