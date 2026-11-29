// v3-l8l10: write fresh review JSON for L8-L10 on this head from the real-input runs (docs/reports/v3-l8l10).
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { writeReview } from './reviews';

type V = 'PASS' | 'FAIL' | 'P';
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const R = 'docs/reports/v3-l8l10/';
const F = {
  hold: [R + 'L8-hold-ring-high-t2721.jpg', 'L8 high t2721: group of ~15 survivors/soldiers on the plaza, yellow ring at the courier feet and pin drawn, HUD "Protect the group! 0 m"'],
  zebra: [R + 'L8-zebra-high-t13564.jpg', 'L8 high t13564: four infected zebras (red wounds, splayed legs on the downed ones) in the paddock, courier with MG, group behind the fence, HUD "Kill zebras 3/4 10 m"'],
  gor: [R + 'L8-gorilla-low-t23299.jpg', 'L8 low t23299: gorilla arena lit orange, courier 12/100 HP on the "Kill gorilla 0/1 0 m" ring, gorilla beside her; stuck-at-ring P2'],
  wreck: [R + 'L9-wreck-high-t10820.jpg', 'L9 high t10820: crashed APC wreck burning beside the bridge deck, orange egg-shaped flame sprite at the front, corgi and courier on the road'],
  farm: [R + 'L10-farm-low-t14161.jpg', 'L10 low t14161: open dark farm field, courier with rifle, HUD "Find a way through the farms 86 m" while the arrow and minimap dot point back (south-west)'],
  pick: [R + 'L10-pickup-high-t2717.jpg', 'L10 high t2717: road verge at night, hunting-rifle pickup in a double ring 5 m ahead, HUD "Find a way through the farms 5 m", machete equipped'],
  l8h: [R + 'v3-L8-high-summary.json', 'L8 high run: 5 deaths, not finished at the 8 min cap (gorilla arena)'],
  l8l: [R + 'v3-L8-low-summary.json', 'L8 low run: 5 deaths, not finished at the 8 min cap, P2 stuck-at-ring tick 23299'],
  l9h: [R + 'v3-L9-high-summary.json', 'L9 high run: finished, 0 deaths, 189 s sim, 0 issues'],
  l9l: [R + 'v3-L9-low-summary.json', 'L9 low run: finished, 0 deaths, 303 s sim; P1 ally-passive tick 4579, P2 stuck-navigating tick 13876'],
  l10h: [R + 'v3-L10-high-summary.json', 'L10 high run: 0 deaths, 264 s, bot aborted cannot-finish in farmstead (P0 bot flag)'],
  l10l: [R + 'v3-L10-low-summary.json', 'L10 low run: 0 deaths, 306 s, bot aborted cannot-finish in farmstead (P0 bot flag)'],
};
const carry = 'Head 8e75b41a; source diff since the c7 sweep (056624f1) in L8/L9/L10 paths is perf-only (CrowdView, GroundField, HealthBars, RoutineProps, CrowdAccessories, PaletteMaterial, staticBatch, data/l5), re-checked by fresh runs on this head.';
interface Spec { row: string; status: V; clauses: [string, V, string][]; ev: (keyof typeof F)[]; notes: string }
const S: Spec[] = [
  { row: 'L8-01', status: 'P', clauses: [['Start rack: axe, handgun, MG, shotgun, rocket carried from L7', 'P', 'Debug entry, not a carried L7 save; start rack has 6 weapons incl. weapon.assault-rifle (criterion lists 5). Needs a carried save to settle.']], ev: ['l8h'], notes: carry },
  { row: 'L8-02', status: 'FAIL', clauses: [['Calm plaza hold: no marker', 'FAIL', 'Ring at the courier feet and pin drawn at t12 (HUD "Clear the zoo 0 m") and again at t2721 ("Protect the group! 0 m"); summary steps record pinVisible true at ticks 12 and 1212 on high and low. The ring may be the intended stay-here cue; the criterion says no marker.'], ['Native calm and event state', 'PASS', 'Native receipt PASS']], ev: ['hold', 'l8h'], notes: carry },
  { row: 'L8-03', status: 'P', clauses: [['Tour population readable', 'P', 'Group of ~15 on the plaza at t2721; no tour-route capture of healthy animals this run. Native census PASS.']], ev: ['hold'], notes: carry },
  { row: 'L8-04', status: 'P', clauses: [['Breach / tunnel entrances visible', 'P', 'Not reached in a window with a capture; entrance strips still needed. Native breach clock PASS.']], ev: ['l8h'], notes: carry },
  { row: 'L8-05', status: 'P', clauses: [['No Alpha before boarding hold; Hale; Mega', 'P', 'No Alpha seen in either run; boarding hold not reached (both runs died at the gorilla).']], ev: ['l8h', 'l8l'], notes: carry },
  { row: 'L8-07', status: 'P', clauses: [['Per-leg marker text through the arenas', 'PASS', 'Both tiers walked flamingo, lion, primate, zebra and entered the gorilla house with per-leg HUD text ("Kill zebras 3/4 10 m", "Enter the gorilla house 45 m", "Kill gorilla 0/1 11 m"); no marker across a fence seen.'], ['Two gates >= 2.5 m per enclosure, exit opens on clear, entry shuts', 'P', 'Second path and gate widths not walked; native path receipt only.']], ev: ['zebra', 'l8l'], notes: carry },
  { row: 'L8-08', status: 'P', clauses: [['Infected animals read as enemies from the iso camera', 'PASS', 'Flamingos (t5422) and zebras (t13564) show red wounds and read infected; gorilla reads infected with a red chest wound (t23299).'], ['Zebra legs clean at PO zooms', 'P', 'Downed zebras in t13564 have splayed, sheared-looking legs; taste call for the PO at frame high t13564.'], ['Live lion snarl', 'P', 'Live lion not framed in either run.'], ['Player readable at night', 'P', 'Readable in all arena frames; rim light subtle at the farthest zoom.']], ev: ['zebra', 'gor'], notes: carry },
  { row: 'L8-09', status: 'P', clauses: [['Every follower boards, late guidance, APC has no gun', 'P', 'Not reached on this head: both runs died repeatedly in the gorilla arena and hit the 8 min cap. c7 low run (056624f1) recorded 25/25 aboard and no APC gun.']], ev: ['l8h', 'l8l'], notes: carry },
  { row: 'L8-10', status: 'P', clauses: [['L8 to L9 handover <= 6 s, id and durability kept', 'P', 'Not re-run (L8 not completed). Earlier fixture 4.5 s high / 4.6 s low, id 425, 1000/1000; not a quiet window.']], ev: ['l9h'], notes: carry },
  { row: 'L8-11', status: 'P', clauses: [['Strong sanctuary then mixed battle; stunning pass', 'P', 'Plaza (t12, t2721) and pond (t5422) are strong; paddock t13564 good; gorilla arena now lit orange and readable (t23299). Fairness: 5 deaths on both tiers, never finished in 8 min (gorilla stands in chase state next to the ring); defect D1.']], ev: ['hold', 'zebra', 'gor', 'l8h', 'l8l'], notes: carry },
  { row: 'L9-01', status: 'PASS', clauses: [['Driving control right after load', 'PASS', 'Control at the first frames (t9: APC in the road, "Drive to the evacuation point 1007 m"); earlier fixture 4.49 m/s at 0.5 s.'], ['Roster and durability carried', 'PASS', 'APC armor 1000/1000 at t9 and earlier 25 passengers.'], ['Corgi never in the hull, rider legs in cab', 'PASS', 'HUD "Corgi hiding" and the courier seated in the cab at t9.']], ev: ['l9h'], notes: carry },
  { row: 'L9-02', status: 'P', clauses: [['Route groups and detour', 'P', 'Detour fixture not run; native census exists.']], ev: ['l9h'], notes: carry },
  { row: 'L9-03', status: 'PASS', clauses: [['Hostile drawn on camera in every driving window', 'PASS', 'Boarder and infected drawn in the t5414 driving frame on high; both tiers finished with infected visible in the frames.']], ev: ['l9h', 'l9l'], notes: carry },
  { row: 'L9-04', status: 'P', clauses: [['Contact and attack durability', 'P', 'APC dropped to 280/1000 by t5414 on high (boarder and ram damage mixed); not separable.']], ev: ['l9h'], notes: carry },
  { row: 'L9-05', status: 'P', clauses: [['0 HP never breaks down', 'P', 'Low tier reached "APC barely functional" (t13876) and still finished; a 0 HP run was not forced.']], ev: ['l9l'], notes: carry },
  { row: 'L9-06', status: 'P', clauses: [['HUD APC bar matches the hull', 'PASS', 'APC armor bar text 280/1000 matches the damaged hull (t5414); low shows "APC barely functional".'], ['Wedge handling', 'P', 'Low tier sat 20 s among wrecks at tick 13876 (P2 stuck-navigating) before getting free.']], ev: ['l9h', 'l9l'], notes: carry },
  { row: 'L9-07', status: 'P', clauses: [['Crash once, wreck whole, readable', 'PASS', 'Crash once per run; wreck whole at the bridge (t10820).'], ['Fire reads as fire', 'P', 'Fire at the wreck front is a flat orange egg sprite; taste call at high t10820.']], ev: ['wreck'], notes: carry },
  { row: 'L9-09', status: 'P', clauses: [['No streaming hitch', 'P', 'Both runs finished without a freeze; hitch numbers in run logs only.']], ev: ['l9h', 'l9l'], notes: carry },
  ...['L9-10', 'L9-11', 'L9-12', 'L9-13', 'L9-14', 'L9-15', 'L9-16', 'L9-17', 'L9-18'].map((row): Spec => ({ row, status: 'P', clauses: [['Browser clause', 'P', 'Both default routes finished with 0 deaths (high 189 s, low 303 s); this clause needs a dedicated fixture frame (see c7 README) and was not separately measured.']], ev: ['l9h', 'l9l'], notes: carry })),
  { row: 'L10-01', status: 'P', clauses: [['First minute readable, no dogs/Alphas, unarmed start', 'P', 'Fresh run: unarmed fists at t9 with Reyes radio line; machete picked up before t2717; no dog or Alpha seen. Night road is dark; stunning verdict for the PO.']], ev: ['pick'], notes: carry },
  { row: 'L10-02', status: 'P', clauses: [['Mega sighting and close encounters', 'P', 'Not reached by the 8 min runs (bot stops in the farmstead); native clause PASS on batch210.']], ev: ['l10h'], notes: carry },
  { row: 'L10-03', status: 'P', clauses: [['Story route to credits', 'P', 'Native route PASS; real-input run did not pass the farmstead (see defect D7).']], ev: ['l10h', 'l10l'], notes: carry },
  { row: 'L10-05', status: 'P', clauses: [['Crash-site machete visible, walkable, one-time', 'P', 'A weapon pickup is picked up by real input before t2717 (machete in slot 1); distance to the unarmed start not measured.']], ev: ['pick'], notes: carry },
  ...['L10-06', 'L10-07', 'L10-08', 'L10-09', 'L10-11', 'L10-12'].map((row): Spec => ({ row, status: 'P', clauses: [['Browser clause', 'P', 'Not exercised on this head: real-input runs on both tiers stop in the farmstead (D7). The v1 FAIL verdict was from native clauses since fixed (tracker shows them PASS on batch210); needs a checkpoint preset run.']], ev: ['l10h', 'l10l'], notes: carry })),
];
for (const s of S) {
  const evidence = s.ev.map(k => ({ file: F[k][0], what: F[k][1], sha256: createHash('sha256').update(readFileSync(F[k][0])).digest('hex') }));
  writeReview({ row: s.row, status: s.status, reviewer: 'v3-l8l10 (Sonnet 5.5, real-input playtest on batch210)', date: '2026-11-29', commit, evidence, notes: s.notes, clauses: s.clauses.map(([clause, verdict, note]) => ({ clause, verdict, note })) }, s.row.slice(0, s.row.indexOf('-')));
  console.log('wrote', s.row, s.status);
}
