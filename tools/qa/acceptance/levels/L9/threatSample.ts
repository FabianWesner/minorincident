/** Projects the level's rendered threat and objective evidence into shared browser samples. */
import type { ThreatSample } from '../../../../playtest/threat-observer-policy';
export const threatSample: ThreatSample = ({ g, w, m, p, api }) => {
  let crossingContent;
  if (w.scenario === 'L9') {
    const inView = (at: { x: number; y: number; z: number }) => {
      if (Math.hypot(at.x - p.transform.x, at.z - p.transform.z) > 35 || !api.input.visible(at)) return false;
      const q = api.camera.project(at.x, at.y, at.z);
      return Math.abs(q[0]) < 0.9 && Math.abs(q[1]) < 0.8;
    };
    const accents = (
      g.view.scene.getObjectByName('night-accents') as unknown as
        | {
            set?: {
              points: { kind: string; x: number; y: number; z: number }[];
              fires: { x: number; z: number }[];
            };
          }
        | undefined
    )?.set;
    const practicals = accents?.points.filter(a => a.kind !== 'stud' && inView(a)).length ?? 0;
    const fires = accents?.fires.filter(a => inView({ ...a, y: 0.6 })).length ?? 0;
    const landmarks =
      w.systems.districts?.districts.flatMap(d =>
        d.decay.placements.filter(
          a =>
            /^(veh\.|bld\.|kit\.)/.test(a.assetId) &&
            !d.decay.removed.includes(a.id) &&
            inView({
              x: a.position[0] + d.origin[0],
              y: (a.visualAabb.min[1] + a.visualAabb.max[1]) / 2,
              z: a.position[2] + d.origin[1],
            }),
        ),
      ).length ?? 0;
    const perf = api.perf();
    crossingContent = {
      practicals,
      fires,
      landmarks,
      kills: m.state.stats.kills,
      drawCalls: perf.drawCalls,
      triangles: perf.triangles,
      simMs: perf.simMs,
      heapMB: perf.heapBytes === null ? null : perf.heapBytes / 1048576,
      liveCount: perf.infected?.liveCount ?? 0,
      patrols: Object.keys(
        (m.controller as unknown as { level?: { state?: { encounters?: { ids?: Record<string, unknown> } } } }).level?.state?.encounters
          ?.ids ?? {},
      ).filter(key => key.startsWith('crossing-patrol-')).length,
    };
  }

  return { crossingContent };
};
