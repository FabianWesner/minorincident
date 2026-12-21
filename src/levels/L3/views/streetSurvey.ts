import { Mesh, type BufferGeometry, type Object3D } from 'three/webgpu';
import { color, mix, positionWorld, vec2 } from 'three/tsl';
import { noise } from '../../../render/SurfaceDetail';
import type { DistrictLayout } from '../../../content/districts/types';
import { palette } from '../../../data/palette';
import type { DistrictArtBuild } from '../../../render/districtArt';
import { Sculpt } from '../../../render/props/Sculpt';
import { freight } from './freightYard';

type Rect = { west: number; east: number; north: number; south: number };
const deck = { half: 6, edge: 2.31, height: 5.703, paint: 5.719 };
const asphaltTop = 0.012;
const footpathTop = 0.13;
const corners = [-1, 1];
const roadSkin = 0.004;

// Traffic clears interrupted wheel paths while ash gathers along kerbs.
// Use the same asphalt and surface response as the rest of the district.
function wheelPaths({ materials, ownedMaterials }: DistrictArtBuild) {
  const grit = noise(positionWorld.xz.mul(2.6));
  const lane = positionWorld.z.add(grit.mul(0.13)).div(3.4).fract().sub(0.5).abs();
  const tyres = lane.sub(0.246).abs().smoothstep(0.029, 0.112).oneMinus();
  const clearing = noise(positionWorld.xz.mul(vec2(0.18, 0.79)));
  const sweep = clearing.mul(0.33).add(0.42).add(tyres.mul(0.24));
  const surface = materials.sweptAsphalt(sweep);
  ownedMaterials.push(surface);
  return surface;
}

/** Rebuild the street meshes on the exported survey, keeping the loader's
 * material slots, ground samples, shadow flags and district transforms. */
export function streetSurvey(scene: Object3D, build: DistrictArtBuild) {
  const { district, materials, ownedMaterials } = build;
  const remove: Mesh[] = [];
  const owned: BufferGeometry[] = [];
  const slots = new Map<string, Mesh[]>();
  scene.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const key = node.name.startsWith('pal_') ? node.name : node.parent?.name;
    if (!key) return;
    const list = slots.get(key);
    if (list) list.push(node);
    else slots.set(key, [node]);
  });
  // Other wear layers have no road geometry.
  if (!slots.has('pal_asphalt')) return owned;
  const surfaces = roadBeds(district.layout);
  for (const [name, meshes] of slots) {
    const part = surfaces.get(name);
    if (!part) {
      // The former wall, planting, security steel and foundation batches
      // are rebuilt separately from colliders. Markers stay in the source.
      remove.push(...meshes);
      continue;
    }
    const mesh = meshes[0];
    mesh.position.setScalar(0);
    mesh.quaternion.identity();
    mesh.scale.setScalar(1);
    mesh.geometry = part.geometry();
    mesh.name = name;
    if (name === 'pal_asphalt') mesh.material = wheelPaths(build);
    owned.push(mesh.geometry);
    remove.push(...meshes.slice(1));
  }
  for (const mesh of remove) mesh.removeFromParent();
  // The six-metre strip from the bank to the west map boundary runs
  // under the bridge. Use the same render phase as the wind in the trees.
  const west = Math.min(...district.layout.bounds.map(p => p[0]));
  const bank = district.layout.colliders.find(c => c.id.split(':')[1] === 'parapet');
  if (bank) {
    const east = bank.aabb.min[0];
    const zs = district.layout.bounds.map(p => p[1]),
      lo = Math.min(...zs),
      hi = Math.max(...zs);
    const river = new Sculpt();
    river.box(palette.denim, [(east + west) / 2, -0.019, (hi + lo) / 2], [east - west, 0.05, hi - lo]);
    const p = positionWorld.xz;
    const phase = materials.wind;
    const swell = noise(p.mul(vec2(0.96, 4.7)).add(vec2(phase.mul(0.144), phase.mul(0.451))));
    const crests = noise(p.mul(vec2(2.36, 17)).sub(vec2(phase.mul(0.099), phase.mul(0.642))));
    const flecks = crests.mul(0.46).add(swell.mul(0.79)).smoothstep(0.867, 1.14);
    const shade = mix(color(palette.navySeam), color(palette.tealLight), swell.mul(0.7));
    const water = materials.shaded(mix(shade, color(palette.khakiLight), flecks));
    const mesh = new Mesh(river.geometry(), water);
    mesh.receiveShadow = true;
    scene.add(mesh);
    owned.push(mesh.geometry);
    ownedMaterials.push(water);
  }
  return owned;
}

function roadBeds(layout: DistrictLayout) {
  const asphalt = new Sculpt(),
    paths = new Sculpt(),
    alleys = new Sculpt();
  const white = new Sculpt(),
    gold = new Sculpt(),
    drain = new Sculpt(),
    lawn = new Sculpt();
  const roads: Rect[] = [];
  for (const { surface, polygon, height } of layout.surfaces) {
    const xs = polygon.map(p => p[0]),
      zs = polygon.map(p => p[1]);
    const west = Math.min(...xs),
      east = Math.max(...xs),
      north = Math.min(...zs),
      south = Math.max(...zs);
    const x = (east + west) / 2,
      z = (south + north) / 2,
      w = east - west,
      d = south - north;
    if (surface === 'grass') {
      lawn.box(palette.grass, [x, -0.15, z], [w, 0.3, d]);
    } else if (surface === 'tile' && height && height <= footpathTop) {
      // Raised strips and the shorter links between garden stairs and the street.
      paths.box(palette.sidewalk, [x, height / 2, z], [w, height, d]);
      if (height === footpathTop) {
        const length = Math.max(w, d);
        const along = w > d;
        const lip = 0.124;
        for (const side of corners) {
          const edge = side * (Math.min(w, d) / 2 - lip / 2);
          paths.box(
            palette.sidewalk,
            [x + (along ? 0 : edge), height, z + (along ? edge : 0)],
            along ? [length, 0.019, lip] : [lip, 0.019, length],
          );
        }
      }
    } else if (surface === 'asphalt') {
      roads.push({ west, east, north, south });
      const top = w > d ? asphaltTop : asphaltTop - roadSkin;
      asphalt.box(palette.asphalt, [x, top / 2, z], [w, top, d]);
    } else if (surface === 'gravel' && height) {
      alleys.box(palette.uiDark, [x, height / 2, z], [w, height, d]);
    }
  }
  // The truck apron and the highway service lane are outside the road graph.
  asphalt.box(palette.asphalt, [-138, 0.006, 12.25], [20, 0.012, 15.5]);
  asphalt.box(palette.asphalt, [170, 0.006, 0], [84, 0.012, 8]);
  stripe(roads, white, drain, gold);
  highway(asphalt, white, gold);
  return new Map([
    ['pal_grass', lawn],
    ['pal_asphalt', asphalt],
    ['pal_sidewalk', paths],
    ['pal_uiDark', alleys],
    ['pal_picketWhite', white],
    ['pal_schoolBusYellow', gold],
    ['pal_denim', drain],
  ]);
}

function stripe(roads: Rect[], white: Sculpt, drain: Sculpt, gold: Sculpt) {
  const horizontals = roads.filter(r => r.east - r.west > r.south - r.north);
  const verticals = roads.filter(r => !horizontals.includes(r));
  const stopDistance = 3.35,
    zebraOffset = 4.6;
  for (const r of roads) {
    const along = horizontals.includes(r);
    const start = along ? r.west : r.north,
      end = along ? r.east : r.south;
    const axis = along ? (r.south + r.north) / 2 : (r.west + r.east) / 2;
    const width = along ? r.south - r.north : r.east - r.west;
    const cross = along ? verticals : horizontals;
    const junctions = cross.map(t => (along ? (t.west + t.east) / 2 : (t.south + t.north) / 2));
    function line(s: Sculpt, at: number, offset: number, length: number, thickness: number) {
      const centre = axis + offset;
      s.box(
        palette.picketWhite,
        along ? [at, 0.0165, centre] : [centre, 0.0165, at],
        along ? [length, 0.008, thickness] : [thickness, 0.008, length],
      );
    }
    for (let at = start + 2; at < end - 1; at += 4) {
      if (junctions.every(j => Math.abs(at - j) > 5.9)) line(white, at, 0, 1.56, 0.104);
    }
    for (let at = start + 0.75; at < end - 0.5; at += 1.5) {
      if (junctions.some(j => Math.abs(at - j) < stopDistance)) continue;
      for (const side of corners) {
        line(drain, at, side * (width / 2 - 0.121), 1.473, 0.201);
        if (at - start < 3 || at > end - 3) line(gold, at, side * (width / 2 - 0.317), 1.422, 0.089);
      }
    }
    if (!along) continue;
    for (const j of junctions) {
      if (j + zebraOffset + 0.7 > end) continue;
      line(white, j + stopDistance, 0, 0.224, width - 0.532);
      const n = Math.floor(width / 0.78);
      for (let i = 0; i < n; i++) line(white, j + zebraOffset, (i - (n - 1) / 2) * 0.758, 1.25, 0.408);
    }
  }
}

/** Deck and the flared joins where the two helical approaches meet it. */
function highway(asphalt: Sculpt, white: Sculpt, gold: Sculpt) {
  const x = freight.x;
  asphalt.box(palette.asphalt, [x, deck.height - 0.25, 0], [2 * deck.half, 0.5, 2 * deck.edge]);
  for (const side of corners) {
    const at = x + side * deck.half;
    // Keep a small overlap beneath each kit seam. Wind both tops upward.
    const top = deck.height - 0.001;
    asphalt.sheet(
      palette.asphalt,
      [
        [
          [at - 0.05 * side, top, 0],
          [at + 0.05 * side, top, 0],
        ],
        [
          [at - 0.05 * side, top, -side * 1.55],
          [at + 1.85 * side, top, -side * 1.55],
        ],
        [
          [at - 0.05 * side, top, -side * 2.35],
          [at + 1.97 * side, top, -side * 1.76],
        ],
      ],
      [1, 1, 1],
    );
    white.box(palette.picketWhite, [x, deck.paint, side * 2.137], [deck.half * 2, 0.009, 0.098]);
    // The shallow bottom lips share the same 14 risers as the survey.
    for (let i = 0; i < 14; i++) {
      const h = (i + 1) * 0.05;
      asphalt.box(palette.asphalt, [x + side * (34.2 - i * 0.3), h / 2, 0], [0.31, h, 4.62]);
    }
  }
  for (let i = 0; i < 8; i++) gold.box(palette.schoolBusYellow, [x + (i - 3.5) * 1.043, deck.paint, 0], [0.56, 0.008, 0.078]);
}
