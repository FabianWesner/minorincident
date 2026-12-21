import { existsSync, readFileSync } from 'node:fs';
import { BufferGeometry, Float32BufferAttribute, Mesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'meshoptimizer';
import { float } from 'three/tsl';
import type { DistrictLayout, Point } from '../../src/content/districts/types';
import { crossing } from '../../src/content/districts/crossing';
import { crossingCrash, farBankRoad } from '../../src/content/districts/crossingCrash';
import { streetSurvey } from '../../src/levels/L3/views/streetSurvey';
import { civicSquare } from '../../src/levels/L4/views/art';
import { levelFourPresentation } from '../../src/levels/L4/presentation';
import { fairStageArt, afterSiege } from '../../src/levels/L5/views/stageDressing';
import { levelFivePresentation } from '../../src/levels/L5/presentation';
import { l8BossArenas } from '../../src/levels/L8/data/bosses';
import { publicWalks } from '../../src/levels/L8/views/paths';
import { basinHeight } from '../../src/levels/L8/views/basins';
import { l9Course } from '../../src/levels/L9/data';
import { land } from '../../src/levels/L9/views/fieldwork';
import { deckHalfWidth, railPose, roadway } from '../../src/levels/L9/views/roadway';
import { apronLength } from '../../src/levels/L9/views/transfer';
import { trainTuning } from '../../src/levels/L9/driving/trainLoop';
import { cureEvacuationLane, cureMotorPads } from '../../src/levels/L10/vignettes';
import { removeLakeWall } from '../../src/levels/L7/views/lakeWall';

/** One rendered ground triangle (horizontal or sloped) with a world-space height query. */
interface Face {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  cx: number;
  cy: number;
  cz: number;
  minY: number;
  maxY: number;
}
const CELL = 2;
const areaMin = 0.1; // m² projected footprint: skips daisies, paint flecks, papers and other tiny ground decor.
export class RenderGround {
  private readonly faces: Face[] = [];
  private readonly cells = new Map<number, number[]>();
  private static key(x: number, z: number): number {
    return (x + 32768) * 65536 + (z + 32768);
  }
  private addFace(f: Face): void {
    const id = this.faces.length;
    this.faces.push(f);
    const minX = Math.min(f.ax, f.bx, f.cx),
      maxX = Math.max(f.ax, f.bx, f.cx),
      minZ = Math.min(f.az, f.bz, f.cz),
      maxZ = Math.max(f.az, f.bz, f.cz);
    for (let x = Math.floor(minX / CELL); x <= Math.floor(maxX / CELL); x++)
      for (let z = Math.floor(minZ / CELL); z <= Math.floor(maxZ / CELL); z++) {
        const k = RenderGround.key(x, z),
          list = this.cells.get(k);
        if (list) list.push(id);
        else this.cells.set(k, [id]);
      }
  }
  /** Add one rendered mesh (world matrix already current). Only faces with ≥1 m² footprint are ground. */
  addMesh(mesh: Mesh): void {
    const position = mesh.geometry.getAttribute('position'),
      index = mesh.geometry.index,
      count = index ? index.count : position.count,
      v = [new Vector3(), new Vector3(), new Vector3()];
    for (let i = 0; i + 2 < count; i += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld);
      const ax = v[0].x,
        az = v[0].z,
        bx = v[1].x,
        bz = v[1].z,
        cx = v[2].x,
        cz = v[2].z;
      if (Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) / 2 < areaMin) continue;
      const ay = v[0].y,
        by = v[1].y,
        cy = v[2].y;
      this.addFace({ ax, ay, az, bx, by, bz, cx, cy, cz, minY: Math.min(ay, by, cy), maxY: Math.max(ay, by, cy) });
    }
  }
  /** Highest rendered ground at (x, z) with height <= ceiling; null where nothing is drawn. */
  height(x: number, z: number, ceiling = Infinity): number | null {
    const list = this.cells.get(RenderGround.key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!list) return null;
    let best: number | null = null;
    for (const id of list) {
      const f = this.faces[id];
      if (f.minY > ceiling) continue;
      if (x < Math.min(f.ax, f.bx, f.cx) - 1e-5 || x > Math.max(f.ax, f.bx, f.cx) + 1e-5) continue;
      if (z < Math.min(f.az, f.bz, f.cz) - 1e-5 || z > Math.max(f.az, f.bz, f.cz) + 1e-5) continue;
      const d = (f.bz - f.cz) * (f.ax - f.cx) + (f.cx - f.bx) * (f.az - f.cz);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((f.bz - f.cz) * (x - f.cx) + (f.cx - f.bx) * (z - f.cz)) / d,
        v = ((f.cz - f.az) * (x - f.cx) + (f.ax - f.cx) * (z - f.cz)) / d;
      if (u < -1e-4 || v < -1e-4 || 1 - u - v < -1e-4) continue;
      const y = u * f.ay + v * f.by + (1 - u - v) * f.cy;
      if (y <= ceiling && (best === null || y > best)) best = y;
    }
    return best;
  }
  addGeometry(geometry: BufferGeometry, origin: [number, number] = [0, 0]): void {
    const object = new Mesh(geometry);
    object.position.set(origin[0], 0, origin[1]);
    object.updateMatrixWorld(true);
    this.addMesh(object);
  }
  addRect(cx: number, cz: number, w: number, d: number, y: number, yaw = 0, origin: [number, number] = [0, 0]): void {
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      corners: Point[] = [
        [-w / 2, -d / 2],
        [w / 2, -d / 2],
        [w / 2, d / 2],
        [-w / 2, d / 2],
      ].map(([dx, dz]) => [origin[0] + cx + dx * c + dz * s, origin[1] + cz - dx * s + dz * c]);
    this.addPolygon(corners, y);
  }
  addPolygon(points: readonly Point[], y: number): void {
    // Ground polygons are convex rectangles/ellipses: fan triangulation keeps each face large.
    const pos: number[] = [],
      idx: number[] = [];
    for (const [x, z] of points) pos.push(x, y, z);
    for (let i = 1; i + 1 < points.length; i++) idx.push(0, i, i + 1);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(pos, 3));
    geometry.setIndex(idx);
    geometry.computeVertexNormals();
    this.addGeometry(geometry);
  }
  addSurface(surface: { polygon: readonly Point[]; height?: number }, origin: [number, number]): void {
    this.addPolygon(
      surface.polygon.map(([x, z]): Point => [x + origin[0], z + origin[1]]),
      surface.height ?? 0,
    );
  }
}

const cache = new Map<string, Promise<RenderGround>>();
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
type ArtWorld = { level?: { presentation?: unknown } };
const stubMaterials = {
  fromVertexColors: () => ({}),
  sweptAsphalt: () => ({}),
  shaded: () => ({}),
  wind: float(0),
};


/** Add the opaque floor/paving overlays and view-only ground that district art/views draw over the baked layout. */
function addRenderedOverlays(ground: RenderGround, layout: DistrictLayout, level: string, origin: [number, number]): void {
  // View-only pavements the district views draw at their authored heights.
  const floor = (cx: number, cz: number, w: number, d: number, y: number, yaw = 0) => ground.addRect(cx, cz, w, d, y, yaw, origin);
  const id = layout.district;
  if (id === 'D-GROVE') {
    if (level === 'L1') {
      floor(22.932, 39.625, 4.328, 2.95, 0.254);
      floor(-78.65, 41.6, 8.405, 6.25, 0.534, Math.PI / 2);
      floor(-73.375, 42.5, 11.6, 3.95, 0.404, Math.PI / 2);
      for (const z of [15.76 + 6.12, 15.76 - 6.12]) floor(-72.168, z, 4.166, 4.278, 0.284);
    } else if (level === 'L2') {
      floor(-47.167, -40.12, 9.546, 13.221, 0.009);
      floor(-48.7925, -37.05, 6.4, 3.1, 0.057);
      floor(-78.65, 41.6, 8.405, 6.25, 0.534, Math.PI / 2);
      floor(-73.375, 42.5, 11.6, 3.95, 0.404, Math.PI / 2);
      floor(-68.06, 39.65, 17.13, 6.28, 0.009, Math.PI / 2);
      floor(-72.699, 15.76, 7.398, 18.72, 0.192);
      floor(-56.32, -35.487, 9.444, 4.173, 0.009);
    }
  } else if (id === 'D-CORRIDOR' && level === 'L3') {
    floor(-135, -12.25, 14, 15.5, 0.059);
    floor(-153.2, 0, 9.8, 4.84, 0.025);
    for (const x of [-90, -15, 85]) {
      floor(x, 13, 3, 21, 0.059);
      floor(x, -12.5, 3, 20, 0.059);
    }
    floor(193.5, -19.55, 37, 17.9, 0.024);
    floor(175, 17, 42, 4.86, 0.022);
    floor(173.5, 0, 76, 20.86, 0.022);
    floor(225, 0, 24, 7.96, 0.059);
    for (const side of [-1, 1]) floor(225, side * 8.9, 24, 9.8, 0.024);
  } else if (id === 'D-FAIR') {
    if (level === 'L4' || level === 'L5') floor(-17, 6.75, 38, 57.5, 0.058);
    if (level === 'L7') {
      floor(250.61, 15.9, 11.24, 5.24, 0.92);
      floor(-17, 6.75, 38, 57.5, 0.058);
      floor(75, -4, 10, 10, 0.063);
      floor(0, 46, 170, 7, 0.018);
      floor(88.5, 37.25, 24.5, 7, 0.018, Math.PI / 2);
      floor(88.5, -19, 42, 7, 0.018, -Math.PI / 2);
      floor(3.5, -40, 177, 7, 0.018);
      for (const x of [-58, 14, 50]) floor(x, 3, 79, 5, 0.018, Math.PI / 2);
      floor(-79, -2, 76, 5.8, 0.018, Math.PI / 2);
      floor(0, 60.9, 170, 7.99, 0.018);
    }
  } else if (id === 'D-SUBWAY' && level === 'L6') {
    floor(0, -8, 30, 20, 0.613);
    floor(0, 7, 60, 10, 0.614);
    floor(273, 15, 30, 30, 3.913);
    floor(247.7, 15.9, 3.396, 7.596, 0.619);
  } else if (id === 'D-ZOO' && level === 'L8') {
    floor(0, 0, 300, 240, 0.003);
    const walks = publicWalks(layout.surfaces);
    ground.addGeometry(walks.paving, origin);
    ground.addGeometry(walks.street, origin);
    for (const { id: name, centre } of l8BossArenas)
      floor(centre.x, name === 'elephant' ? 53 : centre.z, 28, 28, name === 'gorilla' ? 0.157 : basinHeight);
    floor(0, 68.12, 8, 8, 0.154);
    floor(0, 0, 23.98, 23.98, 0.159);
    floor(96, 72, 8, 12, 0.163);
    // Worn earth patch in the old stockyard (a scaled, wavering circle).
    const patch: Point[] = [];
    for (let i = 1; i <= 64; i++) {
      const t = ((i - 1) * Math.PI) / 32,
        r = 0.92 + 0.046 * Math.sin(5 * t) + 0.032 * Math.sin(13 * t);
      patch.push([origin[0] - 60 + Math.cos(t) * r * 21.39, origin[1] + 32 + Math.sin(t) * r * 19.38]);
    }
    ground.addPolygon(patch, 0.054);
  } else if ((id === 'D-CROSSING' && level === 'L9') || (id === 'D-CURE' && level === 'L10')) {
    if (level === 'L9') {
      ground.addGeometry(land(false), origin);
      ground.addGeometry(land(true), origin);
      for (const route of crossing.routes) ground.addGeometry(roadway(route), origin);
      for (const route of crossing.routes)
        for (const leg of [trainTuning.x0, trainTuning.x1]) {
          const { x, z, yaw } = railPose(route, leg),
            forward = deckHalfWidth + apronLength / 2;
          floor(x + Math.cos(yaw) * forward, z - Math.sin(yaw) * forward, apronLength, route.width, 0.029, yaw);
        }
      const bridge = l9Course.bridge,
        span = bridge.endX - bridge.x;
      floor(457, 0, 32, 60, 0.029);
      floor(bridge.x + span / 2, bridge.z, span, 2 * bridge.halfZ, 0.022);
      for (const side of [-1, 1]) floor(bridge.endX - span / 2, (bridge.halfZ + 2) * side, span, 4, 0.028, side > 0 ? 0 : Math.PI);
    } else {
      // CureRoad service paving and the hangar floor (roads and fields stay below 5 mm over the sim datum).
      for (const s of [...cureEvacuationLane(layout.placements), ...cureMotorPads(layout.placements)])
        ground.addSurface(s, origin);
      floor(1057, 66, 35, 26, 0.017); // research hangar floor
      floor(762, 78.5, 13, 2.8, 0.015); // bus bay
    }
    // Shared crossing crash site drawn on both levels.
    const lip = crossingCrash.gully.x + crossingCrash.gully.half;
    for (const side of [-1, 1]) floor(lip + 11.5, 8 * side, 23, 4, 0.028, side > 0 ? 0 : Math.PI);
    ground.addRect((lip + farBankRoad.toX) / 2, 0, farBankRoad.toX - lip, farBankRoad.width, farBankRoad.height, 0, origin);
  }
}

/** The rendered ground of a district (baked layout GLB tiers + district-art replacements + view-only ground). */
export function renderedGround(
  layout: DistrictLayout,
  tier: number,
  origin: [number, number] = [0, 0],
  level = '',
): Promise<RenderGround> {
  const key = `${layout.district}:${level}:${tier}:${layout.geometryHash}:${origin.join(',')}`;
  let pending = cache.get(key);
  if (!pending) {
    pending = (async () => {
      await MeshoptDecoder.ready;
      const ground = new RenderGround();
      // Every authored raised surface exists on the sim and, except the district-art buildings, also as a drawn top.
      for (const surface of layout.surfaces) if (surface.height !== undefined) ground.addSurface(surface, origin);
      const art =
        layout.district === 'D-CORRIDOR' && level === 'L3'
          ? (meshes: Mesh[], scene: import('three').Object3D) =>
              streetSurvey(scene, {
                district: { layout } as never,
                materials: stubMaterials as never,
                ownedMaterials: [],
                world: {} as never,
                foliage: {} as never,
                keep: () => {},
              })
          : layout.district === 'D-FAIR' && (level === 'L4' || level === 'L5')
            ? (meshes: Mesh[], scene: import('three').Object3D) => {
                const art = civicSquare(fairStageArt, afterSiege);
                art.bakedLayout!(scene, {
                  district: { layout } as never,
                  materials: stubMaterials as never,
                  ownedMaterials: [],
                  world: { level: { presentation: level === 'L4' ? levelFourPresentation : levelFivePresentation } } as ArtWorld,
                  foliage: {} as never,
                  keep: () => {},
                } as never);
              }
            : undefined;
      if (layout.district !== 'D-ZOO') {
        const loadArt = async (path: string, at: [number, number] = origin) => {
          if (!existsSync(path)) return;
          const buf = readFileSync(path);
          const scene = (await loader.parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '')).scene;
          scene.position.set(at[0], 0, at[1]);
          const meshes: Mesh[] = [];
          scene.traverse(node => {
            if (node instanceof Mesh) meshes.push(node);
          });
          art?.(meshes, scene);
          if (layout.district === 'D-FAIR' && level === 'L7')
            removeLakeWall(
              scene,
              layout,
              layout.colliders.filter(c => c.id.startsWith('dressing:lake-wall:')).map(c => c.id),
            );
          scene.updateMatrixWorld(true);
          scene.traverse(node => {
            if (node instanceof Mesh && node.parent) ground.addMesh(node);
          });
        };
        if (layout.terrainChunks?.length) {
          for (const chunk of layout.terrainChunks)
            await loadArt(`public/assets/layouts/${layout.district}.chunks/${chunk.id}.glb`, [
              origin[0] + chunk.origin[0],
              origin[1] + chunk.origin[1],
            ]);
        } else await loadArt(`public/assets/layouts/${layout.district}.base.glb`);
        const maxTier = Math.max(5, ...layout.layers.map(layer => layer.tier));
        for (let t = 1; t <= Math.min(maxTier, tier); t++) await loadArt(`public/assets/layouts/${layout.district}.w${t}.glb`);
      }
      addRenderedOverlays(ground, layout, level, origin);
      return ground;
    })();
    cache.set(key, pending);
  }
  return pending;
}
