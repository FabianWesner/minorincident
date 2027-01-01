import { cameraPosition, color, mix, normalView, positionWorld, vec3 } from 'three/tsl';
import { palette, type PaletteToken } from '../../../data/palette';
import { treatmentDecks } from './camp';
import { ShelterBeds } from './shelter';
import { footprint, type FieldLight } from '../../../render/LightField';
import { seeThrough } from '../../../render/SeeThrough';
import type { LevelViewHost } from '../../../render/levelView';
import { paint } from '../../../render/district/signCanvas';
import { DistrictDressing } from '../../../render/district/DistrictDressing';
import { recesses, milepost } from './ironwork';
import { guideLights, sectorAt, sectorGuides } from './guideLights';
import { l6 } from '../data';
import { type Material, Mesh, PlaneGeometry } from 'three/webgpu';
import { carriageCentres, marker, saloon, siding, sidingZ } from './siding';
import { mosaic, dial, itinerary, lightbox } from './platformArt';
import { gateDoor, pumpAccess, ticketCounter, fareScreen, stationTile, board, glazed, suspension } from './subwayTile';
import { deckHeight, asphalt, frontage, viaduct, northgate, overpass, shops, skyline } from './nightStreet';
import { l6Camps } from '../decor';

function pool(
  x: number,
  z: number,
  color: 'light_window_warm' | 'light_siren_red' | 'light_fluorescent' | 'light_neon_blue',
  intensity: number,
  range: number,
  flicker: 'fluorescent' | 'damaged' | 'none' = 'none',
) {
  return footprint({
    type: 'point',
    color,
    intensity,
    range,
    shadow: 'none',
    flicker,
    position: [x, 2.4, z],
    direction: [0, -1, 0],
  });
}

/** Practical light groups for the same two circuits as the hatches.
 * Shelter lanterns stay on battery. The shaft stays dark between refuges. */
export function stationLights() {
  const mains: FieldLight[] = [],
    emergency: FieldLight[] = [],
    battery: FieldLight[] = [],
    street: FieldLight[] = [];
  for (const x of carriageCentres) {
    mains.push(pool(x, sidingZ - 2.45, 'light_window_warm', 4.1, 6));
    for (const d of [-4, 4]) mains.push(pool(x + d, sidingZ - 2.4, 'light_neon_blue', 3.64, 4.4));
  }
  for (const gate of l6.gates) {
    for (const z of [12.4, 17.6]) battery.push(pool(gate - 1.7, z, 'light_window_warm', 3.78, 4.4));
  }
  for (const x of [261, 269, 277, 285]) {
    street.push(pool(x, 1, 'light_window_warm', 5.38, 6.5));
    street.push(pool(x, 29, 'light_neon_blue', 5.86, 6.21));
  }
  street.push(pool(281, 21, 'light_window_warm', 6.9, 6.95, 'damaged'), pool(282, 8, 'light_siren_red', 7.9, 7, 'damaged'));
  for (let x = -24; x <= 24; x += 6) {
    for (const z of x >= -12 && x <= 12 ? [-12, -5, 2, 9] : [9])
      mains.push(
        pool(
          x,
          z,
          z === 9 || z === 2 ? 'light_neon_blue' : z === -5 ? 'light_fluorescent' : 'light_window_warm',
          z === 9 ? 4.65 : 3.25,
          5.94,
          'fluorescent',
        ),
      );
    emergency.push(pool(x, 11.3, 'light_siren_red', 2.7, 4.2, 'damaged'));
    if (Math.abs(x) <= 12) emergency.push(pool(x, -3, 'light_siren_red', 2.4, 4.2, 'damaged'));
  }
  const circuits = ['light_window_warm', 'light_siren_red', 'light_window_warm', 'light_siren_red'] as const;
  for (let x = 36; x < 246; x += 12) {
    mains.push(pool(x, 13, 'light_fluorescent', 1.73, 6.8));
    const sector = sectorAt(x);
    const side = sector % 2 ? 1 : -1;
    emergency.push(pool(x, 15 + side * 1.65, circuits[sector], 3.6, 4.65, 'damaged'));
    emergency.push(pool(x + 5.53, 15 - side * 2.73, sector === 2 ? 'light_siren_red' : 'light_window_warm', 2.2, 4.2, 'damaged'));
  }
  // The retaining face blocks spill into the open space below the cut.
  for (const x of l6Camps) battery.push({ ...pool(x - 1, 18.5, 'light_window_warm', 4.28, 4.67), aimZ: -1.86, facadeZ: -1 });
  battery.push(pool(247.29, 15.92, 'light_window_warm', 2.16, 5.89), pool(253.8, 15.32, 'light_neon_blue', 2.47, 6.46));
  battery.push(pool(250.7, 16.23, 'light_window_warm', 2.93, 4.32));
  battery.push(pool(256.7, 15.86, 'light_window_warm', 4.93, 6.59));
  battery.push(pool(265.6, 17.94, 'light_window_warm', 2.29, 6.25), pool(277.45, 12.51, 'light_siren_red', 2.88, 5.65));
  return { mains, emergency, battery, street };
}
export class Lakeshore extends DistrictDressing {
  private readonly decks;
  private readonly shelter: ShelterBeds;
  warm() {
    this.shelter.mesh.frustumCulled = this.decks.frustumCulled = false;
    return () => {
      this.shelter.mesh.frustumCulled = this.decks.frustumCulled = true;
    };
  }
  update() {
    // The boards over the platform hang between the lens and the people under them.
    if (this.hanging) this.hanging.visible = !seeThrough.section.value;
    this.shelter.update();
  }
  dispose() {
    for (const guide of this.guides) guide.dispose();
    this.decks.material.dispose();
    this.shelter.mesh.material.dispose();
    this.shelter.mesh.dispose();
    super.dispose();
  }
  private hanging?: Mesh;
  private readonly guides: Material[] = [];
  private readonly diffusers;
  private lamps = stationLights();
  constructor(private view: LevelViewHost) {
    super(view, 'lakeshore');
    this.object.name = 'Fairhaven Metro • northbound';
    const low = view.quality() === 'low',
      size = low ? 1024 : 2048;
    this.platform(low);
    this.shelter = new ShelterBeds(view);
    this.decks = treatmentDecks(view);
    this.object.add(this.shelter.mesh, this.decks);
    const { trim, mains, battery } = guideLights();
    this.model(trim, 0, 0, 0, 'whole');
    // Prismatic covers preserve the guide colour at contact. Full signal strength returns across the tracks.
    const close = cameraPosition.distance(positionWorld).smoothstep(0.6, 2.8).oneMinus();
    const ribs = positionWorld.y.add(positionWorld.x.mul(0.4)).mul(320).sin().mul(0.08);
    const cover = normalView.z.abs().mul(0.23).add(0.18).add(ribs);
    const diffuser = (tone: PaletteToken, strength: number) => {
      const glow = color(palette[tone]).rgb;
      const signal = glow.div(glow.dot(vec3(0.2126, 0.7152, 0.0722)).max(0.001)).mul(strength);
      // A single irregular dropout travels down the emergency circuit.
      const phase = view.materials!.wind.mul(2.1).add(positionWorld.x.mul(0.13));
      const drain = phase.sin().mul(phase.mul(3.71).sin()).smoothstep(0.89, 1).mul(0.53);
      const material = view.materials!.shaded(vec3(0), mix(signal, glow.mul(cover), close).mul(drain.oneMinus())).sawn(view.materials!.section, true);
      this.guides.push(material);
      return material;
    };
    this.diffusers = new Mesh(mains.geometry(), diffuser('picketWhite', 1.65));
    this.object.add(this.diffusers, new Mesh(battery.geometry(), diffuser('windowGlow', 0.44)));
    for (const [tone, strips] of sectorGuides()) this.object.add(new Mesh(strips.geometry(), diffuser(tone, 0.26)));
    for (const [i, gate] of l6.gates.entries()) {
      this.label('SECTOR  0' + (i + 2), gate - 1.546, 4.53, 15, 3.61, -Math.PI / 2, 'N', i === 1);
    }
    this.floor(
      'concourse',
      paint(size * 0.75, size * 0.5, c => stationTile(c, false)),
      0,
      -8,
      30,
      20,
      0.613,
      0,
    );
    this.floor(
      'platform',
      paint(size, Math.ceil(size / 6), c => stationTile(c, true)),
      0,
      7,
      60,
      10,
      0.614,
      0,
    );
    this.street(size);
    // The short solid returns on either end of the bore face the south walk.
    const porcelain = paint(192, 512, pumpAccess);
    for (const x of [30.55, 245.45]) this.sign(porcelain, x, 2.1, 11.59, 1.09, 3.08, 0, 'whole');
    const placements = view.districts()!.world.districts[0].layout.placements;
    const passages = placements
      .filter(p => p.assetId === 'kit.maintenance-corridor')
      .map(p => p.position[0] * Math.sign(p.position[2] - 15));
    for (const p of placements) {
      const [x, , z] = p.position;
      if (p.assetId !== 'kit.metro-tunnel') continue;
      this.model(recesses(x, passages, low), x, z, p.yaw, 'whole', true);
      this.sign(
        paint(384, 262, c => milepost(c, x)),
        x - 1.9,
        2.273,
        z - 3.308,
        1.142,
        0.78,
        0,
        'whole',
      );
    }
  }
  private street(size: number) {
    this.floor('street', paint(size, size, asphalt), 273, 15, 30, 30, deckHeight + 0.013, 0);
    this.floor(
      'landing',
      paint(340, 760, c => stationTile(c, false)),
      247.7,
      15.9,
      3.396,
      7.596,
      0.619,
      0,
    );
    // Both boards cover the exit header's faces exactly (5.87-6.21 m); they used to hang 8 cm below it into the
    // line of her eyes (PO 12-16).
    this.sign(
      paint(800, 144, c => board(c, 'NORTHGATE')),
      256.329,
      6.04,
      15.9,
      4.212,
      0.34,
      Math.PI / 2,
      'whole',
    );
    this.sign(
      paint(800, 144, c => board(c, 'STREET   ↑')),
      255.869,
      6.04,
      15.9,
      4.212,
      0.34,
      -Math.PI / 2,
      'whole',
    );
    this.model(overpass(), 0, 0, 0, 'whole');
    this.sign(paint(1400, 200, northgate), viaduct.x, viaduct.y, viaduct.z, viaduct.span, viaduct.height, -Math.PI / 2, 'whole');
    const horizon = paint(1856, 1200, c => skyline(c, false));
    const moon = paint(1856, 1200, c => skyline(c, true));
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      // Keep the west panorama above the railway bore when looking back from the street.
      const centreY = i === 1 ? 28.18 : 20;
      this.sign(i === 3 ? moon : horizon, 273 - 34 * Math.sin(a), centreY, 15 - 34 * Math.cos(a), 69, 44.61, a, 'whole');
    }
    const names = shops.map((name, i) => paint(800, 110, c => board(c, name, i === 1 ? '+' : '✦', i === 0)));
    for (let i = 0; i < 4; i++) {
      for (const k of [-1, 1]) {
        const index = k === 1 ? (i + 2) % 4 : i;
        const x = 260.82 + i * 8,
          z = 15 + k * 16.457,
          yaw = k === 1 ? Math.PI : 0;
        this.model(frontage(index), x, z, yaw, 'whole');
        this.sign(names[k === 1 ? i + 4 : i], x, 7.38, z - k * 0.477, 5.36, 0.71, yaw, 'whole');
      }
    }
  }

  private platform(low: boolean) {
    this.model(siding(low), 0, sidingZ, 0, 'whole');
    const cars = [paint(960, 220, c => saloon(c, false)), paint(960, 220, c => saloon(c, true))];
    const destination = paint(560, 104, marker);
    for (const [i, x] of carriageCentres.entries()) {
      this.sign(cars[i % 2], x, 2.978, sidingZ - 1.566, 5.344, 1.263, Math.PI, 'whole');
      this.sign(destination, x, 1.671, sidingZ - 1.507, 2.068, 0.386, Math.PI, 'whole');
    }
    this.model(lightbox(), 0, 0, 0, 'whole');
    const stationMap = paint(640, 384, itinerary);
    const clock = paint(256, 256, dial);
    const west = Math.PI / 2,
      east = -west;
    for (const side of [-1, 1]) {
      const facing = side === 1 ? east : west;
      this.clad(12.93 * side, -17.51, 3.385, 0);
      this.clad(14.55 * side, -8, 20, facing);
      this.clad(22.5 * side, 2.159, 14.96, 0);
      this.clad(29.537 * side, 6.536, 9.05, facing);
      this.label('LAKESHORE', 22.42 * side, 2.869, 2.192, 5.74, 0);
      this.label(side === 1 ? 'NORTHGATE   ➜' : '←   NORTHGATE', 14.337 * side, 3.126, -0.213, 3.684, facing);
      this.sign(
        paint(1536, 272, c => mosaic(c, side < 0)),
        14.327 * side,
        2.836,
        -7.742,
        11.115,
        1.968,
        facing,
        'whole',
      );
      this.sign(stationMap, 16.719 * side, 2.809, 2.181, 2.786, 1.67, 0, 'whole');
      this.sign(clock, 27.873 * side, 2.82, 2.184, 1.399, 1.399, 0, 'whole');
      this.label(side === 1 ? 'TUNNEL   ➜' : 'END OF LINE', 29.495 * side, 2.968, 6.55, 4.38, facing);
      this.label('SERVICE', 10 * side, 3.66, -17.439, 2.59, 0, '!', true);
    }
    this.clad(-29.528, 15.123, 8.07, west);
    this.label('TRACK  2', -29.495, 2.822, 15.032, 4.608, west);
    this.clad(0, -17.54, 17.585, 0);
    this.label('LAKESHORE', -0.72, 3.38, -17.427, 5.31, 0);
    const gate = paint(256, 320, gateDoor);
    const vents = paint(768, 256, ticketCounter);
    for (const lane of [-7, -6, 2, 3, 4, 5, 6]) {
      const x = lane * 1.8;
      for (const side of [-1, 1]) {
        this.sign(gate, x, 1.116, -3 + side * 0.741, 0.61, 0.773, side > 0 ? 0 : Math.PI, 'whole');
        this.sign(vents, x + side * 0.321, 1.116, -3, 1.446, 0.773, side * Math.PI / 2, 'whole');
      }
    }
    this.sign(vents, -11, 1.298, -9.489, 3.98, 1.34, 0, 'whole');
    const fares = paint(384, 320, fareScreen);
    for (const x of [-5.8, -3.5]) this.sign(fares, x, 1.948, -16.118, 1.13, 0.99, 0, 'whole');
    this.sign(stationMap, -10.07, 2.681, -9.455, 1.548, 0.947, 0, 'whole');
    this.sign(clock, -11.932, 2.703, -9.456, 1.08, 1.08, 0, 'whole');
    this.label('TICKETS', -11, 3.53, -9.246, 3.17, 0, 'i');
    this.hanging = this.model(suspension(), 0, 0, 0, 'whole');
    const here = paint(800, 152, c => board(c, 'LAKESHORE'));
    const exit = paint(800, 152, c => board(c, '←   NORTHGATE'));
    for (const x of [-21, -7, 7, 21]) {
      this.sign(here, x, 3.54, 6.514, 3.998, 0.759, 0, 'whole');
      this.sign(exit, x, 3.54, 6.307, 3.998, 0.759, Math.PI, 'whole');
    }
  }

  private label(label: string, x: number, y: number, z: number, w: number, yaw: number, icon = 'N', warm = false) {
    this.sign(
      paint(800, 144, c => board(c, label, icon, warm)),
      x,
      y,
      z,
      w,
      w * 0.18,
      yaw,
      'whole',
    );
  }

  private clad(x: number, z: number, width: number, yaw: number) {
    const mesh = this.paving(
      'glaze-' + width,
      paint(Math.round(width * 80), 352, c => glazed(c, width, true)),
      new PlaneGeometry(width, 4.4),
      { wallMap: this.view.materials!.wallMap },
    );
    mesh.rotation.y = yaw;
    mesh.position.set(x, 2.8, z);
  }

  lighting() {
    const light = this.view.lighting();
    if (light?.preset !== 'subway') return;
    // The usual haze distance follows the orbit radius. At eye level
    // keep the first carriage and the next two tunnel ribs in clear air.
    light.hazeNear.value = 8;
    light.hazeFar.value = 31;
    light.look.nodes.hazeAmount.value = 0.135;
    light.look.nodes.gradeHighlight.value.set('#c8d1d6');
    light.look.nodes.gradeShadow.value.set('#243546');
    light.look.nodes.gradeSaturation.value = 0.62;
    light.look.nodes.gradeContrast.value = 1.08;
  }

  fieldLights() {
    const lighting = this.view.lighting(),
      state = this.view.world.systems.missions?.state.l6;
    if (!lighting || !state) return;
    this.diffusers.visible = state.mainPower;
    if (lighting.preset !== 'subway') {
      if (lighting.field.active) {
        lighting.field.groundHeight.value = deckHeight;
        for (const light of this.lamps.street) lighting.field.push(light);
      }
      return;
    }
    const power = state.mainPower;
    lighting.undergroundDarkness.value = power ? 0.26 : 1;
    if (power) lighting.undergroundFill.value.setRGB(0.28, 0.42, 0.56);
    else lighting.undergroundFill.value.setRGB(0.028, 0.045, 0.069);
    lighting.nightSight.value = this.view.view.streetLevel || seeThrough.section.value ? 1 : 0;
    if (!lighting.field.active) return;
    for (const light of this.lamps.battery) lighting.field.push(light);
    if (state.mainPower) for (const light of this.lamps.mains) lighting.field.push(light);
    if (state.emergency) for (const light of this.lamps.emergency) lighting.field.push(light);
  }
}
