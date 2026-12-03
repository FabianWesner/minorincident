/** Declared level-owned behavior seams that shared simulation code invokes through events or public commands. */
export const levelSeams = {
  events: {
    'human.ready': { levels: [1], reason: 'Tutorial forecourt holds the opening human brain until its authored lesson is ready.' },
    'human.perceiving': {
      levels: [3, 4, 6, 8],
      reason: 'Four levels retain authored approach targets before the shared human perception step.',
    },
    'actor.ready': {
      levels: [8, 10],
      reason: 'The arena holds its companion and the finale holds its staged Mega during actor preparation.',
    },
    'actor.grounding': { levels: [9], reason: 'The evacuation owns grounding for actors whose vehicle pose is committed.' },
    'ally.preparing': { levels: [3], reason: 'L3 supplies the squad facing while its followers maintain authored continuous aim.' },
    'ally.aiming': { levels: [3], reason: 'L3 supplies the squad facing while its followers maintain authored continuous aim.' },
    'infection.started': { levels: [8], reason: 'The animal arena completes conversion when its fight phase permits it.' },
    'alpha.acquiring': { levels: [5], reason: 'The aftermath retargets an Alpha during acquisition to its authored nearby sound.' },
    'actor.perceiving': { levels: [8], reason: 'The animal arena answers a courier shot with its arena-specific response.' },
    'motor.preparing': { levels: [9], reason: 'The evacuation hatch sequence owns the courier motor during its committed beat.' },
    'respawn.preparing': { levels: [9], reason: 'The evacuation checkpoint supplies its authored respawn placement.' },
    'intent.preparing': { levels: [9], reason: 'The hatch combat beat owns the courier intent while the hatch is committed.' },
    'carried.preparing': { levels: [9], reason: 'The hatch combat beat owns carried input while its weapon is braced.' },
    'attack.preparing': { levels: [9], reason: 'The hatch combat beat owns attack resolution while the hatch is committed.' },
    'loadout.preparing': { levels: [8], reason: 'The animal arena locks loadout changes during its authored fight.' },
    'companion.rejoining': { levels: [10], reason: 'The finale rejects companion routes that would leave the active arena.' },
    'actor.preparing': { levels: [2], reason: 'The rescue boarding sequence controls companion actor preparation.' },
    'human.moved': { levels: [3, 4], reason: 'Each level applies its authored contact action after ordinary human movement.' },
  },
  commands: {
    'combat.clearLoadout': { levels: [1], reason: 'The tutorial clears the courier loadout before its opening lesson.' },
    'combat.overrideLoadoutInput': { levels: [8], reason: 'The arena controls loadout input during its fight transition.' },
    'combat.useCarriedInput': { levels: [9], reason: 'The hatch combat beat owns carried input while its weapon is braced.' },
    'infected.setFarBrainCadence': { levels: [3], reason: 'L3 sets its authored cadence for distant infected brains.' },
    'infected.setPlayerHearingBias': { levels: [3], reason: 'L3 sets the hearing bias used by its retreat contact policy.' },
    'infected.setCombatHold': { levels: [10], reason: 'The finale holds a committed Mega attack through its reveal window.' },
    'infected.clearCombatHolds': { levels: [10], reason: 'The finale releases its committed Mega attack after the reveal window.' },
    'infected.completeAlphaAcquisition': {
      levels: [5],
      reason: 'The aftermath completes shared Alpha acquisition after its authored retarget.',
    },
    'infected.holdBrain': { levels: [1], reason: 'The tutorial holds the opening brain until its authored lesson is ready.' },
    'npcs.companion.setForceSafe': { levels: [10], reason: 'The finale protects its authored transition from unsafe pursuit.' },
    'npcs.companion.rejectRejoinCandidate': {
      levels: [10],
      reason: 'The finale rejects companion routes that would leave the active arena.',
    },
    'megaPursuit.setMode': { levels: [10], reason: 'The finale advances the Mega through its authored pursuit phases.' },
    'megaPursuit.resetPhase': {
      levels: [10],
      reason: 'The finale resets a Mega to its scripted phase boundary before the authored throw.',
    },
    'infected.buildWideGrid': { levels: [4], reason: 'L4 prepares its wide fallback routing grid for the district crossing.' },
    'npcs.companion.waitAt': { levels: [8], reason: 'The arena directs its companion to wait at an authored battle boundary.' },
    'npcs.holdFacing': { levels: [3], reason: 'L3 holds squad facing during its authored retreat formation.' },
    'npcs.holdGrounding': { levels: [9], reason: 'L9 holds crew grounding during the authored vehicle beat.' },
    'player.completeRespawnPlacement': { levels: [9], reason: 'The evacuation checkpoint supplies its authored respawn placement.' },
    'player.holdMotor': { levels: [9], reason: 'The evacuation hatch sequence owns the courier motor during its committed beat.' },
    'player.resetPose': { levels: [9], reason: 'L9 resets the courier pose at its authored vehicle handover.' },
    'solids.clearance.clearPassengers': { levels: [4], reason: 'L4 releases convoy passenger clearance after the bus handover.' },
    'solids.clearance.setPassenger': { levels: [4], reason: 'L4 publishes its convoy passenger hull clearance.' },
    'solids.contactGeometry.setCompanionQueue': {
      levels: [5],
      reason: 'L5 publishes companion queue geometry for its aftermath route.',
    },
    'solids.contactGeometry.setCourierYield': { levels: [7], reason: 'L7 publishes courier yield geometry for evacuation boarding.' },
  },
  fields: {
    'systems.missions.state': {
      levels: [10],
      reason: 'The finale publishes its authored mission and ending progress as plain state data.',
    },
    'systems.progression.campaign': {
      levels: [10],
      reason: 'The finale records its completed campaign transport in progression state.',
    },
    'solids.clearance': { levels: [4], reason: 'L4 publishes and releases its bus passenger clearance data.' },
  },
  exceptions: {
    'rules.mega.profile.entryBehindM': {
      levels: [10],
      reason: "Offscreen entry is the armoured-trail profile's choice; roaming introductions keep their authored graph point.",
    },
    'hooks.layout.finalizeDistrict': {
      levels: [10],
      reason: 'L10 farm landscape and solid marking must run after district decor joins and before the layout is decayed and baked.',
    },
    'hooks.layout.decor.placements(districtId)': {
      levels: [6, 7, 10],
      reason:
        'DistrictId keys authored placement data in the layout pipeline; packages decorate their own districts rather than selecting runtime behavior modes.',
    },
  },
} as const;

export type LevelSeamEvent = keyof typeof levelSeams.events;
export type LevelSeamCommand = keyof typeof levelSeams.commands;
