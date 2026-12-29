import { alphaTypes, type AlphaType } from '../../src/data/alphaTypes';
import { infectedDefinitions, infectedSpecialMoves, infectedSpecialRecoveryTicks, type InfectedSpecialMove } from '../../src/data/infected';
import { infectedStrikes, humanKnockdown, getUpS, type InfectedStrike } from '../../src/data/motionTimings';
import { alphaSilhouette, AlphaMoves, alphaStrikeTicks } from '../../src/render/characters/AlphaMoves';
import { AnimalMoves } from '../../src/render/characters/AnimalMoves';
import { gallopCadence } from '../../src/render/characters/knuckleArms';
import { elephantCadence } from '../../src/render/characters/motion/elephantPoses';
import { lionCadence, lionMove, lionRows } from '../../src/render/characters/motion/lionPoses';
import { InfectedMoves, flinchSeconds } from '../../src/render/characters/InfectedMoves';
import { authoredClips, cadenceStride, contactGait, strides } from '../../src/render/characters/clips';
import { alphaCrowdClips } from '../../src/render/characters/crowdClipNames';
import { civilianPoseNames } from '../../src/render/characters/motion/civilianPoses';
import { faceElevation } from '../../src/render/characters/facialMotion';
import { restlessYaw } from '../../src/render/characters/motion/infected';
import {
  alphaCadence,
  alphaStride,
  chargeCadence,
  heavyCadence,
  heavyGait,
  heavyAir,
  heavyClock,
  heavyFall,
  heavyLean,
  heavyLeap,
  heavySpecial,
  heavyStrike,
} from '../../src/render/characters/heavyGait';
import type { EntitySnapshot } from '../../src/sim/world/types';
import type { BodyPart } from '../../src/data/bodyDamage';
import { ownsSpine } from '../../src/render/characters/motion/slackBody';
import { assetView, ownCadence } from '../../src/assets/viewTraits';
import { species, type Figure } from './catalog';

export type Clip = { name: string; seconds: number; speed?: number };
const speeds: Record<string, number> = {
  walk: 1,
  run: 4,
  shamble: 1,
  crawl: 0.72,
  'npc-walk': 1.2,
  'npc-walk-relaxed': 1,
  'npc-carry': 1,
  'npc-cane': 0.76,
  'infected-frail': 4.6,
  'infected-lurch': 5,
  'infected-sprint': 5.6,
  'infected-run': 4.2,
  'civ-flee': 3.7,
  'dog-gallop': 6,
  'zebra-stampede': 6,
};
const cuts: BodyPart[] = ['armL', 'armR', 'foreArmL', 'foreArmR', 'handL', 'handR', 'legL', 'legR', 'shinL', 'shinR', 'head'];
const specials = Object.keys(infectedSpecialMoves) as InfectedSpecialMove[];
const travelTicks = (move: InfectedSpecialMove) => {
  const t = infectedSpecialMoves[move].travel;
  return t
    ? Math.ceil((60 * t.range) / t.speed)
    : move === 'flamingo.dive'
      ? 60
      : move === 'monkey.grab'
        ? 30
        : move === 'lion.flank'
          ? 28
          : 1;
};
const recovery = (move: string) => (move.startsWith('alpha.') ? 48 : move === 'flamingo.dive' ? 120 : infectedSpecialRecoveryTicks);
const clamp = (v: number) => Math.max(0, Math.min(1, v));
export function motions(f: Figure, scale: number, fourLegs: boolean) {
  const { id, turned } = f,
    animal = species(id),
    resident = id.startsWith('npc.'),
    living = resident && !turned,
    healthy = id.startsWith('amb.');
  const alpha = (Object.keys(alphaTypes) as AlphaType[]).find(type => alphaTypes[type].look === id);
  const mega = id.includes('mega-alpha');
  const broad = mega || id === 'inf.alpha';
  const def = infectedDefinitions.find(d => d.asset === id || d.id === 'infected.' + animal) ?? infectedDefinitions[0];
  const windup = alpha ? 0.5 : def.windup;
  const atlas: readonly string[] = resident ? civilianPoseNames : alphaCrowdClips;
  const names = atlas.filter(name => {
    if (healthy) return /^(idle|walk|run|death-|die|infection-)/.test(name) || (animal === 'monkey' && /^(windup|swing)$/.test(name));
    if (living) return !/^(infected-|shamble|windup)/.test(name);
    if (/^(npc-|civ-|ally-|parcel-)/.test(name)) return false;
    // The game never plays the shared signature clips on a broad body: it acts them itself (heavySpecial).
    if (name.startsWith('alpha-')) return !!alpha && (!broad || name === 'alpha-strike');
    if (name.startsWith('dog-')) return animal === 'dog';
    if (name.startsWith('zebra-')) return animal === 'zebra';
    return true;
  });
  const preferred = living || healthy ? 'idle' : id === 'inf.crawler' ? 'crawl' : 'infected-idle';
  const order = [preferred, ...names.filter(n => n !== preferred)];
  const duration: Record<string, number> = {
    'npc-sit-down': 0.6,
    'npc-stand-up': 0.6,
    windup,
    'get-up': getUpS,
    knockdown: living ? humanKnockdown.fallS : 0.48,
    flung: 0.48,
    'stagger-left': flinchSeconds,
    'stagger-right': flinchSeconds,
    'dog-lunge-bite': windup + 27 / 60,
    'alpha-strike': windup + alphaStrikeTicks / 60,
    'zebra-rear-kick': (infectedSpecialMoves['zebra.kick'].windup + 36) / 60,
  };
  const clips: Clip[] = order.map(name => {
    const base = name.startsWith('npc-sit@') ? 'npc-sit' : name === 'parcel-walk' ? 'npc-carry' : name === 'ally-swing' ? 'swing' : name;
    const speed = strides[base] ? (id === 'inf.crawler' && base === 'crawl' ? 2 : speeds[base]) : 0;
    const cadence = broad ? (mega ? heavyCadence : alphaCadence)(speed) : animal === 'gorilla' ? gallopCadence(speed) : animal === 'elephant' ? elephantCadence(speed, id === 'amb.elephant') : lionRows.has(id) ? lionCadence(speed) : ownCadence(id, speed);
    const seconds = speed
      ? cadenceStride(contactGait(fourLegs, base), scale, speed, cadence) / speed
      : (duration[name] ?? authoredClips.get(base)?.duration ?? 1);
    return { name, seconds, speed };
  });
  if (turned || mega) {
    for (const base of turned ? ['infected-frail', 'infected-lurch'] : ['infected-lurch']) {
      clips.push({ name: base + ' (slow)', speed: 1, seconds: cadenceStride(base, scale, 1, mega ? heavyCadence(1) : undefined) });
    }
  }
  if (!living && !healthy) {
    const prefix = alpha || mega ? 'alpha' : animal === 'lioness' ? 'lion' : animal;
    for (const name of specials.filter(n => n.startsWith(prefix + '.'))) {
      clips.push({ name, seconds: (infectedSpecialMoves[name].windup + travelTicks(name) + recovery(name)) / 60 });
    }
    if (animal === 'monkey' || animal === 'lion' || animal === 'lioness') clips.push({ name: 'grabbing', seconds: 1.6 });
    if (id === 'inf.riot-cop') clips.push({ name: 'shield-break', seconds: 1.5 });
    if (!animal) {
      if (!alpha && !mega)
        for (const move of Object.keys(infectedStrikes) as InfectedStrike[]) {
          if ((move === 'howl' || move === 'shriek') !== (id === 'inf.screamer')) continue;
          // A crawling body only goes for the ankles (src/sim/ai/infected/strike.ts).
          if (def.view?.crawls && move !== 'ankle' && move !== 'snap') continue;
          const timing = infectedStrikes[move];
          clips.push({ name: 'strike.' + move, seconds: (Math.max(timing.windup, Math.ceil(windup * 60)) + timing.recovery) / 60 });
        }
      clips.push({ name: 'burning', seconds: 2 }, { name: 'charred', seconds: 1.6 });
      if (!mega) for (const part of cuts) clips.push({ name: 'cut.' + part, seconds: 1.2 });
    }
  }
  return { clips, atlas, alpha, animal, mega, broad, def, windup, living, healthy };
}

/** The entity a clip needs for the production pose layers: its wounds, burning, reaction and attack. */
function standIn(
  f: Figure,
  { alpha, animal, def, living, healthy }: ReturnType<typeof motions>,
  { name, seconds, part, technique, until, low, dead }: { name: string; seconds: number; part?: (typeof cuts)[number]; technique?: InfectedStrike; until: number; low: boolean; dead: boolean },
): EntitySnapshot {
  return {
    id: 1,
    archetype: alpha ? 'infected.alpha' : animal ? 'infected.' + animal : def.id,
    health: { current: dead ? 0 : 1, max: 1 },
    transform: { x: 0, y: 0.7, z: 0, yaw: 0 },
    body: { missing: part ? [part] : [], wounds: [], charred: name === 'charred' },
    combat: {
      statuses: name === 'burning' ? [{ kind: 'burning', expires: seconds * 60 }] : [],
      reaction: name === 'hurt' ? { started: 0, until: 18, direction: { x: -1, z: 0 } } : undefined,
    },
    infected:
      healthy || living
        ? undefined
        : {
            variant: f.id,
            until,
            legLost: low,
            alphaType: alpha,
            strike: technique ? { move: technique, windup: until, side: 1, count: 1, endedAt: until } : undefined,
          },
  } as unknown as EntitySnapshot;
}

// Drive the production pose layers with a single stationary target and flat street.
// Travel is applied to the solver in world space, then removed from the camera frame.
export function sampler(f: Figure, kit: ReturnType<typeof motions>, clip: Clip, stride: number) {
  const { alpha, def, windup, living, atlas } = kit;
  const { seconds, speed = 0 } = clip;
  const name = clip.name.replace(' (slow)', '');
  const special = specials.find(s => s === name);
  const technique = name.startsWith('strike.') ? (name.slice(7) as InfectedStrike) : undefined;
  const timing = technique && infectedStrikes[technique];
  const part = cuts.find(p => 'cut.' + p === name);
  const low = part?.startsWith('leg') || technique === 'ankle' || technique === 'snap';
  const dead = /^(death-|die|charred|cut.head)/.test(name);
  const attack = name === 'alpha-strike' || name === 'dog-lunge-bite' || name === 'windup' || !!technique;
  const until = timing ? Math.max(timing.windup, Math.ceil(windup * 60)) : windup * 60;
  const types = alpha ? alphaSilhouette[alpha] : [1, 1];
  const moves = new InfectedMoves(),
    beasts = new AnimalMoves(),
    alphas = new AlphaMoves();
  const e = standIn(f, kit, { name, seconds, part, technique, until, low: !!low, dead });
  return (t: number) => {
    const tick = t * 60,
      // Gaits and idles run on over the end of the clip.
      lap = t / seconds,
      cycle = lap > 1 ? (lap - 1e-6) % 1 : clamp(lap);
    const state = dead ? 'dead' : attack && tick <= until ? 'attack' : speed || attack ? 'chase' : 'idle';
    if (e.infected) {
      e.infected.state = state;
      e.infected.grabUntil = name === 'grabbing' ? 120 : 0;
    }
    if (name === 'shield-break' && e.combat) {
      e.combat.shieldBrokenUntil = 90;
      e.combat.shieldBrokenAt = 0;
    }
    e.transform.x = t * speed;
    let pace = speed,
      travelled = t * speed;
    const overlay = part || technique || ['burning', 'grabbing', 'shield-break'].includes(name);
    let row = name;
    if (name === 'charred' || (overlay && dead)) row = 'death-back';
    // Whoever crawls by nature also burns and strikes crawling, as CrowdFigures.ts picks his clip.
    else if (overlay) row = low || def.view?.crawls ? 'crawl' : 'infected-idle';
    let phase = cycle;
    if (special) ({ row, phase } = specialPose(e, special, tick));
    const beast = lionMove(e, tick);
    if (beast) ({ clip: row, phase } = beast);
    const run = special && infectedSpecialMoves[special].travel?.speed;
    if (run) {
      travelled = run * Math.max(0, Math.min(travelTicks(special) / 60, (tick - infectedSpecialMoves[special].windup) / 60));
      // The rams run: their legs follow the ground covered, on the game's row for this body and speed (CrowdFigures figureClip).
      const ram = special === 'elephant.charge' ? elephantCadence(run) : special === 'alpha.charge' && kit.broad ? chargeCadence : 0;
      if (ram && row === 'run') {
        pace = run;
        row = kit.mega ? 'infected-sprint' : 'infected-lurch';
        phase = (travelled / cadenceStride(row, stride, run, ram)) % 1;
      }
    }
    const boss = alpha && ((special && !kit.broad) || name === 'alpha-strike') ? alphas.sample(e, tick, windup, speed, e.transform.x) : undefined;
    if (boss) {
      row = boss.clip;
      phase = boss.phase;
    }
    const move = moves.sample(e, state, until, windup, tick, 0, speed, speed ? row : undefined);
    const { layers, style } = move;
    const adjusted = poseLayers(f, kit, move, beasts, e, {
      t,
      cycle,
      row,
      phase,
      speed,
      name,
      dead,
      low: !!low,
      attack,
      special: !!special,
    });
    row = adjusted.row;
    phase = adjusted.phase;
    const yaw = adjusted.yaw;
    const index = atlas.indexOf(row);
    if (index < 0) throw Error('Missing pose ' + row);
    return {
      index,
      phase: clamp(phase),
      row,
      speed: pace,
      travelled,
      types,
      e,
      part,
      dead,
      yaw,
      lift: beasts.lift + adjusted.lift,
      layers: living || !hasLayers(f, row, layers) ? undefined : layers,
      style: living ? undefined : style,
    };
  };
}

function specialPose(e: EntitySnapshot, special: InfectedSpecialMove, tick: number) {
  const activeTick = infectedSpecialMoves[special].windup,
    end = activeTick + travelTicks(special);
  const stage = tick < activeTick ? 'telegraph' : tick < end ? 'active' : 'recovery';
  e.transform.x = clamp((tick - activeTick) / (end - activeTick));
  e.infected!.specialAttack = {
    move: special,
    stage,
    startTick: 0,
    activeTick,
    // The sim sets it when the recovery begins.
    recoveryUntil: stage === 'recovery' ? end + recovery(special) : 0,
    destination: { x: 1, z: 0 },
    area: { x: 0, z: 0 },
  } as NonNullable<EntitySnapshot['infected']>['specialAttack'];
  // A gorilla strikes from where it stands: one frame of its gallop between windup and strike read as a jerk.
  const runs = stage === 'active' && !special.startsWith('gorilla.');
  let row = stage === 'telegraph' ? 'windup' : runs ? 'run' : 'swing';
  let phase = stage === 'telegraph' ? tick / activeTick : runs ? e.transform.x : Math.max(0, (tick - end) / recovery(special));
  if (special === 'zebra.kick') {
    row = 'zebra-rear-kick';
    phase = clamp(tick / (activeTick + 36));
  }
  if (special === 'zebra.stampede' && stage !== 'recovery') {
    row = 'zebra-stampede';
    phase = stage === 'telegraph' ? 0.5 * phase : 0.5 + phase / 3;
  }

  return { row, phase };
}

type Move = ReturnType<InfectedMoves['sample']>;
function hasLayers(f: Figure, row: string, layers: Move['layers']) {
  return !f.turned && row === 'crawl'
    ? layers.attack !== undefined || layers.flinch
    : layers.animal ||
        layers.maxBodyLean ||
        layers.lean ||
        layers.lunge ||
        layers.attack !== undefined ||
        layers.flinch ||
        layers.lurch ||
        layers.chestBeat ||
        layers.throwPose ||
        layers.shieldBreak ||
        layers.knuckle ||
        layers.heavyGait ||
        layers.heavyBody;
}

function poseLayers(
  f: Figure,
  kit: ReturnType<typeof motions>,
  { layers, style }: Move,
  beasts: AnimalMoves,
  e: EntitySnapshot,
  {
    t,
    cycle,
    row,
    phase,
    speed,
    name,
    dead,
    low,
    attack,
    special,
  }: {
    t: number;
    cycle: number;
    row: string;
    phase: number;
    speed: number;
    name: string;
    dead: boolean;
    low: boolean;
    attack: boolean;
    special: boolean;
  },
) {
  const { animal, alpha, mega, broad, living } = kit;
  const tick = t * 60;
  let yaw = 0,
    lift = 0;
  const down = dead || /knockdown|get-up|flung|collapse|rise/.test(row);
  if (f.turned && !down && !speed && !low) {
    const clock = t + e.id * 0.71;
    yaw = restlessYaw(clock);
    layers.lean = (0.48 + Math.abs(Math.sin(clock * 2.3)) * 0.1) * 0.53;
    layers.roll = (0.17 + Math.sin(clock * 1.3) * 0.04) * 0.67;
  }
  if (animal) {
    layers.animal = beasts.sample(e, tick, speed, cycle);
    layers.lean = layers.roll = layers.lunge = layers.lurch = 0;
    layers.attack = undefined;
    if (beasts.dogPhase >= 0) phase = beasts.dogPhase;
    // The game keeps an airborne flamingo on the run row until its feet are down.
    if (animal === 'flamingo' && layers.animal?.airborne) row = 'run';
    if (beasts.flightPhase >= 0) {
      row = 'run';
      phase = beasts.flightPhase;
    }
    if (name === 'zebra-stampede') phase = 0.5 + cycle / 3;
  } else if (!living) {
    if (alpha === 'leaper' && speed && !down) layers.lean = -0.24;
    if (alpha && row.startsWith('alpha-')) {
      layers.lean = layers.lunge = layers.throwPose = 0;
      layers.attack = undefined;
    }
    style.stepRate = ownCadence(f.id, speed);
    if (broad && !dead) layers.heavyBody = true;
    const assault = e.infected?.specialAttack;
    if (broad && special && assault) {
      const { move, stage, recoveryUntil } = assault;
      heavySpecial(layers, style, move, heavyClock(move, assault, e.transform.x, recoveryUntil - 48, tick), stage === 'active' && move === 'alpha.charge', 1);
      lift = heavyLeap(move, stage === 'active' ? e.transform.x : 0);
      layers.heavyAir = heavyAir(lift);
      if (lift) style.pelvisHeight = undefined;
    }
    const blow = broad && !special ? heavyStrike(row, phase) : undefined;
    if (blow !== undefined) heavySpecial(layers, style, 'strike', blow, false, 1);
    else if (broad && (!down || (mega && heavyFall(row))) && (mega || row !== 'crawl') && !special && !attack) {
      heavyGait(layers, style, speed, speed > 0, phase, 1, row);
      if (!mega) alphaStride(style, speed, phase, 1);
    }
    if (!dead && !low && !attack && !special && !/get-up|knockdown|flung|crawl|infection/.test(row)) {
      if (!ownsSpine(assetView(f.id)?.slackCollapse, row)) layers.maxBodyLean = broad ? heavyLean : ((alpha === 'leaper' ? 14 : 40) * Math.PI) / 180;
      if (!f.turned) layers.faceElevation = faceElevation(f.id);
    }
  }

  return { row, phase, yaw, lift };
}
