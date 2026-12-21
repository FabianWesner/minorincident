import { l10PursuitOf } from '../services';
import { Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { weakSpotGeometry, weakSpotMaterial, weakSpotTransform } from '../../../render/characters/combat/WeakSpot';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { worldFlag } from '../../../sim/level/worldFlags';
import { l10Of } from '../access';

/** The finale's pursuit boss health-bar timing and exposed back wound. */
export class BossOverlay implements LevelView {
  private readonly geometry = weakSpotGeometry();
  private readonly map;
  private readonly material: MeshBasicNodeMaterial;
  private readonly weakSpot: Mesh;
  constructor(private readonly host: LevelViewHost) {
    const look = weakSpotMaterial();
    this.material = look.material;
    this.map = look.map;
    this.weakSpot = new Mesh(this.geometry, this.material);
    this.weakSpot.name = 'boss-weak-spot';
    this.weakSpot.visible = false;
  }
  update(): void {
    const bars = this.host.healthBars(), world = this.host.world;
    if (!bars) return;
    if (this.weakSpot.parent !== bars) bars.add(this.weakSpot);
    const excluded: number[] = [];
    if (l10Of(world.systems.missions) && !world.systems.missions?.state.states['cure-installed'])
      for (const entity of world.entities.iterate()) if (entity.infected?.pursuit) excluded.push(entity.id);
    bars.setMandatoryExclusions(excluded);
    const mega = l10Of(world.systems.missions) ? l10PursuitOf(world)?.entity() : undefined;
    this.weakSpot.visible = !!mega && mega.health.current > 0 && !mega.hidden && !mega.infected?.hidden &&
      worldFlag(world, 'bossVulnerable') &&
      (!!mega.levelActor?.l10Finale?.armourBroken || (mega.infected?.megaWeakTicks ?? 0) > 0 || mega.infected?.megaPhase === 3);
    if (mega && this.weakSpot.visible) {
      const pose = weakSpotTransform(mega.transform, world.tick);
      this.weakSpot.position.fromArray(pose.position);
      this.weakSpot.rotation.set(0, pose.yaw, 0);
      this.weakSpot.scale.fromArray(pose.scale);
    }
  }
  dispose(): void {
    this.host.healthBars()?.setMandatoryExclusions([]);
    this.weakSpot.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
    this.map.dispose();
  }
}
