// Skin matrices of every clip of hers (or of the figure named), alive and turned, for drape.py: npx tsx assets/skin.mia.aftermath/poses.ts <out.json> [key]
import { writeFileSync } from 'node:fs';
import { openViewer } from '../../tools/figurebench/viewer';
const [out, figure = 'npc.mia.aftermath'] = process.argv.slice(2);
const { frame, close } = await openViewer('tools/figurebench/dist/');
try {
  const poses = await frame.evaluate(async figure => {
    const { bench } = window;
    bench.stop();
    let role: readonly string[] = [];
    const clips: { name: string; rows: { pose: number[] }[] }[] = [];
    for (const key of [figure, 'turned.' + figure]) {
      await bench.openFigure(bench.figures.find(f => f.key === key)!, 'lod0');
      const actor = bench.actor();
      for (const clip of actor.clips) {
        const seek = actor.start(clip, false),
          end = Math.min(clip.seconds, 4),
          rows: { pose: number[] }[] = [];
        // In steps of a frame, since her feet and joints follow from the pose before.
        for (let i = 0, next = 0; i <= end * 30; i++) {
          seek(i / 30);
          if (i / 30 < next - 1e-6) continue;
          next += end / 14;
          const { skin, role: names } = actor.dump();
          role = names;
          rows.push({ pose: skin.map(x => +x.toFixed(4)) });
        }
        clips.push({ name: clip.name, rows });
      }
    }
    return { role, clips };
  }, figure);
  writeFileSync(out, JSON.stringify(poses));
} finally {
  await close();
}
