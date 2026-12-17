import { attribute, cameraPosition, float, positionWorld } from 'three/tsl';
import { Mesh, RepeatWrapping } from 'three/webgpu';
import { crossing } from '../../../content/districts/crossing';
import { footprint, type FieldLight } from '../../../render/LightField';
import type { LevelViewHost } from '../../../render/levelView';
import { paint } from '../../../render/district/signCanvas';
import { DistrictDressing } from '../../../render/district/DistrictDressing';
import { l9Course } from '../data';
import { trainTuning } from '../driving/trainLoop';
import { roadway, railPose, deckHalfWidth } from './roadway';
import { land, furrows, margins } from './fieldwork';
import {
  gantry,
  marker,
  markerHeight,
  markers,
  legend,
  tower,
  serviceBay,
  spill,
  forkX,
  faceHeight,
  panelWidth,
  panelHeight,
  destinations,
} from './wayfinding';
import { revetment } from './revetment';
import { farmyards, serviceFront } from './farmyards';
import { feeders } from './feeders';
import { channelX, reflections, riverbanks, channel } from './creek';
import { surface } from './macadam';
import { railway, verge } from './switchback';
import { transfer, approach, shoulder, railApron, apronLength } from './transfer';

/** The three surfaces take their centre lines and night response from the
 * existing road. Shoulder reflectors sit clear of the line of travel. */
export class Crossing extends DistrictDressing {
  private readonly lights: FieldLight[] = [];
  constructor(
    private view: LevelViewHost,
    station?: { x: number; z: number },
  ) {
    super(view, 'crossing');
    const low = view.quality() === 'low',
      size = low ? 1024 : 2048;
    for (const pan of [false, true]) {
      const turf = paint(size / 2, size / 2, c => furrows(c, pan));
      turf.wrapS = turf.wrapT = RepeatWrapping;
      this.paving(pan ? 'badland' : 'meadow', turf, land(pan), { road: float(0.06) });
    }
    for (const tuft of margins(low, station)) this.model(tuft, 0, 0, 0, 'whole');
    this.model(revetment(low), 0, 0, 0, 'whole');
    const districts = view.districts()!.world.districts;
    for (const district of districts) {
      const remaining = district.decay.placements.filter(p => !district.decay.removed.includes(p.id));
      for (const bank of riverbanks(low, remaining)) this.model(bank, channelX, 0, 0, 'whole');
      for (const p of remaining) {
        const front = serviceFront(p);
        if (front?.fuel) this.sign(legend('AUTO SERVICE', '#992b22'), front.x, 3.514, front.z + 0.233, 3.86, 0.601, 0, 'whole');
      }
      for (const yard of farmyards(remaining, low)) this.model(yard, district.origin[0], district.origin[1], 0, 'whole');
      for (const span of feeders(remaining, low)) this.model(span, district.origin[0], district.origin[1], 0, 'whole');
    }
    const flow = paint(size / 4, size, reflections);
    flow.wrapT = RepeatWrapping;
    this.paving('creek', flow, channel());
    for (const [i, route] of crossing.routes.entries()) {
      const { id, points, width } = route,
        main = id === 'road';
      const map = paint(size, Math.round((size * width) / 72), c => surface(c, id));
      map.wrapS = RepeatWrapping;
      this.paving(id, map, roadway(route), { road: float(main ? 0.92 : 0.28) });
      for (const leg of [trainTuning.x0, trainTuning.x1]) {
        const { x, z, yaw } = railPose(route, leg);
        this.model(railway(route), x, z, yaw, 'whole');
        const forward = deckHalfWidth + apronLength / 2;
        const apron = paint(size / 2, size / 2, c => railApron(c, width));
        this.floor('rail-' + id + leg, apron, x + Math.cos(yaw) * forward, z - Math.sin(yaw) * forward, apronLength, width, 0.034, yaw, {
          road: float(0.42),
        });
      }
      for (let j = main ? 0 : 1; j < points.length - 2; j++) {
        this.model(verge(points[j], points[j + 1], width, 100 * i + j, low), 0, 0, 0, 'whole');
      }
    }
    this.floor('transfer', paint(size / 2, size, transfer), 457, 0, 32, 60, 0.036, 0, { road: float(0.6) });
    const bridge = l9Course.bridge,
      span = bridge.endX - bridge.x;
    this.floor('approach', paint(size / 2, size / 4, approach), bridge.x + span / 2, bridge.z, span, 2 * bridge.halfZ, 0.022, 0, {
      road: float(0.82),
    });
    for (const side of [-1, 1]) {
      const runoff = paint(size / 2, size / 8, shoulder);
      const rim = bridge.halfZ + 2;
      for (const bank of [-1, 1]) {
        const end = bank < 0 ? bridge.endX : channelX * 2 - bridge.endX;
        const length = bank < 0 ? span : 23;
        this.floor('shoulder' + side, runoff, end + (bank * length) / 2, rim * side, length, 4, 0.038, side > 0 ? 0 : Math.PI);
      }
    }
    this.wayfinding();
    for (const x of [446, 466])
      for (const z of [-12, 12]) {
        this.model(tower(), x, z, 0, 'whole');
        this.lights.push(
          footprint({
            type: 'point',
            color: x === 446 ? 'light_window_warm' : 'light_led_white',
            intensity: 2.98,
            range: 10.4,
            position: [x, 5.9, z],
            direction: [0, -1, 0],
            flicker: 'none',
            shadow: 'none',
          }),
        );
      }
  }
  private wayfinding() {
    const facing = -Math.PI / 2,
      offset = 0.106;
    // The APC can leave the asphalt. Keep the uprights outside the cab
    // and windscreen even on a direct drive through a support.
    const steel = this.view.materials!.shaded(attribute('color', 'vec3'));
    const cabClearance = 2.4;
    steel.maskNode = positionWorld.distance(cameraPosition).greaterThan(cabClearance);
    const frame = new Mesh(gantry().geometry(), steel);
    frame.position.x = forkX;
    frame.castShadow = frame.receiveShadow = true;
    frame.geometry.addEventListener('dispose', () => steel.dispose());
    this.object.add(frame);
    for (const [i, label] of destinations.entries()) {
      this.sign(
        legend(label, i === 1 ? '#92502a' : '#166356'),
        forkX - offset,
        faceHeight,
        (i - 1) * 5,
        panelWidth,
        panelHeight,
        facing,
        'whole',
      );
    }
    for (const [x, z, label, colour] of markers) {
      this.model(marker(), x, z, 0, 'whole');
      this.sign(legend(label, colour), x - offset, markerHeight, z, panelWidth, panelHeight, facing, 'whole');
    }
    this.model(serviceBay(), l9Course.repair.x, l9Course.repair.z, 0, 'whole');
    this.model(spill(), l9Course.tanker.x, l9Course.tanker.z, 0, 'whole');
  }
  fieldLights() {
    const field = this.view.lighting()?.field;
    if (!field?.active) return;
    const { x, z } = this.view.view.focus;
    for (const lamp of this.lights) if (Math.abs(lamp.x - x) < 39 && Math.abs(lamp.z - z) < 39) field.push(lamp);
  }
}
