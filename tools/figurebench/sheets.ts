// Pictures of one workbench pack: npx tsx tools/figurebench/sheets.ts <workbench folder> <out folder> [key] [reference]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { openViewer } from './viewer';
const [dist, out, key = 'npc.civilian-woman-b', reference] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const target = reference ? 'data:image/png;base64,' + readFileSync(reference).toString('base64') : '';
const { frame, errors, close } = await openViewer(dist.replace(/\/?$/, '/'));
type Shot = { clip?: string; t?: number; yaw: number; pitch?: number; look: number; high: number; lod?: string };
const sheet = (args: { key: string; shots: Shot[]; size: [number, number]; columns: number; target: string }) =>
  frame.evaluate(async ({ key, shots, size: [w, h], columns, target }) => {
    const { bench } = window;
    bench.stop();
    const canvas = document.createElement('canvas'),
      ctx = canvas.getContext('2d')!;
    const first = target ? 1 : 0;
    canvas.width = w * columns;
    canvas.height = h * Math.ceil((shots.length + first) / columns);
    ctx.fillStyle = '#45535b';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (target) {
      const image = new Image();
      image.src = target;
      await image.decode();
      const k = Math.min(w / image.width, h / image.height);
      ctx.drawImage(image, (w - image.width * k) / 2, 0, image.width * k, image.height * k);
    }
    let open = '';
    for (const [i, s] of shots.entries()) {
      const lod = s.lod ?? 'lod0';
      if (open !== lod) await bench.openFigure(bench.figures.find(f => f.key === key)!, (open = lod));
      bench.stop();
      bench.resize(w, h);
      bench.choose(
        Math.max(
          0,
          bench.actor().clips.findIndex(c => c.name === (s.clip ?? 'idle')),
        ),
      );
      bench.seek(s.t ?? 0);
      const yaw = (s.yaw * Math.PI) / 180,
        pitch = ((s.pitch ?? 8) * Math.PI) / 180;
      const away = s.high / 2 / Math.tan((bench.camera.fov * Math.PI) / 360);
      const middle = bench.actor().bounds().getCenter(bench.camera.position.clone());
      bench.controls.target.set(middle.x, s.look, middle.z);
      bench.camera.position.set(
        middle.x + Math.cos(yaw) * Math.cos(pitch) * away,
        s.look + Math.sin(pitch) * away,
        middle.z + Math.sin(yaw) * Math.cos(pitch) * away,
      );
      bench.camera.lookAt(bench.controls.target);
      bench.camera.updateMatrixWorld(true);
      bench.render();
      const at = i + first;
      ctx.drawImage(bench.canvas, (at % columns) * w, Math.floor(at / columns) * h, w, h);
      if (s.clip || s.lod) {
        ctx.fillStyle = 'white';
        ctx.font = '13px monospace';
        ctx.fillText(
          [s.clip, s.t, s.lod].filter(x => x !== undefined).join(' '),
          (at % columns) * w + 6,
          Math.floor(at / columns) * h + 16,
        );
      }
    }
    return canvas.toDataURL('image/jpeg', 0.9);
  }, args);
const save = async (name: string, args: Parameters<typeof sheet>[0]) =>
  writeFileSync(`${out}/${name}.jpg`, Buffer.from((await sheet(args)).split(',')[1], 'base64'));
try {
  const full = { look: 0.74, high: 1.75 };
  await save('target', {
    key,
    target,
    columns: 4,
    size: [460, 844],
    shots: [
      { yaw: 42, ...full },
      { yaw: 0, ...full },
      { yaw: 180, ...full },
    ],
  });
  await save('close', {
    key,
    target: '',
    columns: 3,
    size: [560, 560],
    shots: [
      { yaw: 42, look: 1.28, high: 0.72 },
      { yaw: 0, look: 1.24, high: 0.5 },
      { yaw: 120, look: 1.28, high: 0.75 },
      { yaw: 20, look: 0.8, high: 0.6 },
      { yaw: 42, look: 0.14, high: 0.42, pitch: 20 },
      { yaw: -50, look: 0.72, high: 0.6 },
    ],
  });
  const turned = 'turned.' + key;
  const clips: [string, number][] = [
    ['walk', 0.3],
    ['run', 0.2],
    ['crawl', 0.3],
    ['npc-sit', 0.5],
    ['npc-wave', 0.6],
    ['npc-cower', 0.6],
    ['npc-phone', 0.8],
    ['death-crumple', 0.7],
  ];
  await save('motion', {
    key,
    target: '',
    columns: 4,
    size: [360, 360],
    shots: [
      ...clips.map(([clip, t]) => ({ clip, t, yaw: 42, look: 0.65, high: 1.9 })),
      ...['lod0', 'lod1', 'lod2'].flatMap(lod => [{ lod, yaw: 42, look: 0.72, high: 1.7 }]),
      { lod: 'lod1', yaw: 150, look: 0.72, high: 1.7 },
    ],
  });
  const sick: [string, number][] = [
    ['infected-idle', 0.5],
    ['strike.bite', 0.4],
    ['crawl', 0.3],
    ['cut.head', 0.5],
    ['cut.armR', 0.5],
    ['cut.legL', 0.6],
    ['cut.shinR', 0.5],
    ['burning', 0.8],
  ];
  await save('turned', {
    key: turned,
    target: '',
    columns: 4,
    size: [360, 360],
    shots: sick.map(([clip, t]) => ({ clip, t, yaw: 42, look: 0.65, high: 1.9 })),
  });
  // Every cut from its own side, near and far.
  const stumps: [string, number][] = [
    ['cut.head', 20],
    ['cut.armL', -80],
    ['cut.armR', 80],
    ['cut.handL', -60],
    ['cut.handR', 60],
    ['cut.foreArmL', -60],
    ['cut.foreArmR', 60],
    ['cut.legL', -130],
    ['cut.legR', 130],
    ['cut.shinL', -50],
    ['cut.shinR', 50],
  ];
  await save('cuts', {
    key: turned,
    target: '',
    columns: 6,
    size: [300, 330],
    shots: [
      ...stumps.map(([clip, yaw]) => ({ clip, t: 0.5, yaw, pitch: 2, look: 0.6, high: 1.6 })),
      ...stumps.map(([clip, yaw]) => ({ clip, t: 0.5, yaw, pitch: 40, look: 0.6, high: 1.6 })),
    ],
  });
  if (errors.length) throw Error(errors.join('\n'));
} finally {
  await close();
}
