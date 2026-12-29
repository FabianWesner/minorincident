import { levelTool } from '../../sim/level/levelTools';
/** Scene Lab metric reports assembled from retained probe ledgers without advancing the simulation. */
import { crowdVariety } from '../../render/characters/CrowdAppearance';
import type { Game } from '../../game/Game';
import type { SimWorld } from '../../sim/root/SimWorld';

import { summarizeMotion } from './motion';

import type { LabState } from './LabState';
import type { LabServices } from './LabServices';
import type { LabFixtures } from './LabFixtures';

export class LabReports {
  constructor(
    private readonly state: LabState,
    private readonly game: Game,
    private readonly fixtures: LabFixtures,
    private readonly services: LabServices,
  ) {}
  private get world(): SimWorld {
    return this.game.world;
  }

  clickReport() {
    for (const row of this.state.clicks)
      if (row.started === null) {
        const attack = this.world.events.events(row.tick).find(e => e.type === 'combat.attack' && e.sourceId === 1 && e.tick <= row.until);
        if (attack && row.picked === row.actor) row.started = attack.tick - row.tick;
      }
    // A newer click before this one's swing came replaces it (latest click wins, one queued swing).
    const rows = this.state.clicks
      .map((r, i) => ({ ...r, superseded: r.started === null && (this.state.clicks[i + 1]?.tick ?? Infinity) < r.until }))
      .map(r => ({ ...r, hit: r.picked === r.actor && (r.started !== null || r.superseded) }));
    const swings = this.world.events
      .events(0)
      .flatMap(e =>
        e.type === 'combat.attack' && e.sourceId === 1
          ? [`${e.tick}:${e.actionId.replace('weapon.', '')}${e.style ? `/${e.style}` : ''}`]
          : [],
      );
    return { total: rows.length, misses: rows.filter(r => !r.hit).length, rows, swings };
  }
  async metrics() {
    const actors = this.actorMetrics();
    const { appearance, variety } = this.lookMetrics();
    const clipping = this.state.staticSets ? await this.services.clipping.clipping() : null;
    const bodies = [...this.state.bodies.values()].sort((x, y) => y.depthCm - x.depthCm);
    return {
      collision: this.world.solids.snapshot(),
      marketDoors: this.state.spec?.marketDoors
        ? {
            openness: this.game.view.labControls().staging.districts?.marketDoorOpenness() ?? null,
            posed: this.game.view.labControls().staging.districts?.marketDoorPlacements() ?? [],
          }
        : null,
      armyBoom: this.fixtures.boom
        ? { closedAt: this.fixtures.boomClosedAt, closed: !!this.state.spec?.armyBoom?.closed || !!this.fixtures.boomClosedAt }
        : null,
      scene: this.state.spec?.name ?? null,
      frame: this.state.frame,
      tick: this.world.tick,
      backend: this.game.view.renderer.selectedBackend,
      quality: this.game.quality.tier,
      convoyOverlapFrames: this.state.convoyOverlapFrames,
      courierAttachments: { ...this.state.courierAttachments },
      animalLimbs: { ...this.state.animalLimbs },
      corgiTongue: {
        idleSamples: this.state.corgiTongue.idleSamples,
        idleOutFrames: this.state.corgiTongue.idleOutFrames,
        firstIdleOut: this.state.corgiTongue.firstIdleOut,
        movingSamples: this.state.corgiTongue.movingSamples,
        movingInFrames: this.state.corgiTongue.movingInFrames,
        firstMovingIn: this.state.corgiTongue.firstMovingIn,
      },
      propPenetration: {
        samples: this.state.propPenetrationSamples,
        framesMax: Math.max(0, ...[...this.state.propPenetration.values()].map(m => m.max)),
        pairs: [...this.state.propPenetration.values()],
      },
      props: {
        wrecks: this.game.view.labControls().staging.districts?.wreckGroundGaps() ?? [],
        sinkMaxCm: this.state.propSinkMaxCm,
        samples: this.state.propGroundSamples,
        gaps: this.game.view.labControls().staging.districts?.propGroundGaps() ?? [],
      },
      bodies,
      attackOverlap: { ...this.state.attackOverlap },
      wheels: this.wheelMetrics(),
      ...(this.state.spec?.trace
        ? { vehicleTrack: Object.fromEntries(this.state.vehicleTrack), wheelTrack: Object.fromEntries(this.state.wheelTrack) }
        : {}),
      lodPlaceholders: {
        frames: this.state.placeholders.frames,
        firstFrame: this.state.placeholders.firstFrame,
        assets: [...this.state.placeholders.assets].sort(),
      },
      perf: this.perfMetrics(),
      vehicles: this.vehicleMetrics(),
      grounding: this.grounding(),
      pursuit: this.pursuitMetrics(),
      aim: this.aimMetrics(),
      cure: this.fixtures.cureStats ? { ...this.fixtures.cureStats, last: undefined, health: undefined } : null,
      megaAlpha: this.services.sampling.megaReport(),
      minigun: this.services.sampling.gunReport(),
      specials: this.state.specials,
      heldProps: {
        samples: this.state.heldPropSamples,
        intersections: this.state.heldPropClips.size,
        holds: Object.fromEntries(this.state.holds),
      },
      seeThrough: { ...this.state.seeThroughOpen },
      appearance,
      companion: { ...this.state.companion },
      bike: { ...this.state.bike },
      variety,
      actors,
      clicks: this.clickReport(),
      visibility: this.state.visible,
      lods: this.services.clipping.lods(),
      clipping: clipping?.summary ?? null,
      emergence: this.emergenceMetrics(),
      doors: this.doorMetrics(),
      log: [...this.state.log],
    };
  }
  /** Drawn frozen corpses and ground pickups against the exact support at their drawn xz (cm; one walkable layer per column in these scenes). */
  /** Per-actor report: position, state, drawn/in-view frames, LODs, motion summary and (traced) track. */
  actorMetrics() {
    return Object.fromEntries(
      [...this.state.actors.values()].map(a => {
        const e = this.world.entities.get(a.entity);
        return [
          a.id,
          {
            kind: a.kind,
            entity: a.entity,
            position: e ? [+e.transform.x.toFixed(3), +e.transform.z.toFixed(3)] : null,
            yawDeg: e ? +((e.transform.yaw * 180) / Math.PI).toFixed(1) : null,
            travelM: a.distanceM ?? 0,
            maxX: a.maxX ?? null,
            heldWeapon: e?.civilian?.ally?.actionId ?? e?.civilian?.ally?.weapon ?? null,
            targetId: e?.civilian?.ally?.targetId ?? null,
            state:
              e?.civilian?.state ??
              e?.infected?.state ??
              e?.companion?.state ??
              (a.kind === 'courier' ? e?.survivor?.animation : undefined) ??
              null,
            health: e?.health.current ?? null,
            drawnFrames: a.drawn,
            inViewFrames: a.inView,
            missedInViewFrames: a.missed,
            lod: a.lod,
            firstDrawn: a.first ?? null,
            farLodCloseFrames: a.farClose,
            ...(a.emerge ? { emerge: true } : {}),
            motion: summarizeMotion(a.track),
            ...(this.state.spec?.trace
              ? {
                  track: a.track.map(f => ({
                    ...f,
                    feet: f.feet.map(c => ({ heel: c.heel.map(v => +v.toFixed(3)), toe: c.toe.map(v => +v.toFixed(3)) })),
                  })),
                }
              : {}),
          },
        ];
      }),
    );
  }
  /** Looks each actor showed and the variety of the visible crowd looks. */
  lookMetrics() {
    const appearance = [...this.state.actors.values()]
      .map(a => ({
        actor: a.id,
        looks: [...new Set(a.track.flatMap(f => (f.appearance ? [f.appearance.key] : [])))],
        corpseFrames: a.track.filter(f => f.appearance && f.corpse).length,
      }))
      .filter(a => a.looks.length);
    const visibleLooks = this.game.view
      .diagnostics().figures()
      .filter(
        f => f.drawn && f.appearance && !this.world.entities.get(f.id)?.corpse && (this.world.entities.get(f.id)?.health.current ?? 0) > 0,
      )
      .sort((a, b) => a.id - b.id);
    const variety = Object.fromEntries(
      (['infected', 'pedestrian'] as const).map(kind => [
        kind,
        crowdVariety(
          visibleLooks
            .filter(f => {
              const e = this.world.entities.get(f.id)!;
              return kind === 'infected'
                ? !!e.infected &&
                    ['infected.runner', 'infected.sprinter'].includes(e.archetype) &&
                    !/firefighter|police|guard|lab-|patient-zero/.test(e.appearance?.asset ?? '')
                : !!e.civilian && !e.infected;
            })
            .map(f => f.appearance!),
        ),
      ]),
    );
    return { appearance, variety };
  }
  /** Tyre gaps per vehicle wheel with its hub spike and step. */
  wheelMetrics() {
    return Object.fromEntries(
      [...new Set([...this.state.wheels.values()].map(w => w.vehicle))].map(id => [
        id,
        [...this.state.wheels.values()]
          .filter(w => w.vehicle === id)
          .map(w => {
            const h = this.state.hubs.get(`${w.vehicle}|${w.wheel}`);
            return {
              ...w,
              hubSpikeCm: h?.spikeCm ?? 0,
              hubSpikeFrame: h?.spikeFrame ?? 0,
              hubStepCm: h?.stepCm ?? 0,
              hubStepFrame: h?.stepFrame ?? 0,
            };
          }),
      ]),
    );
  }
  /** Face animation per frame over the run (totals are cumulative; frames after the first 30 count). */
  faceRates() {
    const perf = this.state.perf;
    const a = perf[Math.min(30, perf.length - 1)],
      b = perf.at(-1);
    const n = perf.length - 1 - Math.min(30, perf.length - 1);
    if (!a || !b || n <= 0) return null;
    const rate = (k: 'faceMs' | 'faces' | 'faceCandidates', digits: number) => Math.round((((b[k] ?? 0) - (a[k] ?? 0)) / n) * 10 ** digits) / 10 ** digits;
    return { msPerFrame: rate('faceMs', 4), animatedPerFrame: rate('faces', 1), candidatesPerFrame: rate('faceCandidates', 1) };
  }
  /** Draw call, triangle and step-time bands over the run. */
  perfMetrics() {
    const q = (a: number[], p: number) =>
      a.length ? Math.round(a.slice().sort((x, y) => x - y)[Math.floor((a.length - 1) * p)] * 100) / 100 : null;
    const band = (pick: (p: LabState['perf'][number]) => number) => {
      const a = this.state.perf.map(pick);
      return { p50: q(a, 0.5), p95: q(a, 0.95), max: q(a, 1) };
    };
    return {
      drawCalls: band(p => p.drawCalls),
      triangles: band(p => p.triangles),
      shadowDrawCalls: band(p => p.shadowDrawCalls),
      shadowTriangles: band(p => p.shadowTriangles),
      stepMs: band(p => p.stepMs),
      faces: this.faceRates(),
      lastFrame: this.state.perf.at(-1) ?? null,
      note: 'view draws/triangles exclude the shadow pass (reported separately); stepMs = CPU ms of one sim tick + render submission, not GPU time',
    };
  }
  /** Per-vehicle pose, motion extremes, lights, ride and damage. */
  vehicleMetrics() {
    return Object.fromEntries(
      [...this.state.vehicles].map(([id, entity]) => {
        const e = this.world.entities.get(entity);
        return [
          id,
          e
            ? {
                entity,
                position: [+e.transform.x.toFixed(3), +e.transform.z.toFixed(3)],
                yawDeg: +((e.transform.yaw * 180) / Math.PI).toFixed(1),
                yawRateMaxDegS: this.state.vehicleMotion.get(id)?.yawRateMaxDegS ?? 0,
                bodyOverlaps: this.state.vehicleMotion.get(id)?.overlaps ?? 0,
                tiltMaxDeg: this.state.vehicleMotion.get(id)?.tiltMaxDeg ?? 0,
                tiltFrame: this.state.vehicleMotion.get(id)?.tiltFrame ?? -1,
                slipMaxDeg: this.state.vehicleMotion.get(id)?.slipMaxDeg ?? 0,
                slipFrame: this.state.vehicleMotion.get(id)?.slipFrame ?? -1,
                driven: this.world.systems.vehicles!.active === entity,
                headlightsDarkFrames: this.state.vehicleMotion.get(id)?.darkFrames ?? 0,
                firstDarkFrame: this.state.vehicleMotion.get(id)?.firstDarkFrame ?? -1,
                rideRemainingM: levelTool('truck-ride-remaining')(this.state.vehicleMotion.get(id)?.ride),
                health: Math.round(e.health.current),
                decay: e.vehicle?.decay ?? null,
                speed: +(e.vehicle?.speed ?? e.traffic?.speed ?? 0).toFixed(2),
              }
            : null,
        ];
      }),
    );
  }
  /** Pursuit stalls per infected and the attack/bite counters. */
  pursuitMetrics() {
    return {
      actors: Object.fromEntries(
        [...this.state.pursuit].map(([id, p]) => [
          id,
          {
            stuckRunMax: p.stuckRunMax,
            stuckFrame: p.stuckFrame,
            lostNearFrames: p.lostNearFrames,
            overshootMaxM: +p.overshootMaxM.toFixed(2),
          },
        ]),
      ),
      courierSwings: this.state.attacks.swings,
      courierAttacks: this.state.attacks.courier,
      hullWindups: this.state.attacks.hull,
      hullHits: this.state.attacks.hullHits,
      firstAttackFrame: this.state.attacks.firstFrame,
      bites: this.state.attacks.bites,
      firstBiteFrame: this.state.attacks.firstBiteFrame,
    };
  }
  /** Keyboard auto-aim shots: hit share and intent error. */
  aimMetrics() {
    return {
      shots: this.state.aim.shots.length,
      hitShare: this.state.aim.shots.length
        ? +(this.state.aim.shots.filter(x => this.state.aim.hit.has(x.attackId)).length / this.state.aim.shots.length).toFixed(3)
        : 0,
      intentErrorMaxDeg: +Math.max(0, ...this.state.aim.shots.map(x => x.errorDeg)).toFixed(2),
      misses: this.state.aim.shots
        .filter(x => !this.state.aim.hit.has(x.attackId))
        .map(x => ({ frame: x.frame, errorDeg: +x.errorDeg.toFixed(2) })),
    };
  }
  /** The house emergence door and release point. */
  emergenceMetrics() {
    return this.state.emergence
      ? {
          building: this.state.emergence.house,
          door: {
            x: +this.state.emergence.x.toFixed(3),
            z: +this.state.emergence.z.toFixed(3),
            nx: this.state.emergence.nx,
            nz: this.state.emergence.nz,
          },
          release: [+this.state.emergence.ox.toFixed(3), +this.state.emergence.oz.toFixed(3)],
          residents: this.state.emergence.ids.length,
          doorOpenedFrame: this.state.emergence.openFrame,
        }
      : null;
  }
  /** Door leaf openness and closed-doorway frames. */
  doorMetrics() {
    return Object.fromEntries(
      [...this.state.doors].map(([id, d]) => [
        id,
        {
          closedFrames: d.closedFrames,
          firstClosedFrame: d.firstClosedFrame,
          inDoorwayFrames: d.inDoorwayFrames,
          maxOpen: +d.maxOpen.toFixed(2),
        },
      ]),
    );
  }
  grounding() {
    const d = this.world.systems.districts,
      probes = this.game.view.labControls().staging;
    if (!d) return null;
    const off = (b: { x: number; y: number; z: number }) => Math.abs(b.y - d.pavingHeight(b.x, b.z)) * 100;
    const corpses = probes.drawnCorpses(),
      pickups = probes.drawnPickups();
    const round = (b: { id: number; x: number; y: number; z: number }) => ({
      id: b.id,
      at: [+b.x.toFixed(2), +b.y.toFixed(2), +b.z.toFixed(2)],
      support: +d.pavingHeight(b.x, b.z).toFixed(2),
      offCm: +off(b).toFixed(1),
    });
    return {
      corpses: corpses.length,
      corpseOffMaxCm: +Math.max(0, ...corpses.map(off)).toFixed(1),
      pickups: pickups.length,
      pickupOffMaxCm: +Math.max(0, ...pickups.map(off)).toFixed(1),
      worst: [...corpses, ...pickups]
        .map(round)
        .sort((a, b) => b.offCm - a.offCm)
        .slice(0, 5),
    };
  }
}
