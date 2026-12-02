import { cureScene } from '../../levels/L10/debug/sceneIds';
/** Scene Lab per-frame actor, contact, pursuit and mission probe sampling in its existing order. */
import { cureReached } from '../../levels/L10/CureFront';
import { convoyFootprint, convoyOverlaps } from '../../levels/L4/L4ConvoyClearance';
import { propFootprint } from '../../sim/interact/PropSystem';
import { Vector3 } from 'three';
import type { Game } from '../../game/Game';
import type { EntitySnapshot } from '../../sim/world/types';
import type { SimWorld } from '../../sim/root/SimWorld';
import { truckBodyOverlap, truckWallOverlap } from '../../levels/L2/L2TruckDrive';

import { inDoorway } from '../../data/buildingDoors';
import { megaAlpha } from '../../data/megaAlpha';
import { bodyOverlap, boneClipping, boxOf, staticClipping, type Bone, type TriangleSet, type Vec3 } from './geometry';
import { torsoPitch, unplantedClips } from './motion';
import { Status } from '../../sim/status/Status';
import { LabActor, closeLodM, LabProbes, CrowdFigure, VehicleMotion, SampleFrame, ActorPose } from './labTypes';
import type { LabState } from './LabState';
import type { LabServices } from './LabServices';
import type { LabFixtures } from './LabFixtures';

export class LabSampling {
  constructor(
    private readonly state: LabState,
    private readonly game: Game,
    private readonly fixtures: LabFixtures,
    private readonly services: LabServices,
  ) {}
  private get world(): SimWorld {
    return this.game.world;
  }

  /** Courier ankle height above the sole, in foot-local units: the skinned courier's rest ankle height (what its ground
   * contacts plant on the floor), else the frame-0 idle pose (feet flat on the floor). The raw frame-0 idle clip lifts a
   * longer-legged body's feet before the contacts blend in (heroine 10-24: +1.3 cm), which read every plant as sunk. */
  calibrateSole(): void {
    const courier = [...this.state.actors.values()].find(a => a.kind === 'courier'),
      c = this.game.view.labProbes().character,
      foot = c?.node('footL');
    if (!courier || !c || !foot) return;
    c.updateMatrixWorld(true);
    // Sole depth is an asset-local measurement. The paused initial capsule may
    // still be settling onto raised paving; baking that floor delta into the
    // shoe depth would report every later planted foot as floating or sunk.
    courier.sole = c.restSole ?? (foot.getWorldPosition(this.state.point).y - c.position.y) / foot.getWorldScale(new Vector3()).y;
  }
  samplePursuit(actor: LabActor, e: EntitySnapshot): void {
    const b = e.infected,
      brain = b?.human,
      tick = this.world.tick;
    if (!b || !brain || e.health.current <= 0 || e.corpse || e.hidden || e.emerging) return;
    const p = this.state.pursuit.get(actor.id) ?? { stuckRun: 0, stuckRunMax: 0, stuckFrame: -1, lostNearFrames: 0, overshootMaxM: 0 };
    this.state.pursuit.set(actor.id, p);
    const busy =
      tick < brain.pauseUntil ||
      brain.cueUntil > 0 ||
      b.state === 'attack' ||
      brain.mode === 'bite' ||
      Status.stunned(e, tick) ||
      (e.infectionRise && tick < e.infectionRise.until) ||
      e.attachedTo !== undefined;
    const target = brain.mode === 'chase' ? this.world.entities.get(brain.targetId) : undefined;
    const reach = target ? Math.hypot(target.transform.x - e.transform.x, target.transform.z - e.transform.z) : Infinity;
    const shouldMove = !busy && (brain.mode === 'chase' ? reach > 1.6 : brain.mode !== 'wander' || brain.hasGoal);
    p.stuckRun = shouldMove && (e.motion?.speed ?? 0) < 0.1 ? p.stuckRun + 1 : 0;
    if (p.stuckRun > p.stuckRunMax) {
      p.stuckRunMax = p.stuckRun;
      p.stuckFrame = this.state.frame;
    }
    const courier = [...this.state.actors.values()].some(a => a.kind === 'courier'),
      c = this.world.entities.get(1)!;
    if (courier && !c.hidden && c.health.current > 0) {
      const d = Math.hypot(c.transform.x - e.transform.x, c.transform.z - e.transform.z);
      if (
        d < 6 &&
        !Status.stunned(e, tick) &&
        !(e.combat?.reaction && tick < e.combat.reaction.until) &&
        brain.mode !== 'chase' &&
        brain.mode !== 'bite' &&
        b.state !== 'attack' &&
        this.world.systems.infected!.humanPerception!.lineOfSight(e.transform, c.transform)
      )
        p.lostNearFrames++;
      const v = c.survivor?.velocity,
        speed = v ? Math.hypot(v.x, v.z) : 0;
      if (brain.mode === 'chase' && brain.targetId === 1 && speed > 2)
        p.overshootMaxM = Math.max(
          p.overshootMaxM,
          ((e.transform.x - c.transform.x) * v!.x + (e.transform.z - c.transform.z) * v!.z) / speed,
        );
    }
  }
  /** Capsule ground footprints against sim colliders, independent of rendering/LOD and nav blockers. */
  /** Sample the current campaign or isolated scene; call once after each fixed sim tick. */
  samplePropPenetration(reset = false) {
    if (reset) {
      this.state.propPenetration.clear();
      this.state.propPenetrationSamples = 0;
      this.state.propPenetrationTick = -1;
    }
    this.recordPropPenetration();
    return {
      samples: this.state.propPenetrationSamples,
      framesMax: Math.max(0, ...[...this.state.propPenetration.values()].map(m => m.max)),
      pairs: [...this.state.propPenetration.values()],
    };
  }
  recordPropPenetration(): void {
    if (this.state.propPenetrationTick === this.world.tick) return;
    this.state.propPenetrationTick = this.world.tick;
    const solids = this.world.systems
      .districts!.districts.flatMap(d => {
        const assets = new Map(d.decay.placements.map(p => [p.id, p.assetId]));
        return d.decay.colliders
          .filter(c => {
            const asset = assets.get(c.id.split('/')[0]);
            return !c.walkable && (!asset || /^(prop|veh|haz|kit)\./.test(asset));
          })
          .map(c => ({
            id: `${d.id}/${c.id}`,
            x: (c.aabb.min[0] + c.aabb.max[0]) / 2 + d.origin[0],
            z: (c.aabb.min[2] + c.aabb.max[2]) / 2 + d.origin[1],
            halfX: (c.aabb.max[0] - c.aabb.min[0]) / 2,
            halfZ: (c.aabb.max[2] - c.aabb.min[2]) / 2,
            y: (c.aabb.min[1] + c.aabb.max[1]) / 2,
            halfY: (c.aabb.max[1] - c.aabb.min[1]) / 2,
          }));
      })
      .concat(
        (this.world.systems.props?.items ?? []).filter(p => p.body.isEnabled() && !p.awake).map(p => ({ id: p.id, ...propFootprint(p) })),
      );
    const touching = new Set<string>();
    for (const e of this.world.entities.iterate()) {
      if (!e.infected && !e.civilian && !e.escort && !e.companion && e.id !== 1) continue;
      const id = [...this.state.actors.values()].find(a => a.entity === e.id)?.id ?? String(e.id);
      // Seated residents intentionally occupy their bench; hidden/dead figures have no walking capsule.
      if (
        e.hidden ||
        e.corpse ||
        e.health.current <= 0 ||
        e.infectionRise ||
        ['finished', 'down', 'rising', 'infected'].includes(e.civilian?.state ?? '') ||
        e.civilian?.story?.clip === 'npc-sit' ||
        (e.civilian?.schedule?.[e.civilian.scheduleStep ?? 0]?.activity === 'sit' && !!e.civilian.activityUntil) ||
        e.infected?.perched ||
        e.infected?.special === 'flock'
      )
        continue;
      this.state.propPenetrationSamples++;
      const r = (e.combat?.radius ?? 0.35) - 0.002;
      for (const p of solids) {
        // A raised guard touches its authored deck with its soles. Exempt only
        // that supporting top: the tower posts and rails still count as solids.
        const floor = e.civilian?.floorY;
        if (floor !== undefined && Math.abs(p.y + (p.halfY ?? 0) - floor) <= 0.002 && Math.abs(e.transform.y - 0.7 - floor) <= 0.002)
          continue;
        const dx = Math.max(0, Math.abs(e.transform.x - p.x) - p.halfX),
          dz = Math.max(0, Math.abs(e.transform.z - p.z) - p.halfZ);
        if (dx * dx + dz * dz >= r * r) continue;
        const key = `${id}|${p.id}`;
        touching.add(key);
        let m = this.state.propPenetration.get(key);
        if (!m) {
          m = { actor: id, prop: p.id, run: 0, max: 0, frames: 0 };
          this.state.propPenetration.set(key, m);
        }
        m.run++;
        m.frames++;
        m.max = Math.max(m.max, m.run);
      }
    }
    for (const [key, m] of this.state.propPenetration) if (!touching.has(key)) m.run = 0;
  }
  /** E32-AC10 Mega Alpha pursuit probe: speed in detailed mode, largest resident step (no teleport), modes, distance every 0.5 s. */
  sampleCure(): void {
    const stats = this.fixtures.cureStats,
      mission = this.world.systems.missions,
      player = this.world.entities.get(1);
    if (!stats || !mission || !player) return;
    const state = mission.state,
      console = mission.def.anchors[cureScene.console];
    const distance = console ? Math.hypot(player.transform.x - console.x, player.transform.z - console.z) : Infinity;
    const charge = state.counters['charge-ticks'] ?? 0,
      phase = state.epilogue?.phase ?? null;
    if (state.states['charge-active'] && !state.states['cure-released']) {
      if (distance <= 25) {
        stats.insideFrames++;
        if (
          stats.last &&
          stats.last.charge > 0 &&
          stats.last.charge < 3600 &&
          state.steps.hold.status === 'active' &&
          charge !== stats.last.charge + 1
        )
          stats.insideMisses++;
      } else {
        stats.outsideFrames++;
        stats.outsideAdvance += Math.max(0, charge - (stats.last?.charge ?? charge));
      }
      if (Math.abs(distance - 25) <= 0.15) stats.boundaryFrames++;
    }
    for (const actor of this.state.actors.values()) {
      const e = this.world.entities.get(actor.entity);
      if (!e) continue;
      if (actor.kind !== 'infected') {
        stats.health[actor.id] ??= e.health.current;
        stats.healthyDamage = Math.max(stats.healthyDamage, stats.health[actor.id] - e.health.current);
      } else if (state.cureFront && cureReached(state.cureFront, e.transform) && e.health.current > 0) stats.lateDeaths++;
    }
    if (
      phase === 'title' &&
      !this.game.campaignUI.root.hidden &&
      this.game.campaignUI.root.querySelector('[data-testid=epilogue-title]')?.textContent === 'Minor Incident'
    )
      stats.titleFrames++;
    if (phase === 'credits' && !this.game.campaignUI.root.hidden && this.game.campaignUI.root.querySelector('.credits-roll'))
      stats.creditsFrames++;
    if (phase === 'playable' && stats.last)
      stats.playableTravel += Math.hypot(player.transform.x - stats.last.x, player.transform.z - stats.last.z);
    const puffs = this.game.view.effectPerf()?.blasts.puffs ?? 0;
    if (state.cureFront) stats.mistPuffs = Math.max(stats.mistPuffs, puffs);
    if (puffs > (this.game.quality.tier === 'low' ? 120 : 400)) stats.smokeOverBudget++;
    const fan = this.game.view.labProbes().districts?.machineryProbe();
    if (
      fan?.active &&
      stats.last &&
      Object.entries(fan.angles).some(([key, angle]) => key.includes('fan') && angle !== stats.last!.angles[key])
    )
      stats.fanFrames++;
    stats.chargeTicks = charge;
    stats.radius = state.cureFront?.radius ?? 0;
    stats.survivors = state.epilogue?.survivors.length ?? 0;
    stats.pullScale = this.game.view.view.epilogueScale;
    if (this.state.frame % 60 === 0)
      stats.samples.push({ frame: this.state.frame, charge, distance, radius: stats.radius, phase, fanLevel: fan?.level ?? 0 });
    stats.last = { x: player.transform.x, z: player.transform.z, charge, angles: fan?.angles ?? {} };
  }
  sampleGun(): void {
    const g = this.world.systems.mountedGun,
      s = this.fixtures.gunStats;
    if (!g || !s) return;
    if (g.mounted && this.state.spec?.hud) {
      const root = this.game.ui.hud.root,
        bar = root.querySelector<HTMLElement>('[data-testid=heat-bar]');
      if (
        root.isConnected &&
        bar &&
        bar.getBoundingClientRect().width > 0 &&
        getComputedStyle(bar).visibility === 'visible' &&
        !bar.closest('[hidden]')
      ) {
        s.hudFrames++;
        s.hudHeatErrorMax = Math.max(s.hudHeatErrorMax, Math.abs(Number(bar.getAttribute('aria-valuenow')) - g.heat * 100));
      }
    }
    s.heatPeak = Math.max(s.heatPeak, g.heat);
    if (g.locked) s.lockedFrames++;
    if (g.mounted) s.mountedFrames++;
    if (s.mountedFrames > 0) s.feetMin = Math.min(s.feetMin, (this.world.entities.get(1)?.transform.y ?? 0.7) - 0.7);
  }
  gunReport() {
    const g = this.world.systems.mountedGun,
      s = this.fixtures.gunStats;
    if (!g || !s) return null;
    return {
      ...s,
      feetMin: Number.isFinite(s.feetMin) ? +s.feetMin.toFixed(3) : null,
      heatPeak: +s.heatPeak.toFixed(3),
      heat: +g.heat.toFixed(3),
      locked: g.locked,
      mounted: g.mounted,
      spin: +g.gun.spin.toFixed(2),
      selected: this.world.systems.combat
        ? this.world.systems.combat.runner.loadout.current(this.world.systems.combat.runner.loadout.state.selectedSide).id
        : null,
    };
  }
  sampleMega(): void {
    const m = this.fixtures.mega,
      pursuit = this.world.systems.megaPursuit,
      e = pursuit?.entity();
    if (!m || !pursuit || !e) return;
    const s = pursuit.state,
      mode = s.mode,
      step = m.last ? Math.hypot(e.transform.x - m.last.x, e.transform.z - m.last.z) : 0;
    m.modes[mode] = (m.modes[mode] ?? 0) + 1;
    m.stuckLevelMax = Math.max(m.stuckLevelMax, s.stuck.level);
    if (m.last && mode !== 'coarse' && m.last.mode !== 'coarse' && step > m.stepMaxM) {
      m.stepMaxM = step;
      m.stepFrame = this.state.frame;
    }
    if (m.last && mode === 'detailed' && m.last.mode === 'detailed' && !Status.stunned(e, this.world.tick) && step > 0.5 / 60)
      m.speeds.push(step * 60);
    const d = pursuit.distance();
    m.distanceMinM = Math.min(m.distanceMinM, d);
    if (this.state.frame % 30 === 0) m.samples.push({ frame: this.state.frame, d: +d.toFixed(2), mode, band: pursuit.band() });
    m.last = { x: e.transform.x, z: e.transform.z, mode };
  }
  megaReport() {
    const m = this.fixtures.mega;
    if (!m) return null;
    const sorted = [...m.speeds].sort((a, b) => a - b),
      median = sorted.length ? sorted[sorted.length >> 1] : 0;
    return {
      cruiseMs: +megaAlpha.cruiseMs.toFixed(3),
      detailedMedianMs: +median.toFixed(3),
      cruiseError: sorted.length ? +Math.abs(median / megaAlpha.cruiseMs - 1).toFixed(4) : Infinity,
      detailedFrames: sorted.length,
      stepMaxM: +m.stepMaxM.toFixed(3),
      stepFrame: m.stepFrame,
      modes: m.modes,
      stuckLevelMax: m.stuckLevelMax,
      distanceMinM: +m.distanceMinM.toFixed(2),
      samples: m.samples,
      state: structuredClone(this.world.systems.megaPursuit?.state ?? null),
    };
  }
  sample(): void {
    this.sampleConvoyOverlap();
    this.sampleMega();
    this.sampleGun();
    this.sampleCure();
    this.recordPropPenetration();
    const probes = this.game.view.labProbes(),
      submittedFigures = this.game.view.crowdFigures(),
      figures = new Map(submittedFigures.map(f => [f.id, f]));
    this.sampleCourierAttachments(probes);
    this.sampleSeeThrough(probes);
    const sim: Record<string, number> = {},
      drawn: Record<string, number> = {};
    const clip = this.state.frame % 3 === 0 && this.state.staticSets;
    const frame: SampleFrame = { probes, figures, submittedFigures, sim, drawn, clip, torsos: [], attackerArms: [], dogBodies: [] };
    if (this.state.frame % 3 === 0) this.sampleHeldProps(probes, figures);
    for (const actor of this.state.actors.values()) this.sampleActor(actor, frame);
    this.sampleBodyOverlaps(frame);
    this.sampleVehicleMotion();
    if (this.state.spec?.trace)
      for (const [id, entity] of this.state.vehicles) {
        const v = this.world.entities.get(entity);
        if (!v) continue;
        const list = this.state.vehicleTrack.get(id) ?? [];
        this.state.vehicleTrack.set(id, list);
        list.push([
          this.state.frame,
          +v.transform.x.toFixed(3),
          +v.transform.y.toFixed(3),
          +v.transform.z.toFixed(3),
          +((v.transform.yaw * 180) / Math.PI).toFixed(1),
          +(this.world.systems.districts?.pavingHeight(v.transform.x, v.transform.z) ?? 0).toFixed(3),
        ]);
      }
    if (this.state.frame > 2) {
      this.services.grounding.sampleWheels();
      this.services.grounding.sampleBike();
    }
    this.sampleTorsoContacts(frame.torsos);
    if (this.state.doors.size) this.sampleDoors();
    this.sampleVisibility(figures, sim, drawn);
  }
  /** Frames in which a live body overlaps an L4 convoy vehicle. */
  sampleConvoyOverlap(): void {
    const convoy = this.world.systems.missions?.state.l4?.convoyIds;
    if (
      convoy &&
      [...this.world.entities.iterate()].some(
        e =>
          !e.hidden &&
          !e.corpse &&
          e.health.current > 0 &&
          (e.civilian || e.infected || e.companion || e.escort || e.id === 1) &&
          convoy.some((id, i) => {
            const v = this.world.entities.get(id);
            return !!v && convoyOverlaps(v.transform, i, e.transform, convoyFootprint(e));
          }),
      )
    )
      this.state.convoyOverlapFrames++;
  }
  /** Loose courier attachments (gap to their bone), every 10th frame. */
  sampleCourierAttachments(probes: LabProbes): void {
    if (this.state.frame % 10 === 0 && this.state.spec?.actors?.some(a => a.kind === 'courier') && probes.character) {
      const loose = probes.character.looseAttachments(),
        c = this.state.courierAttachments;
      c.samples++;
      c.attachments = Math.max(c.attachments, loose.length);
      for (const a of loose)
        if (a.gapCm > c.gapMaxCm) Object.assign(c, { gapMaxCm: a.gapCm, frame: this.state.frame, worst: a.name, worstAt: a.at });
    }
  }
  /** See-through cut state: open frames, occluders and cut props. */
  sampleSeeThrough(probes: LabProbes): void {
    const audit = probes.districts?.seeThroughAudit();
    if (audit) {
      if (audit.strength > 0.5) {
        this.state.seeThroughOpen.frames++;
        if (audit.occluder && !this.state.seeThroughOpen.occluders.includes(audit.occluder))
          this.state.seeThroughOpen.occluders.push(audit.occluder);
        this.state.seeThroughOpen.solidRadiusMax = Math.max(this.state.seeThroughOpen.solidRadiusMax, +audit.solidRadius.toFixed(3));
      }
      this.state.seeThroughOpen.cutLowProps = [...new Set([...this.state.seeThroughOpen.cutLowProps, ...audit.cutLowProps])];
      this.state.seeThroughOpen.cutPlacements = [...new Set([...this.state.seeThroughOpen.cutPlacements, ...audit.cutPlacements])];
    }
  }
  /** Held props (coffee, phone) vs the hand, and how high and straight the arm holds them. */
  sampleHeldProps(probes: LabProbes, figures: Map<number, CrowdFigure>): void {
    for (const contact of probes.heldProps) {
      const actor = [...this.state.actors.values()].find(a => a.entity === contact.entity);
      if (!actor) continue;
      this.state.heldPropSamples++;
      const geometry = contact.geometry,
        positions = geometry.getAttribute('position'),
        indices = geometry.index;
      const tris = new Float32Array((indices?.count ?? positions.count) * 3);
      for (let i = 0; i < tris.length / 3; i++)
        this.state.point
          .fromBufferAttribute(positions, indices ? indices.getX(i) : i)
          .applyMatrix4(contact.matrix)
          .toArray(tris, i * 3);
      const hand: TriangleSet = { id: `${actor.id}/handR`, assetId: 'handR', tris: contact.hand, box: boxOf(contact.hand) };
      const prop: TriangleSet = { id: `${actor.id}/${contact.prop}`, assetId: contact.prop, tris, box: boxOf(tris) };
      for (const hit of staticClipping([hand, prop]))
        this.state.heldPropClips.set(actor.id, { ...hit, actor: actor.id, frame: this.state.frame });
      const j = figures.get(contact.entity)?.joints,
        drawnFigure = figures.get(contact.entity);
      if (
        (contact.prop === 'coffee' || contact.prop === 'phone') &&
        drawnFigure?.drawn &&
        j?.hip &&
        j.armL &&
        j.armR &&
        j.foreArmR &&
        j.handR
      ) {
        const shoulderY = (j.armL[1] + j.armR[1]) / 2,
          centreY = (prop.box.min[1] + prop.box.max[1]) / 2;
        const height = (centreY - j.hip[1]) / Math.max(0.05, shoulderY - j.hip[1]);
        const d = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        const straight = d(j.armR, j.handR) / Math.max(1e-3, d(j.armR, j.foreArmR) + d(j.foreArmR, j.handR));
        let h = this.state.holds.get(actor.id);
        if (!h)
          this.state.holds.set(
            actor.id,
            (h = { prop: contact.prop, samples: 0, heightMin: Infinity, heightFrame: -1, straightMax: 0, straightFrame: -1, lods: {} }),
          );
        h.samples++;
        const lod = drawnFigure.lod ?? 'lod1';
        h.lods[lod] = (h.lods[lod] ?? 0) + 1;
        if (height < h.heightMin) {
          h.heightMin = +height.toFixed(3);
          h.heightFrame = this.state.frame;
        }
        if (straight > h.straightMax) {
          h.straightMax = +straight.toFixed(3);
          h.straightFrame = this.state.frame;
        }
      }
    }
  }
  /** Visible gun vs its owner's torso/head and drawn ground, in every state (hands and forearms grip it). */
  sampleGunBody(
    actor: LabActor,
    probes: LabProbes,
    joints: Record<string, number[]> | null,
    shoulders: number[] | undefined,
    visible: boolean,
  ): void {
    if (this.state.frame % 3 === 0 && visible && joints?.hip && joints.head && shoulders) {
      const body: Bone[] = [
        { name: 'torso', a: joints.hip as Vec3, b: shoulders as Vec3, radius: 0.13 },
        { name: 'neck', a: shoulders as Vec3, b: joints.head as Vec3, radius: 0.06 },
        { name: 'head', a: joints.head as Vec3, b: [joints.head[0], joints.head[1] + 0.2, joints.head[2]], radius: 0.16 },
      ];
      for (const gun of probes.gunMeshes.filter(g => g.entity === actor.entity)) {
        const p = gun.geometry.getAttribute('position'),
          index = gun.geometry.index,
          tris = new Float32Array((index?.count ?? p.count) * 3);
        for (let i = 0; i < tris.length / 3; i++)
          this.state.point
            .fromBufferAttribute(p, index ? index.getX(i) : i)
            .applyMatrix4(gun.matrix)
            .toArray(tris, i * 3);
        const hits = boneClipping(body, [{ id: actor.id + '/gun', assetId: 'gun', tris, box: boxOf(tris) }], 0);
        let bottom = 0;
        for (let i = 3; i < tris.length; i += 3) if (tris[i + 1] < tris[bottom + 1]) bottom = i;
        const floor = this.services.grounding.renderedGround(tris[bottom], tris[bottom + 2], tris[bottom + 1] + 1);
        if (floor !== null && tris[bottom + 1] < floor)
          hits.push({
            bone: 'ground',
            prop: actor.id + '/gun',
            asset: 'gun',
            crossing: true,
            clearanceCm: +(100 * (tris[bottom + 1] - floor)).toFixed(1),
          });
        for (const hit of hits) {
          const key = actor.id + '|' + hit.bone,
            old = this.state.gunBodyHits.get(key);
          if (old) old.count++;
          else this.state.gunBodyHits.set(key, { ...hit, actor: actor.id, frame: this.state.frame, count: 1 });
        }
      }
    }
  }
  /** First sight, close-range far-LOD frames and the per-frame track entry; returns the shoulder midpoint. */
  recordActorTrack(
    actor: LabActor,
    e: EntitySnapshot | undefined,
    pose: ActorPose,
    figures: Map<number, CrowdFigure>,
  ): number[] | undefined {
    const { feet, joints, forward, lod, visible, clipName, label, soleLowestY } = pose;
    const em = this.state.emergence,
      out = em && e ? (e.transform.x - em.x) * em.nx + (e.transform.z - em.z) * em.nz : 0;
    if (visible && e && !actor.first)
      actor.first = {
        frame: this.state.frame,
        at: [+e.transform.x.toFixed(3), +e.transform.z.toFixed(3)],
        ...(actor.emerge ? { outM: +out.toFixed(3) } : {}),
      };
    if (
      visible &&
      e &&
      lod === 'lod2' &&
      this.game.view.camera.position.distanceTo(this.state.point.set(e.transform.x, e.transform.y, e.transform.z)) < closeLodM
    )
      actor.farClose++;
    const shoulders = joints?.armL && joints.armR ? joints.armL.map((v, k) => (v + joints!.armR[k]) / 2) : undefined;
    const motion = e?.motion?.speed ?? Math.hypot(e?.survivor?.velocity?.x ?? 0, e?.survivor?.velocity?.z ?? 0);
    actor.track.push({
      frame: this.state.frame,
      ...(this.state.spec?.trace && visible && figures.get(actor.entity)?.appearance
        ? { appearance: figures.get(actor.entity)!.appearance, corpse: !!e?.corpse }
        : {}),
      floor: e ? (this.world.systems.districts?.pavingHeight(e.transform.x, e.transform.z) ?? 0) : undefined,
      clip:
        clipName ??
        (e?.civilian?.state === 'calm' &&
        e.civilian.schedule?.[e.civilian.scheduleStep ?? 0]?.activity === 'sit' &&
        e.civilian.activityUntil
          ? 'sit'
          : undefined),
      feet,
      ...(soleLowestY === undefined ? {} : { soleLowestY }),
      speed: motion,
      ...(label ? { label } : {}),
      ...(this.state.spec?.trace && e ? { at: [+e.transform.x.toFixed(3), +e.transform.z.toFixed(3)] } : {}),
      torsoPitchDeg: joints?.hip && shoulders ? torsoPitch(joints.hip, shoulders, forward) : undefined,
    });
    return shoulders;
  }
  /** One lab actor this frame: distance, pursuit, pose, visibility, track, body contacts, gun and prop clipping. */
  sampleActor(actor: LabActor, frame: SampleFrame): void {
    const { probes, sim, drawn, clip, torsos, attackerArms } = frame;
    const e = this.world.entities.get(actor.entity);
    if (e) {
      actor.distanceM =
        (actor.distanceM ?? 0) + (actor.lastAt ? Math.hypot(e.transform.x - actor.lastAt.x, e.transform.z - actor.lastAt.z) : 0);
      actor.lastAt = { x: e.transform.x, z: e.transform.z };
      actor.maxX = Math.max(actor.maxX ?? -Infinity, e.transform.x);
    }
    if (e && actor.kind === 'infected') this.samplePursuit(actor, e);
    sim[actor.kind] = (sim[actor.kind] ?? 0) + (e && !e.hidden && e.health.current > 0 ? 1 : 0);
    const pose = this.services.poses.actorPose(actor, e, frame);
    const { joints, lod, visible, clipName } = pose;
    if (e && !e.hidden && e.health.current > 0 && !e.corpse && !(e.civilian?.state === 'infected')) {
      const q = this.game.view.project(e.transform.x, e.transform.y + 0.9, e.transform.z);
      if (Math.abs(q[0]) < 0.95 && Math.abs(q[1]) < 0.95 && q[2] < 1) {
        actor.inView++;
        if (!visible) actor.missed++;
      }
    }
    if (visible) {
      actor.drawn++;
      drawn[actor.kind] = (drawn[actor.kind] ?? 0) + 1;
      actor.lod[lod] = (actor.lod[lod] ?? 0) + 1;
    }
    const shoulders = this.recordActorTrack(actor, e, pose, frame.figures);
    if (
      this.state.frame % 3 === 0 &&
      joints?.hip &&
      joints.head &&
      shoulders &&
      visible &&
      e &&
      e.health.current > 0 &&
      !(clipName && unplantedClips.test(clipName))
    ) {
      if (e.infected && e.attachedTo === undefined)
        attackerArms.push({ id: actor.id, bones: this.services.poses.bones(joints, shoulders).filter(b => b.name.startsWith('foreArm')) });
      // Torso, neck and the (chibi) head above its pivot: body-vs-body contact between actors (crowding, melee rings).
      const head = joints.head,
        top: Vec3 = [head[0], head[1] + 0.2, head[2]];
      torsos.push({
        id: actor.id,
        bones: [
          { name: 'spine', a: joints.hip as Vec3, b: shoulders as Vec3, radius: 0.1 },
          { name: 'neck', a: shoulders as Vec3, b: head as Vec3, radius: 0.06 },
          { name: 'head', a: head as Vec3, b: top, radius: 0.11 },
        ],
      });
    }
    this.sampleGunBody(actor, probes, joints, shoulders, visible);
    if (clip && joints && visible)
      for (const h of boneClipping(
        this.services.poses.bones(joints, shoulders),
        this.services.poses.near(joints.hip ?? Object.values(joints)[0]),
        (this.state.spec?.clipping?.slackCm ?? 2) / 100,
      )) {
        const key = `${actor.id}|${h.prop}|${h.bone}`,
          old = this.state.hits.get(key);
        if (!old) this.state.hits.set(key, { ...h, actor: actor.id, frame: this.state.frame, count: 1 });
        else {
          old.count++;
          if ((h.crossing && !old.crossing) || h.clearanceCm < old.clearanceCm) Object.assign(old, h, { frame: this.state.frame });
        }
      }
  }
  /** Courier body vs the corgi and courier torso vs attacker forearms. */
  sampleBodyOverlaps({ courierBody, courierTorso, dogBodies, attackerArms }: SampleFrame): void {
    if (courierBody)
      for (const body of dogBodies) {
        this.state.companion.samples++;
        const depth = bodyOverlap(courierBody, body) * 100;
        if (depth > this.state.companion.overlapMaxCm) {
          this.state.companion.overlapMaxCm = depth;
          this.state.companion.overlapFrame = this.state.frame;
        }
      }
    if (courierTorso)
      for (const arm of attackerArms) {
        const depthCm = bodyOverlap(courierTorso, arm.bones) * 100;
        if (depthCm > this.state.attackOverlap.depthCm) this.state.attackOverlap = { depthCm, frame: this.state.frame, actor: arm.id };
      }
  }
  /** Vehicle yaw rate and body/wall overlaps per frame. */
  sampleVehicleMotion(): void {
    for (const [id, entity] of this.state.vehicles) {
      const e = this.world.entities.get(entity),
        motion = this.state.vehicleMotion.get(id);
      if (!e || !motion) continue;
      const delta = Math.atan2(Math.sin(e.transform.yaw - motion.yaw), Math.cos(e.transform.yaw - motion.yaw));
      motion.yawRateMaxDegS = Math.max(motion.yawRateMaxDegS, (Math.abs(delta) * 60 * 180) / Math.PI);
      motion.yaw = e.transform.yaw;
      const body = this.world.systems.vehicles!.cars.get(entity)?.physics;
      if (body) this.sampleChassis(entity, e, motion, body);
      const def = this.world.systems.vehicles!.cars.get(entity)?.physics.def;
      if (!def) continue;
      for (const b of this.world.entities.iterate())
        if (
          b.id !== entity &&
          !b.hidden &&
          (b.civilian || b.infected || b.companion || b.vehicle || b.traffic || b.kind === 'physics-prop')
        ) {
          if (truckBodyOverlap(e.transform, def.length, def.width, b, this.world)) motion.overlaps++;
        }
      for (const wall of this.world.systems.infected!.nav.walls)
        if (truckWallOverlap(e.transform, def.length, def.width, wall)) motion.overlaps++;
    }
  }
  /** Chassis tilt and sideways slip, and dark frames of a driven intact vehicle. */
  sampleChassis(
    entity: number,
    e: EntitySnapshot,
    motion: VehicleMotion,
    body: { rotation: { x: number; y: number; z: number; w: number } },
  ): void {
    // Chassis tilt (roll/pitch from the body's up axis) and heading vs travel direction (sideways slide) per frame.
    const q = body.rotation,
      tilt = (Math.acos(Math.max(-1, Math.min(1, 1 - 2 * (q.x * q.x + q.z * q.z)))) * 180) / Math.PI;
    if (tilt > (motion.tiltMaxDeg ?? 0)) {
      motion.tiltMaxDeg = +tilt.toFixed(1);
      motion.tiltFrame = this.state.frame;
    }
    if (motion.x !== undefined && motion.z !== undefined) {
      const vx = e.transform.x - motion.x,
        vz = e.transform.z - motion.z;
      if (Math.hypot(vx, vz) * 60 > 3) {
        const fx = Math.cos(e.transform.yaw),
          fz = -Math.sin(e.transform.yaw),
          along = Math.abs(vx * fx + vz * fz),
          side = Math.abs(vx * fz - vz * fx);
        const slip = (Math.atan2(side, along) * 180) / Math.PI;
        if (slip > (motion.slipMaxDeg ?? 0)) {
          motion.slipMaxDeg = +slip.toFixed(1);
          motion.slipFrame = this.state.frame;
        }
      }
    }
    motion.x = e.transform.x;
    motion.z = e.transform.z;
    // A driven, intact vehicle shines its lamps (L9 dry night: the hull and road must read at the game camera).
    const lamps = this.game.view.labProbes().vehicles;
    if (
      lamps &&
      this.world.systems.vehicles!.active === entity &&
      e.health.current > 0 &&
      (e.vehicle?.stage ?? 0) < 3 &&
      !lamps.lit(entity)
    ) {
      motion.darkFrames = (motion.darkFrames ?? 0) + 1;
      motion.firstDarkFrame ??= this.state.frame;
    }
  }
  /** Torso/neck/head contact depth between every pair of actors (2 cm slack). */
  sampleTorsoContacts(torsos: SampleFrame['torsos']): void {
    for (let i = 0; i < torsos.length; i++)
      for (let j = i + 1; j < torsos.length; j++) {
        const depth = bodyOverlap(torsos[i].bones, torsos[j].bones);
        if (depth <= 0.02) continue; // 2 cm slack: soft contact
        const key = `${torsos[i].id}|${torsos[j].id}`,
          old = this.state.bodies.get(key),
          depthCm = Math.round(depth * 1000) / 10;
        if (!old) this.state.bodies.set(key, { a: torsos[i].id, b: torsos[j].id, depthCm, frame: this.state.frame, count: 1 });
        else {
          old.count++;
          if (depthCm > old.depthCm) Object.assign(old, { depthCm, frame: this.state.frame });
        }
      }
  }
  /** Door leaves: how far they open and frames an actor stands in a closed doorway. */
  sampleDoors(): void {
    const state = this.game.view.labProbes().districts?.doorState() ?? [];
    for (const [pid, d] of this.state.doors) {
      const p = this.state.built!.placements.find(q => q.id === pid)!,
        open =
          state.find(s => s.assetId === p.assetId && Math.hypot(s.position[0] - p.position[0], s.position[2] - p.position[2]) < 0.01)
            ?.open ?? 0;
      d.maxOpen = Math.max(d.maxOpen, open);
      const inside = [...this.state.actors.values()].some(a => {
        const e = this.world.entities.get(a.entity);
        return !!e && !e.hidden && e.health.current > 0 && inDoorway(d.way, e.transform);
      });
      if (inside) {
        d.inDoorwayFrames++;
        if (open < 0.95) {
          d.closedFrames++;
          d.firstClosedFrame ??= this.state.frame;
        }
      }
    }
  }
  /** Sim-vs-drawn for everything in the world, not only lab actors (pooled or reanimated infected included). */
  sampleVisibility(figures: Map<number, CrowdFigure>, sim: Record<string, number>, drawn: Record<string, number>): void {
    const all: Record<string, number> = {};
    for (const e of this.world.entities.iterate())
      if (!e.hidden && e.health.current > 0 && (e.infected || e.civilian || e.companion || e.vehicle || e.traffic)) {
        const k = e.infected ? 'infected' : e.civilian ? 'pedestrian' : e.companion ? 'corgi' : 'vehicle';
        all[k] = (all[k] ?? 0) + 1;
      }
    const drawnAll: Record<string, number> = { vehicle: this.game.view.getState().vehicles.length };
    for (const f of figures.values())
      if (f.drawn) {
        const e = this.world.entities.get(f.id);
        const k = e?.infected ? 'infected' : 'pedestrian';
        drawnAll[k] = (drawnAll[k] ?? 0) + 1;
      }
    this.state.visible = {
      frame: this.state.frame,
      sim: { ...all, ...sim, actors: this.state.actors.size },
      drawn: { ...drawnAll, ...drawn },
    };
  }
}
