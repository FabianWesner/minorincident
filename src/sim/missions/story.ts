/**
 * The one story mechanism: a story shot owns the screen for a while. Levels supply only data: the mission graph's
 * cinematics (`MissionDef.cinematics`, started by a `cinematic` action or `Mission.cinematic(id)`; they pause the sim and
 * apply their actions when they end) and the controller's live `story()` (a scripted beat while the sim runs: the L1
 * intro, a seated ride, a departure shot, a crash ending). `storyShot` is the only read: the input lock
 * (`world.storyLock`, derived in worldFlags.ts), the hidden HUD (objectiveView.storyHidesHud), the camera (GameView), the
 * caption (MissionUI) and the closing music (AudioService) all ask it.
 */
import type { SimWorld } from '../root/SimWorld';

/** A camera pose in world metres. */
export interface StoryCamera {
  readonly position: [number, number, number];
  readonly target: [number, number, number];
}

export interface StoryShot {
  readonly id: string;
  /** The courier's input is held (scripted input only; a press asks to skip). */
  readonly lockInput: boolean;
  /** HUD, markers and health bars hide. */
  readonly hideHud: boolean;
  /** The simulation stands still while it plays (mission cinematics). */
  readonly pausesSim: boolean;
  /** The camera pose this frame; absent = the ordinary camera. */
  readonly camera?: StoryCamera | null;
  /** The caption shown over the shot. */
  readonly caption?: string;
  /** The level's closing shot: the score resolves. */
  readonly ending?: boolean;
}

/** The story shot playing now, or null. A mission cinematic wins over the controller's beat. */
export function storyShot(world: SimWorld): StoryShot | null {
  const mission = world.systems.missions;
  if (!mission) return null;
  const running = mission.state.cinematic;
  if (!running) return mission.controller?.story?.() ?? null;
  const def = mission.def.cinematics![running.id],
    courier = world.entities.get(1)?.transform;
  // A closing angle that frames the courier wherever she stopped keeps its authored offset from the target.
  const target: [number, number, number] = def.followsCourier && courier ? [courier.x, courier.y + 0.3, courier.z] : def.target;
  const position = def.position.map((v, i) => v + target[i] - def.target[i]) as [number, number, number];
  return { id: running.id, lockInput: true, hideHud: true, pausesSim: true, camera: { position, target }, caption: def.caption };
}

/** A scripted beat while the sim runs: the courier's input and the HUD are held, the camera stays (spread to add one). */
export function storyBeat(id: string): StoryShot {
  return { id, lockInput: true, hideHud: true, pausesSim: false };
}
