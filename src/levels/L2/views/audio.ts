import { engineMix } from '../../../audio/vehicleEngine';
/**
 * Level 2's part of the shared audio (`LevelAudio`, src/audio/levelAudio.ts): the station set piece (bell, departure siren, doors forced open, checkpoint gate) and its positional
 * cues.
 */
import type { LevelEventMap } from '../../../sim/missions/events';
import { l2 } from '../data';
import { levelTwoDialogue } from '../dialogue';
import type { LevelAudio } from '../../../audio/levelAudio';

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

export const levelTwoAudio: LevelAudio = {
  eventCues,
  createLayer(host) {
    // Drive both loops from the ride state so checkpoint restores also start and stop them.
    const stop = () => {
      host.stopLoop('rescue-siren');
      host.stopLoop('rescue-engine');
      host.stopLoop('rescue-engine-load');
    };
    return {
      update() {
        const rescue = host.world.systems.missions?.state.l2;
        if (rescue?.phase !== 'ride') return stop();
        const load = Math.min(1, rescue.rideV / l2.ride.cruiseMs);
        host.loop('rescue-siren', 'vehicle.siren', { gain: 0.26, lowpass: 1800 });
        // The fire engine's diesel from the shared drivetrain (it pulls hard while the ride is under way).
        const engine = engineMix(rescue.rideV, 0.5 + load * 0.3);
        host.loop('rescue-engine', 'vehicle.diesel-idle', { gain: engine.idle * 0.6, rate: engine.rate });
        host.loop('rescue-engine-load', 'vehicle.diesel-load', { gain: engine.drive * 0.6, rate: engine.rate });
      },
      dispose: stop,
    };
  },
  music: {
    streams: { calm: 'calm-L2', tension: 'tension-L2' },
    stems: { bpm: 120 },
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
      // Short pneumatic release as the siren winds down.
      host.play('vehicle.skid', { rate: 0.72, gain: 0.38, lowpass: 2200 });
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
