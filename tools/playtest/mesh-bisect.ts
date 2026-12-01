import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import type { Page } from 'playwright';

/** PLAYTEST_MESH_BISECT=1 (l4-weapon-litter): with the clock paused, hide each scene subtree in turn and count the screen pixels
 * it owns; descend into the biggest owners until single draw objects remain. Writes `<capture>.bisect.json` and a frame per
 * leaf so a stray look (e.g. floor litter) can be traced to its mesh, geometry and material. */
export async function meshBisect(page: Page, out: string, stem: string): Promise<void> {
  // RoutineProps call census over ~1 s of live frames: placements per begin(), and how many came from a shot muzzle solve.
  const census = await page.evaluate(async () => {
    let props: { begin(): void; place(...a: unknown[]): void } | undefined, crowd: { shotMuzzle(...a: unknown[]): unknown } | undefined;
    (window.__SCENE__ as unknown as { game: { view: { scene: import('three').Object3D } } }).game.view.scene.traverse(o => {
      if (o.name === 'morning-props') props = o as unknown as typeof props;
      if (typeof (o as unknown as { shotMuzzle?: unknown }).shotMuzzle === 'function') crowd = o as unknown as typeof crowd;
    });
    if (!props || !crowd) return null;
    let inShot = false,
      shots = 0;
    const shotMuzzle = crowd.shotMuzzle;
    crowd.shotMuzzle = function (...a: unknown[]) {
      inShot = true;
      shots++;
      try {
        return shotMuzzle.apply(this, a);
      } finally {
        inShot = false;
      }
    };
    const frames: { places: number; fromShot: number }[] = [];
    let cur = { places: 0, fromShot: 0 };
    const begin = props.begin,
      place = props.place;
    props.begin = function () {
      frames.push(cur);
      cur = { places: 0, fromShot: 0 };
      return begin.call(this);
    };
    props.place = function (...a: unknown[]) {
      cur.places++;
      if (inShot) cur.fromShot++;
      return place.apply(this, a);
    };
    await new Promise(r => setTimeout(r, 1500));
    props.begin = begin;
    props.place = place;
    crowd.shotMuzzle = shotMuzzle;
    return { shots, frames: frames.slice(1) };
  });
  // Barricade entities whose InteractionView object lacks the barricade parts (an id reused from another entity throws every frame).
  const barricades = await page.evaluate(() => {
    const g = (
      window.__SCENE__ as unknown as {
        game: {
          world: {
            entities: {
              iterate(): Iterable<{
                id: number;
                archetype: string;
                barricade?: { slot: { groupId?: string } };
                transform: { x: number; z: number };
              }>;
            };
          };
          view: { scene: import('three').Object3D };
        };
      }
    ).game;
    let view: { objects: Map<number, import('three').Object3D> } | undefined;
    g.view.scene.traverse(o => {
      if (
        (o as unknown as { objects?: unknown; ensure?: unknown }).ensure &&
        (o as unknown as { objects?: unknown }).objects instanceof Map
      )
        view = o as unknown as typeof view;
    });
    return [...g.world.entities.iterate()]
      .filter(e => e.barricade)
      .map(e => {
        const o = view?.objects.get(e.id);
        return {
          id: e.id,
          archetype: e.archetype,
          group: e.barricade!.slot.groupId,
          at: [e.transform.x, e.transform.z],
          object: o
            ? { name: o.name, ghost: !!o.getObjectByName('slot-ghost'), children: o.children.map(c => c.name || c.type).slice(0, 6) }
            : null,
        };
      });
  });
  writeFileSync(join(out, `${stem}.census.json`), JSON.stringify({ census, barricades }));
  if (process.env.PLAYTEST_MESH_BISECT_WALK === '0') return;
  const paused = await page.evaluate(() => {
    const g = (window.__SCENE__ as unknown as { game: { clock: { paused: boolean; pause(): void } } }).game;
    const was = g.clock.paused;
    g.clock.pause();
    return was;
  });
  // A paused game does not render: drive view.update like Game.capture does.
  const frame = () =>
    page.evaluate(async () => {
      const g = (window.__SCENE__ as unknown as { game: { view: { update(alpha: number): void } } }).game;
      for (let i = 0; i < 2; i++) {
        await new Promise(r => requestAnimationFrame(r));
        g.view.update(1);
      }
    });
  const shot = async () => {
    await frame();
    return PNG.sync.read(await page.screenshot({ type: 'png' }));
  };
  const diff = (a: PNG, b: PNG) => {
    let n = 0;
    for (let i = 0; i < a.data.length; i += 4)
      if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 30) n++;
    return n;
  };
  type Node = { path: string; type: string; name: string; children: number; draw?: Record<string, unknown> };
  const list = (path: string) =>
    page.evaluate(path => {
      const w = window as unknown as {
        __SCENE__: { game: { view: { scene: import('three').Object3D } } };
        __bisect?: Map<string, import('three').Object3D>;
      };
      const map = (w.__bisect ??= new Map<string, import('three').Object3D>());
      const root: import('three').Object3D = path ? map.get(path)! : w.__SCENE__.game.view.scene;
      return root.children
        .filter(c => c.visible)
        .map((c, i) => {
          const key = `${path}/${i}`;
          map.set(key, c);
          const m = c as unknown as {
            isMesh?: boolean;
            geometry?: import('three').BufferGeometry;
            material?: { type: string; name: string; uuid: string } | { type: string; name: string }[];
            count?: number;
            instanceMatrix?: { count: number };
            userData: Record<string, unknown>;
          };
          const g = m.geometry;
          const draw = g
            ? {
                geometry: g.name,
                geometryUuid: g.uuid,
                vertices: g.getAttribute('position')?.count,
                indices: g.index?.count,
                attributes: Object.keys(g.attributes),
                material: Array.isArray(m.material)
                  ? m.material.map(x => `${x.type}:${x.name}`)
                  : `${m.material?.type}:${m.material?.name}`,
                count: m.count,
                capacity: m.instanceMatrix?.count,
                userData: Object.keys(m.userData),
                bbox: g.boundingBox && [g.boundingBox.min.toArray(), g.boundingBox.max.toArray()],
              }
            : undefined;
          return { path: key, type: c.type, name: c.name, children: c.children.length, draw };
        });
    }, path) as Promise<Node[]>;
  // CPU instance positions of the weapon batches, projected to the screen (overlay them on the frame).
  const weapons = await page.evaluate(() => {
    const g = (
      window.__SCENE__ as unknown as {
        game: {
          world: {
            tick: number;
            entities: Map<number, { transform: { x: number; y: number; z: number } }> & {
              get(id: number): { transform: { x: number; y: number; z: number } } | undefined;
            };
          };
          view: { scene: import('three').Object3D; camera: import('three').Camera };
        };
      }
    ).game;
    const out: Record<string, unknown> = { tick: g.world.tick, courier: g.world.entities.get(1)?.transform };
    const v = { x: 0, y: 0, z: 0 } as import('three').Vector3;
    g.view.scene.traverse(o => {
      const m = o as unknown as { name: string; count: number; instanceMatrix?: { array: Float32Array } };
      if (!m.instanceMatrix || !/^wpn\./.test(m.name)) return;
      const pts: number[][] = [];
      for (let i = 0; i < m.count; i++) {
        const a = m.instanceMatrix.array;
        const p = (o.position.clone() as import('three').Vector3).set(a[i * 16 + 12], a[i * 16 + 13], a[i * 16 + 14]);
        const w = p.clone();
        p.project(g.view.camera);
        pts.push([
          +w.x.toFixed(2),
          +w.y.toFixed(2),
          +w.z.toFixed(2),
          +(((p.x + 1) / 2) * innerWidth).toFixed(0),
          +(((1 - p.y) / 2) * innerHeight).toFixed(0),
        ]);
      }
      out[`${m.name}#${o.uuid.slice(0, 6)}`] = { count: m.count, parent: o.parent?.name, pts };
      void v;
    });
    return out;
  });
  writeFileSync(join(out, `${stem}.weapons.json`), JSON.stringify(weapons));
  const base = await shot(),
    found: (Node & { pixels: number })[] = [];
  const measure = async (node: Node) => {
    // Detach rather than hide: views rewrite `visible` every frame, never the parent link.
    await page.evaluate(p => {
      const o = (window as unknown as { __bisect: Map<string, import('three').Object3D> }).__bisect.get(p)!;
      const parent = o.parent!;
      o.userData.__bisectAt = [parent, parent.children.indexOf(o)];
      parent.children.splice(parent.children.indexOf(o), 1);
    }, node.path);
    const png = await shot();
    await page.evaluate(p => {
      const o = (window as unknown as { __bisect: Map<string, import('three').Object3D> }).__bisect.get(p)!;
      const [parent, at] = o.userData.__bisectAt as [import('three').Object3D, number];
      parent.children.splice(at, 0, o);
      delete o.userData.__bisectAt;
    }, node.path);
    return { pixels: diff(base, png), png };
  };
  const walk = async (path: string, depth: number) => {
    const nodes = await list(path),
      scored: (Node & { pixels: number })[] = [];
    for (const node of nodes) {
      const { pixels } = await measure(node);
      if (pixels > 50) scored.push({ ...node, pixels });
    }
    scored.sort((a, b) => b.pixels - a.pixels);
    for (const node of scored.slice(0, 6)) {
      found.push(node);
      if (node.children && depth < 6) await walk(node.path, depth + 1);
      else {
        const { png } = await measure(node);
        writeFileSync(join(out, `${stem}-hide${node.path.replace(/\//g, '_')}.png`), PNG.sync.write(png));
      }
    }
  };
  try {
    await walk('', 0);
  } finally {
    if (!paused) await page.evaluate(() => (window.__SCENE__ as unknown as { game: { clock: { resume(): void } } }).game.clock.resume());
  }
  writeFileSync(join(out, `${stem}.bisect.json`), JSON.stringify(found, null, 1));
}
