// GPU precipitation wraps around the camera focus, following Bruno RainLines/Snow (MIT).
import {
  Color,
  BufferAttribute,
  BufferGeometry,
  LineSegments,
  LineBasicNodeMaterial,
  DataTexture,
  LinearFilter,
  UnsignedByteType,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  RGBAFormat,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  cameraWorldMatrix,
  uv,
  Discard,
  dot,
  Fn,
  fract,
  sin,
  cos,
  mix,
  normalWorld,
  positionWorld,
  renderGroup,
  texture,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';
import { viewConfigOf } from '../presentation/levelPresentation';
import { timeOfDay } from '../data/timeOfDay';
import { weatherPresets } from '../data/weather';
import type { SimWorld } from '../sim/root/SimWorld';
import type { Transform } from '../sim/world/types';
import type { Lighting } from './Lighting';
import type { View } from './View';
import { TrackStream } from './TrackStream';
import { rasterFootprints, TRACK_HEIGHT, TRACK_SIZE, TRACK_SPAN } from './FootprintMask';

/** Surface graph flags; state changes reuse Three node materials and cached output graphs. */
export const weatherMaterialFlags = { clouds: 1, wet: 2, accumulation: 4, fog: 8, flash: 16, field: 32, hero: 64, probeShift: 7 } as const;
export const weatherSurface = {
  // Global weather values are shared across world materials: update once per render,
  // rather than checking the same values again for every building/prop draw.
  clouds: uniform(0).setGroup(renderGroup),
  windStrength: uniform(1).setGroup(renderGroup),
  probe: uniform(0).setGroup(renderGroup),
  wetness: uniform(0).setGroup(renderGroup),
  accumulation: uniform(0).setGroup(renderGroup),
  ash: uniform(0).setGroup(renderGroup),
  fog: uniform(0).setGroup(renderGroup),
  flash: uniform(0).setGroup(renderGroup),
  trackCenter: uniform(new Vector2()).setGroup(renderGroup),
  tracks: new DataTexture(new Uint8Array(TRACK_SIZE * TRACK_SIZE * 4), TRACK_SIZE, TRACK_SIZE, RGBAFormat, UnsignedByteType),
};
weatherSurface.tracks.needsUpdate = true;
// World-space track coordinates are explicit; the UV transform stays identity.
weatherSurface.tracks.matrixAutoUpdate = false;
weatherSurface.tracks.minFilter = weatherSurface.tracks.magFilter = LinearFilter;
export const trackMask = () => {
  const local = positionWorld.xz.sub(weatherSurface.trackCenter).div(TRACK_SPAN).add(0.5);
  const sample = texture(weatherSurface.tracks, local);
  const ground = positionWorld.y.sub(sample.g.mul(TRACK_HEIGHT)).abs().lessThan(0.085).select(sample.r, 0);
  const raised = positionWorld.y.sub(sample.a.mul(TRACK_HEIGHT)).abs().lessThan(0.085).select(sample.b, 0);
  const inside = local.x.greaterThan(0).and(local.x.lessThan(1)).and(local.y.greaterThan(0)).and(local.y.lessThan(1));
  return inside.and(normalWorld.y.greaterThan(0.9)).select(ground.max(raised), 0);
};
/** Share of a drop or flake that is kept near the line from camera to hero (within 6 m), as opacity: single pixels of a large flake read as patches of dots.
 *  Right in front of the lens it fades to nothing, there a flake is a pane 100 pixels wide; measured in shares of the way to the hero, so it holds at every zoom. */
export const weatherRayDither = uniform(1).setGroup(renderGroup);
export const weatherHero = uniform(new Vector3()).setGroup(renderGroup);
export const precipitationKeep = () => {
  const ray = weatherHero.sub(cameraPosition),
    t = dot(positionWorld.sub(cameraPosition), ray).div(dot(ray, ray)).clamp(0, 1);
  const distance = positionWorld.sub(cameraPosition.add(ray.mul(t))).length();
  const keep = mix(0.08, 1, distance.div(6).clamp(0, 1));
  const lens = positionWorld.sub(cameraPosition).length().div(ray.length()).smoothstep(0.15, 0.45);
  return mix(1, keep.mul(lens), weatherRayDither);
};
export class WeatherView extends Group {
  private readonly cloudSky = new Color('#8a949e');
  private readonly clock = uniform(0);
  private readonly focus = uniform(new Vector3());
  private readonly flake = uniform(0);
  private readonly haze = uniform(0);
  private readonly precipitation = uniform(0);
  private readonly rain = uniform(0);
  private readonly windLine = uniform(0);
  private readonly wind = uniform(new Vector3());
  private readonly geometry: InstancedBufferGeometry;
  private readonly material: MeshBasicNodeMaterial;
  private readonly mesh: Mesh;
  private readonly ripples: Mesh;
  private readonly rippleGeometry: InstancedBufferGeometry;
  private readonly rippleMaterial: MeshBasicNodeMaterial;
  private readonly shaftGeometry = new PlaneGeometry(2, 16);
  private readonly shaftMaterial = new MeshBasicNodeMaterial({ color: '#ffd591', transparent: true, depthWrite: false, side: 2 });
  private readonly shafts = new Group();
  private readonly breathGeometry = new SphereGeometry(0.1, 8, 6);
  private readonly breathMaterial = new MeshBasicNodeMaterial({ color: 0xb8c8d9, transparent: true, opacity: 0.12, depthWrite: false });
  private readonly breath = new Mesh(this.breathGeometry, this.breathMaterial);
  private reducedFlash = false;
  private lastTrackTick = -1;
  private requestX = 0;
  private requestZ = 0;
  private stream?: TrackStream;
  private workerFailed = false;
  get tracksReady() {
    return this.stream?.ready;
  }
  private trackPixels = 0;
  private trackPrevious = new Uint32Array(0);
  private trackRows = new Set<number>();
  private trackNextRows = new Set<number>();
  private readonly boltGeometry = new BufferGeometry();
  private readonly boltMaterial = new LineBasicNodeMaterial({ color: '#c4deff', depthWrite: false });
  private readonly bolt = new LineSegments(this.boltGeometry, this.boltMaterial);
  private readonly stop: () => void;
  particles = 0;
  flash = 0;
  constructor(
    private readonly world: SimWorld,
    private readonly lighting: Lighting,
  ) {
    super();
    this.name = 'weather';
    this.buildHazeShafts();
    this.stop = this.lightningBolts(world, lighting);
    const plane = new PlaneGeometry(0.012, 0.35),
      g = (this.geometry = new InstancedBufferGeometry());
    g.index = plane.index;
    for (const [key, value] of Object.entries(plane.attributes)) g.setAttribute(key, value);
    plane.dispose();
    const seeds = new Float32Array(20_000 * 3);
    for (let i = 0; i < seeds.length; i++) seeds[i] = (((Math.sin(i * 127.1 + 311.7) * 43758.5453) % 1) + 1) % 1;
    g.setAttribute('seed', new InstancedBufferAttribute(seeds, 3));
    const seed = attribute('seed', 'vec3');
    // Unequal sizes and descent rates within the existing particle cap.
    const ash = weatherSurface.ash.mul(7).min(1);
    const spread = seed.z.mul(seed.z).mul(0.99).add(0.63);
    const local = attribute('position', 'vec3')
      .mul(vec3(this.flake.mul(4).add(1), this.flake.mul(-0.88).add(1), 1))
      .mul(spread);
    const speed = mix(mix(16, seed.x.mul(0.68).add(0.39), this.flake), 0, this.windLine);
    const t = this.clock.mul(seed.x.add(1.13)).add(seed.y.mul(18));
    const drift = vec3(sin(t), 0, cos(t.mul(0.73))).mul(this.flake.mul(ash.mul(0.17).add(0.21)));
    const shear = this.wind.mul(local.y.negate()).mul(this.flake.oneMinus()).mul(0.49);
    const turn = t.mul(ash).mul(this.flake);
    const x = local.x.mul(mix(1, sin(turn.mul(1.7)).abs().mul(0.58).add(0.17), ash.mul(this.flake)));
    const offset = vec3(
      fract(seed.x.add(this.clock.mul(this.wind.x).div(40)))
        .sub(0.5)
        .mul(40),
      fract(seed.y.sub(this.clock.mul(speed).div(15))).mul(mix(15, 2, this.windLine)),
      fract(seed.z.add(this.clock.mul(this.wind.z).div(40)))
        .sub(0.5)
        .mul(40),
    );
    this.material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: 2 });
    const corner = vec4(x.mul(cos(turn)).sub(local.y.mul(sin(turn))), x.mul(sin(turn)).add(local.y.mul(cos(turn))), 0, 0);
    const billboard = cameraWorldMatrix.mul(corner).xyz.add(shear).add(drift);
    this.material.positionNode = mix(
      billboard,
      cameraWorldMatrix.mul(vec4(local.x, 0, 0, 0)).xyz.add(this.wind.mul(local.y).mul(5)),
      this.windLine,
    )
      .add(offset)
      .add(this.focus);
    this.material.colorNode = mix(vec3(0.55, 0.72, 0.85), mix(vec3(0.65), vec3(0.62, 0.59, 0.57), weatherSurface.ash), this.flake);
    this.material.opacityNode = Fn(() => {
      const radius = uv().sub(0.5).length();
      const puff = radius.smoothstep(0.22, 0.51).oneMinus().mul(0.59);
      const cinder = uv().y.mul(4.5).sin().mul(0.17).add(0.54);
      const rain = uv().y.smoothstep(0, 0.1).mul(uv().y.smoothstep(0.18, 1).oneMinus()).mul(0.225);
      return mix(mix(rain, mix(puff, cinder, ash), this.flake), 0.08, this.windLine).mul(this.precipitation).mul(precipitationKeep());
    })();
    this.mesh = new Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.add(this.mesh);
    this.rippleGeometry = new InstancedBufferGeometry();
    this.rippleGeometry.index = g.index;
    for (const [key, value] of Object.entries(g.attributes)) this.rippleGeometry.setAttribute(key, value);
    this.rippleMaterial = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: 2 });
    const phase = fract(this.clock.mul(2).add(seed.y)),
      size = phase.mul(0.35).add(0.05);
    this.rippleMaterial.positionNode = vec3(
      seed.x.sub(0.5).mul(40).add(this.focus.x).add(uv().x.sub(0.5).mul(size)),
      0.035,
      seed.z.sub(0.5).mul(40).add(this.focus.z).add(uv().y.sub(0.5).mul(size)),
    );
    this.rippleMaterial.colorNode = vec3(0.35, 0.5, 0.65);
    this.rippleMaterial.opacityNode = Fn(() => {
      Discard(uv().sub(0.5).length().sub(0.38).abs().greaterThan(0.05));
      return phase.oneMinus().mul(0.25).mul(this.rain);
    })();
    this.ripples = new Mesh(this.rippleGeometry, this.rippleMaterial);
    this.ripples.frustumCulled = false;
    this.ripples.name = 'rain-splashes';
    this.add(this.ripples);
    this.breath.name = 'snow-breath';
    this.breath.visible = false;
    this.add(this.breath);
    // Ensure the node builder sees a position attribute even on an empty tier.
    if (!g.getAttribute('position')) g.setAttribute('position', new BufferAttribute(new Float32Array(12), 3));
  }
  /** Soft depth-tested cards use the same inexpensive mesh path as precipitation;
   * no screen-space pass or additional shadow map is needed for golden haze. */
  private buildHazeShafts(): void {
    this.shaftMaterial.opacityNode = uv()
      .x.sub(0.5)
      .abs()
      .mul(2)
      .oneMinus()
      .pow(2)
      .mul(uv().y.smoothstep(0, 0.2))
      .mul(uv().y.smoothstep(1, 0.7))
      .mul(0.16)
      .mul(this.haze);
    for (let i = 0; i < 3; i++) {
      const shaft = new Mesh(this.shaftGeometry, this.shaftMaterial);
      shaft.frustumCulled = false;
      this.shafts.add(shaft);
    }
    this.shafts.name = 'golden-haze-shafts';
    this.shafts.visible = false;
    this.add(this.shafts);
  }
  /** A jagged bolt line and a short practical-light flash at every lightning strike. */
  private lightningBolts(world: SimWorld, lighting: Lighting): () => void {
    this.boltGeometry.setAttribute('position', new BufferAttribute(new Float32Array(18 * 3), 3));
    this.bolt.frustumCulled = false;
    this.bolt.visible = false;
    this.add(this.bolt);
    return world.events.on('weather.lightning', event => {
      if (event.type !== 'weather.lightning') return;
      const a = this.boltGeometry.getAttribute('position') as BufferAttribute,
        p = event.position;
      for (let i = 0; i < 9; i++) {
        const y0 = i * 1.8,
          y1 = (i + 1) * 1.8;
        a.setXYZ(i * 2, p.x + Math.sin(i * 5.3) * 0.5, p.y + y0, p.z);
        a.setXYZ(i * 2 + 1, p.x + Math.sin((i + 1) * 5.3) * 0.5, p.y + y1, p.z);
      }
      a.needsUpdate = true;
      lighting.field.addTransient(p, '#c4deff', this.reducedFlash ? 0.25 : 4, 40, 0.12);
    });
  }
  update(view: View, tier: 'high' | 'low', reduced: boolean): void {
    const w = this.world.systems.weather;
    if (!w) return;
    this.reducedFlash = reduced;
    weatherSurface.windStrength.value = w.kind === 'none' ? 0 : 1 + Math.max(0, w.windStrength - 0.12) * 1.5 + w.gust;
    this.shafts.visible = w.haze > 0;
    this.haze.value = w.haze;
    if (this.shafts.visible)
      this.shafts.children.forEach((shaft, i) => {
        shaft.position.set(view.focus.x + (i - 1) * 6, 6, view.focus.z - 5 + i * 2);
        shaft.quaternion.copy(view.camera.quaternion);
        shaft.rotateZ(-0.5);
      });
    const player = this.world.entities.get(1)?.transform;
    if (player) weatherHero.value.set(player.x, player.y, player.z);
    this.focus.value.set(view.focus.x, 0, view.focus.z);
    this.clock.value = this.world.tick / 60;
    this.windLine.value = w.windLines;
    this.flake.value = w.flakes > 0 ? w.flakes / Math.max(0.000001, w.flakes + w.rain) : 0;
    this.wind.value.set(w.wind.x * (w.gust + 0.2), 0, w.wind.z * (w.gust + 0.2));
    this.particles = Math.floor((tier === 'high' ? 20_000 : 6000) * Math.max(w.rain, w.flakes * 0.25, this.windLine.value * 0.025));
    const rippleCount = w.rain ? Math.floor((tier === 'high' ? 200 : 60) * w.rain) : 0;
    const future =
      !w.override &&
      w.timeline.some(key => {
        const p = { ...weatherPresets[key.kind], ...key.preset };
        return p.rain > 0 || p.flakes > 0 || key.kind === 'wind';
      });
    const futureRain = !w.override && w.timeline.some(key => (key.preset?.rain ?? weatherPresets[key.kind].rain) > 0);
    this.precipitation.value = this.particles > 0 ? 1 : 0;
    this.rain.value = w.rain;
    // Two transparent instances warm Metal's instanced draw path before the first flake/drop.
    this.ripples.visible = rippleCount > 0 || futureRain;
    this.rippleGeometry.instanceCount = Math.max(futureRain ? 2 : 0, rippleCount);
    this.geometry.instanceCount = Math.max(future ? 2 : 0, this.particles - rippleCount);
    this.mesh.visible = this.particles > 0 || future;
    this.breath.visible = w.snow > 0 && !!player;
    if (player && this.breath.visible) this.updateBreath(player, w.snow);
    weatherSurface.wetness.value = w.wetness;
    const { ashOpacity } = viewConfigOf(this.world).effects;
    weatherSurface.accumulation.value = w.accumulation * (1 - w.ash * (1 - ashOpacity));
    weatherSurface.ash.value = w.ash;
    weatherSurface.fog.value = w.fog;
    this.flash = this.world.tick < w.flashUntil ? ((reduced ? 0.025 : 0.22) * (w.flashUntil - this.world.tick)) / 8 : 0;
    weatherSurface.flash.value = this.flash;
    this.bolt.visible = this.flash > 0;
    this.applyWeatherLight(w);
    weatherSurface.clouds.value = w.clouds;
    this.applyWeatherMode(w);
    this.updateTracks(view, tier, w);
  }
  private updateBreath(player: Transform, snow: number): void {
    const cycle = (this.world.tick % 120) / 120;
    this.breath.position.set(
      player.x + Math.cos(player.yaw) * (0.25 + cycle * 0.3),
      player.y + 1.45 + cycle * 0.2,
      player.z + Math.sin(player.yaw) * (0.25 + cycle * 0.3),
    );
    this.breath.scale.setScalar(0.4 + cycle * 2);
    this.breathMaterial.opacity = 0.18 * (1 - cycle) * snow;
  }
  /** Sun intensity, shadow softness and fog colours under clouds and snow. */
  private applyWeatherLight(w: NonNullable<SimWorld['systems']['weather']>): void {
    // Reapply from authored intensity rather than multiplying the previous frame;
    // Scene Lab and live look controls can reset the lighting after assembly.
    const look = this.lighting.look,
      preset = this.lighting.preset;
    const baseIntensity =
      look.has('sunIntensity') || !!timeOfDay[preset].authoredLook ? look.values.sunIntensity : timeOfDay[preset].intensity;
    this.lighting.intensity.value = baseIntensity * this.lighting.gloom * (1 - w.clouds * 0.4) * (1 - w.snow * 0.3);
    // Reserved night lights stay in the list; weather must preserve the inactive sun's zero contribution.
    this.lighting.sun.intensity = this.lighting.intensity.value * this.lighting.sun.shadow.intensity;
    this.lighting.sun.shadow.radius =
      look.values.shadowRadius + (Math.max(5, look.values.shadowRadius) - look.values.shadowRadius) * w.clouds;
    const authored = timeOfDay[preset],
      values = look.values;
    this.lighting.fogA.value
      .set(
        look.has('fog') && !look.has('fogA')
          ? values.fog
          : look.has('sky') && !look.has('fogA')
            ? values.sky
            : look.has('fogA') || !!timeOfDay[preset].authoredLook
              ? values.fogA
              : authored.sky,
      )
      .lerp(this.cloudSky, w.clouds * 0.35);
    this.lighting.fogB.value
      .set(
        look.has('fog') && !look.has('fogB')
          ? values.fog
          : look.has('fogB') || !!timeOfDay[preset].authoredLook
            ? values.fogB
            : authored.fog,
      )
      .lerp(this.cloudSky, w.clouds * 0.2);
  }
  /** The weather shader branches: the scripted timeline's union compiled at level load, plus the live state. */
  private applyWeatherMode(w: NonNullable<SimWorld['systems']['weather']>): void {
    const flags = weatherMaterialFlags;
    // Compile the union at level load, so a scripted blend changes uniforms only.
    let scriptedFeatures = 0;
    if (!w.override) scriptedFeatures |= this.lighting.reservedWeatherFeatures;
    if (!w.override)
      for (const key of w.timeline) {
        const p = { ...weatherPresets[key.kind], ...key.preset };
        scriptedFeatures |=
          (p.clouds ? flags.clouds : 0) |
          (p.rain ? flags.wet : 0) |
          (p.flakes ? flags.accumulation : 0) |
          (p.fog ? flags.fog : 0) |
          (key.kind === 'thunderstorm' ? flags.flash : 0);
      }
    this.lighting.setWeatherMode(
      scriptedFeatures |
        (w.clouds > 0 ? flags.clouds : 0) |
        (w.rain > 0 || w.wetness > 0.3 ? flags.wet : 0) |
        (w.flakes > 0 || w.accumulation > 0 ? flags.accumulation : 0) |
        (w.fog > 0 ? flags.fog : 0) |
        (w.kind === 'thunderstorm' || this.flash > 0 ? flags.flash : 0) |
        (weatherSurface.probe.value << flags.probeShift),
    );
  }
  /** Ash/snow footprint mask around the camera focus, uploaded by changed rows only. */
  private updateTracks(view: View, tier: 'high' | 'low', w: NonNullable<SimWorld['systems']['weather']>): void {
    // A snapped camera window retains stable texels without increasing upload memory.
    const cx = Math.round(view.focus.x / 4) * 4,
      cz = Math.round(view.focus.z / 4) * 4;
    // Low W6 uses a 256² ash/snow track mask; the world span, lifetime and
    // bilinear filtering stay identical while horde raster work falls by 16x.
    const trackSize = tier === 'low' ? viewConfigOf(this.world).district.lowTrackResolution : TRACK_SIZE;
    if (tier === 'low' && this.stream) {
      this.stream.dispose();
      this.stream = undefined;
      this.lastTrackTick = -1;
    }
    if (weatherSurface.tracks.image.width !== trackSize) {
      // WebGPU never resizes an uploaded texture in place; dispose so the next upload allocates the new size.
      weatherSurface.tracks.dispose();
      weatherSurface.tracks.image = { data: new Uint8Array(trackSize * trackSize * 4), width: trackSize, height: trackSize };
      weatherSurface.tracks.needsUpdate = true;
      this.stream?.dispose();
      this.stream = undefined;
      this.lastTrackTick = -1;
      this.trackRows.clear();
      this.trackNextRows.clear();
    }
    const center = weatherSurface.trackCenter.value;
    const trackTick = Math.floor(this.world.tick / 6);
    if (!w.tracks.length && !this.trackPixels && !this.stream?.ready) return;
    if (trackTick === this.lastTrackTick && this.requestX === cx && this.requestZ === cz) return;
    this.requestX = cx;
    this.requestZ = cz;
    this.lastTrackTick = trackTick;
    // Keep small masks on the main thread. Once the horde passes, let the
    // worker finish fading the same prints until this level or tier ends.
    if (tier === 'high' && !this.workerFailed && typeof Worker !== 'undefined' && (this.stream || w.tracks.length >= 192)) {
      this.stream ??= new TrackStream(
        (job, result) => {
          center.set(job.x, job.z);
          this.trackPixels = result.pixels;
          (weatherSurface.tracks.image.data as Uint8Array).set(result.data);
          this.trackNextRows = result.rows;
          this.uploadTracks(trackSize);
        },
        () => {
          this.workerFailed = true;
          this.stream = undefined;
          this.lastTrackTick = -1;
          this.updateTracks(view, tier, w);
        },
      );
      this.stream.request(w.tracks, this.world.tick, cx, cz);
      return;
    }
    center.set(cx, cz);
    const data = weatherSurface.tracks.image.data as Uint8Array;
    this.trackNextRows.clear();
    this.trackPixels = rasterFootprints(data, w.tracks, this.world.tick, cx, cz, this.trackNextRows, this.trackRows);
    this.uploadTracks(trackSize);
  }
  private uploadTracks(trackSize: number) {
    const data = weatherSurface.tracks.image.data as Uint8Array,
      texels = new Uint32Array(data.buffer, data.byteOffset, data.length / 4);
    if (this.trackPrevious.length !== texels.length) this.trackPrevious = new Uint32Array(texels.length);
    // The old and new stamp rows cover every byte that can change, including
    // cleared/expired prints. Preserve the exact mask; do not resend 4 MiB for
    // an unchanged field or a few fading soles (WebGL command-buffer stalls).
    for (const z of this.trackNextRows) this.trackRows.add(z);
    for (const z of this.trackRows) {
      const start = z * trackSize,
        end = start + trackSize;
      for (let i = start; i < end; i++)
        if (texels[i] !== this.trackPrevious[i]) {
          weatherSurface.tracks.addUpdateRange(start * 4, trackSize * 4);
          this.trackPrevious.set(texels.subarray(start, end), start);
          break;
        }
    }
    if (weatherSurface.tracks.updateRanges.length) weatherSurface.tracks.needsUpdate = true;
    const oldRows = this.trackRows;
    this.trackRows = this.trackNextRows;
    this.trackNextRows = oldRows;
  }
  snapshot() {
    return {
      particles: this.particles,
      flash: this.flash,
      rayDitherRadius: 6,
      wetness: weatherSurface.wetness.value,
      accumulation: weatherSurface.accumulation.value,
      tracks: this.world.systems.weather?.tracks.length ?? 0,
      trackPixels: this.trackPixels,
    };
  }
  dispose(): void {
    this.stream?.dispose();
    weatherSurface.clouds.value = 0;
    weatherRayDither.value = weatherSurface.windStrength.value = 1;
    this.stop();
    this.boltGeometry.dispose();
    this.boltMaterial.dispose();
    this.rippleGeometry.dispose();
    this.rippleMaterial.dispose();
    this.breathGeometry.dispose();
    this.breathMaterial.dispose();
    this.shaftGeometry.dispose();
    this.shaftMaterial.dispose();
    this.geometry.dispose();
    this.material.dispose();
    this.clear();
    weatherSurface.probe.value =
      weatherSurface.wetness.value =
      weatherSurface.accumulation.value =
      weatherSurface.fog.value =
      weatherSurface.flash.value =
        0;
    (weatherSurface.tracks.image.data as Uint8Array).fill(0);
    weatherSurface.tracks.needsUpdate = true;
  }
}
