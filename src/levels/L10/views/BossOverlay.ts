import { l10PursuitOf } from '../services';
import { Group, Mesh, type MeshBasicNodeMaterial } from 'three/webgpu';
import { combatMotion } from '../../../render/characters/combat/CombatMotion';
import {
  fitWeakSpot,
  poseWeakSpot,
  weakSpotGeometry,
  weakSpotGlow,
  weakSpotMaterial,
  type WeakSpotFit,
} from '../../../render/characters/combat/WeakSpot';
import type { CrowdPosePalette } from '../../../render/characters/CrowdPosePalette';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { worldFlag } from '../../../sim/level/worldFlags';
import { l10Of } from '../access';

/** The finale's pursuit boss health-bar timing and exposed back wound. */
export class BossOverlay implements LevelView {
  readonly object = new Group();
  private readonly geometry = weakSpotGeometry();
  private readonly map;
  private readonly material: MeshBasicNodeMaterial;
  private readonly weakSpot: Mesh;
  private readonly fits = new WeakMap<CrowdPosePalette, WeakSpotFit>();
  private boss = 0;
  constructor(private readonly host: LevelViewHost) {
    const look = weakSpotMaterial();
    this.material = look.material;
    this.map = look.map;
    this.weakSpot = new Mesh(this.geometry, this.material);
    this.weakSpot.name = 'boss-weak-spot';
    this.weakSpot.visible = false;
    // The vertices are already in world space.
    this.weakSpot.frustumCulled = false;
    this.object.add(this.weakSpot);
  }
  update(): void {
    const world = this.host.world,
      ours = l10Of(world.systems.missions);
    const excluded: number[] = [];
    if (ours && !world.systems.missions?.state.states['cure-installed'])
      for (const entity of world.entities.iterate()) if (entity.infected?.pursuit) excluded.push(entity.id);
    this.host.healthBars()?.setMandatoryExclusions(excluded);
    const mega = ours ? l10PursuitOf(world)?.entity() : undefined;
    const exposed =
      !!mega &&
      mega.health.current > 0 &&
      !mega.hidden &&
      !mega.infected?.hidden &&
      worldFlag(world, 'bossVulnerable') &&
      (!!mega.levelActor?.l10Finale?.armourBroken || (mega.infected?.megaWeakTicks ?? 0) > 0 || mega.infected?.megaPhase === 3);
    this.follow(exposed ? mega.id : 0);
  }
  /** Ask the figure draw for the boss's final pose. */
  private follow(id: number): void {
    const followed = combatMotion.get(this.host.world)?.followed;
    if (this.boss && this.boss !== id) followed?.delete(this.boss);
    this.boss = id;
    if (id && !followed?.has(id)) followed?.set(id, undefined);
  }
  /** After the figures are drawn: lay the wound on the skin of the pose and detail level on screen. */
  overlay(): void {
    const pose = this.boss ? combatMotion.get(this.host.world)?.followed.get(this.boss) : undefined;
    this.weakSpot.visible = !!pose;
    if (!pose) return;
    let fit = this.fits.get(pose.poses);
    if (!fit) {
      const batch = [...(this.host.crowd()?.batches.values() ?? [])].find(b => b.poses === pose.poses);
      this.weakSpot.visible = !!batch;
      if (!batch) return;
      this.fits.set(pose.poses, (fit = fitWeakSpot(batch.mesh.geometry)));
    }
    poseWeakSpot(this.geometry, fit, pose);
    this.material.color.setScalar(weakSpotGlow(this.host.world.tick));
  }
  /** Compile the wound with the loading draw, not on the hit that opens it. */
  warm(): () => void {
    this.weakSpot.visible = true;
    return () => {
      this.weakSpot.visible = false;
    };
  }
  dispose(): void {
    this.follow(0);
    this.host.healthBars()?.setMandatoryExclusions([]);
    this.object.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
    this.map.dispose();
  }
}
