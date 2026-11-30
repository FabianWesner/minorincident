// v3-l4l5: write fresh review JSON for L4 and L5 browser clauses on this head (docs/reports/v3-l4l5).
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { writeReview } from './reviews';

type V = 'PASS' | 'FAIL' | 'P';
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const R = 'docs/reports/v3-l4l5/';
const F = {
  arrive: [R + 'L4-arrival-high-t11.jpg', 'L4 high t11: EVAC bus with passengers visible through the windows, convoy trucks with lit headlamps, corgi on the pavement, caption "Fairhaven. A city the outbreak has not reached..."'],
  north: [R + 'L4-north-breach-high-t5424.jpg', 'L4 high t5424: "North wall breached! Hold the gap!", courier 100/100 with MG among riot, hazmat, firefighter, brute and ordinary-clothes infected, many corpses, soldiers and civilians fighting'],
  south: [R + 'L4-south-breach-high-t13543.jpg', 'L4 high t13543: "Hold the south breach", courier 10/100 at the centre of a dense mixed melee, cyan marker over her, corgi beside her, corpse piles on every side'],
  esc: [R + 'L4-escape-low-t16264.jpg', 'L4 low t16264: "Run to the cellar via Lakeshore, Metro Road and Harbor Street 81 m", courier 60/100 beside the parked cargo truck and bus, corpses and infected around, arrow at the top'],
  weapons: [R + 'L4-line1-weapons-high-t2769.jpg', 'L4 high t2769 (line-1 checkpoint): "South wall breached! Hold the gap!", several hundred small rifle and pistol models scattered over the plaza floor around the courier'],
  lb: [R + 'L4-linebreak-high-t5608.jpg', 'L4 high t5608 (line-break checkpoint): "Fall back! Get to the cellar!", courier ringed by hazmat, riot and brute infected on the plaza slab, flames at the left edge; the slab ends in a hard edge against bare green ground with dithered strips'],
  l5a: [R + 'L5-street-high-t2748.jpg', 'L5 high t2748: ash-fall dusk street, courier 70/100 with handgun, corgi, HUD "Look for anyone still alive 54 m, Survivors found 0/5", edge arrow top-left, no ring or pin in the world'],
  l5b: [R + 'L5-survivor1-high-t2775.jpg', 'L5 high t2775 (survivor-1 checkpoint): Mia 60/60 in the group panel, caption "A voice, softly praying, from the church.", rifle lying in a light pool, HUD "9 m, Survivors found 1/5"'],
  l5c: [R + 'L5-survivor3-high-t2781.jpg', 'L5 high t2781 (survivor-3): Mr. Okafor, Mia, Sam in the group panel, Sam says "I lost my rifle in the fighting", caption "Knocking from inside the pharmacy.", survivors follow with teal bars'],
  fogh: [R + 'L5-fog-high-t16295.jpg', 'L5 high t16295: fog, courier 62/100 keeps her colours, three infected at a fence, HUD 0/5 after 4.5 minutes'],
  fogl: [R + 'L5-fog-low-t16261.jpg', 'L5 low t16261: fog, courier 3/100 among infected, HUD 0/5 at 92 m'],
  l4h: [R + 'v3-L4-high-summary.json', 'L4 high full run: finished, 9 deaths, hold 2183 to 13581, hide 13581 to 15524, wait 15817'],
  l4l: [R + 'v3-L4-low-summary.json', 'L4 low full run: finished, 16 deaths, hold 2090 to 13485, hide 13485 to 18858, wait 18996'],
  fh: [R + 'v3-L4-fix-high-summary.json', 'L4 high checkpoint segments line-1 and line-break with the fixed driver: 14 and 13 deaths in 200 s each'],
  fl: [R + 'v3-L4-fix-low-summary.json', 'L4 low checkpoint segments with the fixed driver: 14 and 12 deaths in 200 s each'],
  l5h: [R + 'v3-L5-high-summary.json', 'L5 high full run: not finished at the 8 min cap, 9 deaths, 0/5 survivors'],
  l5l: [R + 'v3-L5-low-summary.json', 'L5 low full run: not finished at the 8 min cap, 8 deaths, 0/5 survivors'],
  l5cp: [R + 'v3-L5-cp-high-summary.json', 'L5 high survivor-1 to survivor-5 segments: deaths 1, 0, 0, 0, 0; survivor-5 segment reaches the metro and loads L6'],
};
const carry = 'Head 0aa45644 (main after the playtest-driver fix). Browser clause reviewed from real-input playtests on this head; native clauses stay with the tracker.';
interface Spec { row: string; status: V; clauses: [string, V, string][]; ev: (keyof typeof F)[]; notes: string }
const p = (row: string, clause: string, note: string, ev: (keyof typeof F)[]): Spec => ({ row, status: 'P', clauses: [[clause, 'P', note]], ev, notes: carry });
const S: Spec[] = [
  p('L4-02', 'Calm camp, no infected before the pickup', 'Arrival frame t11 is clean (bus, convoy, corgi). The calm walk to the quartermaster was not captured at close zoom; native census PASS.', ['arrive', 'l4h']),
  p('L4-03', 'Alarm on the MG pickup tick', 'Runs show weaponsEnd containing weapon.army-mg and the hold step starting at tick 2183; no frame on the exact pickup tick. Native PASS.', ['l4h']),
  p('L4-05', 'Infected arrive through wall breaches in staggered groups', 'North breach (t5424) and south breach (t2769, t13543) captions fire and infected pour through the gaps; distinct edges and group sizes not counted from frames.', ['north', 'south', 'weapons']),
  p('L4-08', 'Alphas staggered, none out of nothing', 'Brutes and armored infected are visible in the breach frames; arrival directions not measured from the browser.', ['north', 'south']),
  p('L4-10', 'HMGs, tank and helicopter spectacle', 'Neither tank nor helicopter nor HMG fire framed in the cited windows; native HMG sources 2.', ['north']),
  p('L4-11', 'Riot infected chip HP under MG', 'Riot infected appear in every hold frame; per-hit chip and recoil not visible in stills. Native fixture PASS (2.2 s flank).', ['north', 'south']),
  { row: 'L4-12', status: 'PASS', clauses: [['At least 4 distinct infected looks in the horde', 'PASS', 'Frame t5424 shows riot (white helmet, shield), yellow hazmat, grey brute, red-helmet firefighter and ordinary-clothes infected in one view; t13543 and t5608 the same mix. Not suits alone.']], ev: ['north', 'south', 'lb'], notes: carry },
  p('L4-13', 'Cellar escape: gap, pursuers, contacts on the route', 'Both full runs passed the hide step (high 13581 to 15524, 32 s; low 13485 to 18858, 89 s) and reached bar and wait; infected are visible around the courier at the start of the route (low t16264). Route contact census, 40 s gap and the 3-per-9-s groups were not counted by a browser observer.', ['esc', 'l4h', 'l4l']),
  p('L4-14', 'Live damage at the cellar entry', 'Fires burn at the plaza edge in the line-break frame (t5608); counts of fires, burning vehicles, windows and decals not taken in the browser at the cellar entry. Native low 4 fires, 11 windows.', ['lb']),
  p('L4-15', 'No top-down snap; sandbag/pallet structures solid and readable', 'No top-down camera snap in any of 40+ frames. Textured pallets and sandbags read well (t5424). Open point: in the line-break checkpoint frames (t5608) the plaza slab ends in a hard edge with dithered hatch strips against bare green ground; taste call whether that is the intended city edge or void.', ['north', 'lb']),
  p('L4-16', 'Bar the cellar and stay down', 'Both runs reached bar then wait and L5 loaded (high wait at tick 15817, then the L5 loading card); 1.0 s timing and low-pass battle audio are native or audio clauses.', ['l4h', 'l4l']),
  p('L4-17', 'Corpse piles at most about 1 m, no stretched limbs, player never under a corpse', 'Corpses are numerous but laid flat and readable in t5424 and t13543; the courier is drawn above them in every frame. Defect D3: hundreds of tiny dropped rifle/pistol models litter the floor in the line-1 checkpoint frame (t2769); not a corpse pile but it reads as clutter.', ['north', 'south', 'weapons']),
  p('L4-18', 'War frames read as a huge mixed war; player readable', 't5424, t13543 and t2769 read as a huge mixed war (soldiers, civilians, riot, hazmat, brutes, corpses, muzzle flashes). Player readable with the cyan check marker; at t13543 (10/100 HP) she is partly hidden among bodies. For the PO.', ['north', 'south', 'weapons']),
  p('L5-02', 'Caption, quiet start, no allies or gunfire in the first minute', 'Not separately measured in a browser window; first L5 frame t12 not opened for this row.', ['l5h']),
  p('L5-03', 'Many singles and pairs, no horde', 'Frames t2748 and t16295 show singles and small pairs spread along the street; native census 118 high / 99 low placed.', ['l5a', 'fogh']),
  p('L5-05', 'Reachable, route density, fair', 'Fairness: full real-input runs ended 0/5 at the 8 min cap with 9 deaths (high) and 8 (low); survivor-1..5 checkpoint segments had 1, 0, 0, 0, 0 deaths. Defect D2.', ['l5h', 'l5l', 'l5cp']),
  { row: 'L5-06', status: 'P', clauses: [['Hiding places draw no ring, arrow or pin', 'PASS', 'In t2748 and t2775 the world shows no ring, pin or arrow at the hiding place; only the edge arrow and HUD distance text.'], ['Found by sound and caption, radar ping, cue range', 'P', 'Caption "A voice, softly praying, from the church." appears at the spot (t2775); ping and 25/30 m ranges not measured here.']], ev: ['l5a', 'l5b'], notes: carry },
  p('L5-07', 'Muted player finds at least 4 of 5', 'Not run muted without map assistance. Survivor segments 1..4 each found their survivor by real input with captions, unmuted.', ['l5cp']),
  p('L5-10', 'Armed survivors hold the gun; corgi never fetches street weapons', 'Sam reports "I lost my rifle"; the survivors in t2781 are unarmed in the frame; a rifle lies on the street at t2775. Armed-survivor hand state not captured.', ['l5b', 'l5c']),
  p('L5-11', 'Heroine keeps her colour in fog; bus hiding place readable', 'Heroine fully coloured in fog on high (t16295) and low (t16261); bus hiding place not reached in a frame. PO taste call.', ['fogh', 'fogl']),
  p('L5-12', 'Metro occupants, crossing and end camera', 'The survivor-5 segment reached the metro and loaded L6 in 32 s; no occupant or shutter frame captured.', ['l5cp']),
  p('L5-14', 'Same city as L4, fallen', 'L5 street frames (t2748, t16295) are the same Fairhaven street kit as L4, now with ash fall, broken facades and dusk light; matched camera pairs not shot.', ['l5a', 'arrive']),
];
for (const s of S) {
  const evidence = s.ev.map(k => ({ file: F[k][0], what: F[k][1], sha256: createHash('sha256').update(readFileSync(F[k][0])).digest('hex') }));
  const level = s.row.slice(0, s.row.indexOf('-'));
  writeReview({ row: s.row, status: s.status, reviewer: 'v3-l4l5 (Sonnet 5.5, real-input playtest on main 0aa45644)', date: '2026-11-30', commit, evidence, notes: s.notes, clauses: s.clauses.map(([clause, verdict, note]) => ({ clause, verdict, note })) }, level);
  console.log('wrote', s.row, s.status);
}
