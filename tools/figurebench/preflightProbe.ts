// Runs inside the workbench page: plays every clip of one figure and measures what a judge would cap.
// Self-contained, because page.evaluate() sends only this function's source.
export type Clip = {
  name: string;
  seconds: number;
  speed: number;
  /** Deepest point, and the deepest and nearest point of each limb over the clip (metres above the road). */
  low: number;
  lowPart: string;
  lowAt: number;
  hover: number;
  legs: number;
  /** Largest single-frame step of a body part, the step before or after it, and where. */
  jump: number;
  beside: number;
  jumpPart: string;
  jumpAt: number;
  loop: number;
  loopPart: string;
  stretch: number;
  stretchPart: string;
  stretchAt: number;
  /** A shell that leaves the shell it rests on. */
  apart: number;
  apartPart: string;
  apartAt: number;
  /** Raw flesh seen on a whole body: cm2 in the worst view, and where. */
  wound: number;
  woundPart: string;
  woundAt: number;
  /** Raw flesh seen on the cut body: cm2. */
  flesh: number;
};
export type Face = {
  clip: string;
  t: number;
  /** Changed picture area: total cm2, share off the head, share on cloth or hair, and its middle in head units. */
  area: number;
  off: number;
  offPart: string;
  y: number;
  z: number;
  low: number;
  high: number;
  /** What darkens below the eyes: cm2 and its middle, in head heights from the chin and from the middle line. */
  mouth: number;
  mouthY: number;
  mouthZ: number;
};
export type Report = { triangles: number; clips: Clip[]; faces: Face[]; eyes?: number[]; head: number[]; gore: number; caps: string[]; ends: string[] };

export async function probe({ key, lod, rate }: { key: string; lod: string; rate: number }) {
  const { bench } = window;
  await bench.openFigure(bench.figures.find(f => f.key === key)!, lod);
  const actor = bench.actor();
  const first = actor.dump(),
    { bind, index, role } = first,
    count = bind.length / 3,
    triangles = index.length / 3;
  let mesh = actor.root.children[0] as import('three').Mesh;
  if (!mesh.geometry) actor.root.traverse(o => (o as import('three').Mesh).geometry && (mesh = o as import('three').Mesh));
  // The crowd interleaves its attributes: read them one by one, never by their raw array.
  const tags = mesh.geometry.getAttribute('_parts'),
    parts = tags ? Array.from({ length: 4 * count }, (_, k) => tags.getComponent(k >> 2, k & 3)) : first.parts;
  const part = (v: number) => role[parts[4 * v]] ?? 'body';
  // Caps the shader hides until the cut are never seen on a whole body.
  const drawn = Array.from({ length: triangles }, (_, t) => t).filter(t => parts[4 * index[3 * t] + 3] < 1024);
  // The shader's caps in the order of capNames (src/render/assets/crowdParts.ts).
  const caps = [...new Set(Array.from({ length: triangles }, (_, t) => parts[4 * index[3 * t] + 3]).filter(w => w >= 1024))].map(
    w => ['head', 'armL', 'armR', 'foreArmL', 'foreArmR', 'legL', 'legR', 'shinL', 'shinR', 'handL', 'handR', 'head'][w < 1035 ? w - 1024 : w - 1034],
  );
  // Codes from 1035 up are a figure's own raw ends, drawn by the shader when that part is cut.
  const ends = [...new Set(Array.from({ length: triangles }, (_, t) => parts[4 * index[3 * t] + 3]).filter(w => w >= 1035))].map(
    w => ['armL', 'armR', 'foreArmL', 'foreArmR', 'legL', 'legR', 'shinL', 'shinR', 'handL', 'handR', 'head'][w - 1035],
  );
  const used = new Uint8Array(count);
  for (const t of drawn) for (let k = 0; k < 3; k++) used[index[3 * t + k]] = 1;
  const vertices = Array.from({ length: count }, (_, v) => v).filter(v => used[v]);

  // Raw flesh by paint.
  const uv = mesh.geometry.getAttribute('uv');
  const image = actor.texture.image as HTMLImageElement,
    paint = document.createElement('canvas');
  paint.width = image.width;
  paint.height = image.height;
  const brush = paint.getContext('2d', { willReadFrequently: true })!;
  brush.drawImage(image, 0, 0);
  const texels = brush.getImageData(0, 0, paint.width, paint.height).data;
  const half = /npc\./.test(key) ? 0.5 : 1;
  const red = (t: number) => {
    let r = 0,
      g = 0,
      b = 0;
    for (const w of [
      [4, 1, 1],
      [1, 4, 1],
      [1, 1, 4],
      [2, 2, 2],
    ]) {
      let u = 0,
        v = 0;
      for (let k = 0; k < 3; k++) {
        u += (uv!.getX(index[3 * t + k]) * w[k]) / 6;
        v += (uv!.getY(index[3 * t + k]) * w[k]) / 6;
      }
      const x = Math.min(paint.width - 1, Math.max(0, Math.floor(u * paint.width))),
        y = Math.min(paint.height - 1, Math.max(0, Math.floor(v * half * paint.height)));
      const i = 4 * (y * paint.width + x);
      r += texels[i] / 4;
      g += texels[i + 1] / 4;
      b += texels[i + 2] / 4;
    }
    // Flesh is a cold red: beards, tan skin and leather keep more green than blue.
    return r > 75 && r > 3 * g && r > 2.8 * b && b > 0.35 * g;
  };

  const label = new Map<number, string>();

  // Which triangle is in front, per pixel, from any side. 1 cm pixels.
  const N = 200,
    cell = 0.011;
  const depth = new Float32Array(N * N),
    front = new Int32Array(N * N);
  function look(p: ArrayLike<number>, yaw: number, pitch: number, middle: number[]) {
    depth.fill(-Infinity);
    front.fill(-1);
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch);
    const X = new Float32Array(count),
      Y = new Float32Array(count),
      D = new Float32Array(count);
    for (const v of vertices) {
      const x = p[3 * v] - middle[0],
        y = p[3 * v + 1] - middle[1],
        z = p[3 * v + 2] - middle[2];
      const d = x * c + z * s;
      X[v] = (x * s - z * c) / cell + N / 2;
      Y[v] = (y * cp - d * sp) / cell + N / 2;
      D[v] = d * cp + y * sp;
    }
    for (const t of drawn) {
      const a = index[3 * t],
        b = index[3 * t + 1],
        e = index[3 * t + 2];
      const area = (X[b] - X[a]) * (Y[e] - Y[a]) - (X[e] - X[a]) * (Y[b] - Y[a]);
      if (Math.abs(area) < 1e-6) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(X[a], X[b], X[e]) - 0.5)),
        x1 = Math.min(N - 1, Math.floor(Math.max(X[a], X[b], X[e]) - 0.5));
      const y0 = Math.max(0, Math.ceil(Math.min(Y[a], Y[b], Y[e]) - 0.5)),
        y1 = Math.min(N - 1, Math.floor(Math.max(Y[a], Y[b], Y[e]) - 0.5));
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const px = x + 0.5,
            py = y + 0.5;
          const wb = ((px - X[a]) * (Y[e] - Y[a]) - (X[e] - X[a]) * (py - Y[a])) / area,
            we = ((X[b] - X[a]) * (py - Y[a]) - (px - X[a]) * (Y[b] - Y[a])) / area;
          if (wb < 0 || we < 0 || wb + we > 1) continue;
          const d = D[a] * (1 - wb - we) + D[b] * wb + D[e] * we;
          if (d > depth[y * N + x]) {
            depth[y * N + x] = d;
            front[y * N + x] = t;
          }
        }
    }
  }
  const views: [number, number][] = [0, 1, 2, 3, 4, 5].map(k => [(k * Math.PI) / 3 + 0.3, k % 2 ? 0.55 : 0.1]);
  const centre = (p: ArrayLike<number>) => {
    const low = [Infinity, Infinity, Infinity],
      high = [-Infinity, -Infinity, -Infinity];
    for (const v of vertices)
      for (let k = 0; k < 3; k++) {
        low[k] = Math.min(low[k], p[3 * v + k]);
        high[k] = Math.max(high[k], p[3 * v + k]);
      }
    return low.map((l, k) => (l + high[k]) / 2);
  };
  /** Pixels of each triangle summed over the views, the most flesh in one view, and each limb's area. */
  function survey(p: ArrayLike<number>, gore?: Uint8Array) {
    const pixels = new Uint32Array(triangles),
      middle = centre(p);
    let most = 0,
      where = '';
    for (const [yaw, pitch] of views) {
      look(p, yaw, pitch, middle);
      let flesh = 0;
      const by: Record<string, number> = {};
      for (let i = 0; i < front.length; i++) {
        const t = front[i];
        if (t < 0) continue;
        pixels[t]++;
        if (gore?.[t]) {
          flesh++;
          const name = label.get(t)!;
          by[name] = (by[name] ?? 0) + 1;
        }
      }
      if (flesh > most) {
        most = flesh;
        where = Object.entries(by).sort((a, b) => b[1] - a[1])[0][0];
      }
    }
    return { pixels, most: most * cell * cell * 1e4, where };
  }

  // Shells: pieces of the mesh that share no place. Each rests on others; those pairs must stay together.
  const weld = new Map<string, number>(),
    root = new Int32Array(count).map((_, i) => i);
  const find = (i: number): number => {
    while (root[i] !== i) i = root[i] = root[root[i]];
    return i;
  };
  for (const v of vertices) {
    const at = [0, 1, 2].map(k => Math.round(bind[3 * v + k] * 2000)).join();
    if (weld.has(at)) root[find(v)] = find(weld.get(at)!);
    else weld.set(at, v);
  }
  for (const t of drawn) for (let k = 1; k < 3; k++) root[find(index[3 * t + k])] = find(index[3 * t]);
  const shells = new Map<number, number[]>();
  for (const v of vertices) shells.set(find(v), [...(shells.get(find(v)) ?? []), v]);
  const distance = (p: ArrayLike<number>, a: number, b: number) =>
    Math.hypot(p[3 * a] - p[3 * b], p[3 * a + 1] - p[3 * b + 1], p[3 * a + 2] - p[3 * b + 2]);

  const live = actor.clips[0];
  const joints: { pairs: [number, number][]; rest: number; name: string }[] = [];
  bench.choose(0);
  bench.seek(0);
  const rest = actor.dump().posed;
  const sizeable = [...shells.values()].filter(s => s.length >= 8);
  for (const shell of sizeable) {
    if (sizeable.length < 2 || shell.length > count / 2) continue;
    const near: [number, number, number][] = [];
    const step = Math.max(1, Math.floor(shell.length / 60)),
      own = find(shell[0]);
    for (let i = 0; i < shell.length; i += step) {
      let best = Infinity,
        other = -1;
      for (const v of vertices) {
        if (root[v] === own || find(v) === own) continue;
        const d = Math.abs(rest[3 * v] - rest[3 * shell[i]]) > best ? Infinity : distance(rest, v, shell[i]);
        if (d < best) {
          best = d;
          other = v;
        }
      }
      if (other >= 0) near.push([best, shell[i], other]);
    }
    near.sort((a, b) => a[0] - b[0]);
    if (near.length && near[0][0] < 0.03)
      joints.push({ pairs: near.slice(0, 10).map(n => [n[1], n[2]]), rest: near[0][0], name: part(shell[0]) + '(' + shell.length + ')' });
  }

  // Edges once each; a stretched one is a spike or a torn seam.
  const edges: [number, number, number][] = [],
    seen = new Set<number>();
  for (const t of drawn)
    for (let k = 0; k < 3; k++) {
      const a = index[3 * t + k],
        b = index[3 * t + ((k + 1) % 3)],
        id = Math.min(a, b) * count + Math.max(a, b);
      if (seen.has(id)) continue;
      seen.add(id);
      edges.push([a, b, distance(rest, a, b)]);
    }

  const removed = (name: string) => {
    const cut = /^cut\.(\w+)$/.exec(name)?.[1];
    if (!cut) return /^$/;
    const side = cut.slice(-1);
    if (cut === 'head') return /^(head|jaw)$/;
    const chain = cut.startsWith('leg')
      ? 'leg|shin|foot|toes'
      : cut.startsWith('shin')
        ? 'shin|foot|toes'
        : cut.startsWith('arm')
          ? 'arm|foreArm|hand'
          : cut.startsWith('foreArm')
            ? 'foreArm|hand'
            : 'hand';
    return new RegExp('^(' + chain + ')' + side + '$');
  };
  const play = (name: string, times: number[], visit: (p: number[], t: number, i: number) => void) => {
    bench.choose(actor.clips.findIndex(c => c.name === name));
    times.forEach((t, i) => {
      bench.seek(t);
      visit(actor.dump().posed, t, i);
    });
  };

  // Flesh that is out of sight on the standing body and comes out when something is cut.
  const quiet = survey(rest);
  const gore = new Uint8Array(triangles);
  // Only near a cut: a red sole or tongue is no wound. Caps the shader hides are not in `drawn`.
  const sites = [
    ['head', 'torso'],
    ...['L', 'R'].flatMap(e =>
      [
        ['arm', 'torso'],
        ['foreArm', 'arm'],
        ['hand', 'foreArm'],
        ['leg', 'hip'],
        ['shin', 'leg'],
      ].map(([a, b]) => [a + e, b.length > 3 && b !== 'torso' ? b + e : b]),
    ),
  ]
    .map(([limb, stem]) => {
      const middle = [0, 0, 0];
      let n = 0;
      const over = (test: (a: string, b: string) => boolean) => {
        for (const [a, b] of edges)
          if (test(part(a), part(b)) || test(part(b), part(a))) {
            for (let k = 0; k < 3; k++) middle[k] += (rest[3 * a + k] + rest[3 * b + k]) / 2;
            n++;
          }
      };
      over((a, b) => a === limb && b === stem);
      if (!n) over((a, b) => a === limb && b !== limb && !b.startsWith(limb.slice(0, 3)));
      return n ? { limb, at: middle.map(m => m / n) } : undefined;
    })
    .filter(site => !!site);
  const site = (t: number) => {
    const at = [0, 1, 2].map(k => (rest[3 * index[3 * t] + k] + rest[3 * index[3 * t + 1] + k] + rest[3 * index[3 * t + 2] + k]) / 3);
    return sites.find(s => Math.hypot(at[0] - s.at[0], at[1] - s.at[1], at[2] - s.at[2]) < (/^(arm|leg|head)/.test(s.limb) ? 0.13 : 0.085))
      ?.limb;
  };
  for (const t of drawn) {
    if (quiet.pixels[t] > 1 || !red(t)) continue;
    const at = site(t);
    if (at) {
      label.set(t, at);
      gore[t] = 1;
    }
  }

  const clips: Clip[] = [];
  const nodes = role.map((name, j) => ({ name, own: vertices.filter(v => parts[4 * v] === j) })).filter(n => n.own.length >= 6);
  for (const c of actor.clips) {
    const row: Clip = {
      name: c.name,
      seconds: c.seconds,
      speed: c.speed ?? 0,
      low: Infinity,
      lowPart: '',
      lowAt: 0,
      hover: -Infinity,
      legs: Infinity,
      jump: 0,
      beside: 0,
      jumpPart: '',
      jumpAt: 0,
      loop: 0,
      loopPart: '',
      stretch: 0,
      stretchPart: '',
      stretchAt: 0,
      apart: 0,
      apartPart: '',
      apartAt: 0,
      wound: 0,
      woundPart: '',
      woundAt: 0,
      flesh: 0,
    };
    const gone = removed(c.name),
      cut = c.name.startsWith('cut.');
    const kept = nodes.filter(n => !gone.test(n.name));
    const steps = Math.max(4, Math.round(c.seconds * rate));
    const times = Array.from({ length: steps + 1 }, (_, i) => (i * c.seconds) / steps);
    const surveyed = new Set(Array.from({ length: cut ? 3 : 9 }, (_, i) => Math.round((i * steps) / (cut ? 2 : 8))));
    let previous: number[][] | undefined, start: number[][] | undefined;
    const paths: number[][] = [];
    play(c.name, times, (p, t, i) => {
      const middles = kept.map(({ own, name }) => {
        const m = [0, 0, 0];
        let low = Infinity;
        for (const v of own) {
          for (let k = 0; k < 3; k++) m[k] += p[3 * v + k] / own.length;
          low = Math.min(low, p[3 * v + 1]);
        }
        if (low < row.low) Object.assign(row, { low, lowPart: name, lowAt: t });
        if (/^(foot|toes|shin|leg)/.test(name)) row.legs = Math.min(row.legs, low);
        return [...m, low];
      });
      row.hover = Math.max(row.hover, Math.min(...middles.map(m => m[3])));
      if (previous) paths.push(middles.map((m, j) => Math.hypot(m[0] - previous![j][0], m[1] - previous![j][1], m[2] - previous![j][2])));
      previous = middles;
      start ??= middles;
      if (i % Math.max(1, Math.round(rate / 20)) === 0)
        for (const [a, b, length] of edges) {
          if (gone.test(part(a)) && gone.test(part(b))) continue;
          const now = distance(p, a, b),
            more = now - length;
          if (more > row.stretch && now > 2 * length) Object.assign(row, { stretch: more, stretchPart: part(a), stretchAt: t });
        }
      if (surveyed.has(i)) {
        for (const j of joints) {
          if (gone.test(j.name.split('(')[0]) || j.pairs.some(([a, b]) => gone.test(part(a)) || gone.test(part(b)))) continue;
          const gap = Math.min(...j.pairs.map(([a, b]) => distance(p, a, b))) - j.rest;
          if (gap > row.apart) Object.assign(row, { apart: gap, apartPart: j.name, apartAt: t });
        }
        const s = survey(p, gore);
        if (cut) row.flesh = Math.max(row.flesh, s.most);
        else if (s.most > row.wound) Object.assign(row, { wound: s.most, woundPart: s.where, woundAt: t });
      }
      if (i === steps)
        middles.forEach((m, j) => {
          const gap = Math.hypot(m[0] - start![j][0], m[1] - start![j][1], m[2] - start![j][2]);
          if (gap > row.loop && !/^(foot|toes)/.test(kept[j].name)) Object.assign(row, { loop: gap, loopPart: kept[j].name });
        });
    });
    paths.forEach((now, i) =>
      now.forEach((step, j) => {
        if (step > row.jump)
          Object.assign(row, {
            jump: step,
            beside: Math.max(paths[i - 1]?.[j] ?? 0, paths[i + 1]?.[j] ?? 0),
            jumpPart: kept[j].name,
            jumpAt: times[i + 1],
          });
      }),
    );
    clips.push(row);
  }

  // The face: what facial animation repaints must lie on the face.
  const faces: Face[] = [];
  const headIndex = role.indexOf('head');
  const skull = vertices.filter(v => parts[4 * v] === headIndex);
  const span = (k: number) =>
    skull.reduce(([a, b], v) => [Math.min(a, bind[3 * v + k]), Math.max(b, bind[3 * v + k])], [Infinity, -Infinity]);
  const [bottom, top] = span(1),
    [left, right] = span(2);
  const tall = top - bottom;
  const glow = skull.filter(v => parts[4 * v + 2] > 1.5);
  const eyes = glow.length ? [0, 1, 2].map(k => glow.reduce((sum, v) => sum + bind[3 * v + k], 0) / glow.length) : undefined;
  const size = 300;
  bench.resize(size, size);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const toggle = document.getElementById('expression') as HTMLInputElement;
  const picture = (on: boolean, t: number, name: string) => {
    toggle.checked = on;
    bench.choose(actor.clips.findIndex(c => c.name === name));
    bench.seek(t);
    return () => {
      bench.render();
      ctx.fillStyle = '#45535b';
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(bench.canvas, 0, 0, size, size);
      return ctx.getImageData(0, 0, size, size).data;
    };
  };
  const wanted: [string, number][] = [
    [live.name, 0.24],
    [live.name, 0.9],
    [live.name, 2.3],
    [live.name, 3.0],
    ['hurt', 0.1],
    ['burning', 0.8],
    ['windup', 0.3],
    ['strike.bite', 0.4],
    ['npc-gesture', 0.5],
    ['npc-plead', 0.4],
    ['civ-startle', 0.3],
    ['death-back', 0.7],
    ['shoot', 0.1],
    ['roar', 0.5],
  ];
  for (const [name, t] of wanted) {
    const clip = actor.clips.find(c => c.name === name);
    if (!clip || t > clip.seconds || headIndex < 0 || !skull.length) continue;
    const on = picture(true, t, name),
      p = actor.dump().posed;
    // In front of the face wherever the head points: carry the head's own axes from the bind pose.
    const frame = (q: ArrayLike<number>) => {
      const mean = (list: number[]) => [0, 1, 2].map(k => list.reduce((s, v) => s + q[3 * v + k], 0) / list.length);
      const up = skull.filter(v => bind[3 * v + 1] > bottom + 0.6 * (top - bottom)),
        down = skull.filter(v => bind[3 * v + 1] < bottom + 0.4 * (top - bottom));
      const sideA = skull.filter(v => bind[3 * v + 2] > (left + right) / 2 + 0.2 * (right - left)),
        sideB = skull.filter(v => bind[3 * v + 2] < (left + right) / 2 - 0.2 * (right - left));
      const minus = (a: number[], b: number[]) => a.map((x, k) => x - b[k]);
      return { middle: mean(skull), y: minus(mean(up), mean(down)), z: minus(mean(sideA), mean(sideB)) };
    };
    const f = frame(p);
    const cross = [f.y[1] * f.z[2] - f.y[2] * f.z[1], f.y[2] * f.z[0] - f.y[0] * f.z[2], f.y[0] * f.z[1] - f.y[1] * f.z[0]];
    const length = Math.hypot(...cross) || 1;
    bench.controls.target.set(f.middle[0], f.middle[1], f.middle[2]);
    bench.camera.position.set(
      f.middle[0] + (cross[0] / length) * tall * 4.5,
      f.middle[1] + (cross[1] / length) * tall * 4.5,
      f.middle[2] + (cross[2] / length) * tall * 4.5,
    );
    bench.camera.up.set(f.y[0], f.y[1], f.y[2]).normalize();
    bench.camera.lookAt(bench.controls.target);
    bench.camera.updateMatrixWorld(true);
    const a = on().slice(),
      b = picture(false, t, name)();
    // The same camera over the mesh tells what each changed pixel lies on.
    const e = bench.camera.projectionMatrix.clone().multiply(bench.camera.matrixWorldInverse).elements;
    const X = new Float32Array(count),
      Y = new Float32Array(count),
      W = new Float32Array(count);
    for (const v of vertices) {
      const [x, y, z] = [p[3 * v], p[3 * v + 1], p[3 * v + 2]];
      const w = e[3] * x + e[7] * y + e[11] * z + e[15];
      W[v] = 1 / w;
      X[v] = (((e[0] * x + e[4] * y + e[8] * z + e[12]) / w) * 0.5 + 0.5) * size;
      Y[v] = (0.5 - ((e[1] * x + e[5] * y + e[9] * z + e[13]) / w) * 0.5) * size;
    }
    const near = new Float32Array(size * size).fill(-1),
      hit = new Int32Array(size * size).fill(-1),
      spot = new Float32Array(size * size * 3);
    for (const tri of drawn) {
      const [i, j, k] = [index[3 * tri], index[3 * tri + 1], index[3 * tri + 2]];
      if (W[i] <= 0 || W[j] <= 0 || W[k] <= 0) continue;
      const area = (X[j] - X[i]) * (Y[k] - Y[i]) - (X[k] - X[i]) * (Y[j] - Y[i]);
      if (Math.abs(area) < 1e-6) continue;
      for (let y = Math.max(0, Math.ceil(Math.min(Y[i], Y[j], Y[k]) - 0.5)); y <= Math.min(size - 1, Math.max(Y[i], Y[j], Y[k])); y++)
        for (let x = Math.max(0, Math.ceil(Math.min(X[i], X[j], X[k]) - 0.5)); x <= Math.min(size - 1, Math.max(X[i], X[j], X[k])); x++) {
          const wj = ((x + 0.5 - X[i]) * (Y[k] - Y[i]) - (X[k] - X[i]) * (y + 0.5 - Y[i])) / area,
            wk = ((X[j] - X[i]) * (y + 0.5 - Y[i]) - (x + 0.5 - X[i]) * (Y[j] - Y[i])) / area,
            wi = 1 - wj - wk;
          if (wj < 0 || wk < 0 || wi < 0) continue;
          const d = W[i] * wi + W[j] * wj + W[k] * wk,
            at = y * size + x;
          if (d <= near[at]) continue;
          near[at] = d;
          hit[at] = tri;
          for (let q = 0; q < 3; q++) spot[3 * at + q] = bind[3 * i + q] * wi + bind[3 * j + q] * wj + bind[3 * k + q] * wk;
        }
    }
    let area = 0,
      off = 0,
      sy = 0,
      sz = 0,
      mouth = 0,
      my = 0,
      mz = 0;
    const brow = eyes ? (eyes[1] - bottom) / tall : 0.6;
    const ys: number[] = [],
      where: Record<string, number> = {};
    for (let i = 0; i < hit.length; i++) {
      if (hit[i] < 0 || Math.abs(a[4 * i] - b[4 * i]) + Math.abs(a[4 * i + 1] - b[4 * i + 1]) + Math.abs(a[4 * i + 2] - b[4 * i + 2]) < 48)
        continue;
      const name = part(index[3 * hit[i]]);
      area++;
      if (!/^(head|jaw|brow)/.test(name)) {
        off++;
        where[name] = (where[name] ?? 0) + 1;
        continue;
      }
      if (parts[4 * index[3 * hit[i]]] !== headIndex) continue;
      const y = (spot[3 * i + 1] - bottom) / tall;
      ys.push(y);
      sy += y;
      sz += (spot[3 * i + 2] - (left + right) / 2) / tall;
      // Eye glow only lightens, so what darkens below the eyes is the mouth.
      const darker = b[4 * i] + b[4 * i + 1] + b[4 * i + 2] - a[4 * i] - a[4 * i + 1] - a[4 * i + 2];
      if (darker < 48 || y > brow - 0.1) continue;
      mouth++;
      my += y;
      mz += (spot[3 * i + 2] - (left + right) / 2) / tall;
    }
    ys.sort((q, r) => q - r);
    faces.push({
      clip: name,
      t,
      area,
      off: area ? off / area : 0,
      offPart: Object.entries(where).sort((q, r) => r[1] - q[1])[0]?.[0] ?? '',
      y: sy / (ys.length || 1),
      z: sz / (ys.length || 1),
      mouth,
      mouthY: my / (mouth || 1),
      mouthZ: mz / (mouth || 1),
      low: ys[Math.floor(ys.length * 0.02)] ?? 0,
      high: ys[Math.floor(ys.length * 0.98)] ?? 0,
    });
  }
  toggle.checked = true;
  bench.camera.up.set(0, 1, 0);
  const report: Report = {
    triangles,
    clips,
    faces,
    eyes: eyes?.map((x, k) => (k === 1 ? (x - bottom) / tall : x)),
    head: [bottom, top, left, right],
    gore: label.size,
    caps,
    ends,
  };
  return report;
}
