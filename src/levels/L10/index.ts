import { hangarTalk } from './hangarBriefing';
import { megaShowingOf } from './mega/showing';
import { megaProfiles } from './mega/profile';
import { megaAlpha } from './mega/constants';
import { l10PursuitOf } from './services';
import { gameplay as districtGameplay } from './districtGameplay';
import { levelToolingEnabled } from '../../sim/level/levelTools';
import { labTools } from './labApi';
/**
 * Level 10 finale package: mission graph (anchors from D-CURE), layout preparation, the world installation that exists
 * before the Mission (evac motorbike, Mega pursuit, mounted gun, encounters) and the Mission adapter around the finale
 * controller (LevelTenFinale), including what a death retry keeps.
 */
import { installCombatStaging } from './combatStaging';
import { installCompanionGuide } from './companion';
import { migrateFinaleActor } from './actorState';
import { installNpcSystems } from '../../sim/root/npcSystems';
import { installCureFire } from './fire';
import { publishEncounterResidency } from './encounters/residency';
import { cureRackCapacity, cureRackPickups } from './data/story';
import { adoptLiveArsenal } from '../../sim/progression/Campaign';
import { boundaryOf } from '../../sim/progression/campaignBoundary';
import { level10Preset } from './preset';
import type { LevelController, LevelInteraction, LevelPackage, SnapshotSeam } from '../../sim/level/level';
import type { Mission } from '../../sim/missions/Mission';
import type { Anchor } from '../../sim/missions/types';
import type { DistrictWorld } from '../../sim/world/DistrictWorld';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import { level10Rules } from './rules';
import { level10Hooks } from './hooks';
import { LevelTenFinale } from './LevelTenFinale';
import { LevelTenEncounters } from './LevelTenEncounters';
import { installMegaPursuit } from './mega/install';
import { finaleGunPlacement } from './data/finale';
import { TickSlot } from '../../core/SimPhase';
import { curePursuitRoute } from './district';
import { levelTenMission } from './mission';
import { l10EncountersOf, l10Services } from './services';
import { enforceCureArsenal, migrateCureResume, restoreHandoverCorgi, validCureCheckpoint } from './cureSave';
import { levelTenPresentation } from './presentation';
import { applyCrashWreckDamage, stageCrashWreck } from './crashWreck';
import { applyPopulationPolicy, deriveStoryLock, type LevelFlag, type LevelWorldFlags } from '../../sim/level/worldFlags';
import { storyBeat, type StoryShot } from '../../sim/missions/story';
import { levelTenDialogue } from './dialogue';
import { dHypot } from '../../core/deterministicMath';
import { l10EntityTicks } from './mega/actorState';

/** Anchors from the loaded D-CURE district (the crash start falls back to D-CROSSING's crawl end). */
function districtAnchors(world: DistrictWorld): (name: string) => Anchor | undefined {
  return name => {
    const cure = world.districts.find(d => String(d.id) === 'D-CURE');
    const district = cure ?? (name === 'cure-crash' ? world.districts.find(d => d.id === 'D-CROSSING') : undefined);
    const at = district?.layout.anchors[cure ? name : 'crawl-end'];
    return district && at
      ? { x: at.position[0] + district.origin[0], z: at.position[2] + district.origin[1], y: at.position[1], radius: 2 }
      : undefined;
  };
}

/** One reusable ride for the evac road trial, the Mega pursuit, the finale minigun, then the encounters with their tick. */
function installWorld(world: SimWorld): void {
  installCompanionGuide(world);
  installCureFire(world);
  installCombatStaging(world);
  const services = l10Services(world);
  applyPopulationPolicy(world.systems.infected!.population, { strict: true });
  stageCrashWreck(world);
  if (![...world.entities.iterate()].some(e => e.bicycle)) world.systems.vehicles!.bicycle.spawnMotorbike({ x: 1090, z: 45 }, 0);
  // Begin off screen at the river exit so the first pass happens before the shorter paddock turn.
  const pursuit = installMegaPursuit(world, { route: curePursuitRoute, profile: megaProfiles.armouredTrail, introduceTick: world.tick + 38 * 60 });
  services.pursuitSystem = pursuit;
  services.pursuit = {
    snapshot: () => pursuit.snapshot(),
    ticks: pursuit.ticks,
    restore(snapshot, respawn = true) {
      const ready = world.systems.missions?.state.checkpoint === 'cure-disperse-ready';
      // The finale restores its captured alive/dead state; the dispersal checkpoint also retains the captured position.
      pursuit.restore(snapshot, respawn && !ready, false);
      migrateFinaleActor(pursuit.entity());
    },
  };
  const d = world.systems.districts!.districts.find(d => d.id === 'D-CURE');
  const at = d?.layout.anchors['dispersal-origin'];
  if (d && at) world.installMountedGun(finaleGunPlacement({ x: at.position[0] + d.origin[0], z: at.position[2] + d.origin[1] }));
  services.encounters = new LevelTenEncounters(world);
  world.systems.chunks?.events.on('preparing', () => publishEncounterResidency(world, services.encounters));
  world.systems.infected!.events.on('alpha.roar', event => {
    if (event.type !== 'alpha.roar') return;
    const actor = world.entities.get(event.actorId);
    if (actor?.infected?.pursuit && actor.infected.megaPhase === 2) services.encounters?.callWave();
  });
  world.events.on('sim.tick', () => services.encounters?.update(), TickSlot.encounterDirector);
}

/** What a death retry keeps from the failed attempt (never on a save resume). */
interface L10Retained {
  /** The persistent pursuer keeps the distance it already walked (HP/timers still come from the checkpoint). */
  megaPosition: { id: number; transform: EntitySnapshot['transform'] } | null;
  /** The Mega was introduced and alive at the death: it keeps hunting after the retry, even when the checkpoint predates it. */
  megaHunting?: boolean;
  charge: number | null;
  charging: boolean;
  overpass: boolean;
  /** Radio beats are one-shots across a retry: rewinding their flags could replay several lines at once or stretch the cadence. */
  finaleRadio?: { beats: boolean[]; nextBeat: number; reyesLoop: number; sinkholeWarning: boolean };
}

export class L10Controller implements LevelController {
  readonly id = 'L10';
  worldFlags(): LevelWorldFlags {
    return l10EncountersOf(this.mission.world)?.worldFlags() ?? {};
  }
  constructor(
    readonly level: LevelTenFinale,
    private readonly mission: Mission,
  ) {
    l10Services(mission.world!).controllerOwnsPursuit = true;
  }
  seams(): Record<string, SnapshotSeam> {
    const pursuit = l10Services(this.mission.world!).pursuit;
    return pursuit ? { megaPursuit: pursuit } : {};
  }
  /** While the picture is with the Mega, and while Voss talks to her, she stands still. From 8 s into the cure front the epilogue holds the courier's input (credits skip through it) until it is done. */
  story(): StoryShot | null {
    const { cureFront, epilogue } = this.mission.state;
    if (megaShowingOf(this.mission.state)) return storyBeat('l10-mega');
    if (hangarTalk(this.mission)) return storyBeat('l10-hangar');
    return cureFront && cureFront.elapsed >= 8 * 60 && epilogue?.phase !== 'done' ? storyBeat('l10-epilogue') : null;
  }
  /** The finale's states as level-neutral world flags: the released cure calms every hostile, the installed cure makes the
   *  Mega mortal, the console charge is the held position, the arena gate switch is the trap. */
  worldFlag(flag: LevelFlag): boolean {
    const { def, state } = this.mission,
      s = state.states;
    switch (flag) {
      case 'hostilesCalmed':
        return !!s['cure-released'];
      case 'bossVulnerable':
        return !!s['cure-installed'];
      case 'finaleActive':
        return !!s['cure-installed'] && !s['cure-released'];
      case 'holdingPosition':
        return !!s['charge-active'];
      case 'objectiveCarried':
        return !!s['cure-carried'] && !s['cure-installed'];
      case 'bossReveal':
        return !!s['mega-reveal-active'];
      case 'trapArmed':
        return !!def.anchors['cure-console'] && !!s['arena-equipped'];
      case 'trapSpent':
        return !!s['gate-spent'];
    }
  }
  /** The console is a scripted `hold` step, but pressing E at the console starts the charge; the release step completes on
   *  a flag set by an E press there (it had no ring, prompt or touch button). Both are presented as console interactions. */
  interactions(): LevelInteraction[] {
    const { def, state } = this.mission,
      out: LevelInteraction[] = [];
    if (!def.anchors['cure-console']) return out;
    const trigger = { kind: 'interact', anchor: 'cure-console', seconds: 0.6 } as const;
    if (state.steps.hold.status === 'active' && !state.states['charge-active']) {
      const hold = def.steps.find(s => s.id === 'hold')!;
      out.push({ step: { ...hold, text: 'Activate the dispersal console', type: 'interact', complete: trigger }, trigger, ring: true });
    }
    if (state.steps.release?.status === 'active' && !state.states['cure-released']) {
      const release = def.steps.find(s => s.id === 'release')!;
      out.push({ step: { ...release, type: 'interact', complete: { ...trigger } }, trigger: { ...trigger }, ring: true });
    }
    return out;
  }
  /** After a crossing hand-over the arsenal is gone; say so as the level opens. */
  init(): void {
    const { world, state } = this.mission;
    if (world.systems.progression?.campaign?.crossingHandover)
      state.subtitle = { id: 'l10.arsenal-lost', text: levelTenDialogue['L10.crash'], until: world.tick + 480 };
  }
  update(): void {
    this.level.update();
    // Derived anew on every tick: the beats above begin and end in the story and in the finale, and no lock may outlive its beat.
    // Where a beat ends it starts afresh, so that the press which ended it does not end the next one too.
    deriveStoryLock(this.mission.world, false);
  }
  radioTicks(id: string): number | undefined {
    return id === 'L10.research' ? 840 : undefined;
  }
  /**
   * The dispersal console is a retry point inside the final assault. Do not serialize a living ordinary pack on its doorstep:
   * restoring that pack after every death recreated the same lethal camp. Keep the live encounter and corpses untouched; only
   * this checkpoint's retry snapshot gets cleared.
   */
  filterCaptured(entities: EntitySnapshot[], checkpointId: string | null): EntitySnapshot[] {
    if (!['cure-complex', 'cure-disperse-ready'].includes(checkpointId ?? '')) return entities;
    const player = () => this.mission.world.entities.get(1)!.transform;
    return entities.filter(
      entity =>
        !entity.infected ||
        entity.infected.pursuit ||
        entity.health.current <= 0 ||
        dHypot(entity.transform.x - player().x, entity.transform.z - player().z) > 30,
    );
  }
  retainOnRetry(): L10Retained {
    const { world, state } = this.mission;
    const liveMega = l10PursuitOf(world)?.alive() ? l10PursuitOf(world)!.entity() : null;
    return {
      megaPosition: liveMega && { id: liveMega.id, transform: { ...liveMega.transform } },
      megaHunting: !!liveMega,
      charge: state.states['cure-installed'] ? state.counters['charge-ticks'] : null,
      charging: !!state.states['charge-active'],
      overpass: !!state.states['l10-overpass-mega'],
      finaleRadio: state.states['l10-finale-beat-0']
        ? {
            beats: Array.from({ length: 10 }, (_, i) => !!state.states[`l10-finale-beat-${i}`]),
            nextBeat: state.counters['l10-finale-next-beat-tick'] ?? 0,
            reyesLoop: state.counters['l10-reyes-loop-ticks'] ?? 0,
            sinkholeWarning: !!state.states['l10-sinkhole-warning'],
          }
        : undefined,
    };
  }
  /** The route timing includes its playable epilogue; title and credits have their own presentation clock. */
  storyTicksAfterRoute(): number | undefined {
    const { epilogue, cureFront, counters } = this.mission.state;
    return epilogue && cureFront ? Math.max(0, cureFront.elapsed - counters['epilogue-ticks']) : undefined;
  }
  /** The ending plays on after the result. */
  continuesAfterResult(): boolean {
    return !!this.mission.state.epilogue;
  }
  /** A death after the cure was released replays the release instead of restoring a checkpoint. */
  interceptRetry(): boolean {
    if (!this.mission.state.cureFront) return false;
    this.level.cure.apply();
    return true;
  }
  patchRestoredState(retained: unknown): void {
    const r = retained as L10Retained | undefined,
      { state } = this.mission;
    // A picture of the Mega belongs to the moment it was taken in: after a retry or Continue it is over, and she can move at once.
    state.counters['mega-showing-left'] = 0;
    state.states['mega-reveal-active'] = false;
    if (!r) return;
    if (r.overpass) state.states['l10-overpass-mega'] = true;
    if (r.finaleRadio) {
      r.finaleRadio.beats.forEach((seen, i) => {
        if (seen) state.states[`l10-finale-beat-${i}`] = true;
      });
      state.counters['l10-finale-next-beat-tick'] = Math.max(state.counters['l10-finale-next-beat-tick'] ?? 0, r.finaleRadio.nextBeat);
      state.counters['l10-reyes-loop-ticks'] = Math.max(state.counters['l10-reyes-loop-ticks'] ?? 0, r.finaleRadio.reyesLoop);
      if (r.finaleRadio.sinkholeWarning) state.states['l10-sinkhole-warning'] = true;
    }
    if (r.charge !== null) {
      // A new-beat checkpoint restores that beat's exact charge; earlier/legacy checkpoints keep the live charge.
      if ((state.counters['finale-beat-checkpoint'] ?? 0) === 0) {
        state.counters['charge-ticks'] = Math.max(state.counters['charge-ticks'], r.charge);
        state.states['charge-ready'] = state.counters['charge-ticks'] >= 3600;
      }
      state.states['charge-active'] = r.charging;
    }
  }
  patchRestoredEntities(entities: EntitySnapshot[], retained: unknown): void {
    const state = this.mission.state;
    if (state.states['finale-beats-ready'] && !state.states['legacy-finale']) return;
    const position = (retained as L10Retained | undefined)?.megaPosition;
    if (!position) return;
    const mega = entities.find(e => e.id === position.id && e.infected?.pursuit);
    if (mega) Object.assign(mega.transform, position.transform);
  }
  afterSeams(retained: unknown, resume: boolean): void {
    this.level.afterRestore(resume);
    this.level.cure.apply();
    // PO 2026-12-16 ("after I died the first time, the Mega is gone"): a checkpoint captured before the introduction restored the
    // pursuit as dormant with its original introduction delay. A Mega that was already hunting re-enters at once, off screen
    // behind her (MegaPursuit.introduce), and keeps hunting.
    const pursuit = l10PursuitOf(this.mission.world);
    if ((retained as L10Retained | undefined)?.megaHunting && pursuit && pursuit.state.mode === 'dormant' && !pursuit.state.id)
      pursuit.state.introduceTick = Math.min(
        pursuit.state.introduceTick ?? Infinity,
        this.mission.world.tick + Math.round(megaAlpha.retryIntroduceS * 60),
      );
  }
}

export const levelTen: LevelPackage<'L10'> = {
  entityTicks: l10EntityTicks,
  prepareActorRestore: migrateFinaleActor,
  districtGameplay,
  tools: levelToolingEnabled ? labTools : undefined,
  dialogue: levelTenDialogue,
  presentation: levelTenPresentation,
  id: 'L10',
  title: 'The Cure',
  rules: level10Rules,
  hooks: level10Hooks,
  installPopulation(world) {
    installNpcSystems(world);
    world.systems.combat!.setLoadout(['weapon.fists'], ['weapon.fists']);
    world.systems.npcs!.companion.forceSafe = true;
    world.systems.npcs!.companion.spawn();
  },
  mission: (resolve, districts) =>
    levelTenMission(
      districts ? districtAnchors(districts) : name => (name === 'cure-crash' ? resolve('D-CROSSING', 'crawl-end') : undefined),
    ),
  installWorld: world => installWorld(world),
  createController: (mission: Mission) => new L10Controller(new LevelTenFinale(mission), mission),
  campaign: {
    rackSize: cureRackCapacity,
    /** Starts empty by story (the hangar rack). */
    startRack: { LEFT: [], RIGHT: [] },
    rackPickups: cureRackPickups,
    /** The finale's guns need no reloads. */
    bottomlessRanged: true,
    preset: level10Preset,
    directHandover: true,
    normalizeSave: enforceCureArsenal,
    applyCarried: (world, save) => {
      restoreHandoverCorgi(world, save);
      applyCrashWreckDamage(world, save);
    },
    /** The hangar armory's flamethrower grant replaces the racks with the hangar issue. */
    rackResetGrant: 'weapon.flamethrower',
    resume: { migrate: migrateCureResume, valid: validCureCheckpoint },
    autoBegin: 'world',
    autosave: {
      checkpointSet: true,
      checkpointRestored: true,
      signal: name => name === 'cure-released' || name.startsWith('epilogue-'),
    },
    resumable: save => !!save.levelResume,
    /** The finale's resume point exists only after the crossing hand-over was committed. */
    validSave: save => save.levelResume === undefined || !!save.crossingHandover,
    /** A finished run keeps no resume point; otherwise every checkpointed save refreshes it with the live arsenal. */
    liveSave(save, world, live) {
      const phase = world.systems.missions?.state.phase;
      if (phase === 'result' || phase === 'progression' || !!world.systems.missions?.state.result) delete save.levelResume;
      else if (boundaryOf(save, 'L10') !== 'before' && save.crossingHandover && world.systems.missions?.state.checkpoint) {
        const progress = world.systems.progression?.campaign;
        if (progress) {
          adoptLiveArsenal(save, progress);
          save.world = structuredClone(progress.world);
        }
        save.levelResume = { ...world.systems.missions.saveResume(live.atCheckpoint), level: 'L10', cameraZoom: live.cameraZoom() };
      }
    },
  },
};
