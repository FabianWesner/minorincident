# Film motion: physical, fully controllable movement

`core/` is free of three.js and of the game: plain arrays, fixed tick, same input gives the same movement.

## Which solver (measured, `node --import tsx tools/filmmotion/compare/solvers.ts`, heroine, 16 bodies)

| | own solver, 6 small steps | Rapier 0.21 joints, 4 iterations | Rapier joints, 4 small steps | Rapier multibody, 4 small steps |
|---|---|---|---|---|
| standing error | 0 mm | 2.5 mm | 1.5 mm | 14 mm |
| 25 Ns push: swing, rest after 1 s | 9.9 cm, 14 mm | 19.7 cm, 83 mm | 8.1 cm, 5 mm | 1.8 cm, 5 mm |
| joint gap in a fall | 5 mm | 20 mm | 2 mm | 9 mm |
| trembling when lying | 0 | 67 mm/s | 25 mm/s | 4 mm/s |
| ms per figure and frame | 0.03 to 0.04 | 0.12 | 0.22 | 4.1 |

Own solver (`core/body.ts`): position based with small steps, springs with a largest torque that cannot blow up, joint limits as people have them, a plan that is followed without lag, 1 file. Rapier's reduced coordinates have no motors for ball joints and cost a hundred times more.

## How it works

`Figure` (`core/figure.ts`) is one character. Each tick it makes a full planned pose (gait, action, fall, way up or crawl), and the body
(`core/body.ts`) follows it with muscles of limited strength. Undisturbed the body is the plan; a hit, a wall or a hand that pulls moves it away
from the plan, and the muscles bring it back. In a fall the plan only says what a person would try (tuck the chin, reach for the ground).

| file | job |
|---|---|
| `skeleton` | 16 bodies from the bind pose and the skin of a GLB: joints, masses, limits, contact points |
| `body`, `world` | the solver; ground, slopes, boxes |
| `pose`, `keys` | a pose as numbers, two-bone limbs, curves without overshoot |
| `gait` | standing, steps, walk to run, turns, uneven ground, balance |
| `actions`, `flinch` | strikes that meet a place at a given tick, aiming, recoil, reactions to hits |
| `wounds` | what stays after a shot or a lost limb: a hand on the place, a sheltered posture, a limp |
| `habit` | small things figures do while they wait (strap, look behind, nod off, roll the shoulders), a table per habit |
| `down`, `crawl` | falls, the way up from where it lies, pulling along on the arms without a leg |
| `characters` | `character(motion)`: a recipe's `motion` becomes a sheet of numbers; five attitudes to start from (person, undead, giant, child, stout) |
| `puppet` | small will for the page and the tests (walk there, get up again, grabbed by a hand); not for the game |

## Use

```ts
const f = new Figure(skeleton, sheet, world, seed, at);   // `sheetOf(name)` in cast.ts; see load.ts (node) and page/doll.ts (browser)
f.intent.x, .z, .yaw, .vx, .vz                        // the game's truth, set every tick; also tired, scared, drunk, hurtL, hurtR
f.act('forehand', 0.25, [x, y, z], tools.bat);        // the bat is at the place in 0.25 s
f.shoot(); f.hit(body, point, impulse);               // recoil; a bullet or a blow, newton seconds
f.gait.carry = 1;                                     // a bat carried the way of this character (`carry` in its sheet)
f.fall(vx, vz); f.rise(2.4); f.die(vx, vz);
f.cut(B.arm[0]);                                      // limb off; without a leg: f.crawl() instead of f.rise()
f.wounds; f.heal();                                    // hits with `weaken` above 0.5 stay until healed
f.tick(1 / 60);
f.far = true;                                         // cheap: stands and walks by the plan alone; hit, striking or falling it has its body. need.ts decides by the height on screen
f.gait.habit.start('strap'); f.gait.quietly = true;   // a habit on demand; no habits by themselves
f.skin                                                // turn and place of every joint of the mesh
```

For hair, cloth and faces: `f.feel` (`pain`, `effort`, `stagger` 0 to 1, `blow` last push in m/s), `f.motion(body)` (speed and turning speed),
`f.body.touch` (which bodies touch something), `f.skin.world` / `f.skin.place`.

## Weapons in hand

`core/weapons.ts` is the one list of the game's weapons: kind (one hand, two hands, long gun, pistol, thrown), the game's model, its size in the hand, weight, and where hands, shoulder and target belong. Everything else comes from the body.

```ts
f.wield('rifle');                 // or nothing: hands free. A child (`unharmed`) never gets one.
f.aimAt(0.3, [x, y, z]);          // on the target in 0.3 s, and it stays there; again with another place: it swings over
f.shoot();                        // at the game's moment
f.reload(1.8);                    // done in 1.8 s, then up again by itself
f.lower();
f.act('overhead', 0.5, [x, y, z]); // axe and bat: the blows as ever; f.act('throw', …), then f.wield() at the moment it leaves the hand
f.inHand                          // where the weapon lies in the drawn hand: page/doll.ts and armory.ts draw it there
```

- A long gun is led and the hands follow it (`core/hold.ts`). Low across the body, up on the run, at the shoulder to aim. How far trunk and head push it off is measured on the figure's own skin; it stays as far ahead as the arms need, and comes to a hand that does not quite reach it. While both hands are on it they are drawn as one piece with the chest.
- A long neck brings the gun up to the cheek, as far as a shoulder bears it.
- With `long` in a tool the contact slides along the handle when the target is nearer than the blade: an axe at arm's length would fold the arms. The edge turns to where the head of the axe goes.
- Axe and bottle pass the head by its own width, cap and hair included (`Actor.room`, `pass`): the pose is solved, looked at and moved aside, up to eight times a tick. The bat keeps its way.
- Whoever dies or loses the hand lets go (`core/loose.ts`): the weapon falls with the hand's speed, turns onto its flat side and lies still beside the body. `f.inHand` tells where it is, then as before.
- `f.muzzle` is where a flash or a tracer begins, as drawn. A page or street that wants more than bat and pistol adds them to `armoury` (page/doll.ts) before it loads its first figure; each weapon is drawn once per material for all who hold it.
- In the street (`crowd/street/guns.ts`) soldiers hold their rifle: raised while the game has a target for them, fired by its event, filled until its tick. Firefighters strike with the crowbar, officers at arm's length with the baton, that comes out for that blow only; both land at the game's tick (`Striker`).
- The player's hands in the street (`Hands` in the same file): she holds what is chosen in the game, whatever it is, aims along the game's aim, fires, throws and fills up by its events, and strikes the blow its chain names, down at its contact tick. Fists and kicks are drawn as a shove, the roundhouse as a plain blow. `crowd/street/ActionView.ts` lends the game the drawn weapon's own points for trail, flash and shots.
- `node --import tsx tools/filmmotion/armed.ts rifle,axe resident,heroine` draws whole scenes with the game's models and says how far the left hand is off and how deep the weapon gets into trunk, head and legs.

## A new figure

No file in `core/` knows a figure by name. How a figure moves stands in its recipe (`motion` in `tools/filmfig/figures/NAME.json`, fields in `SCHEMA.md` there) and nowhere else;
`cast.json` lists files and the recipe that goes with each, `cast.ts` turns it into a sheet. An unknown name in a recipe is an error, not a default. Masses, limb lengths and limits come from the skin of the GLB;
speeds that the recipe leaves out follow from the length of the leg.

**Nothing to tune.** `"motion": { "persona": "firm", "voice": "man-1" }` is enough. Without `sheet` the body decides (`core/nature.ts`): height, distance of the hip joints for the length of the legs and
weight give its share of child, giant and stout, the rest is an ordinary person; every number is mixed from these attitudes. Without `kg` it weighs what a body of that height, breadth and belly weighs.
Habits come with the persona. Whatever the recipe names (`set`, `speed`, `kg`, `habits`, `fight`, `traits`) wins. An infected one keeps the sheet `undead`. A child needs `"sheet": "child"`: nobody may hurt it, and that is not guessed.

1. Write its recipe: persona and voice; a sheet or numbers only for somebody who is meant to move in a way of its own.
2. `check.ts` with its name. It has to pass like the first four.
3. Look at a strip of it: walk, run, wait, strike, fall, stairs. The checks do not see character.

Figures built from recipes need no entry: every node tool here takes the name of a build in `mi-pixar/figures/` (`recipes.ts`). Rows, gait strips and
the outline test are in `tools/filmfig/lineup` (`shoot.mts`, `outline.ts`).

A habit can also move a foot (`lf`, `rf`), jump (`hop`) and put a hand on the own body, whatever its size (`on: 'cuff'`, `'thigh'` or `'belly'`).

Test bodies (child, stout, sturdy, giant) are dressed by `bodies.py` from `tools/filmfig/kit/bodies.json` and lie outside git.

`record.ts` compares every tick of 988 scenes of the first four figures with a recording: run it before and after a change that must not alter them; `record.ts write` makes a new recording.

**What is measured.** Checks and recording read the same full files as the page (`play-src/<who>.glb`, `figures/NAME/NAME.glb`); before 27 December they read light copies and missed faults the page showed. `check.ts` tests every figure twice, as `zombie` (body measured from every point of the mesh) and `zombie/3` (every third point, as the page does it): a fall depends on millimetres, so it has to be good with both. Deaths run with twelve seeds in four directions.

**Baseline of 27 December, evening.** `mi-pixar/motion/record.json` is new; the one before is `record.before-1227-freeze.json` beside it. All 988 scenes differ from the old one by a little because of the other files. The motion itself changed in 248 of them (59 to 66 per figure):
- every scene in which somebody falls, crawls or dies, also at the end of a fight (`slam`, `aim`, `hunts`, `shot in`, `pulled at`, `loses`): the outline that touches the ground is as close as the drawn one for trunk, head and thighs; the lift out of the ground follows the drawn spine and neck instead of straight bones (heads lay up to 13 cm in the ground); a dead neck bends at most 0.6 rad in any direction, a dead trunk does not stay arched, dead hands and feet slip, and after three seconds nothing creeps on (at rest within 7 s).
- `shot-leg`: the trunk leans further off the hurt leg.
- `stairs run`: after a steep climb the trunk braces instead of swinging on over the hip.

Standing, walking, turning, striking, reaching, flinching, bites and all habits are the same to the last digit. Known: `trial-stout` dead to the left with seed 11 has one shin 28 cm up (limit 25); of the test bodies `stout` (three deaths to the left by 1 to 2 cm, once without a head) and `child` (one turn on the stairs) miss as well.

## How it stays clean

- A stick is never let go: an action starts from where the hand really has it and ends there, and turns by the right side, away from the head.
- Zombie and Alpha do everything with one hand (trait `one-handed` in the recipe, `single` in the sheet, `solo` in `actions`): with two, the bat went through their big low heads. The Alpha's tools are 1.55 times larger.
- The ground a foot may choose is measured from the foot that stands (`support`), not from where the next one is planned. Legs that walk do not collide: the plan leads them past every edge.
- A leg folds only so far: over high steps the hip rises early (`tall`), and the free foot never comes up to it. Without this the thigh flips and turns the whole trunk over.
- A bite is solved with trunk and hip together (`stoop`), so that the mouth is at its target at the tick. The target is the other's standing neck height. A joint at its end hands the rest on to the others, and a far bite may lunge up to half as much again.
- A belly is measured (`girth`: how far it stands out past the shoulders). Arms hang that much further out, an arm stump rests further out and ahead, and `akimbo` becomes `belly`, because hands on such hips vanish behind the body. The stump may not touch the trunk for anybody; the check makes no exception for a rest pose. Where one side stands out more than 3 cm further than the other, a bag or holster hangs there: the narrower side counts.
- A hanging hand stays out of the own clothes by itself (`core/aside.ts`), so no recipe needs its own `armsOut` for that: shirt, trousers, skirt and what hangs on the belt are measured on the skin (`Skeleton.outline`), and an arm gives way outwards or ahead only as far as its closed hand needs. Under way the elbow bends as well, and the hand passes in front of the widest part. Hands that a habit puts somewhere, blows and long guns go their own way. Setting off into a run the elbows go out and the forearms come up before the first swing. Past a belly the arms swing shorter in a walk (`Gait.short`). Hands on the hips (`akimbo`) are fists that rest at the side: only there the check measures against the bare trunk of the builder's table (`trunk.py`), because such a hand may press the cloth, and it says so in its line. Check `cloth`, `hand in own cloth`; the skirt hangs still there, on the page it gives way. In a calm walk healthy arms give way to the side only and take the room just while they pass the hip. Where the hand hangs free and the forearm would still be in the body (`Aside.stout`: short arms beside a wide belly, so far only the bloated one), the forearm stays out as well, from the first moment on and in a fall.
- A foot without its shoe is measured from the skin (`bare`), no recipe field needed: the plan is made for shoes, and `Solved.oneLeg` lays the bare sole where the shoe's would be. The hip sinks a little over it.
- Two of three who die backwards from a stand fold (`Figure.folds`): knees ahead, the seat lands, then the back. The others go over their heels all at once. Not without head or foot, and not on a big belly. Beside a body that sleeps, a lost thing still rolls to its end (`Figure.roll`). Which leg gives first, turn, lean, how straight down and which arm still reaches (`Figure.gives`) differ from one to the next, less for big hands on long arms.
- Getting up, an arm held back by its pace swings, rolls and bends each on its own way (`Figure.arc`, `hinge`). In one turn of everything the short way leads over the head and behind the back, and a forearm held back for itself bends the elbow the wrong way.
- The ground takes back two thirds of a depth each part of a tick, and coming out of it counts as no speed (`Body.step`): pushed out all at once, what rests on the ground trembles, and the last digit of a place decides how it falls. Where cloth lies in the ground at the start of a fall from lying, it sinks out slowly (`Body.sinks`).
- On its way over a step a crawling hand goes up beside it first, then over; it waits for the drawn wrist (`Crawl.high`) and has landed only when it is there.
- The dead go limp (`Body.lie`, 0.5 to 2.4 s after the fall began): knees and hips lose their last bend, an upper leg falls across the lower one, feet drop.
- The dead give way or hold what the fall left them, they never draw anything up. `yield`: each joint aims no further than it has fallen into (only a body on its way to its side may still buckle before it lands). `Body.follow`: limits that close on a dead body stop at the angle it has, they do not push it. A knee that slips open stays open down to a last bend of 0.75 rad; held at its old bend again, it pumped the leg up. The pushes that let a foot or an arm slide off end at a natural speed (2 and 6 m/s): without that an arm caught under the Alpha threw his whole body up. Variety comes from the fall, not from a pose pulled in later.
- The check for it: once the trunk lies and its bounce is over (0.4 s), the hip rises by less than 5.5 % of the height again and no foot is higher than 30 %; `Die` and six directions, two places. 945eabe23 fails it (zombie 7.8 % and 42 %, Alpha 43 %). Known: the stout man's foot still flies up when he falls to the right (49 %).
- Footholds (`fitting`): the foot moves along its length to where the whole sole fits, else the ball with the heel free, else heel and middle with the toes over the edge; no part may be in a riser. It is settled at 60 % of the swing. `front` is the point it rolls off: the ball, or the edge of the step.
- A planted foot never turns or slides. If the hip has turned too far or the leg comes to its end, the foot lifts early (`late`): the beat jumps to that lift, and hip and trunk catch up with it slowly (`behind`), otherwise the trunk jumps. A foot in the air that does not reach the ground yet waits for it (`far`).
- Whoever crawls gets over a low edge (`Body.climb`, 12 % of the height): a point below its top is lifted, not pushed back. The way waits when the body stays behind (`Crawl.slack`). A hand lies all on an edge or all below it, and only goes below once the arm clears the corner (`within`).
- Whoever crawls props the chest up to about 29 degrees (`Crawl.chest`, `Crawl.sink`): higher and the hands no longer hold. The face is lifted at the drawn neck to 13 degrees over level (`Figure.look`), up to 0.5 rad further than the body's neck bends: the game's camera looks down, and with a level face it sees only cap and hair. The body does not feel it, so nothing else moves. Wide shoulders on short arms (`Crawl.short`) set off a little faster, or they lose pace. Open: with a big belly (`Skeleton.rocks`) the face stays below level. Before an edge it goes down first, or the arms hang in the air. Rolling over, the leg under the body gives way instead of heaving the hips up.
- Getting up from the front, the chest bows until both hands reach the ground (`Figure.leansOver`): folded legs and clothes hold the hip higher than the way up in `down.ts` can know, and without it the hands hover. They carry until a foot stands (check `feet`, `gets up from the front`), as wide apart as the foot that swings through needs.
- A crawling hand lets go before its wrist comes to its end below the shoulder (`Crawl`, 0.28 of the arm); an arm is bounded against what was drawn last, not against what came before the wrist (`last`).
- A hand that crosses the front goes round belly and chest (`around` in `wounds.ts`); a target inside them is never reached, or only by chance.
- What is left of a cut limb belongs to the body before it: its skin holds the ground off (`Figure.stub`), and lying down it stays in line with that body. The page and the check cut at the same height (`stays`).
- A dead forearm does not stand on its elbow: the hand pulls it over and the elbow opens on until it lies. How far elbows and knees stay bent differs from death to death.
- Hands thicker than a quarter of the arm (`heavy`: Alphas, giants) would stay propped on the thick chest. An elbow or hand still that high 1.2 s after the fall began slides off to its own side, or forward if the chest lies on its side. The others keep the pull along the forearm.
- Off its feet nothing drawn flips over (`Figure.steady`, `swivel`): laying skin on the ground may find another side for a knee, an elbow or a palm from one step to the next. The elbow then swings around the line from shoulder to hand at 17 degrees a step, and the hand keeps its place. No joint turns more than 40 degrees in one step.
- Up from the back (`planRise`): the trunk comes up over one hand planted beside it (as far out as the arm is long for this trunk), rests there and swings over the feet. `Figure.lean` keeps the drawn palm flat on the ground while the elbow gives, `clear` lifts out a hand the turn bound drew through it. Checked for every figure: chest from 20 to 60 degrees in 0.4 s or more, under 8 degrees a step (arms 30), the hand down for most of it and never 2 cm in the ground, total time as the game gives it. An arm that comes free swings round in an arc: `steady` bounds its turn, `clear` lifts it in time, `around` takes forearm, wrist and palm past trunk, thighs, shins and boots. Check: a hand goes at most 8 % of the height in a step and is never inside the own body, 32 shoves per figure.
- **The same in another place and heading is the same movement** (check `places`: the middle of the world, 5, 40 and 200 m off, four headings; falls, blows, walk, crawl, death; within 1 % of the height). What a pose tells in the world (hand, elbow and the hand's turn, ankle, foot, knee: `told` in `pose.ts`) counts only with its weight; blended with a pose that does not tell it, the value holds (`keepTold`), or the limb is drawn to the middle of the world. Curves run in the figure's own heading (`Keys`), limits on a vector are a length (`atMost`), not one per axis, and a trial pose starts from the figure, not from where the last one was. A threshold that a movement can meet exactly is not decided by a rounding error (`same`, `tips`, the gait's `speed`). Still open: `stout`, who balances on his belly, differs by 1 to 4 % in one shove and in the crawl.
- Wrists (`limits` in `core/skeleton.ts`): 70 degrees towards the palm, 60 back, 25 to the sides, and 80 of roll each way in the forearm, for an empty hand or one with a pistol, in every state. What a hand still misses it lets go. The carrying hand's elbow and fingers are chosen within that (`planRise`'s `able`, `Solved.bring`), it slides there over the ground (`Figure.props`), and `wrists`, `lay` and `last` keep the drawn arm to it: no arm turns more than 34 degrees in one step, no wrist more than 17 but in a blow. Check `wrists`; `rolls` holds every limb's roll about its own bone under 30 degrees a step (40 while flung down). Open: a hand on a bat has the old wider limits (`grasp`: carrying needs 30 to the side, blows up to 69 to the side, 80 bent, 109 rolled), and an arm in a blow still rolls up to 160 degrees in one step (check `blowrolls`, red, not among the default groups).
- Dead limbs (`muscles`, `shed`, `Body.offLegs`): the arm that `lastPose` lays across the body goes limp first, then forearm and hand slide off the trunk to the ground; the push is between arm and trunk, so it rolls nobody over. Hand and wrist stay out of the legs. A dead elbow keeps a bend of its own (`kept`), a dead knee 70 % of its bend, and both let go once forearm or shin would stand up; a foot planted under a raised knee slides away. Check: 48 deaths per figure, also without a head: no hand over 0.24 of the height later than 0.7 s after the trunk lies (0.34 if it rests on the body), none inside a leg.
- What a dead body still does once it lies, it does by sinking and rolling. The clock is `Figure.lies` (chest below 0.3 of the height; a bounce does not stop it). `Body.hush` bounds the speed of every body from then on, bounds that close (`follow`) leave 0.15 rad of play, the pushes that help a limb down end after 1.5 to 2.5 s, and the trunk gets no push upwards. The longer it lies, the easier it counts as still, so it comes to rest instead of twitching. What is drawn goes through `ebb`: it gathers pace and loses it, limb by limb as a whole, so elbow and wrist stay within their joints.
- Dead hands lie: arm, elbow and wrist sink until skin touches ground or body (`sink`, `lay`), a wrist with nothing under it rolls and bends to where the hand lies lowest (`dangle`), fingers open or close the same way (`droop`). The physics knows the hand as it is drawn, with its fingers closed (`closed` in `skeleton.ts`, `Body.finger`).
- Check `rest` (`Die` and four sides, six seeds, two places): from 0.4 s after landing no part turns more than 3 degrees or goes more than 1.8 % of the height in a tick, no tick stands out from its neighbours by more than 1 degree or 0.6 %, and 2 s after landing no hand is more than 3 cm from the ground or its own body, measured on the skin. `AGAIN=1` also counts parts that move again after they lay still. 3c5fd5a78 fails all three.
- An arm getting up is held by its joints (`easy` and `limits` in `skeleton.ts`): the upper arm rolls 85 degrees inwards and 60 outwards at most, goes back 74 and slows down before that (`draw`, at most 28 degrees a step for the whole arm). What the hand cannot reach within this it lets go. Falling, an arm comes back into its limits by itself (`within`). Strikes, grips and falls still use up to 97 degrees of roll. Dead arms roll 12 % less than a sleeve bears, unless the forearm lies and the hand would stand up from it (`Body.free`).
- Lying on an arm (`Figure.under`: stretched out far behind the back, under the trunk) it props itself up on the other one. The arm underneath may lie 1 % of the height in the ground until the trunk lifts, and comes out by a turn of the whole arm in its shoulder, never by a new bend of the elbow.
- After a blow the stick goes home joint by joint (`Actor.home`). Asked of the hand alone the shoulder may stay at its limit, and the stick whirls round when the hand lets go.
- Check `arms`: collarbone, shoulder, elbow, forearm and wrist in their joints' own angles, every step of falls, getting up, crawling and dying, all figures, two places and headings. 8d5dd0d7b fails it in the upper arm. A crawling arm stretched past the head has no clear roll and is only printed, as are hips, knees and ankles (`ALL=1`).
- The head looks where the figure wants to, not where the chest goes: `P.head` counts from the front of the figure (`headFree` 0), so nothing has to be made up for when the chest swings. At the end of its neck a head stays on its side (`Solved.neck`, `facing`) and changes over through the front. In a blow or aiming nobody looks around by chance (`Gait.minded`).
- A shot runs through four values (`Actor.kick`): hand and forearm at once with the peak after 2 to 3 ticks, then the shoulder and the way back, the trunk last and by a few degrees. While it lasts the elbow keeps its side. Heavier weapons: `recoil(up, back)`.
- An arm that swings a tool or throws goes joint by joint (`Figure.swing`), each as bend, spread and roll within the box of what it allows: at most 0.4 rad a tick and 0.2 more or less than the tick before. A straight turn between two allowed poses may lead through forbidden ones; there an arm sticks and then flips. In the last 20 ticks (12 in a blow of 0.3 s) it goes over to equal steps towards the pose in which the tool meets the target (`Actor.lands`): the trial's at first, then turned by as little as that takes (`Solved.bend`), with the figure as far on as it runs, and clear of its own head. The other hand follows on the handle at the same pace. Drawn is the plan, not the body, which a full swing throws about.
- What it holds goes round head and trunk (`Actor.duck`: `clear` for the head, `apart` for the trunk, the head has the last word); `bent` and `back` in `weapons.ts` tell where a tool stands off its line or goes on behind the fist. At the tick of the hit the pose is decided and nothing is dodged. After the hit grip and tip follow the plan by as little as the joints have to turn. Faster than 2.5 m/s a two-handed blow is struck with one hand (`RUNS`), the other arm runs on: it cannot follow a handle at that pace.
- A blow is chosen as a whole at its first tick (`Actor.arc`): the landing together with the way the tool goes on behind it, so that it swings through to the other side instead of stopping in a wrist at its end; the way home is found the same way (`beyond`). An overhead with less than 0.2 s passes a raised pose halfway (`raised`). It costs about 2 ms once per blow with a tool; claws and fists pay nothing.
- The search for an elbow's side (`Actor.elbow`) moves at most 0.2 rad a tick, or shoulder, forearm and hand flip with it. An arm that hits is free until the blow has landed, or the hit would move, and the right arm with a stick is free throughout. The left hand on a stick only follows: its elbow is bounded throughout and its wrist turns softly round the handle (`Figure.wrists`).
- Check `heads`: eight actions, six seeds: at most 80 degrees from the chest, 25 in a step, 60 past the opponent; and one shot. 3c5fd5a78 fails both.
- Turning round is a sequence, not a jump (`Gait`): head, chest, hip and feet follow one another. The hip gains at most 4 degrees of speed a step, a foot behind its time hurries but does not leap, and the trunk's swing passes through none between forward and backward. A free leg is drawn turning at most 28 degrees a step (`Figure.calmLeg`); a foot this leaves behind may not land yet, the gait waits for it (`wait`). Checked over 72 turns: hip, chest, head, thighs, shins and feet under 30 degrees a step, the chest under way within 0.45 s.
- A heel called back from pushing off comes down at a pace one can see, and the landing place of a foot that is nearly down may wander but not leap: a body that stops short or runs off threw the foot up to 70 cm in one step before.
- Whoever slides down a wall and sits tips over to the side he leans to; nobody stays folded up with the face between the legs (`tips`). Checked over 12 pushes against a wall.
- From the back to the belly both ways round are as short, so the way chosen at first is kept (`wayOver`). A crawling hand lands on a step or in front of it, never half on it, and does not change its mind in the last moment.
- The foot that plays while waiting is the free one, never the one that carries. The check of sliding feet lets off only that foot, only while the habit moves it and the hip is over the other; two cases that must fail show that it still sees the loaded foot and the same foot after the play.
- Short arms and a big head (`handy` under 0.5): the palms go to the one place that the shoulders reach within their limits (`onEar`), measured on the head's real skin, and go there round the jaw. When a target seems off, first look whether a joint limit cuts the arm short (`limits`); no elbow hint helps then.
- Who `rocks` over the belly is measured by how far it stands out forwards; `girth` is about width, for the arms.
- A strike is corrected on the real pose in the last ticks (`land`), so it meets its place although the body lags behind the plan.
- A far figure has no body. It gets one back when it falls, is cut, pulled or comes near, and gives it up only while the body is on the plan. `stride` in need.ts says how many ticks a small one may take at once (two on its feet or falling dead, four once it has landed), `steps` in how many steps its body is then solved.
- `Figure.hops`: with one leg gone it hops on the other (`Gait.gone`: as long in the air as on the ground, arms out, what is left of the leg swings against it) instead of falling and crawling; it also gets up that way. Off by default, on in the street, where the game lets such a body go on at up to 2 m/s. A crawl does 0.7 m/s.
- `Figure.leash(x, z, most)`: whoever falls, lies, gets up or crawls stays within `most` of a place; a fall is braked, beyond that the whole body is carried (`carry`). In the street 0.36 m. `crowd/street/apart.js` plays the recorded moment and lists every living body drawn more than 0.5 m from the game's: none.
- `Figure.sweep()`: a fall for which there is hardly time: the feet are knocked away forwards, it lands on its seat within a quarter of a second, from any pose. In the street for every knockdown that leaves less than a second to fall (`Film.knocked`); `rise` works down to 0.25 s. `apart.js` also lists every body the game knocks down whose hip does not come down here.
- Lying and crawling, skin below the ground is lifted out (`afloat`). The physics hulls are coarser than the skin.
- Every correction that can appear from one tick to the next grows at a limited speed (`room`, `seat`). A new one has to do the same, or the figure jumps.

Left for the next time a figure is built: dead hands and trunks that still move later than 1.5 s after landing (zombie to the left, seed 5: 73 degrees), curled dead fingers and hands standing on an edge; a right arm that turns over 45 degrees in a tick around a hit with the bat;
the left palm 3 to 5 cm off the handle on average; thumbs of a wide giant in its thighs; hands and feet inside a platform's edge; limbs and bat through a big belly. The small round florist's shin turns up to 34 degrees in one step when she starts to run round by 180 (limit 30).

Known limits: a leg can pass its joint limits by up to 30 degrees for a moment in hard turns, falls and on the way up; fingers of the Alpha
can go some centimetres into the ground; a bite above the biter's own mouth stays below its target; a bat may pass the own head by only 1 to 4 cm for heroine and resident;
turning round on a stair, a heel can cut 12 cm into the step behind; the zombie's hand turns over quickly when it winds up for a throw (the ball is only on the page, `page/ball.ts`).

## Cameras at the eyes and scenes: what is covered

The game will also be played from the hero's eyes and from behind, and scenes will be directed.

| need | state |
|---|---|
| eye position | Partly. The head joint is in `f.skin.place` / `f.skin.world`, with all sway in it. There is no separate steady anchor yet; `f.intent` (place, front) plus the standing eye height is the sway-free base to mix it with. |
| aim as a 3D direction | Mostly. `act('aim', s, [x, y, z], tools.pistol)` takes a point in space, not on the ground, and follows it when the array changes. A direction has to be given as a far point. Seen from the wrist the barrel is about 1 to 3 degrees off beyond 4 m, 6 to 19 degrees at 1 to 2 m (it sits above the wrist). |
| hands and weapon at arm's length | Not checked. Everything was judged from outside; no picture from the eyes exists. |
| look at | Yes. `f.intent.look = [x, y, z]`, head and chest turn, up to about 70 degrees to the side. Eyes do not move by themselves. |
| walk to a mark | Page only: `Puppet.goal`, without an arrival time. In the game the intent moves the figure, so timing is the caller's. |
| take, hand over | Missing. Actions are tables of keys in `core/actions.ts` that meet a point at a tick, so they would be new tables, plus an object that changes hands. |

## Look and measure

- Play: `node --import tsx tools/filmmotion/page/start.ts`, then http://localhost:4420 (`?figure=zombie&opponent=heroine&rig=night`, `&backend=webgl`)
- Strips and videos: `node --import tsx tools/filmmotion/page/film.mts walk,stop heroine [--video] [--from 1 --to 2] [--az 1.1]`
- Numbers per case: `node --import tsx tools/filmmotion/test.ts [case,case|all] [figure]`
- Whoever only stands there waits: `crowd/street/waits.ts` decides who does what and when (never what a neighbour does or just did, by the character's own parameters, some of it in pairs), `core/waiting.ts` holds the actions, measured on the own body, so a new figure needs no recipe for them. A hand with a cup, a bag or a telephone keeps it, the other one acts; with a gun or a parcel only head and eyes. Danger ends it in a tick or two. Those who sit have a list of their own (blanket, hands, a noise, face in the hands, a hand on the neighbour's shoulder; children their feet); passengers on a coach move by `crowd/street/stirs.ts`. Whoever is on duty gets no cup, bag or telephone from the page. Check `waits`: 20 s of two neighbours, with two counter-tests. Pictures without a browser: `life/restSheets.ts waits FIGURES` and `life/restSheets.ts group FIGURES 1.5`.
- What has a handle is carried low: with `kind: 'two'` (axe, bat, crowbar, katana, shovel) across the body in both hands (`core/grip.ts`), with `kind: 'one'` (machete, knife, baton) beside the leg. `carry` of a sheet, over the shoulder, is only for sticks that are no weapon of the game and for `single` bodies: the head of an axe lay in the ponytail there, which `Actor.clear` does not know. After a blow it comes down before the body (`lowered` in `core/actions.ts`). Distances to head and hair, trunk and backpack over rest, walk, run, turn and every blow: `node --import tsx tools/filmmotion/checkHold.ts [axe,bat] [figure] [--strip FOLDER]`; its limits are in `tests/shared/render/film-hold.test.ts`
- What a tester found once must not come back: `node --import tsx tools/filmmotion/check.ts [fights,places,rolls,wrists,stairs,feet,wounds,weapons,corpses,rest,arms,heads,ball,face,idle,cloth,calm,waits] [figures]` (`ALL=1` prints every line; the infected get no gun); without figures only the first four
- A strip of anything on the page: `node --import tsx tools/filmmotion/page/seq.mts 'name|zombie:resident|0:press("Roar")|--every 0.15 --az 90'`; blows only: `page/fight.mts`
- Random play for minutes: `node --import tsx tools/filmmotion/endure.ts [minutes] [figures] [seed]`
- A crowd's cost: `node --import tsx tools/filmmotion/bench.ts [figures]`
- The real street with these figures beside the live game, on this machine only: `node --import tsx tools/filmmotion/crowd/crowd.mts /Users/wesner/Workspace/mi-pixar/play-1b-final /Users/wesner/Workspace/mi-pixar/crowd/L7-1.json live=/Users/wesner/Workspace/mi-pixar/crowd/live street=/Users/wesner/Workspace/mi-pixar/crowd/street serve` prints both addresses. In the page: `await __SS__.loadLevel('L7', { seed: 1, progression: 'L7-default', resume })` with `resume` from `L7-1.resume.json` for the crowded moment, `__SS__.camera.zoom(0.6 to 1.5)`, `__SS__.cheats.god(true)`, `__SS__.teleport('player', { x, z })`. Without `serve` it times both. Build it again after any change to figures: `crowd/street/config.ts`.
- The page through a real mouse: `node --import tsx tools/filmmotion/page/try.mts`
