import type { PreparedCivilian } from './prepareCivilianGeometry';
import type { Group } from 'three/webgpu';
import { decompressCivilianBake } from '../../assets/bakeCompression';
import files from '../../assets/civilianBakes.json' with { type: 'json' };

// Fetch the CPU modules alongside the delivered buffers, once per worker.
const bakeData = import('../assets/civilianBakeData');

/** A raw bake at its nearest detail level, whose poses the coarser ones take over. Only the last one is kept. */
let nearest: { path: string; figure: Promise<PreparedCivilian> } | undefined;
function nearestLevel(path: string, model: string): Promise<PreparedCivilian> {
  if (nearest?.path !== path) {
    const load = async () => {
      const response = await fetch(path);
      if (!response.ok) throw Error('Unavailable civilian bake');
      const raw = (await bakeData).decodeCivilianBake(await decompressCivilianBake(await response.arrayBuffer()));
      return (await import('../characters/fitFigure')).fitFigure(raw, model);
    };
    nearest = { path, figure: load() };
  }
  return nearest.figure;
}

/** A build ships fitted figures (tools/build/fitted-figures.ts). The raw bakes of the dev server are fitted here with the same
 * function: on the main thread that is 50 to 400 ms without a pause. The view keeps the skeleton of its own asset, so the one
 * from the bake stays behind. */
async function fitted(baked: PreparedCivilian, model: string, near: string | undefined): Promise<ArrayBuffer> {
  const { encodeCivilianBake } = await bakeData;
  if (!baked.fitted) (await import('../characters/fitFigure')).fitFigure(baked, model, undefined, near ? await nearestLevel(near, model) : undefined);
  const bytes = encodeCivilianBake({ ...baked, rig: undefined }).buffer as ArrayBuffer;
  baked.geometry.dispose();
  return bytes;
}

const worker = globalThis as unknown as {
  onmessage: (
    event: MessageEvent<{ model: string; lod: 'lod0' | 'lod1' | 'lod2'; cpuRate: number; source?: boolean; infected?: boolean }>,
  ) => void;
  postMessage(value: unknown, transfer?: Transferable[]): void;
};
worker.onmessage = async ({ data }) => {
  const start = performance.now();
  let downloads = 0;
  let root: Group | undefined, dispose: ((root: Group) => void) | undefined;
  try {
    const address = (lod: string) => (files as Record<string, string>)[`${data.model}:${lod}${data.infected ? ':infected' : ''}`];
    const path = address(data.lod);
    if (!data.source && path && typeof DecompressionStream !== 'undefined') {
      try {
        const before = performance.now();
        const response = await fetch(path);
        if (!response.ok) throw Error('Unavailable civilian bake');
        const compressed = await response.arrayBuffer();
        downloads += performance.now() - before;
        const inflateStart = performance.now();
        performance.measure('civilian:download', { start: before, end: inflateStart });
        const bytes = await decompressCivilianBake(compressed);
        performance.measure('civilian:inflate', { start: inflateStart, end: performance.now() });
        const { decodeCivilianBake } = await bakeData;
        const result = await fitted(decodeCivilianBake(bytes), data.model, data.lod === 'lod0' ? undefined : address('lod0'));
        if (data.cpuRate > 1)
          await new Promise(resolve => setTimeout(resolve, (performance.now() - start - downloads) * (data.cpuRate - 1)));
        worker.postMessage({ bytes: result, prebuilt: true }, [result]);
        return;
      } catch {
        /* Missing build output uses the same runtime preparation below. */
      }
    }
    if (data.infected) {
      worker.postMessage({});
      return;
    }
    // The animation library is needed only by the source fallback. Shipped bakes
    // repair their delivered pose rows without loading the authored clips.
    const [{ loadCivilianSource, disposeCivilianSource }, { prepareCivilianGeometry, prepareCivilianRig }] = await Promise.all([
      import('../assets/civilianSource'),
      import('./prepareCivilianGeometry'),
    ]);
    dispose = disposeCivilianSource;
    root = await loadCivilianSource(data.model, data.lod, async url => {
      const before = performance.now();
      try {
        const response = await fetch(url);
        if (!response.ok) throw Error(`Civilian source ${response.status}`);
        return await response.arrayBuffer();
      } finally {
        downloads += performance.now() - before;
      }
    });
    prepareCivilianRig(root, data.model);
    const baked = await prepareCivilianGeometry(root, data.model);
    // Its painted surface comes from the registry, which only the view has, so it is fitted there.
    const { encodeCivilianBake } = await bakeData;
    const bytes = encodeCivilianBake({ ...baked, rig: root }).buffer as ArrayBuffer;
    baked.geometry.dispose();
    if (data.cpuRate > 1) await new Promise(resolve => setTimeout(resolve, (performance.now() - start - downloads) * (data.cpuRate - 1)));
    worker.postMessage({ bytes }, [bytes]);
  } catch {
    worker.postMessage({});
  } finally {
    if (root) dispose?.(root);
  }
};
