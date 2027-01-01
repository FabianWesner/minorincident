import { storyCast } from '../../presentation/storyCast';
import { arenaBoss } from './actorState';
/** Level 8 presentation: the zoo escape shot, the exit gate opening and the canopy thinning over the boss arenas. */
import type { LevelPresentation } from '../../presentation/levelPresentation';
import { l8Of } from './access';
import { arenaCall, lineRules } from './lineRules';
import { zooSoldier } from './speaker';

const keeperLines = [
  'L8.nadia-path',
  'L8.nadia-lion',
  'L8.nadia-elephant',
  'L8.nadia-elephant-pass',
  'L8.nadia-flamingo-pass',
  'L8.nadia-zebra-pass',
  'L8.nadia-gorilla-pass',
  'L8.nadia-safe',
  'L8.nadia-gate-breach',
];

export const levelEightPresentation: LevelPresentation = {
  cast: storyCast([
    { look: 'person.nadia', matches: (world, e) => world.systems.missions?.state.actors.nadia === e.id },
    { look: 'person.hale', matches: (world, e) => world.systems.missions?.state.actors.majorHale === e.id },
    { look: 'person.reyes', matches: (world, e) => world.systems.missions?.state.actors.privateReyes === e.id },
  ]),
  actor: {
    traits(entity) {
      const boss = arenaBoss(entity);
      if (!boss) return undefined;
      return {
        healthBarHidden: boss.arena === 'elephant' && !boss.engaged,
        scale: boss.arena === 'monkey' && boss.slot === 6 ? 1.4 : 1,
        boss: true,
        healthBarMandatory: boss.engaged,
        exposedUntil: boss.exposedUntil,
        stalkWeight: boss.hunt ? 1 : 0.6,
        landingIndex: boss.slot,
      };
    },
  },
  config: {
    loading: {
      soloPreRender: true,
    },
    district: {
      lowBatchShadowsOff: true,
      modelAssets: { 'prop.crowd-fence': 'prop.keeper-rail' },
      decayReferences: true,
      // The tunnel encloses the car's original solid. Park outside the closed east wall on the service road.
      backdropParking: { 'D-ZOO/veh.sedan-red:428': [120, 43, Math.PI / 2] },
    },
    hud: {
      /** Player-facing labels of the retry checkpoints (after "Retry from"). */
      checkpointNames: {
        start: 'the zoo entrance',
        sanctuary: 'the sanctuary',
        breach: 'the breached sanctuary',
        'escape-route': 'the escape route',
      },
    },
    crowd: {
      civilianAlarm: ({ states }) => !!states.breached && !states.aboard,
      castOnly: true,
      // A full escort enters the plaza together during the briefing.
      fullRateCastLimit: 16,
      futureAlphas: true,
      // Story actors entering after Begin register their models behind the loading card with the sanctuary animals.
      castRoles: () => ['infected.dog', 'inf.dog-k9', 'inf.mega-alpha'],
      pairedAnimalSpecies: ['lion', 'gorilla', 'elephant', 'zebra', 'flamingo', 'monkey', 'lioness'],
      // The brief wall shot cannot wait for first-visibility streaming.
      loadingBatches: [
        ['inf.mega-alpha', 'lod0'],
        ['infected.dog', 'lod1'],
      ],
      bakeSliceMs: 8,
      sharedAlphaSurface: 'intermediate',
      loadingModels: ['npc.national-guard'],
    },
    // The animal tells layer the movement warning with the species voice: the warning bank loads with the level.
    // The entrance alarm and the breaking gates come from the other two.
    audio: { levelBanks: ['telegraph', 'street-panic', 'vehicles'] },
  },
  story: {
    line: (_world, id) => (id === 'L8.arena' ? arenaCall : lineRules[id]),
    /** The broadcast is a radio line. */
    caption: (_world, id, text) => (id === 'L8.broadcast' ? `Radio: ${text}` : undefined),
    speaking: (world, id) => {
      const mission = world.systems.missions,
        subtitle = mission?.state.subtitle;
      if (world.scenario !== 'L8' || !subtitle) return false;
      const zoo = l8Of(mission)?.state;
      if (subtitle.id === 'L8.gate-soldier' || (subtitle.id.startsWith('L8.route-') && subtitle.id.endsWith('.soldier')))
        return zooSoldier(world, subtitle.id, subtitle.until) === id;
      if (keeperLines.includes(subtitle.id)) return zoo?.keeperId === id;
      if (subtitle.id === 'L8.hale-greeting' || subtitle.id === 'L8.hale-breach' || subtitle.id === 'L8.hale-dying') {
        const hale = world.entities.get(zoo?.haleId ?? 0);
        return zoo?.haleId === id && !!hale?.civilian && hale.health.current > 0 && !hale.infection && !hale.infected;
      }
      if (subtitle.id.startsWith('L8.route-') && !subtitle.id.endsWith('.soldier')) return zoo?.keeperId === id;
      return false;
    },
  },
  objective: {
    // The level's own rescue: the group she got into the transport (always shown, also 0), and who of it did not get there.
    resultStats: mission => ({ saved: mission.state.result?.rescued ?? 0, lost: l8Of(mission)?.lostFromGroup() }),
    text: (mission, fallback) => {
      const zoo = l8Of(mission);
      if (!zoo) return undefined;
      const w = mission.world,
        s = mission.state;
      const seated = w.systems.vehicles!.active === zoo.state.carId;
      // One stable message for the whole hold (it used to flip with the nearest-infected distance every 5-7 s).
      if (zoo.protecting()) return 'Protect the group!';
      if (zoo.state.departureFrom) return 'Something is following you.';
      // zoo/escape.ts owns the line of the escape step: the next cage, then the boarding count. The depart step shows it too.
      const line = (s.steps.escape?.status === 'active' && zoo.state.escapeObjectiveText) || fallback;
      // Short verb line during arena fights; the flamingo Phase 2 keeps its remaining-flock count.
      const arena = zoo.bosses.statusText();
      if (arena) {
        const left = / (\d+ left)$/.exec(arena);
        return left ? `${line} · ${left[1]}` : line;
      }
      if (!seated && s.steps.depart?.status === 'active') return zoo.state.escapeObjectiveText;
      return line;
    },
  },
  hud: {
    // The objective line already shows the exact aboard count. The remaining passengers are escorted by the boarding AI,
    // so a nearest-person "Find" cue would send the player away from the APC while they queue there.
    survivorPanel: world => {
      const mission = world.systems.missions,
        zoo = l8Of(mission);
      return mission && zoo && (mission.state.steps.depart?.status === 'active' || zoo.boarding())
        ? { kind: 'none', clear: true }
        : undefined;
    },
  },
};
