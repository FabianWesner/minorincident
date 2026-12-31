import { lineVoices } from './lineVoices';
import { SHOUTS } from '../LevelTwoRescue';
import { emergencyEngineStart, stepEmergencyEngine } from '../../../audio/emergencyEngine';
/**
 * Level 2's part of the shared audio (`LevelAudio`, src/audio/levelAudio.ts): the station set piece (bell, departure siren, doors forced open, checkpoint gate), the
 * fire engine's 3D siren/diesel rig and the air-brake release on arrival.
 */
import type { LevelEventMap } from '../../../sim/missions/events';
import { l2 } from '../data';
import { levelTwoDialogue } from '../dialogue';
import type { LevelAudio } from '../../../audio/levelAudio';
import type { CueSpec } from '../../../data/audioCues';

/** The cue each of the level's story events plays. */
const eventCues = {
  'l2.alarm': 'facility.alarm-bell',
  'l2.truckDeparted': 'ui.tick',
  'l2.truckArrived': 'ui.tick',
  'l2.crewExit': 'ui.tick',
  'l2.firefightersAtDoors': 'ui.tick',
  'l2.doorsOpen': 'door.gate',
  'l2.radio': 'ui.tick',
  'l2.gateClosed': 'door.gate',
  'l2.cue': 'ui.tick',
} satisfies Record<LevelEventMap['L2']['type'], string>;

/** Story floors per phase: the doors-open collapse and the escape hold dramatic rock until the police checkpoint. */
const beats: Readonly<Record<string, number>> = {
  calm: 0,
  alarm: 0.25,
  ride: 0.25,
  arrived: 0.25,
  doors: 0.25,
  collapse: 0.5,
  escape: 0.5,
  checkpoint: 0,
  done: 0,
};

/** Fire-engine siren (US wail/yelp loop) and air-brake release, synthesised in src/audio/sirenSynthesis.ts. */
const cues: readonly CueSpec[] = [
  [
    'vehicle.fire-siren',
    'vehicles',
    'siren',
    4.4,
    800,
    { category: 'vehicle-engine', loop: true, gain: 0.5, rateSpread: 0, antiSpam: 0 },
  ],
  [
    'vehicle.air-brake',
    'vehicles',
    'hiss',
    0.9,
    1600,
    { category: 'vehicle-engine', loop: false, gain: 0.8, rateSpread: 0, antiSpam: 0.4 },
  ],
];

export const levelTwoAudio: LevelAudio = {
  lineVoices,
  lines: { ...levelTwoDialogue, ...Object.fromEntries(SHOUTS.map(([, , , , text], n) => [`L2.shout.${n}`, text])) },
  // Midday: a normal town with sirens on their way.
  surroundings: [
    { cues: ['far.birds.0', 'far.birds.1', 'far.birds.2'], distanceM: [14, 26], gain: 1.8 },
    { cues: ['far.dog.0', 'far.dog.1'], distanceM: [26, 40], gain: 1.6, burst: { count: [2, 4], everyS: [1.1, 1.9], answered: true } },
    { cues: ['far.siren'], distanceM: [35, 50], gain: 2.4, weight: 2 },
    { cues: ['far.door', 'far.barn-door'], distanceM: [18, 32], gain: 1.4 },
    { cues: ['far.metal-clank', 'far.rubble'], distanceM: [22, 38], gain: 1.5, weight: 2 },
    { cues: ['far.tin-roof'], distanceM: [18, 32], gain: 1.3, burst: { count: [1, 3], everyS: [0.7, 1.4] } },
  ],
  surroundingsGapS: [2, 5],
  cues,
  eventCues,
  createLayer(host) {
    // Drive both loops from the ride state so checkpoint restores also start and stop them. The simulation tick is
    // 60 Hz; the electrical/mechanical rig is slew-limited so speed and gear changes never zipper the loop.
    let rig: ReturnType<typeof emergencyEngineStart> | null = null,
      lastTick = 0,
      lastSpeed = 0;
    const stop = () => {
      host.stopLoop('rescue-siren');
      host.stopLoop('rescue-engine');
      host.stopLoop('rescue-engine-load');
      rig = null;
      lastTick = 0;
      lastSpeed = 0;
    };
    return {
      update() {
        const rescue = host.world.systems.missions?.state.l2;
        if (rescue?.phase !== 'ride') return stop();
        const car = host.world.systems.vehicles?.cars.get(rescue.truckId);
        if (!car) return stop();
        const p = car.entity.transform,
          speed = rescue.rideV,
          tick = host.world.tick,
          dt = lastTick ? Math.max(1, Math.min(6, tick - lastTick)) / 60 : 1 / 60,
          accel = lastTick ? (speed - lastSpeed) / dt : 0,
          position = { x: p.x, y: 0.9, z: p.z },
          velocity = { x: Math.cos(p.yaw) * speed, z: -Math.sin(p.yaw) * speed },
          throttle = Math.max(
            0,
            Math.min(
              1,
              0.18 + 0.25 * Math.min(1, speed / l2.ride.cruiseMs) + 0.57 * Math.max(0, accel) / l2.ride.accelMs2,
            ),
          );
        rig ??= emergencyEngineStart(speed);
        stepEmergencyEngine(rig, speed, throttle, dt);
        lastTick = tick;
        lastSpeed = speed;
        // The wail/yelp siren and both diesel layers are positional with velocity (distance attenuation + subtle Doppler).
        host.loop('rescue-siren', 'vehicle.fire-siren', {
          position,
          velocity,
          gain: 0.4,
          lowpass: 2600,
          fadeIn: 0.18,
          fadeOut: 0.25,
          smooth: 0.035,
        });
        host.loop('rescue-engine', 'vehicle.diesel-idle', {
          position,
          velocity,
          gain: rig.idle * 0.62,
          rate: rig.rate,
          lowpass: 3200,
          fadeIn: 0.22,
          fadeOut: 0.25,
          smooth: 0.04,
        });
        host.loop('rescue-engine-load', 'vehicle.diesel-load', {
          position,
          velocity,
          gain: rig.drive * 0.8,
          rate: rig.rate,
          lowpass: 4200,
          fadeIn: 0.22,
          fadeOut: 0.25,
          smooth: 0.04,
        });
      },
      dispose: stop,
    };
  },
  music: {
    streams: { calm: 'calm-L2', tension: 'tension-L2' },
    bpm: 120,
    beat: mission => {
      const beat = mission.l2?.phase ?? 'safe';
      return { beat, minimum: beats[beat] ?? 0 };
    },
  },
  event: (event, host) => {
    // Refuge openings are emitted for each emerging infected. The market has its own gate cue.
    if (event.type === 'gate.changed' && event.open && host.level() === 'L2' && /^door-\d+$/.test(event.id)) return true;
    if (event.type === 'dialogue.line' && Object.hasOwn(levelTwoDialogue, event.id)) {
      // Only dispatch opens the radio. Keep local speech and narration clear of the broadcast.
      if (['L2.call', 'L2.dispatch', 'L2.radio'].includes(event.id))
        host.play('ui.switch', { dry: true, rate: 0.62, gain: 2 });
      host.caption(event.text, undefined, 4);
      return true;
    }
    if (event.type === 'l2.truckArrived') {
      // Pneumatic brake release at the truck's 3D position as the siren winds down.
      const truckId = host.world.systems.missions?.state.l2?.truckId,
        at = truckId === undefined ? undefined : host.world.entities.get(truckId)?.transform;
      host.play('vehicle.air-brake', {
        ...(at ? { position: { x: at.x, y: 0.9, z: at.z } } : {}),
        gain: 0.7,
        lowpass: 6500,
      });
      return true;
    }
    if (event.type === 'l2.crewExit') {
      host.play('prop.metal', { rate: 0.76, gain: 0.52, lowpass: 1600 });
      return true;
    }
    if (event.type !== 'l2.cue') return false;
    host.play(event.cue, { position: event.position, gain: event.gain, lowpass: event.lowpass });
    return true;
  },
};
