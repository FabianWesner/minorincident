# Level acceptance criteria (L1–L10)

Manual review decisions live in `docs/qa/reviews/<ROW-ID>.json` with row/status/reviewer/date/commit, exact criterion clause verdicts, and evidence file SHA-256 hashes; the tracker accepts a review only when the criterion text matches and the reviewed game commit is current for that level and shared render paths.

PO 2026-11-01 (verbatim): "So for evey level write down acceptance criterias, so you don't onmly observe but compare to whats' expected. Then do games yourself (scripted and unscripted with Luna) and compare results, fix, repeat until it's all the way it shouikld."

These are **absolute targets, not PROD parity**. A value equal to PROD that misses its target is a FAIL. A PO finding stays open until the PO confirms it. See [lessons-learned 2026-11-01](../process/lessons-learned.md).

**Precedence:** later PO feedback > PO level docs (`specs/po-levels-*.md`) > epic ACs > data defaults. Conflicts are flagged as "**Conflict:**" (one line each). "(tune)" marks an orchestrator value that is not yet calibrated. "Orch." = orchestrator default.

**Check codes**
- **S** = scripted sim/bot (`tools/playtest`, `npm run qa:threat` (being built), level sims, `npm run qa:invariants`).
- **L** = unscripted Luna screenshot play (`tools/playtest/luna-play.sh`): clarity, getting lost, readable route.
- **O** = Opus review of frames (glitches, "is it stunning?", "is anything boring, harmless or babysitting?").
- **P** = only the PO can judge (fun).

**Threat metrics (definitions used in every level; measured by `qa:threat`)**
- *spawned / alive*: infected entities created / alive in the phase, high and low tier.
- *reachable %*: share of alive infected within 30 m of the player that have a nav path to the player not longer than 2.5× the straight line (tune). Infected behind a barrier, wall, fence or platform edge are unreachable.
- *attacks/min*: infected attack windups that target the player (and, in escort levels, separately the group). Measured with two policies: **passive** (stands at the phase anchor, no fire, survival-protected) and **competent** (the `complete` bot or a human-like real-input run).
- *first attack*: seconds from phase start / wave announcement to the first attack windup on the player (passive policy).
- **Hard rule:** any 0 attacks/min in a phase marked *combat* = FAIL, whatever PROD shows.

---

## Global criteria (every level)

| ID | Criterion (expected value) | Source | Check |
|---|---|---|---|
| G-01 | Cold load, real level click → playable (loading card closed / Begin ready): **≤ 6.0 s worst of N**, every level, WebGPU + WebGL2, low + high. | regression-gate §1, P1-107 | S |
| G-02 | Campaign handover (level N complete → level N+1 playable): **≤ 6.0 s** on all nine edges (L8→L9 was 14.38 s, Q-272). | Q-272, orch. | S |
| G-03 | No gameplay frame **> 200 ms** after the card closes, including the first 10 s of movement and first pickup/equip/shot of each weapon (Q-309). | po-checklist Q-126/Q-180, Q-309 | S |
| G-04 | No frame **> 50 ms** at scripted transitions (objective change, blast, breach, power-off, crash, gate close). | E19-AC24, E20-AC20, E21-AC21, E24-AC19 | S |
| G-05 | Frame p95 **≤ 16.7 ms** desktop high, **≤ 33.3 ms** low/phone profile at each level's peak scene; draw calls ≤ 600 / 300, triangles ≤ 1.5 M / 500 k, sim p95 ≤ 4 / 6 ms, heap ≤ 400 / 250 MB, infected ≤ 200 / 100. | E18 budgets, E29-AC19/20 | S |
| G-06 | Zero visible defects on the player, the corgi and any vehicle the player uses (clipping, floating parts, detached limbs, pale/transparent heroine in fog, gear boxes). Any finding = **P1**. | CLAUDE.local rule, Q-315 | O |
| G-07 | The player is never fully hidden: camera-side fences, walls, hordes and corpses cut/dither or draw a silhouette (Q-314 alley fence, Q-318 horde). | Q-314, Q-318 | O, L |
| G-08 | **Markers only at fixed destinations / action points.** No ring or marker moves with the player or the group; no route steering; HUD arrow, distance and ring point at the real destination (distance = destination, not next waypoint, Q-277). PO: "Checkpoint should not move with me. Checkpoint should always be in places where I need to go to reach the level end or trigger some action." / "let the user find the way by themselves. You just show the final checkpoint". | Q-294, Q-306, Q-277 | S (marker position per tick vs anchor), O |
| G-09 | The objective marker is visible within 2 s of every step start, at zoom 1.5 and 1, not hidden inside a prop (Q-283). Orchestrator 2026-11-06: steps without a spatial destination (hold/defend in place, e.g. the L4 hold) show no world ring by design; the HUD objective text is the marker there. | regression-gate, Q-283 | S, O |
| G-10 | Pickups (weapons, medkits, headlamp, rocket) are taken **on approach** (≤ 1.5 m ground, ≤ 2.2 m shelf), no E/click/standing still. PO: "You should just take it when I come close to it". | Q-298 | S |
| G-11 | Survivor-only weapon pickups have no yellow checkpoint ring; a pickup never respawns (no "unlimited weapons"). | Q-300, Q-302 | S, O |
| G-12 | Every following survivor shows its health bar, at every group size (L6/L7 up to 35). | Q-323 | S, O |
| G-13 | **No single follower is slower than the group.** While the group moves, every follower's median speed ≥ 0.95× the group median (tune); time the player stands waiting for one follower > 10 m behind ≤ 10 % of escort time (tune). PO: "let me stay with the crowd for suvivor." | Q-328 | S, P |
| G-14 | Corpses persist for the whole level (no removal for perf). Piles settle on each other: no floating bodies, no stretched/spiky limbs, pile height ≤ ~1 m (orch. default until F-293 "climbable pile" is scheduled). | PO 10-14, Q-286, Q-287 | S, O |
| G-15 | Desktop controls are **WASD + mouse** only (click-to-move removed). The heroine faces her walk direction and turns to the cursor only during click/hold + 0.45 s; melee/shot/rocket go toward the click point. | F-288, F-288b, F-288c | S (real-input), P |
| G-16 | Each level starts with its fixed authored weapons regardless of save: L1 none; L2 bat; L3 bat, axe; L4 axe, handgun; L5 axe, handgun, MG; L6 axe, handgun, MG, shotgun; L7 axe, handgun, MG, shotgun, rifle; L8 axe, handgun, MG, shotgun, rifle, rocket (armory takes only rocket); L9 axe, handgun, MG, shotgun, rifle; L10 none. First ranged weapon is selected, else best melee. PO 2026-11-19 s190; PO 2026-11-25 "For some reason I lost a shotgun. Why?" → a weapon once found stays in every later rack (target updated with PO approval 2026-11-27). | Q-250, E31-AC15 | S |
| G-17 | Infected locomotion reads as walking/running bodies at the game camera (no tilt > 42°, no splayed legs, no sliding feet), checked as moving frame strips per variant at low quality. | Q-284, Q-292 | O |
| G-18 | Scripted infected keep normal perception: within aggro range they engage the player, companions and survivors, in every level. PO: "even when they walk somewhere, they should still act like Zombies". | Q-312 | S |
| G-19 | Corgi: never damaged, no HP bar, never targeted, never inside geometry or a vehicle hull, inside with the player when a door/shutter closes. | E19-AC17, PO #7, Q-137 | S, O |
| G-20 | Level-end run-out: if action is ongoing at the final objective, the world runs 5 s more (player invulnerable) before the transition. | PO 10-13 | S |
| G-21 | Death respawns at the last checkpoint with its snapshot (followers, pickups, gates); never at level start when a later checkpoint exists. Orchestrator 2026-11-06: per the E19 PO decision 10-07 (live world preserved), the courier position, followers and checkpoint objective restore from the snapshot, while world changes made after the checkpoint (opened gates, taken pickups) persist. | E20-AC17 … E32-AC27 | S |
| G-22 | Every phase announced as a threat ("Stop the infected", "Hold", "Cover the retreat", breach/alarm captions) starts with several infected that can reach the player; first attack ≤ 20 s after the announcement (tune). | Q-325, Q-327, Q-329 | S |
| G-23 | No geometry that looks meaningful but is not: no walk-through walls/gates (Q-289, Q-307), no dead-end street that looks like the route (Q-291), no untextured placeholder props or black voids at the map edge (Q-282). | Q-282, Q-289, Q-291, Q-307 | O, L |
| G-24 | Health bars (PO 2026-11-10 rule: "Zombies: always show health bar when I shot at them; but hide for Zombies that are not in direct interaction with me"): shielded riot infected, Alphas and engaged arena bosses always keep the bar; the pursuing L10 Mega hides its bar until the cure is installed, then keeps it; every other infected (incl. infected zoo animals) shows it after a player hit or while targeting the player within ~6 m; dead ones show none; healthy animals none. PO approved 2026-11-28. (Was: damaged or ≤ 15 m; changed 2026-11-19, s166.) | E30-AC15, Q-125 | S, O |
| G-25 | Zero console errors over a full real-input play-through of the level. | E19-AC22 et al. | S |
| G-26 | Figures share the heroine's proportions and absolute height (no shrunken adults), accessories on heads, held props in hands, sitters on seats. | Q-249, Q-257, P1-108/112 | O |
| G-27 | Opus answers three questions per level: glitches (list), stunning (verdict + missing), **boring / harmless / babysitting** (list). Any "harmless" or "babysitting" finding blocks GO. | lessons 11-01 | O |
| G-28 | **Difficulty Simple = status quo, byte-identical.** PO 2026-11-19: "add difficulity levels: Simple (status quo)". With difficulty simple (default; every old save/replay), the full sim/unit suites and `qa:threat` produce identical results to the pre-s178 build: same zombie counts, weapon damage, stats, caps and encounters in both modes ("no other changes"). | PO 2026-11-19 | S |
| G-29 | **Difficulty Hard: auto-healing off, friendly fire both ways — and nothing else.** PO 2026-11-19: "Hard - with only two changes: * friendly fire hurts them and me * auto-healing is off * no other changes to amount of Zombies, strength of weapons, etc." Hard (chosen in the main menu when starting a new campaign/level, changeable in settings/pause, persisted with the campaign save, recorded in telemetry/replays) turns the courier's health regeneration off (medkits, checkpoint restores and scripted heals still heal) and lets the courier's weapons (melee, guns, explosives, fire; vehicle impacts excluded) and allied fire damage humans — the corgi stays safe (G-19), allied guns keep holding fire through humans, zombie counts and stats stay identical to Simple. | PO 2026-11-19 | S, O |

---

## L1 · Stop the Outbreak (D-GROVE, morning, start unarmed)

Feel: "a normal living suburb → contained accident → too many, run". Competent time **75–180 s**, deaths **0–1** (E19-AC02/03).

| Step | Objective text | Player does |
|---|---|---|
| `pickup` | Pick up the package at the courier depot | walks to the depot counter (interact 1 s) |
| `deliver` | Deliver the package to the Medical Annex | walks/bikes to the Annex; technician takes the box |
| `escape` | Get away from the facility | flees the 5 infected after the blast |
| `weapon` | Find something to defend yourself | finds the bat in the Henderson garage (marker at garage door) |
| `firestation` | Get inside the fire station | runs into the open bay; shutter closes |

| ID | Step | Criterion (expected value) | Source | Check |
|---|---|---|---|---|
| L1-01 | all | Mission graph completable, no fail timer; start loadout empty. | E19-AC01, AC15 | S |
| L1-02 | pickup | 50–60 civilians at start, none idle facing nowhere > 3 s; 0 infected; 0 `combat.*`. | E19-AC05, l1v2.civilians | S |
| L1-03 | pickup | Depot clerk scene plays: clerk hands over, walks back into the shop, closes the door; nobody vanishes. | P1-109 | O |
| L1-04 | deliver | Lab handover plays (technician takes the box and walks back in) at PROD quality or better. | P1-110 | O |
| L1-05 | deliver | After "Delivered" a 4–6 s window with no objective and no infected; flicker → blast → ringing → smoke → screams within 8 s; blast frame ≤ 50 ms. | E19-AC19, l1v2.accident | S |
| L1-06 | escape | Exactly 5 infected exit the Annex front door (technician first), ≥ 3 headings ≥ 60° apart. | E19-AC07 | S |
| L1-07 | escape | Spread: infected 5 → **≥ 15 at +120 s** (floor 12) → **≥ 25 at +240 s** with an idle remote observer; every new one from a bite. | E19-AC06 | S |
| L1-08 | escape | combat: reachable ≥ 90 %; passive first attack ≤ 20 s (measured 8.25 s); passive attacks ≥ 3/min (tune). | orch., release-ab 11-01 | S |
| L1-09 | escape | Infected speeds 4.4 m/s … tier × 1.04; ≥ 85 % faster than the 4.5 m/s run ("should be a bit faster than me"). | E19-AC12, PO 10-09 | S |
| L1-10 | escape | Corgi stiffen/growl/bark before an off-screen infected appears in ≥ 80 % of first encounters. | E19-AC17 | S |
| L1-11 | escape | Bicycle: 7.5 m/s, WASD relative to the bike; after dismount it stands on the player's side of any fence/wall. | E19-AC16, PO #6, P1-111 | S, O |
| L1-12 | escape | Backyard alleys on the depot/Annex line: no snag on trash bags/pallets/bench corners; the camera-side fence never hides the player. | Q-314, Q-319 | L, O |
| L1-13 | weapon | Bat only in the garage; unarmed needs 6–7 hits per infected, bat 2. | E19-AC14, AC15 | S |
| L1-14 | weapon | ≥ 6 infected near the garage after the pickup, all from refuge doors (visible ≤ 3 m from the door); at most 3 pursue within 20 m, the rest wait 16 m back. | E19-AC25, l1v2.forecourt | S |
| L1-15 | firestation | The bay stays open; firefighter repeats "Get in!"; infected stay live until entry; shutter closes with the corgi inside. | E19-AC22, PO #7 | S, O |
| L1-16 | all | Route readability: Luna reaches the depot, Annex and garage without > 60 s lost (tune). | orch. | L |
| L1-17 | all | Frames: morning suburb reads alive; spread reads "too many — run". | E19-AC23 | O, P |

## L2 · The Failed Rescue (D-GROVE, midday, bat → axe)

Feel: "brief success → instant chaos. You can kill zombies, you cannot kill the outbreak." Competent **105–210 s**, deaths **0–1** (l2.bots, E20-AC02/03).

| Step | Objective text | Player does |
|---|---|---|
| `axe` (+`calm`) | Take the fire axe | walks the station; optionally takes the axe; alarm at 20–30 s |
| `board` | Get on the fire truck | boards by interaction |
| `ride` | Ride with Engine 3 to Grove Market | seated, no input |
| `doors` | Cover the firefighters while they force the doors | guards the crew at the market |
| `bridge` | Reach the police checkpoint at the bridge | escapes through the streets, through the cluster, past the gate |

| ID | Step | Criterion (expected value) | Source | Check |
|---|---|---|---|---|
| L2-01 | calm | 0 infected and 0 `combat.*` until the alarm; alarm at 20–30 s; crew at the truck ≤ 8 s later; 4 civilians on the 2 benches. | E20-AC04, l2.calm | S |
| L2-02 | axe | Axe rack ring visible from the game camera (not behind sign/bollard); axe optional (`no-axe` run finishes). | PO #8, E20-AC03 | S, O |
| L2-03 | ride | Truck route 15–25 s with player + 6 firefighters seated; all 7 out ≤ 4 s after arrival; control ≤ 0.5 s. Fire-engine crew visible, never hiding the courier. | E20-AC05, Q-273, Q-278 | S, O |
| L2-04 | doors | Order truckArrived → crewExit → atDoors → doorsOpen; no infected within 40 m before doors open; doors forced in 4 s. | E20-AC06, l2.rescue | S |
| L2-05 | doors | 30 (high) / 20 (low) trapped people visibly panic behind the glass (bang/press/plead loops); first one out ≤ 1.0 s after doorsOpen. | E20-AC06, PO 10-08 | S, O |
| L2-06 | doors | Ambush **24** (3 doors × 8, ≥ 3 directions ≥ 60° apart), first visible ≤ 0.5 s after doorsOpen; spread over directions, not one pack. | E20-AC06, PO #12 | S |
| L2-07 | doors | combat: reachable ≥ 90 %; passive first attack ≤ 15 s (measured 3.3 s); passive attacks ≥ 4/min (tune). | orch. | S |
| L2-08 | doors | Snowball: infected **≥ 20 at +60 s, ≥ 30 at +120 s** (idle bot); ≥ 2 firefighters turned by +90 s; firefighters fight (≥ 1 hit) and have no immunity. | E20-AC07, AC08 | S |
| L2-09 | doors | Lesson: staying within 15 m of the doors with the axe, live infected at +90 s ≥ value at +10 s and the player reaches 0 HP at least once within 120 s. | E20-AC09 | S |
| L2-10 | doors | Axe: single swing with 1–2 infected in 2.5 m; roundhouse hits all (≥ 3) and pushes ≥ 2 m with ≥ 3 in range. | E20-AC10 | S |
| L2-11 | bridge | Escape area holds ≥ 25 infected in ≥ 3 groups of ≥ 4, ≤ 20 % chasing at step start; plus **6 scattered singles** along the walk (high; low ≥ 4). PO: "Put a few ones here and there, no group." | E20-AC12, Q-155 | S |
| L2-12 | bridge | combat: competent run meets ≥ 1 infected per 30 m of route (tune); attacks on the player ≥ 2/min, ≤ 30/min (tune; ceiling raised 2026-11-19 from 20 after the PO's 11-08/09/12 threat decisions: "a bit more Zombie action"). | orch. | S |
| L2-13 | bridge | Panic spreads: a calm ped seeing running peds panics; no ped stays unaffected next to the chaos. | PO #11 | O |
| L2-14 | bridge | Cluster **12–16** (authored 13) on the Elm approach; passable killing ≤ 50 % of it; side path and car alarm each work. | E20-AC13 | S |
| L2-15 | bridge | Checkpoint: ≥ 3 police vehicles with light bars, ≥ 4 officers firing visibly, ≥ 8 civilians; gate closes ≤ 1.5 s after the player crosses; no infected crosses after. | E20-AC14 | S, O |
| L2-16 | all | Light reads clearly harder/higher than L1; streets "wounded, but still standing". | E20-AC16/19 | O |

**L2-09 clarification** (orchestrator decision 2026-11-04): recovering/downed bodies do not count against the living cap. They use a separate bounded pool (≤12 low, ≤24 high); over the limit, the oldest recovering body becomes a persistent corpse. Standing caps remain 30 low / 60 high; corpses persist per PO.

## L3 · The Police Collapse (D-CORRIDOR, late afternoon, +handgun)

Feel: "unusually safe squad → dangerous journey → increasingly alone; streets full of scattered infected". Competent **120–420 s**, deaths **0–2** (l3.bots, E21-AC02/03).

| Step | Objective text | Player does |
|---|---|---|
| `armory` | Take a handgun from the armory | walks to the armory table |
| `defend` | Help defend the station | fights with the police in the yard until the fallback |
| `checkpoint` | Get inside the army checkpoint | leads/leaves the squad down three parallel streets, over the highway ramp, into the army ring |

| ID | Step | Criterion (expected value) | Source | Check |
|---|---|---|---|---|
| L3-01 | armory | Handgun only at the armory, within 40 s of start; no reload/ammo UI over 600 shots; 40 HP infected = 2 hits. | E21-AC04 | S |
| L3-02 | defend | Attack starts 5 s after pickup (latest 40 s); waves **15 / 25 / 35** at 0 / 14 / 40 s on both quality tiers (PO 2026-11-07, was 30 / 60 / 100; the 2026-11-29 50 % cut applies to the corridor, not the station opening), streamed over 18 s from 5 directions, 20 % as police zombies from the station door; a quarter on screen within 2 s. | l3.attack, PO 10-12 | S |
| L3-03 | defend | combat: reachable ≥ 90 %; passive first attack ≤ 10 s (measured 3.4 s); attacks on the player ≥ 4/min (tune). | orch. | S |
| L3-04 | defend | The police lose without the player: fallback fires by its first-of rule (60 s / 3 turned / 8 inside) also with the idle bot; ≥ 1 officer turns (same id, uniform). PO: "Ideally the Zombies will win against police when the player isn't doing anything". | E21-AC07, PO 10-12 | S |
| L3-05 | defend | Camera pulls back ×1.5 while the attack runs and the player is in the yard (east-gate fights in frame). | l3.attack.viewScale | O |
| L3-06 | checkpoint | Squad of 3–4 forms, follows 3–6 m (PO 2026-11-30 tolerance as L5-08: ≥ 95 % of calm ticks per officer in 3–6 m, no out-of-band run > 2 s; officers fire while moving, PO 2026-11-05), never teleports; size non-increasing per segment; **≥ 2 officers at the army line for the competent run, ≥ 2 of 3 seeds per tier** (PO 2026-11-07: "The police crew that should follow me has zero chance to survive"; was ≤ 2). A bite on a following officer costs 40 HP first (third bite turns him, PO 2026-11-07). Careless play still loses them: the kiting run (L3-11) arrives with ≤ 1 officer on ≥ 1 seed per tier. Every loss a bite/kill/separation. | E21-AC08/10, PO 2026-11-07 | S |
| L3-07 | checkpoint | Segment 1: the squad visibly fights (officers fire at infected and land hits; kills not required); player damage < 100 HP (never a whole life). PO 2026-11-05 dropped the ≥ 60 % officer-kill share; PO 2026-11-07 supersedes "overwhelmed is the point": the squad must have a real chance (L3-06). | E21-AC09 | S |
| L3-08 | checkpoint | Pre-populated infected per segment **63 / 120 / 355 ±20 %** (PO 2026-11-29 "cut by 50%", was 125 / 240 / 710; horde packs 2 × 30, spills 15 / 23); median live within 30 m rises from S1 to S3; live caps **140 high / 100 low** never exceeded (PO 2026-11-07, high was 200). | E21-AC12, PO 2026-11-07 | S |
| L3-09 | checkpoint | Sprinters ≤ 5 % (fleeing with survivors possible); no regular-infected speed cap, since zombies are identical everywhere and L1-09 requires runners ≥ 4.4 m/s. PO approved 2026-11-28. | PO 11-09, l3.infected | S |
| L3-10 | checkpoint | Forward pressure: idle 20 s behind the progress line → 13–38 infected per 10 s (PO 2026-11-29 halved, was 25–75) from 15–35 m behind, off-screen; stops when the player advances. | E21-AC13 | S |
| L3-11 | checkpoint | combat: attacks on the player ≥ 3/min, ≤ 40/min for the competent run, 2 of 3 valid seeds (tune; ceiling raised 2026-11-19 from 25 after the PO's 11-08/09/12 threat decisions and the frozen L3 counts, PO 11-08 "don't change this police level in terms of nr of Zomies"); medkits ≥ 2 per street (≥ 7 total), newbie below 20 % HP ≤ 10 % of the time. **Kiting is not a safe line** (PO 2026-11-07: "I walk and shoot backwards, so no Zombie can attack me"): a courier who runs the army route at full input while aiming and firing the handgun at the nearest infected (`tools/qa/r6-l3-kite.ts`, from the fallback to the army line) draws **≥ 5 infected windups/min** against her and **> 0 in segments 2–3**, ≥ 2 of 3 seeds per tier. The handgun never staggers or pushes back what it hits (PO 2026-11-07: "just modify the effect of the hand gun"); the retreat commit range (1.4 m) lies outside the 1.08 m melee separation ring. | E21-AC14, orch., PO 2026-11-07 | S |
| L3-12 | checkpoint | **Marker:** ring stays at `l3-zone` (army checkpoint), no corridor steer; HUD distance is the real ~360 m distance. Route to the checkpoint readable without steering (Q-270). | Q-294, Q-277, Q-270 | S, L |
| L3-13 | checkpoint | Raised corridor: no deck gaps or dark seams at the ramps; no infected clumps stuck between barrier rows; no body hanging on walls. | P1-113, Q-129, PO #16, Q-317 | S, O |
| L3-14 | checkpoint | Army compound: ≥ 8 soldiers, ≥ 2 military vehicles, ≥ 2 buses with civilians; no active infected in the 5 s rest; ring visible during the camera pull-back; evacuation wait **15 s**. | E21-AC17, P1-114, PO #17 | S, O |
| L3-15 | all | Player visible inside the 80-infected horde (silhouette/outline). | Q-318 | O |
| L3-16 | all | Late-afternoon light, ≥ 2 smoke columns in every street frame; streets read their damage type. | E21-AC16/20 | O |

L3-05 uses the actual scripted attack shot: its camera radius is 1.5× the pre-attack framing while the player is in the yard.

## L4 · The Safe City Falls (D-FAIR, false safety → war, +machine gun)

Feel: "we actually escaped" → "everyone is fighting, and it is still not enough". Competent **245–460 s** (l4.bots; spec 4:20–7:40), deaths **≤ 6 per hold, with checkpoint respawns at each line** (PO 2026-11-30: "L4 is the hard war level" — the deliberately hardest level; four safer hold designs each broke another L4 row; was 0–2, E22-AC03).

| Step | Objective text | Player does |
|---|---|---|
| `ride` | Ride into Fairhaven with the convoy | seated in the first bus |
| `quartermaster` | Report to the quartermaster | walks the calm camp, takes the MG → alarm on the same tick |
| `hold` | Hold the plaza with the army | fights inside the perimeter while three lines fall |
| `hide` | Run to the cellar via Lakeshore, Metro Road and Harbor Street | escapes alone through the burning city |
| `bar` | Bar the cellar door | bars the door (1.0 s) |
| `wait` | Stay down | battle goes on above, then L5 |

| ID | Step | Criterion (expected value) | Source | Check |
|---|---|---|---|---|
| L4-01 | ride | 5-vehicle convoy reaches the plaza in **20–35 s**; control ≤ 0.5 s after the stop; bus parks inside the military area. | E22-AC04, PO 10-13 | S |
| L4-02 | quartermaster | Until pickup: 0 infected, 0 combat, 0 damage decals; ≥ 40 civilians in routines at high, ≥ 30 at low (orchestrator 2026-11-04: low follows the L4-04 50 % low budget, 30–35; the old ≥ 40 at low contradicted L4-04); soldiers relaxed (chat/coffee/patrol). Civilians do not clump outside the camp or overlap. | E22-AC05, PO 10-13, Q-296 | S, O |
| L4-03 | quartermaster | Alarm (klaxon) and attack start **on the MG pickup tick**. PO: "start the alam and attack at the moment when I picked up the MP". | E22-AC07, PO #18 | S |
| L4-04 | hold | Scale: 18–22 soldiers, 60–70 civilians (40 + 24) high, ≥ 40 % armed; low 50 %; living infected plus reservations ≤ 64 / 56, living characters ≤ 156 / 96 (PO 2026-11-30 "L4 initial fight, Reduce nr of Zombies by 33%": was 160 / 80 and 230 / 120, peak living 82 / 80; both tiers now count living infected only, downed/recoverable bodies excluded (orchestrator 2026-11-30); earlier: HIGH raised 2026-11-19 to the caps restored for the L4 alarm horde, orchestrator decision 2026-11-14 / batch 99; low budget amended 2026-11-02 to retain ≥60 living at first breach; downed/recoverable bodies excluded from low living cap). | E22-AC08, orchestrator decision 2026-11-02, l4.war.caps | S |
| L4-05 | hold | Infected arrive from ≥ 3 street edges ≥ 60° apart and through wall breaches, staggered groups of 2–5 (not bulk); **none from tents/inside buildings**. | E22-AC10, PO 10-13, Q-192 | S, O |
| L4-06 | hold | **Horde present:** first breach into the plaza at ~45 s (level clock, ±15 s) with ≥ 27 alive at once; alive in the plaza ≥ 18 from +45 s (both scaled ×0.67 with the PO's 11-30 −33% request, orchestrator 2026-11-30: was ≥ 60 / ≥ 40; ~74 at the PO-accepted 10-27 level) to the line break (tune). PO: "Almost no fight action. Just two alphas, instead of the Zombie horede". | PO 10-27, Q-297 | S |
| L4-07 | hold | combat: reachable ≥ 90 % (no clumps locked at sheds/walls); passive first attack ≤ 10 s (measured 4.87 s); passive attacks ≥ 6/min (tune). PO: "they are not attacking me" / "The Zombies are somehow locked there". Clarification: score reachability from the first physical perimeter breach/gate opening onward; every infected must have a legal ground, vault, or attack-through-barrier path once the perimeter permits it, with no permanent geometry trap. | Q-279, Q-286 | S |
| L4-08 | hold | Alphas **5 high / 4 low** (PO 2026-11-30 −33 %: was 8 / 6), staggered from ≥ 4 directions (was ≥ 6), ≥ 3 reach a line; no Alpha "appears out of nothing". | E22-AC12, Q-160 | S, O |
| L4-09 | hold | Lines fall on beats: line 1 at 50–62 s, nests 110–124 s, armour 170–182 s after the turn; "Fall back!" 8 s after the third; opening-fight camera stays on the courier through breach, line, tank and Alpha reveals; radio/HUD carries the reveal information. | E22-AC13, l4.director, PO 2026-11-08 | S |
| L4-10 | hold | Spectacle: ≥ 2 HMGs fire, tank enters at +22 s and fires every 8–12 s (never within 15 m of player/ally), never through the barrier wall; helicopter orbits and withdraws. | E22-AC11, P1-116 | S, O |
| L4-11 | hold | Riot infected: frontal MG hits visibly chip HP + recoil at every range incl. point blank; frontal MG kill ≤ 6 s (measured 3.7 s), flank ≤ 2 s; health bar always shown; one riot cop alone does not down a full-HP player that keeps firing (tune). PO: "I feel I have zero effect when I shoot them." | Q-281, Q-285 | S, P |
| L4-12 | hold | Horde mix: ≥ 4 distinct infected looks in every 20-infected sample (not only suits). | Q-194 | O |
| L4-13 | hide | Escape gap on the route for 40 s, pursuers still chase; collapse waves 3 every 9 s; competent run meets ≥ 10 infected on the route (tune), never an empty street. PO: "The entire level is without zombies". | l4.director.escape, Q-297b | S |
| L4-14 | hide | Live damage at cellar entry: ≥ 4 fires, ≥ 2 burning vehicles, ≥ 10 shattered windows, ≥ 6 scorch decals. | E22-AC14 | S |
| L4-15 | hide | Camera never snaps to top-down; sandbag/pallet structures are textured, solid and readable (no void beyond). | PO #25, Q-282, Q-283 | O |
| L4-16 | bar/wait | Only the player (+ corgi) enters; door barred in 1.0 s; battle audible above ≥ 6 s (low-pass); L5 loads in the same basement. | E22-AC15 | S |
| L4-17 | all | Corpse piles ≤ ~1 m, no stretched limbs; player never drawn under a corpse. | Q-287, Q-286, Q-195 | O |
| L4-18 | all | Frames: `l4-plaza-safe` clean and alive; war frames read "huge mixed war"; player readable in the battle; parked cargo truck clears the east perimeter wall, fence and sign by ≥ 0.5 m, including its authored physics hull (PO 2026-11-08). | E22-AC19, `tests/qa/invariants/contract.test.ts` scripted convoy route/stop OBB check | O, P, S |

## L5 · Aftermath (D-FAIR W5, sunset, +shotgun)

Feel: "silent ruins, many scattered single infected everywhere, search by sound, protect a growing group". Competent **120–240 s**, deaths **0–1**, survivors rescued **≥ 4** (E23-AC02/03).

| Step | Objective text | Player does |
|---|---|---|
| `emerge` | Unbar the cellar door | takes the shotgun, unbars, fades out to the street |
| `look` | Look for anyone still alive | finds 5 survivors in any order by their sounds/captions |
| `metro` | Lead the survivors down into the Metro | leads the group into the station; shutter closes |

| ID | Step | Criterion (expected value) | Source | Check |
|---|---|---|---|---|
| L5-01 | emerge | Shotgun within 3 m of the start, taken on approach; one close shell kills a 60 HP infected; 2 shells incapacitate an Alpha ≤ 0.6 s. | E23-AC12, Q-298 | S |
| L5-02 | emerge | Caption, then ~10 s without objective; no music until survivor 1; first 60 s no allies, vehicles or non-player gunfire. | l5.emerge, E23-AC04/14 | S |
| L5-03 | look | **Infected: ≥ 5× the 11-01 count, as singles/pairs (no group > 3, no horde), spread over all streets** → target ≥ 90 placed (high) / ≥ 60 (low) (tune; measured 18 on low). PO: "Nr can be 5x higher than it is. Like in L3. No hordes, just singles ones here and there, but many of them." | F-322 | S |
| | | **Conflict:** E23-AC04 "12–20 infected" and data cap 30 → F-322 (11-01) wins; caps stay within E18 200 / 100. | | |
| L5-04 | look | Alphas ≥ 2 present and reachable (authored 2). PO: "there are no alphas in this level anymore". | Q-301, l5Wanderers | S |
| L5-05 | look | combat: reachable ≥ 90 %; competent run meets ≥ 1 infected per 40 m of route (tune); attacks on player + group ≥ 3/min (tune); passive first attack ≤ 20 s, clocked from finding the first survivor (Mia; `l5.firstRescue.route[0]`), preserving the quiet first-rescue pocket (measured 10.8 s). PO approved 2026-11-28; PO 11-10. Combat, route-density and reach clauses are measured on seeds 1–3 (3 seeds, 2 of 3 pass; PO 2026-11-29). PO: "I can just walk, pick up the survivors and walk away". | Q-301, orch. | S, P |
| L5-06 | look | Hiding places draw **no ring, arrow or pin**; found by sound + caption at the spot + edge direction; ♪ radar ping only while a call is heard; cue heard ≤ 25 m, never > 30 m. | Q-302, Q-313, Q-321, E23-AC08 | S, O |
| | | **Conflict:** E23-AC08 "ground ring" / Sam "objective distance or minimap ring" → Q-302 (no ring) wins. | | |
| L5-07 | look | A muted player still finds ≥ 4 / 5 (captions only). | Q-313 | S, L |
| L5-08 | look | Followers: 2–5 m behind (PO 2026-11-05 tolerance: ≥ 95 % of calm straight-walk ticks in 2–5 m and no out-of-band run longer than 2 s), within 8 m ≥ 80 % of non-combat time, run 3.8 m/s (0.84× player) in combat; outside combat a follower more than 5 m behind catches up at up to 1.05× the courier's current speed until back in the band (orchestrator 2026-11-04: a fixed 3.8 m/s could never hold 2–5 m behind a 4.5 m/s courier, fix53-b); past 4.3 m behind it closes at up to 1.2× (orchestrator 2026-11-29: 1.05× needed ~4.4 s per metre, longer than the 2 s tolerance); none slower than the group (G-13); every follower's bar visible. Calm-share and straight-walk band clauses: 3 seeds, 2 of 3 pass; PO 2026-11-29. | E23-AC09, l5.follow, Q-323 | S |
| L5-09 | look | Protection matters: an infected reaching an unprotected survivor bites ≤ 1.5 s; `evade-only` rescues ≤ 2, `complete` ≥ 4 (3 seeds, 2 of 3 pass; PO 2026-11-29). | E23-AC10 | S |
| L5-10 | look | Armed survivors hold the gun in the hand; the corgi never fetches street weapons; no weapon respawns under the player. | Q-299, Q-300 | O |
| L5-11 | look | Heroine keeps her colour in fog (no pale/transparent hero); bus hiding place readable at zoom 1.5. | Q-315, Q-140 | O |
| L5-12 | metro | 20–30 occupants (24) visible inside; every living follower and the corgi cross before the shutter; no body overlap at the shutter; end camera frames the group naturally. | E23-AC15, Q-145, Q-324 | S, O |
| L5-13 | metro | Zero survivors still completes; result reports the rescued count. | E23-AC11 | S |
| L5-14 | all | Same city as L4 (pair cameras read "same place, fallen"); sun intensity falls ≥ 30 % to the metro. | E23-AC05/13/18 | O |

## L6 · The Subway (D-SUBWAY, underground → night, no new weapon)

Feel: "calm shelter → **a defence: waves pour in through the breaches** → fighting retreat in confined darkness". Competent **3:00–5:00**, deaths **0–1**, survivors out **60–90 %** (tune; Q-308 got 28/29 with 10 damage taken = too easy).

| Step | Objective text | Player does |
|---|---|---|
| `shelter` | Look around the shelter | walks among 24 + carried survivors; headlamp pickup |
| `stop` | Stop the infected | defends the shelter against the breaches |
| `retreat` | Cover the retreat through the tunnel | covers the group down the track tunnel, closes gates 90/150/210 |
| `exit` | Bring the survivors into the night | leads the group up the Northgate exit |

| ID | Step | Criterion (expected value) | Source | Check |
|---|---|---|---|---|
| L6-01 | shelter | 24 occupants + 0–5 L5 survivors (same ids, full health); routines sit/talk/treat/rest/share; nobody idle > 3 s; no gun on seated/lying people. | E24-AC04, Q-304 | S, O |
| L6-02 | shelter | No new weapon anywhere; headlamp taken on approach; uncollected headlamp stays where it lies; beam follows the head (also moving one way, aiming another). | E24-AC05, Q-138, Q-303 | S, O |
| L6-03 | stop | Breach 1 at 30–40 s, telegraphed by door bangs ≥ 1.5 s before; **first breach is a real wave: all 4 authored infected (at least 3) reach the shelter floor**. PO: "the beginning is lame, since there is no wave of Zombies" / "Counter is down, but so far there was only a single Zombie". | Q-325, Q-329, l6.breach | S |
| | | **Conflict:** E24-AC06 / PO 10-07 "breach1 releases 1–2 infected" → Q-329 (11-01) wins. | | |
| L6-04 | stop | Breach 2 at +20–30 s from ≥ 2 accesses, all 5 authored infected streamed at 1.5 s intervals within 10 s; power off within 1 frame, red emergency light; abandon at breach 2 + 15 s or ≥ 3 bitten. | E24-AC06/07 | S |
| L6-05 | stop | combat: **reachable ≥ 95 %** (every infected spawns inside the walkable station/tunnel, none behind the tunnel wall); passive first attack ≤ 15 s after each breach caption; attacks on player ≥ 4/min (tune). | Q-326, Q-327 | S |
| L6-06 | retreat | Infected enter the tunnel only through its 6 closable side service doors (1 each, alternating sides) **and reach the tracks**; nav walls keep infected off side platforms except at those door apertures; reachable ≥ 95 %; none stand harmless behind the platform/gate line. Closed hatches are collision/nav blockers and exclude arrivals until their 8-hit break; no west/east tunnel-end spawn. PO 2026-11-25. | Q-327, l6Entries | S |
| L6-07 | retreat | PO 2026-11-25: recurring rail pressure arrives as **2-infected cohorts every 14 s**, alternating between a service door 8 m ahead of and behind the walking tail when available. Closed doors are excluded; all closed means no arrival until a hatch breaks. Across complete seeds 1–3, low + high: ≥ 4.4 arrivals/min, with ≥ 1 arrival from each direction per run; attacks on player **≥ 1.5/min, first ≤ 75 s blocker** (PO 2026-11-26 "Ship easier L6" for the 50 % level; 11/min reported target), attacks on followers **≥ 5/min**; competent damage taken ≥ 30 HP; concurrent infected ≤ 33 high / 66 low (low-tier director retains its ×2 scaling). PO 2026-11-26: “Match live, then ship.” | Q-308, E24-AC13, PO 2026-11-25 and 2026-11-26; `docs/reports/r12-l6/evidence/pressure-after.json` | S, P |
| L6-08 | retreat | Group walks at 2.2 m/s; **injured survivors at group speed** (no single straggler that needs babysitting); every follower's bar visible. | Q-328, Q-323 | S |
| | | **Conflict:** E24-AC10 "injured move at 1.4 m/s and become stragglers" → Q-328 (11-01) wins. | | |
| L6-09 | retreat | Gates: ≥ 3 chokepoints ≤ 2.5 m; a closed gate blocks movement + sight and holds 8–12 s vs 5 infected; refuses to close with a survivor ≤ 2 m; when everyone is through, its prompt and ring stay at the gate until closed (E or click). | E24-AC11, Q-305 | S |
| L6-10 | retreat | Markers fixed at the gate / exit platform; never walking ahead of the group. | Q-306 | S |
| L6-11 | retreat | PO 2026-11-08: covering matters: `evade-only` ≤ 30 % out; `complete` exits with **≥ 22/29 (76 %) survivors** and ≤ 3 courier deaths on seeds 1–3, low + high. Measured: 22–26/29 out, 1–3 deaths. | E24-AC09, PO 2026-11-08; `docs/reports/r12-l6/evidence/pressure-after.json` | S |
| L6-12 | exit | PO 2026-11-08: survivors visibly pass Northgate into the night street, with "The survivors are safe." while they leave; rescued bodies remain visible in the end shot, never disappear on the platform. Northgate is solid when closed and drawn open when passable; night caption "Night. Still alive."; end shot frames the scene; result counts match the objective. | Q-307, Q-144, E24-AC14, PO 2026-11-08 | S, O |
| L6-13 | all | Fists-only run finishable (no soft-lock). | PO 10-22 | S |
| L6-14 | all | Underground readability: player contrast ≥ 3:1; infected eyes brightest pixels. | E24-AC15 | O |

## L7 · The Ruined City (D-FAIR W6, night, +rocket launcher)

Feel: "power fantasy: rockets blow gaps into enormous crowds while the group escapes". Competent **4–10 min** (tune), deaths **0–1** (tune), boarding **≥ 60 %** of starting followers (E29-AC02).

| Step | Objective text | Player does |
|---|---|---|
| `rocket` | Recover the rocket launcher beside the exit | takes the launcher at the wrecked truck |
| `corridor` | Bring the group to the evacuation corridor | blasts a route east through the horde |
| `departure` | Get everyone aboard the bus | holds the bus area until all board |

| ID | Step | Criterion (expected value) | Source | Check |
|---|---|---|---|---|
| L7-01 | rocket | Launcher ≤ 5 m from the exit, taken on approach, no hitch (max frame ≤ 50 ms at pickup and first shot). | E29-AC04, Q-309, G-10 | S |
| L7-02 | rocket | The five weapons from the authored L7 start plus rocket pickup are selectable (PO 2026-11-19 s190); L6 roster arrives with same ids at full health in formation (no convergence through the courier). | E29-AC03/04/11 | S |
| L7-03 | corridor | Rocket: cadence **1.2/s** (PO 2026-11-08; half rate), no wait for impact; refuses aim points/enemies in its 30° firing cone closer than **5 m**, with dry click + "Too close!"; arms after **5 m** travel (earlier impacts are duds); detonates at the clicked ground point (or first hit / max range); visible in the dark; one rocket kills ≥ 20/24 regulars within 3 m and opens a ≥ 3 m gap; no white-out at point blank. | E29-AC05/06, F-290b, Q-311, Q-148 | S, O |
| L7-04 | corridor | PO 2026-11-19 + 2026-11-26: “L7 is too easy, add more Zombies and let them attack from multiple sides at once”; increase regulars by ~3× and add more Alphas. Over the run ≥ 560 / 280 regulars and **14 Alphas** arrive at **450 HP each in L7**; high and low tiers enter the route/corridor from the street and both flanks, with arrivals separated so one rocket cannot clear all approaches; concurrent ≤ 200 / 100 (hard ceiling 200 / 100); offscreen emergence/LOS audit passes; no infected zoo animal ever exists. | E29-AC08, PO 2026-11-19/26 | S |
| L7-05 | corridor | combat: reachable ≥ 90 %; passive first attack ≤ 10 s (measured 4.6 s); attacks on player + group ≥ 6/min (tune); every street/junction fight has ≥ 3 road-connected arrival directions within 5 s. | orch., PO 2026-11-19 | S |
| L7-06 | corridor | ≥ 2 connected routes reach the corridor; no dead-end street that looks like the route; no meaningless walk-through wall/slab. PO: "This street feels like a trap". | E29-AC10, Q-291, Q-289 | L, O |
| L7-07 | corridor | Corridor ring fixed (not the nearest of several moving entrances); group counter "Group n/n" correct. | Q-306 | S |
| L7-08 | corridor | Final corridor starts blocked by ≥ 120 / 60 regulars + ≥ 2 Alphas; the player opens a gap ≥ 1 survivor uses. | E29-AC12 | S |
| L7-09 | corridor | Followers keep pace and show bars (G-12/13); pressing crowd never drawn tipped sideways. | Q-323, Q-292 | S, O |
| L7-10 | departure | Every living follower physically boards (one per 15 ticks, recovery after 20 s stall); boarding can finish with ≥ 10 infected alive elsewhere. | l7Departure, E29-AC12/13 | S |
| L7-11 | departure | Bus cinematic 6–10 s, bus moves ≥ 30 m, burning skyline shrinks; truck lit (not a black silhouette); gore reads as blood; no map edge in the end shot. | E29-AC13, Q-142/143, Q-127 | O |
| L7-12 | all | Frames: worst destruction so far, Alpha silhouettes human, player contrast ≥ 3:1. | E29-AC14/18 | O, P |

## L8 · The Zoo (D-ZOO, calm → breach, no new weapon)

Feel: "false sanctuary → internal mass outbreak with infected animals; fight to the APC". Competent **3–6 min** (tune), deaths **0–1** (tune), carried group survives **≥ 60 %** (E30-AC02).

| Step | Objective text | Player does |
|---|---|---|
| `escape` | Bring the survivors to the armored vehicle and board | 60 s free walk, then fights through the zoo to the APC |
| `depart` | Wait for everyone to board the armored vehicle | guards the boarding |

| ID | Step | Criterion (expected value) | Source | Check |
|---|---|---|---|---|
| L8-01 | escape (calm) | L7 roster arrives; companions at full health; no weapon pickup in L8. The authored L8 rack starts with axe, handgun, MG, shotgun and rocket, selected handgun; the armory takes only the rocket (PO 2026-11-19 s190). | E30-AC03, Q-198 | S |
| L8-02 | sanctuary → escape | **PO 2026-11-08:** from control return, the tracker names the objective and shows its distance; during the calm the destination marker/edge arrow and minimap target follow Nadia's guided tour and are present on every observable calm tick. The calm keeps zero combat events and zero infected; **PO 2026-11-26** ("Just skip these non-sense first 2 minutes"): no guided tour; the breach fires 1200 ticks (20 s) after arrival (target updated with PO approval 2026-11-27; was max(3600 ticks, tour arrival + 900 ticks)). The breach begins a 30 s ‘Protect the group!’ hold with no destination marker while the courier holds the plaza (‘Back to the plaza!’ shows the plaza whenever she leaves, PO 2026-11-18); the APC route and its markers appear only after that hold and the plaza rendezvous; the APC cannot be boarded/driven and survivors cannot queue there before that transition. No scripted attack/conversion/breach begins early, and movement/weapon selection stay available. Pause and sanctuary restore preserve the tour and remaining calm time. (Was: fixed 60 active-second calm with the central-plaza marker from tick 1; changed 2026-11-19 per the guided-tour rework, s168/s171.) | E30-AC04/07/14 | S, O |
| L8-03 | escape (calm) | **PO 2026-11-08:** ≥ 20 civilians, ≥ 6 soldiers, ≥ 4 staff, ≥ 8 healthy animals (all 7 species — lion, lioness, gorilla, elephant, zebra, flamingo, monkey — ≥ 2 zebras, ≥ 3 flamingos); Nadia's route passes public-facing lit enclosures so all seven species are visible before the breach; zoo ambience and the command-post counter-agent / Hollow Creek bridge-at-dawn broadcast play during the calm; outside-wall infected cannot cross; nobody idle > 3 s. (Was: all 5 species; raised to 7 on 2026-11-19 for the monkey/lioness arenas the PO accepted on 11-09/11-10 and the elephant boss; zebra/flamingo minimums unchanged, s168/s171.) | E30-AC05/06 | S, O |
| L8-04 | escape (breach) | Breach 1200 ticks (20 s) after arrival ± 1 tick (PO 2026-11-26 tour skipped) at ≥ 3 entry points ≥ 20 m apart within 1 s — perimeter gates per PO 2026-11-21 "they should come from the outer of the zoo" (targets updated with PO approval 2026-11-27; was tour-gated tunnel outlets); **6 / 3 per point** (≥ 18 / ≥ 9); no pop-in. | E30-AC07 | S |
| L8-05 | escape (breach) | **PO 2026-11-08:** Attacks hit civilians, soldiers, staff and animals; animals turn in 2.5–3.5 s keeping id/species; the opening tunnel wave includes turned army K9s; at the flamingo pond a keeper is pulled down and a flamingo is bitten and visibly turns with the same id/species in 2.5–3.5 s; **0–3 route-region Alphas** over the run — the outbreak is carried by the six animal arenas (flamingo → lion → monkey → zebra → gorilla → elephant; was 3–5 Alphas, changed 2026-11-19, s168/s171); concurrent ≤ 200 / 100. At the completed APC boarding hold, the Mega comes over the north wall and soldiers cannot stop it. Hale gives the Hollow Creek line and dies at the APC (no close gore); on departure the Mega chases the APC and the caption reads “Something is following you.” | E30-AC08/09/11 | S |
| L8-06 | escape (breach) | combat: reachable ≥ 90 %; passive first attack ≤ 20 s after the breach (measured 15.7 s from level start sample); attacks on player + group ≥ 4/min (tune). | orch. | S |
| L8-07 | escape | r33-l8route: each enclosure has two gates ≥ 2.5 m wide (one in, one out); the exit opens when its arena clears, the entry shuts behind the group when the fight starts. The marker always points at the next gate of the route (per-leg text), never across a fence; no later arena or the yard is reachable before the current one is cleared. | E30-AC12, Q-306, PO 11-10 | S |
| L8-08 | escape | Infected animals read as enemies (lion snarl, wounds visible from the iso camera); zebra legs clean at PO zooms; player readable at night (rim/accents). | lessons 10-28, Q-175, Q-178 | O |
| L8-09 | depart | Every living group member boards; missing survivors visible or marked during the wait; APC has no gun. | E30-AC13/14, Q-141 | S, O |
| L8-10 | depart | L8 → L9 handover ≤ 6 s inside the same APC (durability kept). | Q-272, E30-AC14 | S |
| L8-11 | all | Frames: strong sanctuary, then mixed battle; Opus "is it stunning?" pass. | E30-AC19 | O, P |

## L9 · The Crossing (D-CROSSING, dry night, driving the APC)

Feel: "open-country drive: read the road, choose a route, shake off boarders, and reach the evacuation bridge before the horde". Competent **6–8 min** (PO 2026-11-08), deaths **0–1** (tune).

| Step | Objective text | Player does |
|---|---|---|
| `approach` | Drive toward the city | drives road / countryside / dry shortcut |
| `route` | Choose a crossing | drives through the authored road / countryside / shortcut set piece |
| `pit-stop` | Repair under attack (optional) | holds E in the gas-station bay while defending from the hatch |
| `evacuation` | Get the survivors to the bridgehead | pulls into the timed gate; passengers run to the trucks, Sam stays aboard |
| `bridge` | Shake off the Mega Alpha | drives the bridge deck as the horde and Mega board |
| `reach-outskirts` | Crawl clear of the wreck | survives the moving bridge collapse, loses the arsenal, crawls out with the axe |

| ID | Step | Criterion (expected value) | Source | Check |
|---|---|---|---|---|
| L9-01 | approach | Driving control ≤ 0.5 s after load; roster + durability carried; corgi never inside the hull; rider's legs inside the cab. | E31-AC02, Q-137, Q-316 | S, O |
| L9-02 | approach | Groups on routes: road 2 × 6, countryside 3 × 6, shortcut 6 × 8 incl. 2 Alphas; each avoidable by a detour ≥ 20 m. | l9Groups, E31-AC05 | S |
| L9-03 | approach | Threat present: on every route ≥ 1 group or wanderer in the camera frame per 60 s of driving (tune; 11-01 strip showed 0 in frame for 30 s). | orch. | S, O |
| L9-04 | approach | PO 2026-11-11 (supersedes the 11-08 table, implemented 77747c73): moving regular contact onsets cost 0 durability, brute/armored/riot 10, elephant 20, bloated 10 (no per-tick billing); stopped/surrounded attacks cost 10, ≥ 0.6 s windup; each clamped at zero; safe driving preserves more durability. | l9-l10-concept §core verbs; E31-AC06/07/11 | S |
| L9-05 | approach | **0 HP never breaks down:** speed 60 % ± 2 %, heavy smoke, still drivable. | PO 10-13, E31-AC09 | S |
| | | **Conflict:** PO 10-11 / epic-31 breakdown + on-foot → PO 10-13 "survives until the final scripted crash" wins. | | |
| L9-06 | approach | APC cannot wedge off-road before the bridge; no giant flat arrow over it; HUD bar matches durability. | Q-139, Q-146, E31-AC08 | S, O |
| L9-07 | reach-outskirts | Crash exactly once (full or 0 HP); APC falls whole (no floating wheels/vanishing hull); the crawl objective appears before the player-controlled crawl. | E31-AC15, Q-136, Q-273 | S, O |
| L9-08 | reach-outskirts | PO 2026-11-19: L10 starts on foot with no weapon (fists; the axe is lost in the crash), ordinary health, corgi safe; the crash-site machete lies within ~6 m of the start. | E31-AC15, PO 2026-11-19 | S |
| L9-09 | all | Terrain seams ≤ 2 cm, ≤ 25 / 9 detailed chunks, no input freeze on streaming. | E31-AC12/13 | S |
| L9-10 | approach | PO 2026-11-08: moving mixed infected (travellers, soldiers, walkers, runners, dogs and shortcut zoo infected) are admitted ≥ 100 m from the APC, outside the zoom-0.5 frame, and never first appear idle in that frame. | l9-l10-concept §shared rule; PO 2026-11-08 | S |
| L9-11 | approach | PO 2026-11-08: hull boarders use a 3 s climb, then damage the courier for 10 HP at 1 s intervals; sharp steering, scraping a solid edge, or a handbrake turn shakes them off. Low durability opens two extra hull slots. | l9-l10-concept §L9-A; PO 2026-11-08 | S, O |
| L9-12 | route | PO 2026-11-08: light barricades visibly break/push aside and solid concrete/wreck barriers stop the APC; road offers tanker + overpass choice, countryside has a closing fire line, shortcut has a zebra stampede and ditch jump. Each route resolves to the same bridgehead. | l9-l10-concept §driving challenges; PO 2026-11-08 | S, O |
| L9-13 | pit-stop | PO 2026-11-08: repair only progresses while E is held in the marked bay, adds up to 300 durability over 20 s, pauses on release, and attracts a defendable hatch fight using the current weapon. A healthy APC can skip it. | l9-l10-concept §L9 sequence; PO 2026-11-08 | S |
| L9-14 | route | PO 2026-11-08: an infected school bus pursues the APC, rams for 40 durability and spills infected when slowed; stopping it against a wreck/tanker ends the chase. | l9-l10-concept §driving challenges; PO 2026-11-08 | S, O |
| L9-15 | evacuation | PO 2026-11-08: the bridgehead gate closes after 60 s; late arrival can break the side fence at a durability cost. Living passengers visibly disembark and reach the trucks; Sam and the corgi remain with the courier. | docs/design/story-script.md §L9; l9-l10-concept §L9 sequence; PO 2026-11-08 | S, O |
| L9-16 | bridge | PO 2026-11-08: Mega Alpha boards mid-span and cannot be shaken off; the bridge collapses section by section behind the moving APC, then tilts under the APC's actual heading/velocity. No cross-map trigger or positional lerp. | l9-l10-concept §L9 ending; PO 2026-11-08 | S, O |
| L9-17 | reach-outskirts | PO 2026-11-08: rear weapon rack and duffel visibly fall into the river; objective text appears before the player-controlled 5–8 s crawl; axe is visible on her back and all other weapons are absent. Wreck explodes after she clears it. | docs/design/story-script.md §L9; PO 2026-11-08 | S, O |
| L9-18 | handover | PO 2026-11-08: evacuation passengers are already accounted for at the bridgehead (no off-screen shelter); L10 begins with the courier alone except the safe corgi and axe, while Sam's radio establishes the research-site trail. | docs/design/story-script.md §L10; PO 2026-11-08 | S |

## L10 · The Cure (D-CURE, farms → restricted zone → safe hangar → dispersal)

**PO 2026-11-08:** Feel: "alone in the corn → cross broken farms → breach the Area 51 perimeter → meet researchers in a safe hangar → carry the cure through the Mega's hunt". Target about **15 min**, without idle timing padding.

| Step | Objective text | Player does |
|---|---|---|
| `crash` | Get away from the river | R1 wreck and corn fields, axe only |
| `farmstead` | Find a way through the farms | farmhouses, barns, workshops and town edge; Sam checks in over radio |
| `restricted-zone` | Get through the restricted zone | Area 51-style perimeter, guard tower and checkpoint locker |
| `research-hangar` | Enter the hangar | sealed safe space, Dr. Voss, Sam and guards; no infected inside |
| `research` | Enter the hangar | Voss explains the failed sample and hands over the cure |
| `cure` | Bring the cure to the dispersal complex | Ruiz returns the bridge arsenal; Voss issues the experimental flamethrower |
| `research-exit` | Bring the cure to the dispersal complex | hangar exit |
| `delivery-corridor` | Bring the cure to the dispersal complex | wrecked delivery route; the Mega is waiting outside |
| `dispersal-complex` | Bring the cure to the dispersal complex | R7 |
| `install` | Install the cure | install point |
| `hold` | Hold the console | 60 s within 40 m, minigun |
| `mega` | Kill the Mega Alpha | whole arsenal, mounted gun, fuel tanks and electric gate |
| `release` | Release the cure | console interaction |
| `epilogue` | Release the cure | 8 s control among recovering people; journey/survivor shots; Delivered ✓ and 15 s map pullback; title at 65 s |
| `credits` | Minor Incident | title, 90 s scrolling credits with pause/skip, Thanks for playing and menu |

| ID | Step | Criterion (expected value) | Source | Check |
|---|---|---|---|---|
| L10-01 | crash | First minute ≤ 8 regulars, no dogs/Alphas; the opening reads as a wreck beside dry corn, broken farm buildings and dead livestock. | E32-AC02, PO 2026-11-08 | S, O |
| L10-02 | crash | Mega first sighting by 3:00, then 2–3 close encounters across the journey; terrain gaps let the player evade it. It cannot be killed: before the cure it can be hurt, never drops below 50 % HP and is back to full within 20 s (PO 2026-11-12 "I can hurt it, but it recovers very fast"; clause 2026-11-29); its HP bar stays hidden until the cure is installed. PO approved 2026-11-28. | E32-AC10, PO 2026-11-08 | S, O |
| L10-03 | regions | Seven route regions connect in order: creek/corn → farmstead and broken farms → restricted military zone → safe research hangar → dispersal route/complex. Total target ≈15 min with no idle padding, clocked from level start to the cure release (epilogue and credits excluded; the old per-region 28–130 alive count is retired in favour of L10-04's bound; PO 2026-11-29). | E32-AC03, PO 2026-11-08/29 | S, O |
| L10-04 | regions | Quiet survival-horror pacing: 30–60 s quiet stretches, authored scares about every 60–120 s, small moving groups (normally 8–15 concurrent); finale is the only crowd fight. | PO 2026-11-08, l9-l10-concept | S |
| L10-05 | regions | PO 2026-11-19 and approved 2026-11-28: five story weapon finds — crash-site machete (within ~6 m of the unarmed start, equal to the axe), farmhouse rifle, workshop nail gun, shed Molotov and guard-tower assault rifle; no flashbang. At the hangar the five finds are supplemented by the ten-weapon issue listed in L10-09. Mission objectives remain story goals and name no weapon. | story-script.md, PO 2026-11-08/19/28 | S, O |
| L10-06 | regions | Dogs: 1.65× nominal player run, ≥ 0.6 s telegraph, ≤ 2 m reach, ≥ 2 s cooldown, 10 HP/bite; low, distinct from the corgi. PO approved 2026-11-28 (PO 11-20). | E32-AC07 | S, O |
| L10-07 | regions | Mega pursues without LOS and takes longer routes around tight alleys, fence gaps, culverts and doorways; staying still draws it in. A red pulsing minimap dot shows its real position while near, with footsteps/roars between sightings. | E32-AC10/13/14, PO 2026-11-08 | S, O |
| L10-08 | regions | Road regions framed ×1.3 (verges/fields in frame), base × max zoom ≤ 2.0; not in the finale. Suit crowds readable at night, slam telegraph is a ground effect. | lessons 10-30, Q-179, Q-147 | O |
| L10-09 | hangar | Sealed hangar is a safe space with Dr. Elena Voss, Sgt. Ruiz, researchers, Sam (Private Reyes if Sam died) and two guards; lab containers, quarantine tents, generators and emergency lights. Cure handoff is indoors. Voss explains that the sample came from the campus, the container failed, and the dispersal complex is two kilometres east. No infected spawn inside. The hangar issues machete, handgun, shotgun, assault rifle, hunting rifle, nail gun, flamethrower, rocket launcher, molotov and pipe bomb. The canister stays a visible zero-slot backpack item with no movement penalty. | story-script.md, PO 2026-11-08 | S, O |
| L10-10 | hold | Charge = exactly 3,600 ticks while alive within **40 m**; pauses outside with an instruction; minigun 20 rounds/s, heat +12.5 %/s, lock at 100 %, unlock < 40 %. | E32-AC19/20 | S |
| L10-11 | hold | Final assault only: **at most 22 high / 14 low, small waves from three directions with breathers** living ordinary infected; stationary ground policy: reachable ≥ 90 %, infected attacks on player ≥ 8/min. Reinforcements continue through charging and the Mega fight. The same stalker walks into the arena; no replacement or teleport. | PO 2026-11-08 | S |
| L10-12 | mega | The Mega shows its HP bar once the cure is installed. Mounted shield/platform protect the courier, crowds climb only the stairs, gun shreds crowds and occasional dismount clears stair pressure. Returned arsenal and cover make the encounter survivable; it is killable at the dispersal complex. PO approved 2026-11-28. | E32-AC11/12, PO 2026-11-08 | S, O |
| L10-13 | release | Release only with charge 60 + Mega dead + cure installed, player at the console. | E32-AC22 | S |
| L10-14 | epilogue | Green ground dust restores living infected to same-ID healthy people after a kneeling recovery; dead bodies remain dead, healthy/player/corgi unharmed. Player walks among the cured for 8 s, then journey/survivor shots; Delivered ✓ at 50 s starts the 15 s full-L10 pullback. Title by 65 s, 90 s readable licensed credits (skippable), Thanks for playing and menu. Cinematic skippable after first view. | story-script.md, PO 2026-11-08 | S, O, P |
| L10-15 | all | Death in any region respawns at that region's checkpoint (never level start), with the loadout, cure and boss state of that checkpoint. | E32-AC27 | S |

---

## Criteria count

| Level | Criteria |
|---|---|
| Global | 27 |
| L1 | 17 |
| L2 | 16 |
| L3 | 16 |
| L4 | 18 |
| L5 | 14 |
| L6 | 14 |
| L7 | 12 |
| L8 | 11 |
| L9 | 18 |
| L10 | 15 |

## How to use

0. **Numbers live in one place.** The checkers read every floor, ceiling and threat window in this file from `tools/qa/acceptance/targets.ts`; `npx tsx tools/qa/acceptance/check-doc.ts` fails when a row here and its target record disagree, so change both together. Opening arsenals (G-16) come from `src/data/levelStartWeapons.ts`, the run-out (G-20) from `runOutRule`.
1. `qa:threat` (S) fills a per-level/per-phase table of spawned / alive / reachable % / attacks per min / first attack; compare every row with the targets above. A miss = FAIL, regardless of PROD.
2. Luna (L) plays each level from screenshots; every "lost > 60 s", "where do I go?" or "this looks like a wall/route" goes against L*-route rows and G-08 / G-23.
3. Opus (O) reviews the frames against the rows marked O plus G-27's three questions.
4. Fix, rerun, repeat. Rows marked "(tune)" get their measured value written next to them once the PO accepts the feel (P).
5. Every new PO finding adds a row here (and a po-checklist line).

**Immortal test mode (PO 11-01: "a mode where the user cannot die, so an agent has a chance to play it. This is not for judging fun but to check the acceptance criterias").** Agent runs that check criteria play with the courier unable to die: Luna screen play is immortal by default (`tools/playtest/live.ts --screen`, `LUNA_MORTAL=1` to disable), scripted bots use `PLAYTEST_GOD=1`, `qa:threat` passive runs use survival protection. Attacks still land and are counted, so threat criteria stay measurable; deaths bands and difficulty are judged only in mortal skilled runs and by the PO.

L10 PO 2026-11-08 finale revision: waves contain 9 high / 6 low infected, admitted for at most 5 s, then no arrivals for 25 s; uncleared waves defer the next by 8 s. Raised platform access is stair-only (r14-height integration); gun shield protects the manned courier from the front and ground melee, while stair climbers can contest the rear. Mounted rounds permanently shred ordinary crowds. Competent input-only runs must complete without close ground rockets.

L10 PO epilogue revision: player keeps control for 8 s among living infected recovering as people in green ground dust. Journey and survivor shots follow; Delivered ✓ at 50 s starts the 15 s full-map pullback. Title at 65 s; readable licensed credits for 90 s, skippable, then Thanks for playing and menu. Cinematic skipping requires a previous view. Browser QA owns shot continuity and panorama draw/performance review.
