import { viewProbes } from '../../presentation/ViewQa';
import type { LevelViews } from '../levelView';
import { borderOverWater } from './borderOverWater';
import { horizon, type SkyPalette } from './Horizon';

const skies = {
  noon: { zenith: '#358ed0', horizon: '#fbe8cd', cloud: '#fffdf5df', hills: '#b7c1bf', town: '#a19389', trees: '#819893', sunY: 450 },
  smoke: { zenith: '#646c83', horizon: '#efbd94', cloud: '#82787bb8', hills: '#b18e81', town: '#806c71', trees: '#75696b', sunY: 793 },
  clear: { zenith: '#388bd4', horizon: '#b8dff2', cloud: '#fffdf3c4', hills: '#93afc1', town: '#687e95', trees: '#708f88', sunY: 741 },
  sunset: { zenith: '#634f82', horizon: '#ffa263', cloud: '#a86773ba', hills: '#b46767', town: '#714557', trees: '#604054', sunY: 940 },
  fires: { zenith: '#161932', horizon: '#88434d', cloud: '#45375388', hills: '#443245', town: '#352533', trees: '#232232', sunY: 680, moon: true },
  moonlight: { zenith: '#0c1330', horizon: '#475989', cloud: '#323965a6', hills: '#253554', town: '#192342', trees: '#112236', sunY: 637, moon: true },
} satisfies Record<string, SkyPalette>;

type Hour = keyof typeof skies;

/** Add the street backdrop only to a film preview with the extra lenses enabled. Without an hour it is the subway: its own air, and her eyes in place of the view from above. */
export function streetViews(level: LevelViews, hour?: Hour | [Hour, Hour, Hour]): LevelViews {
  if (!__QA_HOOKS__) return level;
  return {
    ...level,
    create(host, stage) {
      const views = level.create?.(host, stage) ?? [];
      const { view } = host;
      if (stage !== 'actors' || !viewProbes.figures || !view.perspective) return views;
      view.streetPreview = true;
      view.ownEyes = !hour;
      let sky: ReturnType<typeof horizon> | undefined;
      let border: ReturnType<typeof borderOverWater> | undefined;
      views.push({
        async prewarm() {
          const people = host.npcs(), crowd = host.crowd();
          people?.startStreaming();
          crowd?.startStreaming();
          await Promise.all([people?.ready(), crowd?.ready()]);
        },
        lighting() {
          const light = host.lighting();
          if (!hour || !view.streetLevel || !light) return;
          light.fogNear.value = 25;
          light.fogFar.value = 73;
        },
        update() {
          if (hour && view.streetLevel && !sky) {
            sky = typeof hour === 'string'
              ? horizon(skies[hour])
              : horizon(skies[hour[1]], { night: skies[hour[0]], dusk: skies[hour[2]] });
            host.scene.add(sky.mesh);
          }
          sky?.update(view);
          if (view.streetLevel) border ??= borderOverWater(host.scene);
          border?.(view.streetLevel);
        },
        dispose() {
          sky?.dispose();
          view.streetRoom = 0;
          view.streetHour = 0;
          view.streetPreview = view.ownEyes = false;
        },
      });
      return views;
    },
  };
}
