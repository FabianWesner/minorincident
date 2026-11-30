// Diagnostic: trace which InfectedSystem phase consumes one actor's tick in the L10 native probe, the shared
// A* budget it sees before seek(), and every nav.path call (caller, cells, expansions) in the window.
// Usage: node --import tsx/esm tools/qa/diag/l10-actor-trace.ts <low|high> <stationary|complete> <actorId> <fromTick> <toTick>
import { runLevel } from '../../sim-runner/levels';
import { preset } from '../../../src/sim/progression/Campaign';
import { emptyInput } from '../../../src/input/InputFrame';
import { InfectedSystem } from '../../../src/sim/ai/infected/InfectedSystem';
import { NavGrid } from '../../../src/sim/ai/NavGrid';

const [tier, policy, idArg, fromArg, toArg] = process.argv.slice(2);
const id = Number(idArg), from = Number(fromArg), to = Number(toArg);
const campaign = preset('L10-default'); campaign.settings.quality = tier as 'low' | 'high';
let tick = 0, current = 0;
const inWindow = () => tick >= from && tick <= to;
const pathCalls: { who: number; from: number; to: number; exp: number; found: unknown }[] = [];
const navProto = NavGrid.prototype as unknown as { path: (...a: unknown[]) => unknown };
const navPath = navProto.path;
navProto.path = function (this: { expansions: number }, ...a: unknown[]) {
  const found = navPath.apply(this, a);
  if (inWindow()) pathCalls.push({ who: current, from: a[0] as number, to: a[1] as number, exp: this.expansions, found });
  return found;
};
const proto = InfectedSystem.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
for (const name of ['heldOrDead', 'hangarBoundary', 'pursuitOrVault', 'farCrowdSlot', 'followScript', 'perceiveTargets', 'updateSpecial', 'roarOrPinHold', 'updateArchetype', 'updateL1', 'chase', 'seek', 'depenetrate', 'steerL1', 'setInfectedBlocker']) {
  const original = proto[name];
  proto[name] = function (this: unknown, ...args: unknown[]) {
    const e = args[0] as { id: number; transform: { x: number; z: number } } | undefined;
    const prev = current; if (e?.id !== undefined) current = e.id;
    if (name === 'seek' && e?.id === id && inWindow()) console.log(JSON.stringify({ tick, budgetBeforeSeek: (this as { budget: number }).budget }));
    const result = original.apply(this, args); current = prev;
    if (name === 'setInfectedBlocker' && inWindow()) console.log(JSON.stringify({ tick, setInfectedBlocker: args[0], blocked: args[2] }));
    if (name === 'seek' && e?.id === id && inWindow()) { const i = (e as unknown as { infected: { path: number[]; goal: number; pathIndex: number } }).infected; console.log(JSON.stringify({ tick, afterSeek: { path: i.path.length, goal: i.goal, pi: i.pathIndex, at: [e.transform.x, e.transform.z] } })); }
    if (e?.id === id && inWindow() && process.env.TRACE_PHASES) console.log(JSON.stringify({ tick, fn: name, result, at: [e.transform.x.toFixed(3), e.transform.z.toFixed(3)] }));
    return result;
  };
}
await runLevel('L10', 'complete', 1, policy === 'stationary' ? 1800 : undefined, 'auto', campaign, undefined, 0, {
  quality: tier as 'low' | 'high', passive: policy === 'stationary', passiveHoldSeconds: 240,
  stopWhen: world => world.tick > to,
  beforeBegin: world => {
    if (policy === 'stationary') {
      const applyInput = world.applyInput.bind(world);
      world.applyInput = (frame, scheme) => applyInput(world.missions!.state.states['charge-active'] ? emptyInput() : frame, scheme);
    }
    world.events.on('sim.tick', () => {
      if (pathCalls.length) { console.log(JSON.stringify({ tick, pathCalls })); pathCalls.length = 0; }
      tick = world.tick;
      if (!inWindow()) return;
      const e = world.entities.get(id);
      if (!e?.infected) return;
      const ai = world.infected!;
      const nav = (ai as unknown as { navigation: { grid(p: unknown): NavGrid } }).navigation, g = nav.grid(e.transform);
      const cell = g.nearestCell(e.transform.x, e.transform.z, e.combat!.radius), player = world.entities.get(1)!.transform;
      console.log(JSON.stringify({ tick, st: e.infected.state, at: [e.transform.x.toFixed(2), e.transform.z.toFixed(2)], cell, playerCell: g.nearestCell(player.x, player.z), active: ai.active.length, visible: g.visible(e.transform, player, e.combat!.radius), path: e.infected.path.length, goal: e.infected.goal, heard: e.infected.heardTargetId }));
    });
  },
}).catch(error => console.log('stopped', String(error).slice(0, 100)));
