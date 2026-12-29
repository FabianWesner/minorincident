import { mkdirSync, writeFileSync } from 'node:fs';
import { SceneSession, stopServer } from '../scenelab/session';
import type { SceneSpec } from '../../src/debug/scenelab/spec';

const backend = process.argv[2] === 'webgpu' ? 'webgpu' : 'webgl2';
const tier = process.argv[3] === 'low' ? 'low' : 'high';
const session = new SceneSession({ tier, backend, seed: 33, viewport: { width: 1440, height: 900 } });
const folder = 'test-results/nails/' + backend + '-' + tier;
mkdirSync(folder, { recursive: true });
function scene(zoom: number, bike: boolean): SceneSpec {
  return {
    name: bike ? 'Mounted handgun' : 'Nail stream',
    ground: 'asphalt',
    time: 'midday',
    dof: false,
    camera: { mode: 'game', target: bike ? 'hero' : [0, 0.9, 0], zoom },
    vehicles: bike ? [{ id: 'bike', asset: 'vehicle.motorbike', at: [0, 0] }] : [],
    actors: [
      {
        id: 'hero',
        kind: 'courier',
        at: bike ? [0.9, 0] : [-2.8, 2.8],
        yaw: bike ? 0 : 45,
        god: true,
        loadout: ['weapon.fire-axe', bike ? 'weapon.handgun' : 'weapon.nail-gun'],
      },
      {
        id: 'target',
        kind: 'infected',
        at: bike ? [13, -6] : [2.8, -2.8],
        state: 'idle',
        yaw: bike ? -155 : -135,
        archetype: 'infected.runner',
      },
      ...(bike ? [{ id: 'dog', kind: 'corgi' as const, at: [-1, 2] as [number, number] }] : []),
    ],
    script: bike
      ? [
          { frame: 1, actor: 'hero', do: { mountBike: 'bike' } },
          { frame: 39, actor: 'hero', do: { attack: 'target', seconds: 0.68, side: 'RIGHT', move: [1, 0] } },
        ]
      : [{ frame: 12, actor: 'hero', do: { attack: 'target', seconds: 0.52, side: 'RIGHT' } }],
  };
}
async function inspect() {
  return session.page.evaluate(() => {
    const { view, world: w } = window.__SCENE__!.game;
    const p = w.entities.get(1)!,
      v = view.vfx!;
    const snap = view.diagnostics().snapshot();
    const attachments = snap.actions?.attachments;
    const contacts = ['L', 'R'].map(side => {
      const grip = view.scene.getObjectByName('grip_' + side.toLowerCase());
      const socket = snap.character?.gunPose?.['weaponSocket' + side];
      if (!grip || !socket) return null;
      const pos = grip.getWorldPosition(grip.position.clone()).toArray();
      return { gap: Math.hypot(...pos.map((x, i) => x - socket[i])), pos, socket };
    });
    const held = attachments?.find(a => a.visible);
    const shot = v.shots.filter(s => s.sourceId === 1).at(-1);
    const age = shot ? w.tick - shot.tick : null;
    const muzzle = held?.muzzle;
    const gap = shot && muzzle ? Math.hypot(...muzzle.map((x, i) => x - shot.tracerStart[i])) : null;
    const events = w.events.events().filter(e => e.type === 'combat.attack' && e.sourceId === 1);
    const latest = events.at(-1);
    const aim = latest?.type === 'combat.attack' ? latest.direction : null;
    const e = w.requireInfected().active[0];
    const actual =
      view.renderer.selectedBackend === 'webgl' && view.renderer.domElement.getContext('webgl2') instanceof WebGL2RenderingContext
        ? 'webgl2'
        : view.renderer.selectedBackend;
    return {
      contacts,
      backend: actual,
      tick: w.tick,
      ride: p.riding,
      age,
      count: events.length,
      muzzle,
      gap,
      barrel: held?.barrel,
      aim,
      weapon: held?.actionId,
      nails: v.nails.mesh.count / 2,
      lodged: (v.motion.wounds.mesh.children[0] as import('three').InstancedMesh).count / 2,
      pinned: e?.combat?.statuses?.some(s => s.kind === 'pinned' && s.expires > w.tick),
      hp: e?.health.current,
      at: [p.transform.x, p.transform.z],
    };
  });
}
async function capture(zoom: number, bike: boolean) {
  const base = folder + '/' + zoom + '-' + (bike ? 'ride' : 'nails');
  await session.load(scene(zoom, bike));
  await session.ready();
  const data = [];
  for (let f = 1; f <= (bike ? 101 : 121); f++) {
    await session.step(1);
    const d = await inspect();
    data.push({ f, ...d });
    if (d.backend !== backend) throw Error('backend ' + d.backend);
    if (
      bike
        ? [35, 42, 90, 100].includes(f) || d.age === 0 || d.age === 1 || d.age === 3 || d.age === 9
        : [16, 22, 24, 27, 30, 35, 43, 59, 120].includes(f)
    ) {
      console.log(base, f, d.weapon, d.gap, d.nails, d.lodged);
      await session.page.screenshot({ path: base + '-' + f + '.jpg', type: 'jpeg', quality: 94 });
    }
  }
  writeFileSync(base + '.json', JSON.stringify(data));
  if (bike) {
    const shots = data.filter(v => v.age === 0);
    if (
      shots.length < 2 ||
      shots.some(
        v =>
          !v.ride ||
          v.weapon !== 'weapon.handgun' ||
          v.gap === null ||
          v.gap > 0.0001 ||
          !v.aim ||
          !v.barrel ||
          Math.hypot(v.barrel[0] - v.aim.x, v.barrel[2] - v.aim.z) > 0.001,
      )
    )
      throw Error('Rider muzzle drift');
    if (data.filter(v => v.f >= 35).some(v => !v.contacts[0] || v.contacts[0].gap > 0.01)) throw Error('Steering hand drift');
    if (data.at(-1)?.weapon || (data.at(-1)?.contacts[1]?.gap ?? 1) > 0.01) throw Error('Grip not restored');
    if (data.filter(v => v.age === 3 && v.barrel && v.barrel[1] > 0.1).length !== shots.length) throw Error('Missing recoil');
  } else {
    if (!data.some(v => v.nails >= 4) || !data.some(v => v.pinned && v.lodged >= 3)) throw Error('Missing nail contacts');
    if (data.at(-1)?.lodged) throw Error('Nails did not fade');
  }
}
try {
  await session.open();
  for (const zoom of process.argv[4] ? [Number(process.argv[4])] : [1, 1.5]) {
    await capture(zoom, true);
    await capture(zoom, false);
  }
  if (session.errors.length) throw Error(session.errors.join('\n'));
} finally {
  await session.close();
  stopServer();
}
