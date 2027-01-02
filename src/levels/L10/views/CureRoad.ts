import { postWindows } from './postWindows';
import { crossingCrash } from '../../../content/districts/crossingCrash';
import type { Placement } from '../../../content/districts/types';
import { float } from 'three/tsl';
import { RepeatWrapping } from 'three/webgpu';
import { groundDepth } from '../../../render/GroundLayers';
import { footprint, type FieldLight } from '../../../render/LightField';
import type { LevelViewHost } from '../../../render/levelView';
import { paint } from '../../../render/district/signCanvas';
import { DistrictDressing } from '../../../render/district/DistrictDressing';
import { cureHangar } from '../data/story';
import { shoulderM } from '../streets';
import { cure } from '../district';
import { blendMargin, fieldRepeatM } from './fieldMargins';
import { asphalt, field, furrows, tilledSoil, verge, serviceApron, type Plot } from './fields';
import { roadPrint, sections, serviceYards } from './roadPrint';
import { airlock, intake, motorPad, pipeRack, serviceBays } from './plant';
import { boards, gateMarkings, sheaves, towerLamps } from './harvest';
import { bay, boardingLane } from './busBay';
import { lab, marshalling, plantWidthM } from './labFloor';

const soils: Plot[] = ['barley', 'orchard', 'barley', 'cordon', 'lawn', 'cinders', 'salvage'];
const halfTileM = fieldRepeatM / 2,
  shoulderLayer = 3,
  asphaltLayer = 5;

export class CureRoad extends DistrictDressing {
  private readonly lights: FieldLight[] = [];
  constructor(private view: LevelViewHost) {
    super(view, 'cure');
    const district = view.districts()!.world.districts[0],
      low = view.quality() === 'low',
      size = low ? 1024 : 2048;
    const [[west, north], , [east, south]] = cure.bounds;
    const maps = new Map<Plot, ReturnType<typeof paint>>();
    const repeatZ = (south - north) / fieldRepeatM;
    const centreZ = (north + south) / 2;
    for (const [i, kind] of soils.entries()) {
      const x0 = i ? cure.regions[i].envelope[0][0] : west;
      const x1 = cure.regions[i + 1]?.envelope[0][0] ?? east;
      if (!maps.has(kind))
        maps.set(
          kind,
          paint(size / 2, size / 2, c => field(c, kind)),
        );
      const map = maps.get(kind)!.clone();
      map.wrapS = map.wrapT = RepeatWrapping;
      // The first field starts at the crash-site gully's far lip: the river runs below grade west of it (CrossingSite).
      const start = i ? x0 + halfTileM : Math.max(x0, crossingCrash.gully.x + crossingCrash.gully.half);
      const end = x1 === east ? east : x1 - halfTileM;
      map.repeat.set((end - start) / fieldRepeatM, repeatZ);
      map.offset.x = (start - x0) / fieldRepeatM;
      map.needsUpdate = true;
      this.floor(kind + i, map, (start + end) / 2, centreZ, end - start, south - north, 0, 0);
      if (!i) continue;
      const previous = maps.get(soils[i - 1])!;
      const left = i === 1 ? west : cure.regions[i - 1].envelope[0][0];
      const margin = paint(size / 2, size / 2, c => blendMargin(c, previous.image, map.image, x0 - left));
      margin.wrapT = RepeatWrapping;
      margin.repeat.y = repeatZ;
      this.floor('margin' + i, margin, x0, centreZ, fieldRepeatM, south - north, 0, 0);
    }
    const soil = this.paving('drills', paint(320, 320, tilledSoil), furrows(district.decay.placements));
    groundDepth(soil.material, 1);
    const roads = sections(district.layout);
    const yards = serviceYards(district.decay.placements);
    this.roadside(district.decay.placements);
    const paths = [...roads, ...yards];
    for (let x = west; x < cure.regions[6].envelope[0][0]; x += cure.chunkSize) this.model(sheaves(paths, x, low), 0, 0, 0, 'whole');
    const surfaces = [
      { id: 'shoulder', recipe: verge, spans: roads, layer: shoulderLayer, depthPx: 0.26, yM: 0.001, widenM: shoulderM, lift: 0 },
      { id: 'service', recipe: asphalt, spans: roads, layer: asphaltLayer, depthPx: 1 / 6, yM: 0.004, widenM: 0, lift: 1 },
      { id: 'aprons', recipe: serviceApron, spans: yards, layer: 2, depthPx: 0.38, yM: 0.0004, widenM: 0, lift: 0.12 },
    ];
    for (const { id, recipe, spans, layer, depthPx, yM, widenM, lift } of surfaces) {
      const map = paint(size, Math.round(size * depthPx), recipe);
      map.wrapS = RepeatWrapping;
      const surface = this.paving(id, map, roadPrint(spans, yM, widenM), { road: float(lift) });
      groundDepth(surface.material, layer);
    }
    this.floor('bus-bay', paint(size / 2, size / 8, boardingLane), bay.x, bay.z, bay.width, bay.depth, 0.015, 0, { road: float(0.35) });
    const wreck = crossingCrash.wreck;
    this.lamp(wreck.x - 1, wreck.z - 1.8, true, 6.3, 10);
    this.lamp(bay.x, bay.z - 2, true, 4.7, 8.3);
    const h = cureHangar,
      [x, z] = cure.anchors['cure-console'];
    this.model(airlock(low), h.entrance.x, h.entrance.z, 0, true);
    const northRackHalfM = 3.4,
      southRackHalfM = 10.5,
      rackOffsetM = 10.78;
    for (const side of [-1, 1]) this.model(pipeRack(low, northRackHalfM), h.centre.x + side * 7.1, h.centre.z - rackOffsetM, 0, true);
    this.model(pipeRack(low, southRackHalfM), h.centre.x, h.centre.z + rackOffsetM, Math.PI, true);
    this.floor(
      'research',
      paint(size, Math.round((size * 26) / 35), lab),
      h.centre.x,
      h.centre.z,
      h.max.x - h.min.x,
      h.max.z - h.min.z,
      0.017,
      0,
    );
    this.floor('marshalling', paint(size, size, marshalling), x, z, plantWidthM, plantWidthM, 0.016, 0, { road: float(0.73) });
    const [inletX, inletZ] = cure.anchors['cure-install'];
    this.model(intake(low), inletX + 2.1, inletZ, -Math.PI / 2, true);
    this.lamp(inletX - 0.5, inletZ, true, 7.8, 10.4);
    this.lamp(x - 2, z, false, 4.4, 8.5);
    this.lamp(x - 8, z - 6, true, 4.6, 10.2);
    for (const p of [h.canister, h.terminal, h.entrance]) this.lamp(p.x - 1.6, p.z, p === h.entrance, 2.4, 8.2);
    for (const side of [-1, 1]) {
      this.lamp(x + side * 13.9, z - 2.8, true, 2.42, 8.8);
      this.lamp(x + side * 2.7, z + 13.9, false, 2.61, 8.6);
    }
  }
  private roadside(placements: readonly Placement[]) {
    const pad = paint(384, 512, serviceBays);
    for (const {
      id,
      assetId,
      position: [x, , z],
      decay,
      yaw,
    } of placements) {
      if (assetId === 'bld.cure-motor-shelter') {
        // The scaled research hangar reuses this shelter model on the lab floor: do not paint a full-size service pad over it.
        if (id === 'l10-hangar-shell') continue;
        this.floor('motor-pad', pad, x, z, motorPad.width, motorPad.depth, motorPad.height, yaw);
        const canopyLipM = 3.4;
        this.lamp(x + canopyLipM * Math.cos(yaw), z - canopyLipM * Math.sin(yaw), false, 4, 7);
      }
      if (assetId === 'bld.cure-security-post') this.model(postWindows(), x, z, yaw, true);
      if (assetId === 'prop.l10-quarantine-gantry') this.model(gateMarkings(), x, z, yaw, 'whole');
      if (assetId === 'kit.guard-tower') {
        this.model(towerLamps(), x, z, yaw, 'whole');
        this.lamp(x, z, false, 8.2, 10.5);
      }
      if (decay && (assetId === 'veh.military-truck' || assetId === 'veh.tank' || assetId === 'veh.evac-bus')) {
        const bonnetM = 2.2;
        this.lamp(x + bonnetM * Math.cos(yaw), z - bonnetM * Math.sin(yaw), true, assetId === 'veh.tank' ? 2.4 : 9, 7.8);
      }
      const house = assetId === 'bld.farm-house-ruin';
      if (!house && assetId !== 'bld.farm-barn-ruin') continue;
      this.model(boards(house, decay === 'burned'), x, z, yaw, 'whole');
      const sillM = house ? 3.9 : 4.4;
      this.lamp(x + sillM * Math.sin(yaw), z + sillM * Math.cos(yaw), true, 4.2, 8.5);
    }
  }
  private lamp(x: number, z: number, warm: boolean, power: number, range: number) {
    this.lights.push(
      footprint({
        type: 'point',
        color: warm ? 'light_window_warm' : 'light_led_white',
        intensity: power,
        range,
        position: [x, range * 0.52, z],
        direction: [0, -1, 0],
        flicker: 'none',
        shadow: 'none',
      }),
    );
  }
  update() {
    this.object.visible = !this.view.districts()?.overview;
  }
  override dispose() {
    super.dispose();
  }
  fieldLights() {
    const field = this.view.lighting()?.field;
    if (!field?.active || !this.object.visible) return;
    const { x, z } = this.view.view.focus;
    for (const lamp of this.lights) if (Math.abs(lamp.x - x) < 39 && Math.abs(lamp.z - z) < 39) field.push(lamp);
  }
}
