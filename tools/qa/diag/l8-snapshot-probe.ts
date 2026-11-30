/* eslint-disable @typescript-eslint/no-explicit-any -- diagnostic (l8-11-gorilla-eyes) */
/** Native check of a `play.ts --checkpoint` snapshot: load it through the mission-resume path (what the browser does), then stand still
 * SECS seconds (default 20) and print the arena animals every 2 s. Usage: node --import tsx/esm tools/qa/diag/l8-snapshot-probe.ts <snapshot> [arenaId] */
import { loadLevel } from '../../sim-runner/levels';
import { readFixture } from '../fixture-io';
import { decodeSave } from '../../../src/sim/progression/Save';
import { emptyInput } from '../../../src/input/InputFrame';
const [path, arenaId = 'elephant'] = process.argv.slice(2), secs = Number(process.env.SECS ?? 20);
const fx: any = readFixture(path), decoded = decodeSave(JSON.stringify(fx.campaign));
if (decoded.status !== 'ok') throw new Error('decode');
const w: any = await loadLevel('L8', 1, decoded.save, 0, { quality: 'low' } as any);
w.missions.loadResume(fx.resume);
if (process.env.GOD) w.combat.damage.god = true;
const arena = w.missions.l8.state.arenas.find((a: any) => a.id === arenaId);
const show = () => console.log(`t${w.tick} phase=${arena.phase} cp=${w.missions.state.checkpoint} p=${w.entities.get(1).transform.x.toFixed(1)},${w.entities.get(1).transform.z.toFixed(1)} hp=${w.entities.get(1).health.current | 0} states=${Object.keys(w.missions.state.states).filter(k => /elephant|hale|breach/.test(k)).join(',')} `
  + arena.ids.map((id: number) => { const e = w.entities.get(id); return e ? `${id}:${e.archetype}:${e.health.current | 0}@${e.transform.x.toFixed(1)},${e.transform.z.toFixed(1)}${e.hidden ? ':hidden' : ''}${e.emerging ? ':emerging' : ''}:${e.infected?.state ?? e.civilian?.state}${e.infection ? ':infection' : ''}${e.infected?.specialAttack ? ':' + e.infected.specialAttack.move : ''}` : `${id}:gone`; }).join(' '));
show();
for (let i = 1; i <= secs * 60; i++) { w.applyInput(emptyInput(), 'keyboard'); w.update(); if (i % 120 === 0) show(); }
