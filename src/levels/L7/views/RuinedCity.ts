import { viewProbes } from '../../../presentation/ViewQa';
import { Color, Mesh, Vector3 } from 'three';
import { lightPalette, type LightToken } from '../../../data/lights';
import { float } from 'three/tsl';
import { TICKS_PER_SECOND } from '../../../core/maths';
import { footprint } from '../../../render/LightField';
import type { LevelViewHost } from '../../../render/levelView';
import { paint } from '../../../render/district/signCanvas';
import { DistrictDressing } from '../../../render/district/DistrictDressing';
import { l7Mouth } from '../data';
import { l7DepartureOf } from '../services';
import { l7StreetDamage } from '../layout';
import { hotSpots } from './accents';
import { fall, fireSky, lostProperty } from './embers';
import { civicSquare, collectionYard, shutter } from './pavements';
import { l7Bus } from '../corridor';
import { approach, corridor, roadSkin } from './evacuationRoad';
import { brokenGate, lookout, marker, serviceAnnex, shelter } from './watchPosts';

/** The name over the way in, and the same on the back of the arch. */
const northgate = { x: l7Mouth.x - 4.329, back: l7Mouth.x - 3.79, y: 5.977, z: 15.9, width: 4.212, height: 0.369 };
const platform = { x: l7Bus.x, z: l7Bus.z - 5.8 };
// Paired lamps on the relief coach fascia, travelling along the straight departure lane.
const fascia = { x: 4.65, y: 1.014, halfSpan: 0.957 };
const beamReachM = 8.6;
const lampColor = new Color(lightPalette.light_window_warm);
const beamDirection = new Vector3(1, -fascia.y / beamReachM, 0);
const rampWatches = [270, 239, 201, 163, 125, 99];
const roadOffset = 0.018;
const inland = Math.PI / 2;
const laneWidthM = 7;
const approachLights = [269, 235, 199, 160, 119, 97];
const shoreLights = [77, 38, 1, -35, -68];

function lantern(x: number, z: number, y: number, ground = 0, color: LightToken = 'light_window_warm') {
  return footprint(
    { type: 'point', color, intensity: 3.65, range: 7.8, position: [x, y, z], direction: [0, -1, 0], flicker: 'none' },
    ground,
  );
}

export class RuinedCity extends DistrictDressing {
  private readonly beamOrigin = new Vector3();
  private readonly headlamp = lantern(l7Bus.x, l7Bus.z, 2.45);
  private readonly cabin = lantern(l7Bus.x, l7Bus.z, 3.2, 0, 'light_led_white');
  private readonly lamps = [
    lantern(northgate.x - 0.9, northgate.z, 5.58, 3.9),
    lantern(l7Mouth.x + 1.6, l7Mouth.z, 5.13, 3.9),
    lantern(-73.6, 45.46, 2.7, 0, 'light_neon_green'),
    lantern(-70.5, 48.5, 3.8, 0, 'light_spark'),
    lantern(88.5, 33.25, 4.1, 0, 'light_spark'),
    lantern(platform.x, platform.z, 3.1, 0, 'light_fluorescent'),
  ];
  private readonly beams: ReturnType<typeof lookout>['illuminate'][] = [];
  constructor(private view: LevelViewHost) {
    super(view, 'night-exit');
    this.object.name = 'Northgate • evacuation';
    const district = view.districts()!,
      low = view.quality() === 'low';
    const height = (x: number, z: number) => district.world.groundHeight(x, z);
    this.backdrop(low);
    this.model(serviceAnnex(low), 82.66, -51, 0, 'whole');
    this.destruction(low, height);
    this.paving(
      'deck',
      paint(low ? 3072 : 6144, low ? 896 : 1792, approach),
      roadSkin(height, district.world.districts[0].layout.surfaces),
      {
        road: float(0.65),
        ashSweep: float(0.92),
      },
    );
    this.floor('concourse', paint(768, 384, shutter), l7Mouth.x + 1.39, l7Mouth.z, 11.24, 5.24, 3.92, 0, { ashSweep: float(0.97) });
    this.floor('civic', paint(low ? 896 : 1536, low ? 1356 : 2324, civicSquare), -17, 6.75, 38, 57.5, 0.058, 0, { ashSweep: float(0.78) });
    this.floor('collection', paint(512, 512, collectionYard), 75, -4, 10, 10, height(75, -4) + 0.063, 0);
    this.street('promenade', 0, 46, 170, 0, low, true);
    this.street('turn', 88.5, 37.25, 24.5, inland, low);
    this.street('north', 88.5, -19, 42, -inland, low);
    this.street('harbor', 3.5, -40, 177, 0, low);
    for (const x of [-58, 14, 50]) this.street('link' + x, x, 3, 79, inland, low, false, 5);
    this.street('west', -79, -2, 76, inland, low, false, 5.8);
    this.street('quay', 0, 60.9, 170, 0, low, false, 7.99);
    const { x, back, y, z, width, height: h } = northgate;
    for (const [at, yaw] of [
      [x, -inland],
      [back, inland],
    ])
      this.sign(
        paint(960, 156, c => marker(c, 'NORTHGATE', 'N')),
        at,
        y,
        z,
        width,
        h,
        yaw,
      );
    this.model(shelter(low), platform.x, platform.z, 0);
    this.sign(
      paint(960, 156, c => marker(c, 'EVAC COACH', '7', true)),
      platform.x,
      4.87,
      platform.z + 1.96,
      5.83,
      0.93,
      0,
    );

    for (const x of rampWatches) {
      const ground = height(x, 15);
      this.lamps.push(lantern(x, 13.15, ground + 3, ground, 'light_neon_blue'));
    }
    for (const x of shoreLights) this.lamps.push(lantern(x, 45.25, 4, 0, 'light_spark'));
    for (const x of approachLights) this.tower(x, height(x, 8), 1.6, low);
    for (const x of shoreLights) this.tower(x, 0, 36.5, low);
    for (const [x, z] of [
      [-84, -21],
      [-83, 11],
      [-84, 32],
      [86, -32],
      [88, -6],
      [88, 32],
      [-12, 27],
      [-30, -14],
      [17, 11],
      [57, 8],
    ]) {
      this.lamps.push(lantern(x, z, 2.4));
    }
  }
  private backdrop(low: boolean) {
    const street = __QA_HOOKS__ && !!viewProbes.figures && !!this.view.view.perspective;
    const panorama = paint(low ? 1536 : 3072, low ? 384 : 768, c => fireSky(c, street));
    this.sign(panorama, 219, 17, -31, 180, 48, 0, 'whole');
    this.sign(panorama, 12, 16, -85, 251, 48, 0, 'whole');
    this.sign(panorama, -106, 16, 6, 188, 48, inland, 'whole');
    if (street) this.object.traverse(o => {
      if (o instanceof Mesh) o.material.transparent = true;
    });
  }
  private destruction(low: boolean, height: (x: number, z: number) => number) {
    for (const [i, [x, z]] of l7StreetDamage.entries()) {
      const shoulder = z + (i % 2 ? 3.94 : -3.94);
      this.model(fall(x, shoulder, height, low), 0, 0, 0);
      const gate = brokenGate(low, height(x, shoulder), i % 2 ? 0.28 : -0.19);
      this.model(gate, x, shoulder, 0.39 + 0.23 * i);
    }
    for (const [x, z] of [...hotSpots, [-81, -17], [-81, 16], [-24, 22], [55, 9], [18, 10], [-33, -15], [-7, -23]]) {
      this.model(
        fall(x, z, (a, b) => height(a, b) + 0.038, low),
        0,
        0,
        0,
      );
    }
    for (const [x, z] of [
      [72, -7],
      [-71, 44],
      [-52, 51],
      [-31, 44],
      [-80, -30],
      [90, 32],
    ]) {
      this.model(lostProperty(x, z, low), 0, 0, 0);
    }
  }
  private street(id: string, x: number, z: number, length: number, yaw: number, low: boolean, coach = false, width = laneWidthM) {
    const scale = low ? 14 : 24;
    this.floor(
      id,
      paint(Math.round(length * scale), laneWidthM * scale, c => corridor(c, length, coach)),
      x,
      z,
      length,
      width,
      roadOffset,
      yaw,
      { road: float(0.55), ashSweep: float(0.88) },
    );
  }
  private tower(x: number, y: number, z: number, low: boolean) {
    const { s, illuminate } = lookout(x, y, z, 1, low);
    this.model(s, 0, 0, 0);
    this.beams.push(illuminate);
  }
  fieldLights() {
    const light = this.view.lighting();
    if (!light?.field.active) return;
    for (const lamp of this.lamps) light.field.push(lamp);
    const { world } = this.view;
    for (const sweep of this.beams) sweep(world.tick / TICKS_PER_SECOND, light, this.view.view.focus);
    const id = l7DepartureOf(world)?.state.busId;
    const bus = id && world.entities.get(id);
    if (bus) {
      const { x, z } = bus.transform;
      this.cabin.x = x;
      this.cabin.z = z;
      light.field.push(this.cabin);
      // A scripted journey may use an unpowered vehicle. Defer to the
      // vehicle lamps whenever the normal driving rig already lights it.
      if (this.view.vehicles()?.lit(bus.id)) return;
      this.headlamp.x = x + fascia.x + beamReachM * 0.39;
      this.headlamp.z = z;
      light.field.push(this.headlamp);
      if (Math.abs(this.view.view.focus.x - x) > beamReachM * 4) return;
      for (const offset of [-fascia.halfSpan, fascia.halfSpan]) {
        this.beamOrigin.set(x + fascia.x, fascia.y, z + offset);
        light.practicalEffects.pushBeam(this.beamOrigin, beamDirection, beamReachM, 21, lampColor);
      }
    }
  }
}
