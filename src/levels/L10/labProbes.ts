import type { LevelSceneSpec } from '../../sim/level/labFixture';
import { dHypot } from '../../core/deterministicMath';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { LabMegaProbe } from '../../sim/level/labFixture';
import { Status } from '../../sim/status/Status';
import { l10PursuitOf } from './services';
import { megaAlpha } from './mega/constants';

/** L10 owns pursuit sampling and temporary actor-model changes in Scene Lab. */
export function sampleMega(world: SimWorld, m: LabMegaProbe | null, sampleFrame: number): void {
  const pursuit = l10PursuitOf(world),
    e = pursuit?.entity();
  if (!m || !pursuit || !e) return;
  const s = pursuit.state,
    mode = s.mode,
    step = m.last ? dHypot(e.transform.x - m.last.x, e.transform.z - m.last.z) : 0;
  m.modes[mode] = (m.modes[mode] ?? 0) + 1;
  m.stuckLevelMax = Math.max(m.stuckLevelMax, s.stuck.level);
  if (m.last && mode !== 'coarse' && m.last.mode !== 'coarse' && step > m.stepMaxM) {
    m.stepMaxM = step;
    m.stepFrame = sampleFrame;
  }
  if (m.last && mode === 'detailed' && m.last.mode === 'detailed' && !Status.stunned(e, world.tick) && step > 0.5 / 60)
    m.speeds.push(step * 60);
  const d = pursuit.distance();
  m.distanceMinM = Math.min(m.distanceMinM, d);
  if (sampleFrame % 30 === 0) m.samples.push({ frame: sampleFrame, d: +d.toFixed(2), mode, band: pursuit.band() });
  m.last = { x: e.transform.x, z: e.transform.z, mode };
}

export function megaReport(world: SimWorld, m: LabMegaProbe | null) {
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
    state: structuredClone(l10PursuitOf(world)?.state ?? null),
  };
}

export function megaReference(world: SimWorld, models: Map<number, string | undefined>, enabled: boolean): void {
  for (const e of world.entities.iterate())
    if (e.infected?.pursuit) {
      if (enabled) {
        if (!models.has(e.id)) models.set(e.id, e.infected.model);
        e.infected.model = 'inf.alpha';
      } else if (models.has(e.id)) {
        e.infected.model = models.get(e.id);
        models.delete(e.id);
      }
    }
}

/** The fixture owner schedules its campaign overlay update at the existing lab frame boundary. */
export function updateFixtureCampaign(spec: LevelSceneSpec | null, update: () => void): void {
  if (spec?.cureProgression) update();
}
