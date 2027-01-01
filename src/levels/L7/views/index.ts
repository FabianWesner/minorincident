import { Box3, Vector3 } from 'three';
import type { LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import { l7Mouth } from '../data';
import { l7DepartureOf } from '../services';
import { streetLight } from './nightWatch';
import { Street } from '../../../render/district/StreetPlanting';
import { RuinedCity } from './RuinedCity';
import { DepartureView } from './DepartureView';
import { viewProbes } from '../../../presentation/ViewQa';
import { isFollower } from '../../../render/HealthBars';

const shadowIntervalTicks = 6;
const crushSize = 76;
const redrawDistanceM = 0.6;

class DepartureLighting implements LevelView {
  private shadowTick = -Infinity;
  private shadowX = 0;
  private shadowZ = 0;
  private readonly off: () => void;
  constructor(private readonly host: LevelViewHost) {
    this.off = host.world.events.on('pickup.collected', e => {
      if (e.type === 'pickup.collected' && 'kind' in e && e.kind === 'medkit') viewProbes.figures?.reach?.(e.tick);
    });
    // The projecting lip of the Northgate canopy extends beyond the walk blockers.
    if (__QA_HOOKS__ && host.view.perspective) {
      host.view.streetTrim = new Box3(new Vector3(l7Mouth.x - 6, 5.34, 12.1), new Vector3(l7Mouth.x + 6, 6.21, 19.7));
    }
    const districts = host.districts();
    if (districts)
      districts.occlusion.setTerrainHeight(
        Math.max(
          0,
          ...districts.world.districts.flatMap(d => [
            ...d.layout.surfaces.map(surface => surface.height ?? 0),
            ...d.decay.colliders.filter(collider => collider.walkable).map(collider => collider.aabb.max[1]),
          ]),
        ),
      );
  }
  update(): void {
    const followers = [];
    for (const entity of this.host.world.entities.iterate()) if (isFollower(entity)) followers.push(entity.id);
    this.host.healthBars()?.setUnoccludedEntities(followers);
  }
  scenery(): void {
    this.host.districts()?.northgate(false);
  }
  fieldLights(): void {
    const lighting = this.host.lighting(),
      focus = this.host.view.focus;
    if (lighting) lighting.field.groundHeight.value = this.host.world.systems.districts?.groundHeight(focus.x, focus.z) ?? 0;
  }
  lighting(): void {
    const light = this.host.lighting();
    if (!light) return;
    const departure = !!l7DepartureOf(this.host.world)?.cinematic;
    streetLight(light, departure);
    const { tick, systems } = this.host.world;
    const { x, z } = this.host.view.focus;
    const crowded = (systems.infected?.active.length ?? 0) >= crushSize;
    // The light rig selects its active source anew each frame. Retain the
    // moon's last projection briefly in the crush. Local pools and contact
    // shadows continue at refresh rate, as does a moving spotlight.
    const age = tick - this.shadowTick;
    const shadow = light.sun.shadow;
    if (
      crowded &&
      !departure &&
      shadow.map &&
      age >= 0 &&
      age < shadowIntervalTicks &&
      Math.hypot(x - this.shadowX, z - this.shadowZ) < redrawDistanceM
    ) {
      shadow.autoUpdate = shadow.needsUpdate = false;
    } else {
      this.shadowTick = tick;
      this.shadowX = x;
      this.shadowZ = z;
    }
  }
  dispose(): void {
    this.off();
    this.host.view.streetTrim = undefined;
    this.host.healthBars()?.setUnoccludedEntities([]);
    this.host.districts()?.occlusion.setTerrainHeight(0);
  }
}

export const levelSevenViews: LevelViews = {
  create: (host, stage) => {
    if (stage !== 'actors' || !l7DepartureOf(host.world)) return [];
    const views: LevelView[] = [new DepartureLighting(host)];
    if (host.materials && host.districts()) views.push(new Street(host, undefined, 'ash'), new RuinedCity(host));
    if (__QA_HOOKS__ && viewProbes.figures) views.push(new DepartureView(host));
    return views;
  },
};
