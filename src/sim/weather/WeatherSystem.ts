// Weather keyframes and seeded gusts adapt Bruno Simon Weather/YearCycles/Wind/Lightnings (MIT).
import { infectedTraits } from '../../data/infected';
import { dSin, dCos, dHypot, dPow, dAtan2 } from '../../core/deterministicMath';
import { Rng } from '../../core/Rng';
import { weatherKinds, weatherPresets, weatherTimelines, type WeatherKey, type WeatherKind, type WeatherPreset } from '../../data/weather';
import type { SimWorld } from '../root/SimWorld';
interface WeatherModifiers {
  noiseRadius: number;
  fireDuration: number;
  fireSpread: number;
  vehicleGrip: number;
  playerSpeed: number;
  infectedSight: number;
}
export type WeatherEvent =
  | { type: 'weather.gust'; tick: number; wind: { x: number; z: number }; strength: number }
  | { type: 'weather.lightning'; tick: number; position: { x: number; y: number; z: number }; thunderAt: number; revealed: number[] }
  | { type: 'weather.thunder'; tick: number; position: { x: number; y: number; z: number }; strikeTick: number };
const memo = (pattern: RegExp): ((value: string) => boolean) => {
  const seen = new Map<string, boolean>();
  return value => {
    let hit = seen.get(value);
    if (hit === undefined) seen.set(value, (hit = pattern.test(value)));
    return hit;
  };
};
const childModel = memo(/child|kid/);
export class WeatherSystem {
  kind: WeatherKind = 'clear';
  override: WeatherKind | null = null;
  private precipitationIntensity = 1;
  wetness = 0;
  accumulation = 0;
  gust = 0;
  readonly wind = { x: 1, z: 0.25 };
  rain = 0;
  fog = 0;
  flakes = 0;
  clouds = 0;
  windStrength = 0;
  snow = 0;
  ash = 0;
  haze = 0;
  windLines = 0;
  blend = 1;
  timeline: readonly WeatherKey[];
  readonly modifiers: WeatherModifiers = {
    noiseRadius: 1,
    fireDuration: 1,
    fireSpread: 1,
    vehicleGrip: 1,
    playerSpeed: 1,
    infectedSight: 1,
  };
  readonly reveals = new Map<number, number>();
  readonly tracks: {
    id: number;
    x: number;
    y: number;
    z: number;
    yaw: number;
    tick: number;
    length: number;
    paw: boolean;
    side: number;
  }[] = [];
  private readonly lastTrack = new Map<
    number,
    { x: number; z: number; distance: number; side: number; supportX?: number; supportZ?: number; supportOf?: object; support?: number }
  >();
  private readonly rng: Rng;
  private nextGust = 120;
  private nextLightning = 180;
  private readonly thunder: { at: number; strikeTick: number; position: { x: number; y: number; z: number } }[] = [];
  powerRevision = 0;
  flashUntil = 0;
  lightning: { x: number; y: number; z: number } | null = null;
  constructor(
    private readonly world: SimWorld,
    readonly seed: number,
  ) {
    this.rng = new Rng(seed, 'weather');
    this.timeline = weatherTimelines[world.scenario ?? ''] ?? world.rules.weather.timeline ?? [{ tick: 0, kind: 'clear' }];
    this.configure();
  }
  setOverride(kind: WeatherKind | null, intensity = 1): void {
    if (!Number.isFinite(intensity) || intensity < 0 || intensity > 1) throw new RangeError('Weather intensity must be 0..1');
    this.precipitationIntensity = intensity;
    if (kind !== null && !weatherKinds.includes(kind)) throw new RangeError('Unknown weather');
    this.override = kind;
    this.configure();
  }
  private readonly mergedPresets = new WeakMap<WeatherKey, WeatherPreset>();
  private preset(key: WeatherKey): WeatherPreset {
    if (!key.preset) return weatherPresets[key.kind];
    let preset = this.mergedPresets.get(key);
    if (!preset) {
      preset = { ...weatherPresets[key.kind], ...key.preset };
      this.mergedPresets.set(key, preset);
    }
    return preset;
  }
  private configure(): void {
    let key = this.timeline[0] ?? { tick: 0, kind: 'clear' as const },
      previous = key;
    for (const candidate of this.timeline)
      if (candidate.tick <= this.world.tick) {
        previous = key;
        key = candidate;
      }
    let kind = key.kind;
    // Story-position fog: no snow/rain leaks into an interior the courier walks through.
    const player = this.world.entities.get(1)?.transform;
    if (!this.override && player)
      for (const zone of this.world.hooks.weather?.fogZones?.(this.world) ?? []) {
        const district = this.world.systems.districts?.districts.find(d => d.layout.anchors[zone.anchor]);
        const local = district?.layout.anchors[zone.anchor];
        if (
          local &&
          district &&
          dHypot(player.x - (local.position[0] + district.origin[0]), player.z - (local.position[2] + district.origin[1])) < zone.radiusM
        )
          kind = 'fog';
      }
    this.kind = this.override ?? kind;
    const duration = (key.blend ?? 0) * 60;
    const t = this.override || kind !== key.kind || !duration ? 1 : Math.min(1, Math.max(0, (this.world.tick - key.tick) / duration));
    this.blend = t * t * (3 - 2 * t);
    const from = this.preset(previous);
    const to = this.override || kind !== key.kind ? weatherPresets[this.kind] : this.preset(key);
    const mix = (a: number, b: number) => a + (b - a) * this.blend;
    this.rain = mix(from.rain, to.rain) * this.precipitationIntensity;
    this.flakes = mix(from.flakes, to.flakes) * this.precipitationIntensity;
    this.fog = mix(from.fog, to.fog);
    this.clouds = mix(from.clouds, to.clouds);
    this.windStrength = mix(from.wind, to.wind);
    const weight = (k: WeatherKind) => mix(Number(previous.kind === k), Number(this.kind === k));
    this.snow = weight('snow');
    this.ash = weight('ash');
    this.haze = weight('haze');
    this.windLines = weight('wind');
    // Ash continues drifting as dusk fog rolls in.
    if (to.flakes && this.kind === 'fog') this.ash = 1;
    // Six scalar blends retain live transitions without allocating two modifier
    // objects and a key array on every tick of the persistent weather.
    this.modifiers.noiseRadius = mix(from.rain ? 0.8 : 1, to.rain ? 0.8 : 1);
    this.modifiers.fireDuration = mix(from.rain ? 0.6 : 1, to.rain ? 0.6 : 1);
    this.modifiers.fireSpread = mix(from.rain ? 0.6 : from.wind > 0.3 ? 1.4 : 1, to.rain ? 0.6 : to.wind > 0.3 ? 1.4 : 1);
    this.modifiers.vehicleGrip = mix(
      from.rain ? 0.85 : previous.kind === 'snow' ? 0.6 : from.flakes ? 0.9 : 1,
      to.rain ? 0.85 : this.kind === 'snow' ? 0.6 : to.flakes ? 0.9 : 1,
    );
    this.modifiers.playerSpeed = mix(previous.kind === 'snow' ? 0.95 : 1, this.kind === 'snow' ? 0.95 : 1);
    this.modifiers.infectedSight = mix(
      previous.kind === 'fog' ? 0.6 : previous.kind === 'thunderstorm' ? 0.85 : 1,
      this.kind === 'fog' ? 0.6 : this.kind === 'thunderstorm' ? 0.85 : 1,
    );
  }
  /** Authored developer fixture; gameplay uses the campaign timeline by default. */
  setTimeline(keys: readonly WeatherKey[]): void {
    this.timeline = keys;
    this.override = null;
    this.configure();
  }

  update(): void {
    this.configure();
    const tick = this.world.tick;
    this.wetness = this.rain ? Math.min(1, this.wetness + this.rain / 3600) : this.wetness * dPow(0.5, 1 / 5400);
    this.accumulation = this.flakes ? Math.min(1, this.accumulation + this.flakes / 1800) : Math.max(0, this.accumulation - 1 / 7200);
    this.gust *= 0.99;
    if (tick >= this.nextGust) {
      this.nextGust = tick + 180 + Math.floor(this.rng.next() * 240);
      this.gust = this.windStrength * (0.5 + this.rng.next());
      const angle = 0.25 + (this.rng.next() - 0.5) * 0.4;
      this.wind.x = dCos(angle);
      this.wind.z = dSin(angle);
      if (this.windStrength > 0.1) this.world.events.emit({ type: 'weather.gust', tick, wind: { ...this.wind }, strength: this.gust });
    }
    if (this.gust > 0.5 && this.world.systems.props)
      for (const prop of this.world.systems.props.items) {
        if (prop.metadata.class !== 'light' || prop.body.isFixed()) continue;
        const force = prop.body.mass() * this.gust * 0.12;
        prop.body.applyImpulse({ x: this.wind.x * force, y: 0, z: this.wind.z * force }, true);
      }
    if (this.kind === 'thunderstorm' && tick >= this.nextLightning) {
      this.nextLightning = tick + 300 + Math.floor(this.rng.next() * 600);
      const player = this.world.entities.get(1)?.transform ?? { x: 0, z: 0 };
      const angle = this.rng.next() * Math.PI * 2,
        distance = 20 + this.rng.next() * 100;
      this.strike({ x: player.x + dCos(angle) * distance, y: 0, z: player.z + dSin(angle) * distance });
    }
    for (let i = this.thunder.length - 1; i >= 0; i--)
      if (tick >= this.thunder[i].at) {
        const t = this.thunder.splice(i, 1)[0];
        this.world.events.emit({ type: 'weather.thunder', tick, position: t.position, strikeTick: t.strikeTick });
      }
    for (const [id, until] of this.reveals) if (tick >= until) this.reveals.delete(id);
    if (this.flakes <= 0) this.lastTrack.clear();
    else for (const [id] of this.lastTrack) if (!this.world.entities.get(id)) this.lastTrack.delete(id);
    this.snowTracks(tick);
    while (this.tracks.length && tick - this.tracks[0].tick >= 3600) this.tracks.shift();
  }

  /** Snow trails: every walking body leaves alternating footprints at its stride on the ground it stands on. */
  private snowTracks(tick: number): void {
    if (this.flakes > 0)
      for (const e of this.world.entities.iterate()) {
        if (
          (e.id !== 1 && e.faction !== 'infected' && !e.infected && !e.civilian && !e.escort && !e.companion) ||
          e.health.current <= 0 ||
          e.hidden
        )
          continue;
        const at = e.transform,
          last = this.lastTrack.get(e.id);
        if (!last) {
          this.lastTrack.set(e.id, {
            x: at.x,
            z: at.z,
            distance: 0,
            side: 1,
            supportX: NaN,
            supportZ: NaN,
            supportOf: undefined,
            support: 0,
          });
          continue;
        }
        const dx = at.x - last.x,
          dz = at.z - last.z,
          distance = dHypot(dx, dz);
        last.x = at.x;
        last.z = at.z;
        // perf-w6: the trail break needs neither foot class; the two pattern tests are memoized per string.
        if (distance > 1 || e.riding !== undefined || e.infected?.vault || e.infected?.perched || infectedTraits(e.archetype)?.flock) {
          last.distance = 0;
          continue;
        }
        const y = at.y - (e.companion || e.civilian?.pet ? 0.3 : 0.7);
        // District ground is static per DistrictWorld: a body standing on the same spot reuses its exact support height.
        const districts = this.world.systems.districts;
        let support: number;
        if (districts && last.supportOf === districts && last.supportX === at.x && last.supportZ === at.z) support = last.support!;
        else {
          support = districts?.groundHeight(at.x, at.z) ?? this.world.physics.floorHeight(at.x, at.z);
          if (districts) {
            last.supportOf = districts;
            last.supportX = at.x;
            last.supportZ = at.z;
            last.support = support;
          }
        }
        // Never join teleports, rides, vaults, airborne actors or perched animals into a trail.
        if (Math.abs(y - support) > 0.12) {
          last.distance = 0;
          continue;
        }
        const paw = !!e.companion || !!e.civilian?.pet || !!infectedTraits(e.archetype)?.pawTracks;
        const child = !!e.escort?.child || childModel(e.civilian?.model ?? e.appearance?.asset ?? '');
        const length = paw ? 0.12 : child ? 0.2 : 0.28,
          stride = paw ? 0.23 : child ? 0.36 : 0.5;
        last.distance += distance;
        if (distance < 0.001 || last.distance < stride) continue;
        last.distance %= stride;
        const yaw = -dAtan2(dz, dx),
          lateral = last.side * (paw ? 0.045 : child ? 0.065 : 0.085);
        const x = at.x + dSin(yaw) * lateral,
          z = at.z + dCos(yaw) * lateral;
        const footSupport = this.world.systems.districts?.groundHeight(x, z) ?? this.world.physics.floorHeight(x, z);
        // The alternating foot may straddle a bridge edge/barrier even when the body is supported.
        if (Math.abs(footSupport - support) > 0.08) continue;
        this.tracks.push({ id: e.id, x, y: support, z, yaw, tick, length, paw, side: last.side });
        last.side *= -1;
        if (this.tracks.length > 1024) this.tracks.shift();
      }
  }
  /** Shared strike entry for scripted tall-prop hits and deterministic fixtures. */
  strike(position: { x: number; y: number; z: number }, consequence?: 'fire' | 'blackout'): void {
    const tick = this.world.tick,
      player = this.world.entities.get(1)?.transform ?? { x: 0, z: 0 },
      revealed: number[] = [];
    for (const e of this.world.entities.iterate())
      if (e.faction === 'infected' && e.health.current > 0 && dHypot(e.transform.x - player.x, e.transform.z - player.z) <= 40) {
        this.reveals.set(e.id, tick + 30);
        revealed.push(e.id);
      }
    const thunderAt = tick + Math.round((dHypot(position.x - player.x, position.z - player.z) / 340) * 60);
    this.flashUntil = tick + 8;
    this.lightning = { ...position };
    this.thunder.push({ at: thunderAt, position: { ...position }, strikeTick: tick });
    if (consequence === 'fire') this.world.systems.hazards?.spawn('fire', position);
    if (consequence === 'blackout') {
      this.world.systems.districts?.districts.forEach(d => d.decay.lights.splice(0));
      this.powerRevision++;
    }
    this.world.events.emit({ type: 'weather.lightning', tick, position: { ...position }, thunderAt, revealed });
  }
  snapshot() {
    return {
      powerRevision: this.powerRevision,
      kind: this.kind,
      override: this.override,
      rain: this.rain,
      fog: this.fog,
      flakes: this.flakes,
      clouds: this.clouds,
      wetness: this.wetness,
      accumulation: this.accumulation,
      wind: { ...this.wind },
      blend: this.blend,
      strength: this.windStrength + this.gust,
      gust: this.gust,
      flashUntil: this.flashUntil,
      lightning: this.lightning && { ...this.lightning },
      modifiers: { ...this.modifiers },
      reveals: [...this.reveals].map(([id, until]) => ({ id, until })),
      tracks: this.tracks.map(t => ({ ...t })),
      rng: this.rng.snapshot(),
    };
  }
}
