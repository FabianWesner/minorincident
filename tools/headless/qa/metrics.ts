/**
 * Per-section gameplay metrics for headless QA runs (lane g-headless-qa). Pure: the probe feeds samples and events,
 * this file aggregates them per objective step and turns them into flags (PO 11-01: "is anything boring, harmless or
 * babysitting?"). No sim imports, so it is unit-testable without a world.
 */

/** One sample of the courier's situation, taken every `sampleTicks` ticks while the mission runs. */
export interface Sample {
  tick: number;
  /** Active objective step (HUD tracker), or a phase name (`cinematic`, `retry`, ...) when none is active. */
  section: string;
  x: number;
  z: number;
  dead: boolean;
  /** Courier stands in an objective ring, a scripted beat holds the controls, or a cinematic runs: standing still is expected. */
  waiting: boolean;
  /** In a car or on a bike. */
  driving: boolean;
  /** Nearest live, visible infected (metres; Infinity when none). */
  nearestEnemy: number;
  /** Live followers (escorts, companions without the dog) and how many are more than `farFollower` m away. */
  followers: number;
  farFollowers: number;
  /** Followers dead so far (people ever seen following who have died; boarding or leaving is not a death). */
  followerDeaths?: number;
  /** The dog's distance (null without a dog). */
  dog: number | null;
  /** The dog moved more than `teleportM` since the previous sample (a rejoin teleport, not a run). */
  dogJumped?: boolean;
  /** Health of the car the courier is in (null on foot). */
  vehicleHp?: number | null;
}
export type ProbeEvent =
  | { tick: number; kind: 'damage'; amount: number }
  | { tick: number; kind: 'attack'; source: number; onPlayer: boolean }
  | { tick: number; kind: 'hit'; source: number }
  /** A damaging hit on the courier from a level hazard (fire, toxic, wire ...), including its burn ticks. */
  | { tick: number; kind: 'hazard'; amount: number; source: string }
  | { tick: number; kind: 'kill' }
  | { tick: number; kind: 'death' }
  | { tick: number; kind: 'failed'; reason: string };

export interface SectionMetrics {
  section: string;
  /** First and last sampled tick; `seconds` counts sampled time (a section can be entered more than once after a retry). */
  from: number;
  to: number;
  seconds: number;
  damage: number;
  /** Hits that landed on the courier and the distinct infected that landed them. */
  hitsTaken: number;
  attackers: number;
  /** Damage the courier took from hazards (fire and its burn, toxic, wires), and the hazard ids. */
  hazardDamage: number;
  hazards: string[];
  /** Attack windups aimed at the courier and the distinct infected that started them (threats met). */
  attackStarts: number;
  threats: number;
  /** Windups aimed at followers (escort pressure). */
  followerAttacks: number;
  kills: number;
  deaths: number;
  failures: string[];
  /** Seconds the courier moved < `stuckMetres` in a `stuckWindow` while not waiting, not driving, no enemy within 4 m. */
  stuckSeconds: number;
  stuckAt: { x: number; z: number; seconds: number } | null;
  /** Seconds without an infected within `quietRadius` m, and the longest such stretch. */
  quietSeconds: number;
  longestQuiet: number;
  /** Most followers alive / lost (alive at entry minus alive at exit) and the longest stretch with a follower far away. */
  followersIn: number;
  followersOut: number;
  /** Followers who died in this section. */
  followersDied: number;
  longestFar: number;
  dogMax: number | null;
  /** Seconds the dog was more than `dogFarM` from the courier, and its rejoin teleports. */
  dogFarSeconds: number;
  dogTeleports: number;
  /** Health the courier's car lost in this section (hits, rams), from consecutive samples in the same car. */
  vehicleDamage: number;
}

export const sampleTicks = 30;
export const quietRadius = 20;
export const farFollower = 25;
export const dogFarM = 10;
/** Farther than the dog can run in one sample (0.5 s). */
export const teleportM = 6;
const stuckWindow = 180;
const stuckMetres = 0.6;

/** Aggregates samples and events into sections in order of first appearance. */
export function aggregate(samples: readonly Sample[], events: readonly ProbeEvent[], ticksPerSecond = 60): SectionMetrics[] {
  const out = new Map<string, SectionMetrics>();
  const dt = sampleTicks / ticksPerSecond;
  const sectionAt: { tick: number; section: string }[] = [];
  let quietRun = 0,
    farRun = 0,
    stuckRun = 0,
    previous: string | null = null;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    let m = out.get(s.section);
    if (!m) {
      m = {
        section: s.section,
        from: s.tick,
        to: s.tick,
        seconds: 0,
        damage: 0,
        hitsTaken: 0,
        attackers: 0,
        attackStarts: 0,
        threats: 0,
        followerAttacks: 0,
        hazardDamage: 0,
        hazards: [],
        kills: 0,
        deaths: 0,
        failures: [],
        stuckSeconds: 0,
        stuckAt: null,
        quietSeconds: 0,
        longestQuiet: 0,
        followersIn: s.followers,
        followersOut: s.followers,
        followersDied: 0,
        longestFar: 0,
        dogMax: null,
        dogFarSeconds: 0,
        dogTeleports: 0,
        vehicleDamage: 0,
      };
      out.set(s.section, m);
    }
    if (s.section !== previous) quietRun = farRun = stuckRun = 0;
    previous = s.section;
    sectionAt.push({ tick: s.tick, section: s.section });
    m.to = s.tick;
    m.seconds += dt;
    m.followersOut = s.followers;
    const prior = samples[i - 1];
    if (prior && s.followerDeaths !== undefined && prior.followerDeaths !== undefined && s.followerDeaths > prior.followerDeaths)
      m.followersDied += s.followerDeaths - prior.followerDeaths;
    const before = samples[i - 1];
    if (before?.vehicleHp != null && s.vehicleHp != null && s.vehicleHp < before.vehicleHp)
      m.vehicleDamage += before.vehicleHp - s.vehicleHp;
    if (s.dog !== null && s.dog > dogFarM) m.dogFarSeconds += dt;
    if (s.dogJumped) m.dogTeleports++;
    if (s.dog !== null) m.dogMax = Math.max(m.dogMax ?? 0, s.dog);
    const quiet = !s.dead && s.nearestEnemy > quietRadius;
    quietRun = quiet ? quietRun + dt : 0;
    if (quiet) m.quietSeconds += dt;
    m.longestQuiet = Math.max(m.longestQuiet, quietRun);
    farRun = s.farFollowers > 0 ? farRun + dt : 0;
    m.longestFar = Math.max(m.longestFar, farRun);
    // Stuck: compare with the sample one window back (same section, nothing excusing the stillness).
    const back = samples[i - stuckWindow / sampleTicks];
    const still =
      back !== undefined &&
      back.section === s.section &&
      !s.dead &&
      !back.dead &&
      !s.waiting &&
      !s.driving &&
      s.nearestEnemy > 4 &&
      Math.hypot(s.x - back.x, s.z - back.z) < stuckMetres;
    stuckRun = still ? stuckRun + dt : 0;
    if (still) {
      m.stuckSeconds += dt;
      if (!m.stuckAt || stuckRun > m.stuckAt.seconds) m.stuckAt = { x: round(s.x), z: round(s.z), seconds: round(stuckRun) };
    }
  }
  assignEvents(out, sectionAt, events);
  for (const m of out.values()) {
    m.damage = Math.round(m.damage);
    m.vehicleDamage = Math.round(m.vehicleDamage);
    m.hazardDamage = Math.round(m.hazardDamage);
    m.seconds = round(m.seconds);
    m.stuckSeconds = round(m.stuckSeconds);
    m.quietSeconds = round(m.quietSeconds);
    m.longestQuiet = round(m.longestQuiet);
    m.longestFar = round(m.longestFar);
    if (m.dogMax !== null) m.dogMax = round(m.dogMax);
    m.dogFarSeconds = round(m.dogFarSeconds);
  }
  return [...out.values()];
}
/** Events belong to the section of the latest sample at or before their tick (the first section before any sample). */
function assignEvents(
  out: Map<string, SectionMetrics>,
  sectionAt: readonly { tick: number; section: string }[],
  events: readonly ProbeEvent[],
): void {
  const attackers = new Map<string, Set<number>>(),
    threats = new Map<string, Set<number>>();
  const sectionOf = (tick: number): SectionMetrics | undefined => {
    let lo = 0,
      hi = sectionAt.length - 1,
      found = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (sectionAt[mid].tick <= tick) {
        found = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return sectionAt.length ? out.get(sectionAt[found].section) : undefined;
  };
  for (const e of events) {
    const m = sectionOf(e.tick);
    if (!m) continue;
    if (e.kind === 'damage') m.damage += e.amount;
    else if (e.kind === 'hit') {
      m.hitsTaken++;
      setOf(attackers, m.section).add(e.source);
    } else if (e.kind === 'attack') {
      if (e.onPlayer) {
        m.attackStarts++;
        setOf(threats, m.section).add(e.source);
      } else m.followerAttacks++;
    } else if (e.kind === 'hazard') {
      m.hazardDamage += e.amount;
      if (!m.hazards.includes(e.source)) m.hazards.push(e.source);
    } else if (e.kind === 'kill') m.kills++;
    else if (e.kind === 'death') m.deaths++;
    else if (e.kind === 'failed') m.failures.push(e.reason);
  }
  for (const m of out.values()) {
    m.attackers = attackers.get(m.section)?.size ?? 0;
    m.threats = threats.get(m.section)?.size ?? 0;
  }
}
const setOf = (map: Map<string, Set<number>>, key: string): Set<number> => {
  let set = map.get(key);
  if (!set) map.set(key, (set = new Set()));
  return set;
};
const round = (v: number) => Math.round(v * 10) / 10;

export interface Flag {
  section: string;
  kind: 'boring' | 'harmless' | 'hazard' | 'stuck' | 'deaths' | 'failed' | 'follower-lost' | 'follower-far' | 'dog-far';
  detail: string;
}
/** Sections shorter than this are transitions (cinematics, one-step pickups) and never flagged boring/harmless. */
const minSection = 20;

/** Flags per section. `scripted` sections (cinematics, story beats) are only checked for stuck/death/failure. */
export function flags(sections: readonly SectionMetrics[], scripted: ReadonlySet<string> = new Set()): Flag[] {
  const out: Flag[] = [];
  for (const m of sections) {
    const story = scripted.has(m.section);
    if (!story && m.seconds >= minSection) {
      if (m.longestQuiet >= 45)
        out.push({ section: m.section, kind: 'boring', detail: `${m.longestQuiet} s without an infected within ${quietRadius} m` });
      if (m.attackStarts === 0 && m.followerAttacks === 0 && m.vehicleDamage === 0)
        out.push({ section: m.section, kind: 'harmless', detail: `${m.seconds} s, no attack on courier or followers` });
      else if (m.kills >= 5 && m.damage === 0 && m.vehicleDamage === 0 && m.followerAttacks === 0)
        out.push({ section: m.section, kind: 'harmless', detail: `${m.kills} kills, ${m.attackStarts} windups, 0 damage` });
    }
    if (m.stuckAt && m.stuckAt.seconds >= 10)
      out.push({
        section: m.section,
        kind: 'stuck',
        detail: `${m.stuckAt.seconds} s still at (${m.stuckAt.x}, ${m.stuckAt.z}), ${m.stuckSeconds} s total`,
      });
    if (m.hazardDamage >= 100)
      out.push({ section: m.section, kind: 'hazard', detail: `${m.hazardDamage} HP from ${m.hazards.join(', ')}` });
    if (m.deaths >= 2) out.push({ section: m.section, kind: 'deaths', detail: `${m.deaths} deaths` });
    if (m.failures.length) out.push({ section: m.section, kind: 'failed', detail: m.failures.join(', ') });
    if (m.followersDied >= Math.max(2, Math.ceil(m.followersIn * 0.25)))
      out.push({ section: m.section, kind: 'follower-lost', detail: `${m.followersDied} of ${m.followersIn} followers died` });
    if (m.longestFar >= 30)
      out.push({ section: m.section, kind: 'follower-far', detail: `a follower > ${farFollower} m away for ${m.longestFar} s` });
    if (m.dogMax !== null && m.dogMax > 40) out.push({ section: m.section, kind: 'dog-far', detail: `dog up to ${m.dogMax} m away` });
  }
  return out;
}
