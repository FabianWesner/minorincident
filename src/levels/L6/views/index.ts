/**
 * Level 6 views: the shelter's entry hatches (warned hatches rattle and swing open, a closed hatch shows its drop bar
 * and jolts on every bash, a broken one hangs open) and the yellow guides at the service gates (the line across the
 * tunnel and a ring under each crate that can brace it). Render only: they follow `state.l6`.
 */
import { BoxGeometry, Group, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import type { LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import type { Materials } from '../../../render/Materials';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { l6, l6Doors, l6Entries } from '../data';
import { footprint } from '../../../render/LightField';
import { presentServiceGate } from './serviceGatePrompt';
import { weatherMaterialFlags } from '../../../render/WeatherView';
import type { CivilianProp } from '../../../sim/npc/types';
import { regroupWidget } from './regroupWidget';
import { bulkhead, hatchFrame, vent } from './ironwork';
import { PlatformView } from './PlatformView';
import { Street } from '../../../render/district/StreetPlanting';
import { avenue, deckHeight } from './nightStreet';
import { feetOffset } from '../../../render/View';
import { Lakeshore } from './Lakeshore';
import { NightView } from './NightView';
import { viewProbes } from '../../../presentation/ViewQa';
import { ServiceDoors } from './serviceDoors';
import { serviceGateObjects } from './serviceGateLeaf';

class LevelSixHatches extends Group {
  private readonly box = new BoxGeometry(1, 1, 1);
  private readonly grille = vent();
  private readonly frame = hatchFrame();
  private readonly led = new SphereGeometry(0.06, 8, 6);
  private readonly white = new MeshBasicNodeMaterial({ color: '#ffffff', depthTest: false, depthWrite: false, transparent: true });
  private readonly teal = new MeshBasicNodeMaterial({ color: '#58ffe0', depthTest: false, depthWrite: false, transparent: true });
  private readonly hatches: { door: number; leaf: Group; bar: Mesh }[] = [];
  private readonly crateGuides: { id: string; ring: Mesh }[] = [];
  private readonly gateGuides: { x: number; line: Mesh }[] = [];
  private readonly wall: ReturnType<typeof bulkhead>;
  private readonly spark = new BoxGeometry(0.05, 0.05, 0.05);
  private readonly hot = new MeshBasicNodeMaterial({ color: '#ffd27a' });
  /** Sparks off a shut gate's face on every blow (PO 12-16 telegraph: they are breaking through). */
  private readonly sparks: { x: number; seen: number; age: number; bits: Mesh[] }[] = [];
  constructor(
    private readonly world: SimWorld,
    materials: Materials,
    low: boolean,
  ) {
    super();
    this.name = 'l6-hatches';
    for (const entry of l6Entries) {
      const source = l6Doors[entry.door],
        hatch = new Group(),
        leaf = new Group();
      hatch.name = `l6-entry-${entry.door}`;
      hatch.position.set(source.x, 0.6, source.z < 15 ? 11.65 : 18.35);
      hatch.rotation.y = source.z < 15 ? 0 : Math.PI;
      const steel = materials.fromVertexColors('hatch-steel').sawn(materials.section, true);
      hatch.add(new Mesh(this.frame, steel));
      leaf.add(new Mesh(this.grille, steel));
      const signal = new Mesh(this.led, entry.door % 2 ? this.teal : this.white);
      signal.position.set(0.62, 2.33, 0.183);
      hatch.add(signal, leaf);
      // A yellow drop bar across the closed hatch reads as "locked" in the dark (albedo-lit by the emergency fill).
      const bar = new Mesh(this.box, materials.get('schoolBusYellow'));
      bar.scale.set(1.7, 0.16, 0.1);
      bar.position.set(0, 1.05, 0.254);
      bar.visible = false;
      hatch.add(bar);
      this.hatches.push({ door: entry.door, leaf, bar });
      this.add(hatch);
    }
    for (const prop of world.systems.props?.items ?? [])
      if (prop.assetId === 'prop.crates' && l6.gates.some(x => Math.abs(prop.pose.p[0] - x) < 5)) {
        const ring = new Mesh(this.box, materials.get('schoolBusYellow'));
        ring.scale.set(1.1, 0.012, 0.14);
        ring.visible = false;
        this.crateGuides.push({ id: prop.id, ring });
        this.add(ring);
      }
    this.wall = bulkhead(low);
    const concrete = materials.fromVertexColors('gate-bulkhead', true).sawn(materials.section, true);
    for (const x of l6.gates) {
      const wall = new Mesh(this.wall, concrete);
      wall.name = `l6-gate-bulkhead-${x}`;
      wall.position.set(x, 0, l6.tunnel.z);
      const bits = Array.from({ length: low ? 5 : 9 }, () => new Mesh(this.spark, this.hot));
      for (const bit of bits) bit.visible = false;
      this.sparks.push({ x, seen: -1, age: 99, bits });
      this.add(wall, ...bits);
      const line = new Mesh(this.box, materials.get('schoolBusYellow'));
      line.scale.set(0.12, 0.012, 2.2);
      line.position.set(x, 0.64, 15);
      line.visible = false;
      this.gateGuides.push({ x, line });
      this.add(line);
    }
  }
  update(): void {
    const player = this.world.entities.get(1),
      state = this.world.systems.missions?.state.l6,
      tick = this.world.tick;
    for (const guide of this.crateGuides) {
      const prop = this.world.systems.props?.items.find(p => p.id === guide.id);
      const gate = prop && state?.gates.find(g => Math.abs(g.x - prop.home.p[0]) < 5);
      const distance = prop && player ? Math.hypot(player.transform.x - prop.pose.p[0], player.transform.z - prop.pose.p[2]) : Infinity;
      guide.ring.visible = !!prop && !!gate && !prop.braced && distance < 9;
      if (prop && guide.ring.visible) guide.ring.position.set(prop.home.p[0], 0.615, prop.home.p[2]);
    }
    for (const guide of this.gateGuides)
      guide.line.visible =
        !!player && Math.abs(player.transform.x - guide.x) < 9 && !!state?.gates.find(g => g.x === guide.x && !g.closedAt);
    for (const burst of this.sparks) {
      const gate = state?.gates.find(g => g.x === burst.x),
        e = gate?.closedAt && !gate.brokenAt ? this.world.entities.get(gate.id) : undefined,
        hit = e?.barricade?.intact ? e.barricade.hitTick : -1;
      if (hit > burst.seen && tick - hit < 6) burst.age = 0;
      burst.seen = Math.max(burst.seen, hit);
      burst.age++;
      // A short fan off the blow point; the courier's side of the gate (x+) shows it.
      burst.bits.forEach((bit, i) => {
        bit.visible = burst.age < 10;
        if (!bit.visible) return;
        const a = (i * 2.399 + hit * 0.7) % (Math.PI * 2),
          r = 0.12 + burst.age * 0.07;
        bit.position.set(
          burst.x + 0.2 + burst.age * 0.03,
          1.35 + Math.sin(a) * r - burst.age * burst.age * 0.004,
          l6.tunnel.z + ((hit % 5) - 2) * 0.3 + Math.cos(a) * r,
        );
      });
    }
    for (const hatch of this.hatches) {
      const entry = state?.entries?.find(e => e.door === hatch.door);
      const age = entry?.openAt ? 120 + tick - entry.openAt : entry?.warnedAt ? Math.min(119, tick - entry.warnedAt) : -1,
        hit = entry?.hitAt ? tick - entry.hitAt : 99;
      hatch.bar.visible = !!entry?.closedAt && !entry.brokenAt;
      hatch.leaf.rotation.x = entry?.brokenAt
        ? -1.35
        : entry?.closedAt
          ? hit < 14
            ? Math.sin(hit * 1.3) * 0.09 * (1 - hit / 14)
            : 0
          : age < 0
            ? 0
            : age < 120
              ? Math.sin(age * 0.65) * 0.045
              : -1.2 * Math.min(1, (age - 120) / 12);
    }
  }
  dispose(): void {
    this.box.dispose();
    this.led.dispose();
    this.grille.dispose();
    this.frame.dispose();
    this.wall.dispose();
    this.spark.dispose();
    this.hot.dispose();
    this.white.dispose();
    this.teal.dispose();
  }
}

/** The metro runs on its own circuits: emergency lights on the emergency circuit, the shelter camp and its radio always
 * lit, everything else on mains. A power change switches them instead of blacking the district out; the shelter starts
 * on emergency power. */
class LevelSixPower implements LevelView {
  private readonly preferredProps = new Map<number, CivilianProp>();
  constructor(private readonly host: LevelViewHost) {}
  private apply(main: boolean, emergency: boolean): void {
    this.host
      .districts()
      ?.powerCircuits(id => (id === 'prop.emergency-light' ? emergency : id === 'kit.shelter-camp' || id === 'util.radio' ? true : main));
  }
  update(): void {
    presentServiceGate(this.host);
    this.prepareProps();
  }
  private prepareProps(): void {
    this.preferredProps.clear();
    for (const entity of this.host.world.entities.iterate()) {
      const ally = entity.civilian?.ally;
      if (ally?.gun && ally.weapon) this.preferredProps.set(entity.id, ally.weapon === 'hmg' ? 'rifle' : ally.weapon);
    }
    this.host.npcs()?.setPreferredProps(this.preferredProps);
  }
  story(): void {
    const lighting = this.host.lighting();
    if (lighting) lighting.reservedWeatherFeatures = weatherMaterialFlags.clouds | weatherMaterialFlags.fog;
  }
  scenery(): void {
    const world = this.host.world,
      metro = world.systems.missions?.state.l6;
    if (metro) this.host.districts()?.northgate(metro.gateAt > 0);
  }
  private onDeck = false;
  lightRig(): void {
    const { world } = this.host;
    const state = world.systems.missions?.state;
    const metro = state?.l6;
    // The mission records escape several metres beyond the landing. Light the
    // street when she reaches its surface, even if she turns back for someone.
    const light = this.host.lighting();
    const upstairs = (world.entities.get(1)?.transform.y ?? 0) >= deckHeight + feetOffset - 0.05;
    if (metro && light && !state?.timeOfDay) {
      if (upstairs && light.preset === 'subway') {
        light.set('city-night');
        this.onDeck = true;
      } else if (!upstairs && this.onDeck) {
        if (light.preset === 'city-night') light.set('subway');
        this.onDeck = false;
      }
    }
    const lamp = metro ? !!metro.flashlight : undefined;
    this.host.setCourierLampState(lamp);
    this.host.character()?.showHeadAccessory('acc.headlamp', !!lamp && !this.host.view.eye, lamp !== undefined);
  }
  warm(): () => void {
    this.lightRig();
    this.host.character()?.showHeadAccessory('acc.headlamp', true);
    return () => this.lightRig();
  }
  fieldLights(): void {
    const lighting = this.host.lighting();
    if (!lighting?.field.active || lighting.preset !== 'subway' || !this.host.world.systems.missions?.state.l6) return;
    for (const entry of l6Entries) {
      const door = l6Doors[entry.door];
      lighting.field.push(
        footprint({
          type: 'point',
          color: entry.door % 2 ? 'light_window_warm' : 'light_siren_red',
          intensity: 2,
          range: 2.3,
          flicker: 'damaged',
          position: [door.x, 2.4, door.z],
          direction: [0, -1, 0],
        }),
      );
    }
  }
  power(): boolean {
    const metro = this.host.world.systems.missions?.state.l6;
    if (!metro) return false;
    this.apply(metro.mainPower, metro.emergency);
    return true;
  }
  async prewarm(): Promise<(() => void) | undefined> {
    this.prepareProps();
    const restore = await this.host.interactions()?.prewarmLevelObjects();
    try {
      if (this.host.world.systems.missions?.state.l6) this.power();
      return restore;
    } catch (error) {
      restore?.();
      throw error;
    }
  }
  dispose(): void {
    this.preferredProps.clear();
    this.host.setCourierLampState(undefined);
    const lighting = this.host.lighting();
    if (lighting) lighting.reservedWeatherFeatures = 0;
  }
}

export const levelSixViews: LevelViews = {
  interactionObjectFactory: serviceGateObjects,
  hudWidget: regroupWidget,
  create: (host: LevelViewHost, stage) => {
    if (stage !== 'actors') return [];
    const views: LevelView[] = [new LevelSixPower(host)];
    if (host.world.systems.missions?.state.l6 && host.materials) {
      views.push(new PlatformView(host), new ServiceDoors(host));
      if (host.districts()) views.push(new Lakeshore(host), new Street(host, undefined, 'summer', avenue));
      const hatches = new LevelSixHatches(host.world, host.materials, host.quality() === 'low');
      views.push({ object: hatches, update: () => hatches.update(), dispose: () => hatches.dispose() });
    }
    if (__QA_HOOKS__ && viewProbes.figures) views.push(new NightView(host));
    return views;
  },
};
