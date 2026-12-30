// Where every joint of a figure is at one moment of a scene, for pictures made in python (kit/light_check.py).
// node --import tsx pose_at.ts FULL.glb SCENE SECONDS : one line of JSON, joint -> [the places of its zero point and of one metre along x, y, z from there]
import { load, play, type V } from './pose';
const [file, scene, seconds] = process.argv.slice(2), f = load(file), joints = f.g.joints as string[], P: V[] = [], W: [number, number][][] = [];
joints.forEach((_, b) => { for (const p of [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]] as V[]) { P.push(p); W.push([[b, 1]]); } });
let last = '';
play({ ...f, P, W }, [scene], 1, (when, at) => { if (!last && +when.split(' ')[1] >= +seconds) last = JSON.stringify(Object.fromEntries(joints.map((n, b) => [n, [0, 1, 2, 3].map(k => at(b * 4 + k))]))); });
if (!last) throw new Error(`${scene} ends before ${seconds} s`);
console.log(last);
