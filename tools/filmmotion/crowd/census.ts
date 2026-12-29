// How many figures a level has at its worst moment, from the native run of the game (read only, no browser):
//   node --import tsx tools/filmmotion/crowd/census.ts L6 [seed] [tick]  -> mi-pixar/crowd/L6-SEED.json
// With a tick it plays up to there and writes that moment as the game's own saved game, L6-SEED.resume.json, for crowd.mts.
// The camera is the game's follow camera at zoom 1 (default) and 1.5 (widest). A body behind a wall counts as on screen.
import { writeFileSync } from 'node:fs';
import { Frustum, Matrix4, PerspectiveCamera, Sphere, Vector3 } from 'three';
import '../../../src/levels/install';
import { runLevel, type RunnerLevel } from '../../sim-runner/levels';
import { cameraFraming } from '../../../src/data/cameraFraming';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../src/sim/world/types';

const level = process.argv[2] as RunnerLevel, seed = Number(process.argv[3] ?? 1);
const camera = new PerspectiveCamera(cameraFraming.fovDeg, 16 / 9, 0.1, 600), frustum = new Frustum(), m = new Matrix4(), s = new Sphere(new Vector3(), 0.9);
type Kind = 'still' | 'moving' | 'fighting' | 'falling' | 'corpse' | 'animal';
type Mix = Record<Kind, number>;
const none = (): Mix => ({ still: 0, moving: 0, fighting: 0, falling: 0, corpse: 0, animal: 0 });
const was = new Map<number, [number, number]>();
const states: Record<string, number> = {};
function kind(e: EntitySnapshot, tick: number): Kind {
  if (e.health.current <= 0 || e.corpse || (e.civilian?.state === 'finished' && !e.infected)) return (!e.corpse && tick - (e.infected?.deadAt ?? 0) < 90) || e.corpseThrown ? 'falling' : 'corpse';
  const state = e.infected?.state ?? e.civilian?.state ?? 'player';
  states[state] = (states[state] ?? 0) + 1;
  if (e.civilian?.pet || e.civilian?.enclosureAnimal) return 'animal';
  if (e.knockbackSlide || /stagger|down|knock|rise|rising|bitten|convert/.test(state)) return 'falling';
  if (/attack|grab|special/.test(state)) return 'fighting';
  const p = was.get(e.id);
  return p && Math.hypot(e.transform.x - p[0], e.transform.z - p[1]) > 0.02 ? 'moving' : 'still';
}
const total = (a: Mix) => a.still + a.moving + a.fighting + a.falling + a.corpse + a.animal, living = (a: Mix) => total(a) - a.corpse;
interface Top { n: number; tick: number; mix: Mix; roles?: Record<string, number>; bodies?: unknown[] }
const top: Record<string, Top> = {};
const keep = (name: string, n: number, tick: number, mix: Mix, more?: () => Partial<Top>) => {
  if (n > (top[name]?.n ?? 0)) top[name] = { n, tick, mix: { ...mix }, ...more?.() };
};
let ticks = 0;
function look(world: SimWorld) {
  ticks++;
  if (world.tick % 10) return;
  const me = world.entities.get(1);
  if (!me) return;
  // In a car the lens follows the car.
  const eye = (world.entities.get(world.systems.vehicles?.active ?? 1) ?? me).transform;
  const all = none(), on: Record<string, EntitySnapshot[]> = { '1': [], '1.5': [] }, mixes: Record<string, Mix> = { '1': none(), '1.5': none() }, kinds = new Map<number, Kind>();
  const people = [...world.entities.iterate()].filter(e => e.health && (e.id === 1 || e.infected || e.civilian || e.companion) && !e.hidden && !e.infected?.hidden && !e.pendingAdmission?.hidden && (e.civilian?.state !== 'infected' || e.infected));
  for (const e of people) { const k = kind(e, world.tick); kinds.set(e.id, k); all[k]++; }
  for (const zoom of ['1', '1.5']) {
    const target = new Vector3(eye.x, eye.y, eye.z);
    camera.position.copy(target).add(new Vector3().setFromSphericalCoords(cameraFraming.radiusM * Number(zoom), cameraFraming.polar, Math.PI / 4));
    camera.lookAt(target); camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const e of people) {
      s.center.set(e.transform.x, e.transform.y + 0.2, e.transform.z);
      if (frustum.intersectsSphere(s)) { on[zoom].push(e); mixes[zoom][kinds.get(e.id)!]++; }
    }
    const list = () => ({
      roles: on[zoom].reduce<Record<string, number>>((r, e) => { const k = e.civilian && !e.infected ? 'civilian' : e.id === 1 ? 'player' : e.archetype ?? '?'; r[k] = (r[k] ?? 0) + 1; return r; }, {}),
      bodies: on[zoom].map(e => ({ kind: kinds.get(e.id), x: +(e.transform.x - eye.x).toFixed(2), z: +(e.transform.z - eye.z).toFixed(2), role: e.archetype, state: e.infected?.state ?? e.civilian?.state })),
    });
    keep(`screen ${zoom}`, total(mixes[zoom]), world.tick, mixes[zoom], list);
    keep(`screen ${zoom} living`, living(mixes[zoom]), world.tick, mixes[zoom], list);
  }
  keep('all', total(all), world.tick, all);
  keep('all living', living(all), world.tick, all);
  for (const e of people) was.set(e.id, [e.transform.x, e.transform.z]);
}
const t0 = Date.now(), out = `/Users/wesner/Workspace/mi-pixar/crowd/${level}-${seed}`, stop = Number(process.argv[4] ?? 0);
if (stop) {
  const at = (world: SimWorld) => {
    if (world.tick < stop) return;
    writeFileSync(out + '.resume.json', JSON.stringify(world.systems.missions!.saveResume()));
    console.log(level, 'saved at tick', world.tick);
    process.exit(0);
  };
  await runLevel(level, 'complete', seed, undefined, 'auto', undefined, undefined, 0, { onTick: at });
  throw Error(`${level} ended before tick ${stop}`);
}
const report = await runLevel(level, 'complete', seed, undefined, 'auto', undefined, undefined, 0, { onTick: look });
writeFileSync(out + '.json', JSON.stringify({ level, seed, outcome: report.outcome, seconds: Math.round(ticks / 60), top, states }));
console.log(level, report.outcome, Math.round(ticks / 60) + ' s played', Math.round((Date.now() - t0) / 1000) + ' s taken');
for (const [name, t] of Object.entries(top)) console.log(name.padEnd(18), String(t.n).padStart(4), 'tick', t.tick, JSON.stringify(t.mix), t.roles ? JSON.stringify(t.roles) : '');
console.log(JSON.stringify(states));
