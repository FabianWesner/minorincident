import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicNodeMaterial, PlaneGeometry } from 'three/webgpu';
import { attribute, mix, positionGeometry, texture, uniform, vec3 } from 'three/tsl';
import { Rng } from '../../../core/Rng';
import { seeThroughKeep } from '../../../render/SeeThrough';
import { paint } from '../../../render/district/signCanvas';
import { clinic } from './shopSigns';

const width = 0.974,
  height = 1.83;
type Corner = [number, number, number];

/** A single sheet from jamb to jamb. Three triangles per spoke, two of
 * them retained by the frame. The first ring follows the jagged opening. */
export function safetyGlass() {
  const rim: Corner[] = [];
  for (let i = 0; i < 8; i++) rim.push([i / 8, 0, 0]);
  for (let i = 0; i < 14; i++) rim.push([1, i / 14, 0]);
  for (let i = 0; i < 8; i++) rim.push([1 - i / 8, 1, 0]);
  for (let i = 0; i < 14; i++) rim.push([0, 1 - i / 14, 0]);
  const rng = new Rng(164, 'annex-window');
  const center: Corner = [0.436, 0.526, 1];
  const opening: Corner[] = rim.map(([u, v]) => {
    const distance = 0.33 + rng.next() * 0.594;
    return [center[0] + (u - center[0]) * distance, center[1] + (v - center[1]) * distance, 1 - distance * distance];
  });
  const position: number[] = [],
    uv: number[] = [],
    edge: number[] = [],
    weights: number[] = [];
  const triangle = (a: Corner, b: Corner, c: Corner, loose: boolean) => {
    const shade = rng.next();
    for (const [u, v, w] of [a, b, c]) {
      position.push((u - 0.5) * width, (v - 0.5) * height, 0);
      uv.push(u, v);
      weights.push(w, Number(loose), shade);
    }
    edge.push(1, 0, 0, 0, 1, 0, 0, 0, 1);
  };
  for (const [i, a] of rim.entries()) {
    const j = (i + 1) % rim.length;
    triangle(a, rim[j], opening[j], false);
    triangle(a, opening[j], opening[i], false);
    triangle(opening[i], opening[j], center, true);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setAttribute('corner', new Float32BufferAttribute(edge, 3));
  g.setAttribute('fracture', new Float32BufferAttribute(weights, 3));
  g.computeVertexNormals();
  return g;
}

function shelves(c: CanvasRenderingContext2D) {
  const fill = (x: number, y: number, w: number, h: number, tint: string) => {
    c.fillStyle = tint;
    c.fillRect(x, y, w, h);
  };
  const amber = c.createRadialGradient(214, 485, 62, 256, 512, 474);
  amber.addColorStop(0, '#fff6bb');
  amber.addColorStop(0.39, '#ffb453');
  amber.addColorStop(0.77, '#ab432c');
  amber.addColorStop(1, '#291c2b');
  c.fillStyle = amber;
  c.fillRect(0, 0, 512, 960);
  // A tilted shelf, two still seated in their clips, and the loose
  // ends of the slatted shade over the dispensary.
  const rng = new Rng(318, 'annex-shelves');
  for (const [h, tilt] of [
    [266, 0.008],
    [433, 0.35],
    [770, -0.072],
  ]) {
    c.save();
    c.translate(-24, h);
    c.rotate(tilt);
    fill(0, 0, 599, 28, '#462533');
    fill(0, 0, 599, 6, '#ffcf84');
    for (let i = 0; i < 10; i++) {
      if (rng.next() < 0.47) continue;
      c.save();
      c.translate(i * 53, 0);
      c.rotate(rng.next() * 0.32 - 0.125);
      const size = 48 + 30 * rng.next();
      fill(0, -size, 42, size, '#682836');
      fill(7, -size - 10, 28, 12, '#401e31');
      fill(4, 17 - size, 34, 19, '#ea8948');
      c.restore();
    }
    c.restore();
  }
  for (const x of [44, 247, 421]) fill(x, 0, 6, x === 421 ? 365 : 145, '#3c2231');
  for (let i = 0; i < 6; i++) {
    c.save();
    c.rotate((i + 1) * 0.051);
    fill(0, i * 20, 500 - i * 38, 16, '#3b2536');
    fill(0, i * 20, 500 - i * 38, 3, '#da7b47');
    c.restore();
  }
  for (const x of [24, 461]) fill(x, 0, 21, 960, '#392432');
}

export class Dispensary extends Group {
  private readonly art = paint(512, 960, clinic);
  private readonly inside = paint(384, 720, c => {
    c.scale(0.75, 0.75);
    shelves(c);
  });
  private readonly sheet = new MeshBasicNodeMaterial();
  private readonly back = new MeshBasicNodeMaterial();
  private readonly power = uniform(1);
  private readonly pressure = uniform(0);
  private readonly broken = uniform(0);
  private readonly heat = uniform(0);

  constructor() {
    super();
    const weight = attribute('fracture', 'vec3');
    const edge = attribute('corner', 'vec3');
    const stress = this.pressure.max(this.broken);
    const depth = this.pressure.mul(0.083).add(this.broken.mul(weight.z.mul(0.049).add(0.019)));
    this.sheet.positionNode = positionGeometry.add(vec3(0, 0, depth.mul(weight.x)));
    this.sheet.maskNode = seeThroughKeep().and(weight.y.mul(this.broken).lessThan(0.5));
    const distance = edge.div(edge.fwidth().max(0.0001));
    const line = distance.x.min(distance.y).min(distance.z).smoothstep(0.05, 0.77).oneMinus();
    const pane = texture(this.art).rgb;
    const dark = pane.mul(0.176).add(vec3(0.02, 0.043, 0.082));
    const reflection = vec3(0.37, 0.79, 0.95).mul(weight.z.pow(3).mul(0.66).add(line.mul(0.83)));
    this.sheet.colorNode = mix(pane.mul(this.power), dark, stress)
      .add(reflection.mul(stress))
      .add(vec3(1, 0.282, 0.064).mul(this.heat).mul(weight.x).mul(0.64));
    const stock = texture(this.inside).rgb;
    this.back.maskNode = seeThroughKeep();
    this.back.colorNode = stock.mul(vec3(1, 0.64, 0.39).mul(this.heat).mul(2.57).add(0.065)).add(vec3(0.012, 0.013, 0.029));
    const rear = new Mesh(new PlaneGeometry(width, height), this.back);
    rear.position.z = -0.006;
    this.add(rear, new Mesh(safetyGlass(), this.sheet));
  }
  windowLight(intensity: number) {
    this.power.value = intensity;
  }
  windowGlass(state: 'bow' | 'shatter', amount: number) {
    if (state === 'shatter') this.windowFire(0);
    else if (!this.broken.value) this.pressure.value = amount;
  }
  windowFire(intensity: number) {
    this.pressure.value = 0;
    this.broken.value = 1;
    this.heat.value = intensity;
  }
  dispose() {
    this.art.dispose();
    this.inside.dispose();
    this.sheet.dispose();
    this.back.dispose();
  }
}
