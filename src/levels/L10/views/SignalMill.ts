import { BoxGeometry, Color, Group, Mesh, MeshBasicNodeMaterial, PlaneGeometry, Vector3 } from 'three/webgpu';
import { smoothstep, uv, vec2 } from 'three/tsl';
import { footprint } from '../../../render/LightField';
import type { LevelViewHost } from '../../../render/levelView';
import { DistrictDressing } from '../../../render/district/DistrictDressing';
import { box, paint } from '../../../render/district/signCanvas';
import { Sculpt, type Point } from '../../../render/props/Sculpt';
import { palette as p } from '../../../data/palette';
import { signalMill as mill } from '../signalMill';
import { boardFallS, roadSights, sightTick } from './roadSights';

const hubOutM = 2.75, baseM = 1.2, eavesM = 7, footM = 2.45, neckM = 1.6;
const boards = '#a8432f', seams = '#54262c', charred = '#33232b';
/** Cap, two sails and the fallen board (`Blasts.movingFire` keys below every entity id). */
const fires = { cap: [-6_500_000, -6_500_004], sails: [-6_500_001, -6_500_002], board: -6_500_003 } as const;
const allFires = [...fires.cap, ...fires.sails, fires.board];

/** Point on one of the eight corners of the tapering tower. */
function corner(i: number, y: number, out = 0): Point {
  const a = (i * Math.PI) / 4, r = footM + ((y - baseM) / (eavesM - baseM)) * (neckM - footM) + out;
  return [Math.cos(a) * r, y, Math.sin(a) * r];
}
function tower(): Sculpt {
  const s = new Sculpt(8);
  s.profile(p.pantsCargo, [0, 0, 0], [[0, 2.95, 2.95], [0.55, 2.8, 2.8]], 8);
  s.profile(p.silver, [0, 0.5, 0], [[0, 2.68, 2.68], [0.75, 2.52, 2.52]], 8);
  s.profile(boards, [0, baseM, 0], [[0, footM, footM], [eavesM - baseM, neckM, neckM]], 8);
  for (let i = 0; i < 8; i++) {
    s.rod(p.bone, corner(i, baseM, 0.03), corner(i, eavesM, 0.03), 0.09, 0.07, 5);
    for (let y = 1.9; y < eavesM - 0.3; y += 0.85) s.rod(seams, corner(i, y, 0.02), corner(i + 1, y, 0.02), 0.04, 0.04, 4);
  }
  s.profile(p.bone, [0, eavesM - 0.05, 0], [[0, neckM + 0.24, neckM + 0.24], [0.16, neckM + 0.24, neckM + 0.24]], 8);
  // Door frame and step.
  s.box(p.bone, [0, 1.6, 2.28], [1.55, 2.6, 0.36]);
  s.box(p.pantsCargo, [0, 0.28, 3.05], [2, 0.3, 1.3]);
  return s;
}
/** Turns into the wind with the sails. */
function cap(): Sculpt {
  const s = new Sculpt(8);
  // Boat-shaped cap over the windshaft; the fire has eaten its ridge.
  s.profile(charred, [0, eavesM + 0.1, 0], [[0, 1.65, 1.95], [0.7, 1.55, 1.85], [1.35, 1.05, 1.35], [1.75, 0.35, 0.6]], 10);
  s.rod(charred, [0, mill.hubM, -0.6], [0, mill.hubM, hubOutM + 0.1], 0.24, 0.2, 8);
  s.egg(p.brass, [0, mill.hubM, hubOutM + 0.12], [0.36, 0.36, 0.24], 8);
  return s;
}
function sails(): Sculpt {
  const s = new Sculpt(6);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2, c = Math.cos(a), n = Math.sin(a);
    const at = (across: number, along: number, z = 0): Point => [along * c - across * n, along * n + across * c, z];
    s.rod('#5b3527', at(0, 0), at(0, mill.sailM), 0.13, 0.08, 6);
    for (let r = 1.2; r <= mill.sailM; r += 0.6) s.rod(p.bone, at(-0.18, r), at(1.2, r), 0.04, 0.04, 4);
    for (const across of [0.5, 1.18]) s.rod(p.bone, at(across, 1.2), at(across, mill.sailM - 0.1), 0.04, 0.04, 4);
    // Two sails still carry their canvas; the burning pair is down to the frame.
    if (k % 2 === 0) continue;
    const rows: Point[][] = [];
    for (let r = 1.3; r <= mill.sailM - 0.3; r += 0.5) rows.push([at(0.08, r, 0.05), at(0.6, r, 0.15), at(1.15, r, 0.05)]);
    const shade = rows.map((_, i) => 1.08 - i * 0.05);
    s.sheet(p.bone, rows, shade);
    s.sheet(p.bone, rows.map(row => [...row].reverse()), shade);
  }
  return s;
}
/** Survivors who got this far tell the next one where they went. */
function notice(): Sculpt {
  const s = new Sculpt(6);
  for (const x of [-1.15, 1.15]) s.rod('#5b3527', [x, 0, -0.06], [x, 2.1, -0.06], 0.07, 0.07, 6);
  for (const y of [1.02, 1.42, 1.82]) s.box('#d9c39a', [y === 1.42 ? 0.06 : 0, y, 0], [2.9, 0.37, 0.07]);
  return s;
}
function fallingBoard(): Sculpt {
  const s = new Sculpt(6);
  s.rod(charred, [-1.3, 0, 0], [1.3, 0, 0], 0.08, 0.06, 6);
  for (const x of [-1, -0.5, 0, 0.5, 1]) s.rod(p.bone, [x, 0, -0.15], [x, 0, 0.9], 0.04, 0.04, 4);
  s.rod(p.bone, [-1.1, 0, 0.85], [1.1, 0, 0.85], 0.04, 0.04, 4);
  return s;
}

/** The burning windmill at the first bend: turning sails in flames, lit doorway, a hand-painted notice, a board that comes down. */
export class SignalMill extends DistrictDressing {
  private readonly head = new Group();
  private readonly wheel = new Group();
  private readonly board: Mesh;
  private readonly glow: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;
  private readonly lit = new MeshBasicNodeMaterial({ color: new Color('#ffb347').multiplyScalar(4) });
  private readonly hot = new Vector3();
  /** Firelight on the yard, at the door and across the bend. */
  private readonly pools = ([[0, 1, 6, 7, 16], [1.3, 5, 2, 6, 7], [-4, 12, 5, 3.2, 12]] as const).map(([dx, dz, y, intensity, range]) =>
    footprint(
      { type: 'point', color: '#ff8a3a' as never, intensity, range, flicker: 'fire', shadow: 'none', position: [mill.x + dx, y, mill.z + dz], direction: [0, -1, 0] },
      0,
      mill.x + dx,
    ),
  );

  constructor(private readonly site: LevelViewHost) {
    super(site, 'cure:mill');
    this.object.position.set(mill.x, 0, mill.z);
    this.object.rotation.y = mill.yaw;
    this.model(tower(), 0, 0, 0, true);
    this.model(cap(), 0, 0, 0, true);
    this.head.add(this.object.children.at(-1)!);
    this.model(sails(), 0, 0, 0, true);
    this.wheel.add(this.object.children.at(-1)!);
    this.wheel.position.set(0, mill.hubM, hubOutM);
    this.head.add(this.wheel);
    this.object.add(this.head);
    this.model(fallingBoard(), 0, 0, 0);
    this.board = this.object.children.at(-1) as Mesh;
    this.model(notice(), 4.6, 3.6, 0.25);
    this.sign(
      paint(720, 300, c => {
        for (const y of [2, 104, 206]) box(c, 0, y, 720, 92, '#d9c39a', 6);
        c.fillStyle = '#8f1f1c';
        c.font = '900 92px "Marker Felt", "Comic Sans MS", sans-serif';
        c.fillText('WE WENT EAST', 360, 98);
        c.lineWidth = 20;
        c.lineCap = 'round';
        c.strokeStyle = '#8f1f1c';
        c.beginPath();
        c.moveTo(150, 218);
        c.lineTo(560, 212);
        c.moveTo(500, 172);
        c.lineTo(566, 212);
        c.lineTo(496, 256);
        c.stroke();
      }),
      4.6 + 0.01, 1.42, 3.6 + 0.05, 2.84, 1.18, 0.25, 'whole',
    );
    const pane = (x: number, y: number, z: number, w: number, h: number, yaw = 0): void => {
      const mesh = new Mesh(new BoxGeometry(w, h, 0.06), this.lit);
      mesh.position.set(x, y, z);
      mesh.rotation.y = yaw;
      this.object.add(mesh);
    };
    pane(0, 1.55, 2.48, 1.15, 2.1);
    // Lit on every side the road sees: from the crash, from the bend, from the farms.
    for (const turn of [-2, -1, 0, 1, 2]) {
      const a = (turn * Math.PI) / 4, y = turn % 2 ? 4.3 : 4.7, out = 1.94 - (y - 4.3) * 0.2;
      pane(Math.sin(a) * out, y, Math.cos(a) * out, 0.75, 1, a);
    }
    const haze = new MeshBasicNodeMaterial({ color: '#f07a35', transparent: true, depthWrite: false, fog: false });
    haze.opacityNode = smoothstep(0, 0.5, uv().sub(vec2(0.5)).length()).oneMinus().pow(2).mul(0.7);
    this.glow = new Mesh(new PlaneGeometry(30, 26), haze);
    this.glow.position.set(0, mill.hubM - 0.5, -2.5);
    this.object.add(this.glow);
  }

  update(): void {
    const { world, camera, view } = this.site, blasts = this.site.vfx()?.blasts;
    this.head.rotation.y = (view.heroLevel ? mill.roadYaw : mill.yaw) - mill.yaw;
    this.wheel.rotation.z = (-world.tick / 60) * 0.6;
    // Its halo faces the lens and never washes over the ground in the view from above.
    this.glow.visible = camera.position.y < 12;
    this.glow.quaternion.setFromAxisAngle(this.object.up, Math.atan2(camera.position.x - mill.x, camera.position.z - mill.z) - mill.yaw);
    this.object.updateWorldMatrix(true, true);
    for (const [i, key] of fires.cap.entries())
      blasts?.movingFire(key, { x: mill.x - 0.2 - i * 0.7, y: eavesM + (i ? 0.2 : 1.4), z: mill.z - 0.4 + i, radius: 2.1 });
    for (const [i, key] of fires.sails.entries()) {
      this.hot.set(i ? -3.7 : 3.7, 0, 0.1).applyMatrix4(this.wheel.matrixWorld);
      blasts?.movingFire(key, { x: this.hot.x, y: this.hot.y - 0.3, z: this.hot.z, radius: 1.3 });
    }
    this.dropBoard();
  }

  /** Torn off the lowest sail, it tumbles onto the verge and burns out there. */
  private dropBoard(): void {
    const { world } = this.site, from = sightTick(world, 'board'), blasts = this.site.vfx()?.blasts;
    const t = from === undefined ? -1 : (world.tick - from) / 60;
    this.board.visible = t >= 0;
    if (t < 0) return;
    const fall = Math.min(1, t / boardFallS), settle = Math.max(0, t - boardFallS);
    const hop = settle > 0 && settle < 0.36 ? Math.sin((settle / 0.36) * Math.PI) * 0.35 : 0;
    this.hot.set(mill.x + 3.2, 0, mill.z + 2.2);
    const x = this.hot.x + (roadSights.board.x - this.hot.x) * fall, z = this.hot.z + (roadSights.board.z - this.hot.z) * fall;
    const y = 0.12 + 6.4 * (1 - fall * fall) + hop;
    this.board.position.set(x, y, z);
    this.object.worldToLocal(this.board.position);
    this.board.rotation.set(0.12 + (1 - fall) * 4.4, 0.5 + (1 - fall) * 1.8, 0);
    blasts?.movingFire(fires.board, t < 26 ? { x, y, z, radius: t < 18 ? 0.95 : 0.95 * (1 - (t - 18) / 9) } : null);
  }

  fieldLights(): void {
    const field = this.site.lighting()?.field;
    if (field?.active) for (const pool of this.pools) field.push(pool);
  }

  override dispose(): void {
    for (const key of allFires) this.site.vfx()?.blasts.movingFire(key, null);
    super.dispose();
    this.lit.dispose();
    this.glow.material.dispose();
  }
}
