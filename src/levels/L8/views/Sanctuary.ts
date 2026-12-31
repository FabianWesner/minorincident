import { l8Of } from '../access';
import { smallRoom } from '../../../render/View';
import { crossings, waterHeight } from '../shallows';
import { ShallowWater } from '../../../render/vfx/ShallowWater';
import { Box3, CircleGeometry, Color, MathUtils } from 'three';
import { uv, vec3 } from 'three/tsl';
import { lightPalette } from '../../../data/lights';
import type { Lighting } from '../../../render/Lighting';
import { palette } from '../../../data/palette';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { footprint, type FieldLight } from '../../../render/LightField';
import { paint } from '../../../render/district/signCanvas';
import { DistrictDressing } from '../../../render/district/DistrictDressing';
import { l8BossArenas, type L8BossId } from '../data/bosses';
import { marketBrick, publicWalks, road, tiled, turf } from './paths';
import { banks, rosette } from './planting';
import { basin, basinHeight } from './basins';
import { compass, depot, marker } from './trail';
import { house, kiosk, moat, placard, wall } from './pavilions';

const side = Math.PI / 2;
const lanternRangeM = 7.69;
const fieldExtentM = 39;
const moonHoldTicks = 6;
const moonDriftM = 0.68;
const moonAngle = MathUtils.degToRad(56);
const moonBearing = MathUtils.degToRad(134);
const coolBounce = new Color(palette.tealDark);
const sky = new Color(lightPalette.light_spark);

// Reflections move only through the open centre of the water. Keep
// the bank, pale warning marks and roof shadows steady.
function lagoonGlints(rig: Lighting) {
  const local = uv().sub(0.5);
  const shore = local.length().smoothstep(0.17, 0.3).oneMinus();
  const swell = local.y.mul(115).add(rig.clock.mul(1.63)).sin();
  const gleam = local.x.mul(41).add(swell).sin().smoothstep(0.49, 1);
  const wave = local.y.mul(368).add(local.x.mul(37).sin()).sub(rig.clock.mul(1.47)).sin();
  return vec3(0.22, 0.75, 0.86).mul(shore.mul(gleam).mul(wave.smoothstep(0.78, 1)).mul(0.36));
}
// Keep the full angled frame, stone feet and kiosk eaves outside both
// the fixed railings and the closed keeper doors. Lights follow each anchor.
const signs: [string, number, number, number, number][] = [
  ['ZOO', 0, -4.57, 69.04, 0.89],
  ['TRAIL', 0, 18.72, 46.25, 0.97],
  ['LAGOON', 1, -5.8, -15.86, 0.42],
  ['LIONS', 2, -44.07, -36.03, 1.05],
  ['MONKEYS', 3, -25.92, 14.65, side],
  ['ZEBRAS', 4, 43.72, 27.87, 0.91],
  ['GORILLA', 5, 54.3, -15.95, 0.38],
  ['ELEPHANT', 6, 88.52, 41.18, 0.73],
  ['EXIT', 0, 106.98, 75.47, 0.38],
];
const stalls: [number, number, number][] = [
  [-8.339, 71.819, 0.98],
  [18.23, 55.44, side],
  [17.44, -4.93, 0.23],
  [-28.61, -4.612, 0.51],
  [34.92, 22.77, 0.1],
  [90.32, 15.46, side],
];
const pools: Record<L8BossId, number> = {
  flamingo: 1.9,
  lion: 2.24,
  monkey: 2.08,
  zebra: 1.61,
  gorilla: 3.32,
  elephant: 2.48,
};

function glow(x: number, z: number, warm: boolean, power: number, range: number) {
  return footprint({
    type: 'point',
    color: warm ? 'light_window_warm' : 'light_led_white',
    intensity: power,
    range,
    position: [x, range * 0.51, z],
    direction: [0, -1, 0],
    flicker: 'none',
    shadow: 'none',
  });
}

export class Sanctuary extends DistrictDressing implements LevelView {
  private readonly water: ShallowWater;
  private moon?: { x: number; z: number; tick: number };
  private readonly lamps: FieldLight[] = [];

  constructor(private view: LevelViewHost) {
    super(view, 'zoo');
    this.object.name = 'Night trail';
    const low = view.quality() === 'low';
    this.water = new ShallowWater(view, waterHeight, low, [-76, -48, 76, 48]);
    this.object.add(this.water.object);
    this.ground(low);
    this.perimeter();
    this.enclosures(low);
    this.wayfinding(low);
    // Always track the courier and preserve manual zoom through the gates.
  }

  private ground(low: boolean) {
    const size = low ? 512 : 1024;
    const district = this.view.districts()!.world.districts[0];
    const { paving, street, trim } = publicWalks(district.layout.surfaces);
    this.floor('meadow', turf(size), 0, 0, 300, 240, 0.003, 0);
    this.paving('esplanade', tiled(size, marketBrick), paving);
    this.paving('outer', tiled(size, road), street);
    this.model(trim, 0, 0, 0);
    this.floor(
      'tickets',
      paint(size, size, c => compass(c, true)),
      0,
      68.12,
      8,
      8,
      0.154,
      0,
    );
    this.floor(
      'compass',
      paint(size, size, c => compass(c)),
      0,
      0,
      23.98,
      23.98,
      0.159,
      0,
    );
    this.floor('service', paint(size / 2, size, depot), 96, 72, 8, 12, 0.163, 0);
  }

  private perimeter() {
    for (const c of this.view.districts()!.world.districts[0].layout.colliders) {
      if (!c.id.startsWith('zoo-wall-')) continue;
      const { min, max } = c.aabb;
      const width = max[0] - min[0],
        depth = max[2] - min[2];
      this.model(wall(Math.max(width, depth)), (max[0] + min[0]) * 0.5, (max[2] + min[2]) * 0.5, width > depth ? 0 : side);
    }
  }

  private enclosures(low: boolean) {
    const size = low ? 768 : 1280;
    const rig = this.view.lighting();
    for (const { id, centre } of l8BossArenas) {
      // The charge goal is on the south apron, 11 m from the centre.
      const x = centre.x,
        z = id === 'elephant' ? 53 : centre.z;
      this.floor(
        id,
        paint(size, size, c => basin(c, id)),
        x,
        z,
        28,
        28,
        id === 'gorilla' ? 0.157 : basinHeight,
        0,
        id === 'flamingo' && rig ? { glow: lagoonGlints(rig) } : undefined,
      );
      const planting = banks(id, low);
      if (id === 'flamingo') {
        for (const { assetId, position } of this.view.districts()!.world.districts[0].layout.placements) {
          if (assetId === 'prop.zoo-reeds') rosette(planting[0], position[0] - x, position[1] + 0.18, position[2] - z, 0.84);
        }
      }
      for (const bank of planting) this.model(bank, x, z, 0);
      const power = pools[id];
      this.lamps.push(glow(x + 2.8, z + 1.24, false, power * 0.52, 12.5));
      for (const k of [-1, 1]) {
        this.lamps.push(glow(x + 9.84 * k, z - 6.46 * k, true, power * 1.83, 10.15));
        this.lamps.push(glow(x - 3.85 * k, z - 5.351 * k, k === 1, power, 11.347));
      }
    }
    // Raised boards follow the gaps between inner and outer keeper gates.
    for (const [x, z, yaw] of crossings) {
      this.model(moat(low), x, z, yaw);
      for (const k of [-1, 1]) this.lamps.push(glow(x + 4.728 * k * Math.sin(yaw), z + 4.728 * k * Math.cos(yaw), true, 1.816, 5.982));
    }
    // Cool skylights break the long dark bands between timber rafters.
    for (const x of [54, 64]) {
      const shaft = glow(x, -32, false, 4.7, 9.5);
      this.lamps.push(shaft);
    }
    this.model(house(low), 57, -45.6, 0);
    // A worn earth patch with a broken margin in the old stockyard.
    const yard = new CircleGeometry(1, 64);
    const rim = yard.attributes.position;
    for (let i = 1; i < rim.count; i++) {
      const t = ((i - 1) * Math.PI) / 32;
      const r = 0.92 + 0.046 * Math.sin(5 * t) + 0.032 * Math.sin(13 * t);
      rim.setXY(i, rim.getX(i) * r, rim.getY(i) * r);
    }
    const patch = this.paving(
      'stockyard',
      paint(size, size, c => basin(c, 'elephant')),
      yard,
    );
    patch.scale.set(21.39, 19.38, 1);
    patch.rotation.x = -Math.PI / 2;
    patch.position.set(-60, 0.054, 32);
  }

  private wayfinding(low: boolean) {
    for (const [text, number, x, z, yaw] of signs) {
      this.model(placard(low, text === 'ZOO' || text === 'LIONS'), x, z, yaw);
      this.sign(
        paint(640, 316, c => marker(c, text, number)),
        x + 0.176 * Math.sin(yaw),
        1.612,
        z + 0.176 * Math.cos(yaw),
        2.773,
        1.362,
        yaw,
      );
      this.lamps.push(glow(x, z, true, 2.964, lanternRangeM));
    }
    for (const [x, z, yaw] of stalls) {
      this.model(kiosk(low), x, z, yaw);
      this.lamps.push(glow(x + Math.sin(yaw) * 1.81, z + Math.cos(yaw) * 1.81, true, 3.55, lanternRangeM));
    }
    // A cold line across the public walk gives way to alternating yard lights.
    for (const [x, z] of [
      [0, 70],
      [12, 64],
      [24, 48],
      [24, 24],
      [10, 1],
      [57, -40],
      [81, 36],
      [95, 72],
      [108, 66],
    ]) {
      this.lamps.push(glow(x, z, false, 2.81, 9.8));
    }
    for (const [x, z] of [
      [87, 40],
      [103, 63],
      [91, 72],
      [9.53, 65],
      [24, 28],
      [26.91, 12],
      [-0.37, -4],
      [-14, -32],
      [-28, -32],
      [-56, -14],
      [-23, 8],
      [9, 20],
      [60, -7],
      [78, -32],
      [96, -25],
      [96, -3],
      [95, 70],
      [114, 80],
    ])
      this.lamps.push(glow(x, z, true, 2.77, 9.3));
  }

  fieldLights() {
    const field = this.view.lighting()?.field;
    if (!field?.active) return;
    const { x, z } = this.view.view.focus,
      zoo = l8Of(this.view.world.systems.missions)?.state,
      // As they drive away the lamps go out one by one, the farthest first.
      dark = zoo?.departureFrom ? zoo.departureFrom.z - 75 + ((this.view.world.tick - zoo.chaseAt) / 60) * 32 : -Infinity;
    for (const light of this.lamps) if (light.z > dark && Math.abs(light.x - x) < fieldExtentM && Math.abs(light.z - z) < fieldExtentM) field.push(light);
  }

  lighting() {
    const rig = this.view.lighting();
    if (!rig) return;
    const { values, nodes } = rig.look;
    // In the plaza a large escort casts into the same stationary moon map.
    // The local lights, hand lamp, and contact shadows still move every frame.
    const { x, z } = this.view.view.focus;
    const tick = this.view.world.tick,
      shadow = rig.sun.shadow;
    const previous = this.moon;
    if (!shadow.autoUpdate || !shadow.map) this.moon = undefined;
    else if (
      previous &&
      tick >= previous.tick &&
      tick - previous.tick < moonHoldTicks &&
      Math.hypot(x - previous.x, z - previous.z) < moonDriftM
    ) {
      shadow.needsUpdate = shadow.autoUpdate = false;
    } else this.moon = { x, z, tick };
    rig.direction.value.setFromSphericalCoords(1, moonAngle, moonBearing);
    rig.color.value.set(lightPalette.light_moon).lerp(sky, 0.17);
    rig.sun.color.copy(rig.color.value);
    rig.intensity.value = rig.sun.intensity = 1.06;
    rig.heroRim.value = 0.59;
    rig.rimColor.value.set(palette.windowGlow);
    rig.skyAmbient.value.set(values.skyAmbient).lerp(sky, 0.11);
    rig.groundAmbient.value.set(palette.hairCopper).lerp(coolBounce, 0.46);
    nodes.gradeShadow.value.set(palette.tealDark).lerp(sky, 0.06);
    nodes.gradeHighlight.value.set(palette.mustardLight).lerp(sky, 0.32);
    nodes.gradeContrast.value = 1.22;
    nodes.gradeSaturation.value = 1.107;
    nodes.hazeAmount.value = 0.048;
  }

  camera() {
    const { view, world } = this.view;
    if (!view.streetPreview) return;
    const { x, z } = world.entities.get(1)!.transform;
    // Keep the boom under the climbing frames and out of the crowns in the pens.
    view.setStreet(l8BossArenas.some(a => Math.hypot(x - a.centre.x, z - a.centre.z) < a.radius + 2) ? smallRoom : 0);
    // The kiosks are painted scenery. Their rotated eaves have no walk blockers.
    const stall = stalls.find(([u, v]) => Math.hypot(x - u, z - v) < 8);
    if (!stall) {
      view.streetTrim = undefined;
      return;
    }
    const [u, v] = stall;
    const trim = (view.streetTrim ??= new Box3());
    trim.min.set(u - 2.85, 0, v - 2.85);
    trim.max.set(u + 2.85, 3.6, v + 2.85);
  }

  update(alpha: number) {
    this.water.update(alpha);
  }

  override dispose() {
    this.view.view.streetTrim = undefined;
    this.water.dispose();
    super.dispose();
  }
}
