/**
 * The fixed-tick pipeline. Every `sim.tick` subscriber registers with one of these orders; the EventBus runs orders
 * ascending and, within one order, in registration order. Shared fractional slots are named here; level packages own their authored listener orders.
 * The combined pipeline is documented below. Order (slot, value: subscribers and purpose):
 *
 *   weather          -1     WeatherSystem: rain/wind state that the rest of the tick reads
 *   chunks           -0.5   ChunkResidency: stream district chunks around the player
 *   debugDriver      -0.25  Scene Lab scripted drivers (debug only)
 *   input             0     light power; story lock and controls resolve the input frame; vehicle pre-physics;
 *                           combat intent; a convoy remembers actor positions
 *   intent            1     player pre-physics (or the cube fixture); AgentMotion remembers positions and brakes
 *                           forced actors; encounter pressure (default order)
 *   encounterSlots    1.9   a level's encounters reserve director slots before the AI spawns
 *   L10 pursuit       1.95  L10-owned pursuit before shared AI
 *   ai                2     combat effect listeners; infected AI; NPCs; prop pre-physics; explosion impulses
 *   physics           3     Rapier step; prop post-physics
 *   knockback         3.9   knockback slides
 *   combat            4     vehicle post-physics, player transform sync, combat resolution, mounted gun; respawn checks
 *   encounterDirector 4.9   a level's encounter director before the missions phase
 *   missions          5     hazards, pickups, barricades, interactables; Mission.update; explosions;
 *                           Encounters and departure; toys; trap rescue
 *   destruction       5.1   destruction damage and debris
 *   agentResponse     5.5   AgentMotion: steering response filter for actors that did not move this tick
 *   cleanup           6     player post-physics; character separation; outbreak dressing
 *   convoyConstrain   6.25  Convoy rejects unsafe actor steps near the parked vehicles
 *   followerClamp     6.5   AgentMotion: follow-speed clamp after separation
 *   facing            6.6   AgentMotion: facing (part of the body footprint, before the contact commit)
 *   longBodyFootprint 6.7   level-owned long-body footprints settle against statics after facing
 *   solidsCommit      6.75  SolidRegistry contact transaction (rolls back illegal overlaps)
 *   motionPublish     7     AgentMotion publishes final velocity and speed; a departure clears guards
 */
export const SimPhase = { input: 0, intent: 1, ai: 2, physics: 3, combat: 4, missions: 5, cleanup: 6 } as const;

/** Named fractional slots between the main phases (values stay byte-identical to the historical decimals). */
export const TickSlot = {
  weather: SimPhase.input - 1,
  chunks: SimPhase.input - 0.5,
  debugDriver: SimPhase.input - 0.25,
  encounterSlots: SimPhase.ai - 0.1,
  knockback: SimPhase.combat - 0.1,
  encounterDirector: SimPhase.missions - 0.1,
  destruction: SimPhase.missions + 0.1,
  agentResponse: SimPhase.missions + 0.5,
  convoyConstrain: SimPhase.cleanup + 0.25,
  followerClamp: SimPhase.cleanup + 0.5,
  facing: SimPhase.cleanup + 0.6,
  longBodyFootprint: SimPhase.cleanup + 0.7,
  solidsCommit: SimPhase.cleanup + 0.75,
  motionPublish: SimPhase.cleanup + 1,
} as const;
