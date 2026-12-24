import { writeFileSync } from 'node:fs';
import { openViewer } from '../../../tools/figurebench/viewer';
const [dist, out] = process.argv.slice(2);
const { frame, close } = await openViewer(dist.replace(/\/?$/, '/'));
try {
  const r = await frame.evaluate(async () => {
    const { bench } = window; bench.stop();
    await bench.openFigure(bench.figures.find(f => f.key === 'courier-male.trellis')!, 'lod0'); bench.stop();
    const poses: { clip: string; t: number; m: number[] }[] = [];
    let first: any;
    const clips = bench.actor().clips;
    for (const [i, c] of clips.entries()) {
      bench.choose(i);
      const n = 7;
      for (let k = 0; k < n; k++) {
        const t = c.seconds * (k + 0.5) / n; bench.seek(k ? t : 0);
        bench.actor().root.updateMatrixWorld(true); (bench.actor().root.getObjectByName('skin_body') as any).skeleton.update(); const d = bench.actor().dump() as any;
        first ??= { ...d, posed: d.posed };
        poses.push({ clip: c.name, t: k ? t : 0, m: d.skin.map((v: number) => +v.toFixed(5)) });
      }
    }
    // camera that made the "before" picture
    bench.choose(clips.findIndex(c => c.name === 'idle')); bench.seek(0);
    bench.resize(495, 1110); bench.frame('full'); bench.render();
    const jpg = bench.canvas.toDataURL('image/png');
    const cam = bench.camera; cam.updateMatrixWorld(true);
    const world = (bench.actor() as any).root.getObjectByName('skin_body');
    return { roles: first.role, bind: first.bind, posed: first.posed, index: first.index, poses, jpg,
      view: cam.matrixWorldInverse.toArray(), proj: cam.projectionMatrix.toArray(), matrixWorld: world.matrixWorld.toArray(), clips: clips.map(c => [c.name, c.seconds, c.speed]) };
  });
  writeFileSync(out + '.png', Buffer.from(r.jpg.split(',')[1], 'base64')); r.jpg = '';
  writeFileSync(out + '.json', JSON.stringify(r));
} finally { await close(); }
