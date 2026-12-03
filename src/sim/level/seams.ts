/** Declared level-owned behavior seams that shared simulation code invokes through events or public commands. */
export const levelSeams = {
  events: {
    'order.interruption.considering': { levels: [4], reason: 'L4 preserves routed breach cohorts against their authored interruptions.' },
    'route.flow.considering': { levels: [4], reason: 'L4 permits its inside courier approach to use the courier flow field.' },
    'order.interrupted': { levels: [4, 8], reason: 'The level releases its route leg when shared AI redirects the actor.' },
    'order.advanced': { levels: [8], reason: 'The zoo records a route leg advanced by the shared order walker.' },
    'human.ready': { levels: [1], reason: 'Tutorial forecourt holds the opening human brain until its authored lesson is ready.' },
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
    'infected.setOrderInterruptionHeld': { levels: [4], reason: 'L4 keeps a routed cohort on its authored leg.' },
    'infected.setScriptedFlowAllowed': { levels: [4], reason: 'L4 permits its inside courier approach to use the courier flow field.' },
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
    'rules.infected.focusRetention': {
      levels: [6, 7, 8],
      reason: 'Shared infected focus retention reads L6 completed-approach, L7 unconditional, and L8 authored-order policies as rule data.',
    },
    'rules.props.wire': {
      levels: [4],
      reason: 'L4 wire supplies obstacle geometry and appearance data for authored props.',
      uses: ['src/render/InteractionView.ts:wire', 'src/sim/interact/Barricades.ts:!wire'],
    },
    'rules.mega.arena': {
      levels: [10],
      reason: 'L10 arena supplies an authored anchor, radius and state for the pursuit region.',
      uses: ['src/sim/ai/MegaPursuit.ts:this.world.rules.mega.arena ?? undefined', 'src/sim/ai/MegaPursuit.ts:rule'],
    },
    'rules.mega.arena.radiusM': {
      levels: [10],
      reason: 'The arena radius is authored geometry used by the shared pursuit calculation.',
      uses: ['src/sim/ai/MegaPursuit.ts:leash !== null'],
    },
    'rules.allies.restingDeck': {
      levels: [3],
      reason: 'L3 resting deck supplies the bounds and positions of authored resting spots.',
      uses: ['src/sim/outbreak/AllyTactics.ts:!deck'],
    },
    'rules.civilians.enclosureActivity': {
      levels: [8],
      reason: 'L8 enclosure activity supplies authored waypoint and facing data.',
      uses: ['src/sim/outbreak/Outbreak.ts:!activities'],
    },
    'rules.director.spawnQuotas': {
      levels: [10],
      reason: 'L10 spawn quotas supply regional roster and population limits.',
      uses: ['src/sim/population/spawnQuotas.ts:!quotas'],
    },
    'rules.companion.contactYieldTicks': {
      levels: [5],
      reason: 'L5 seam: companion yields after rejected contact to keep its escort route clear.',
    },
    'rules.perception.concealedSightM': {
      levels: [10],
      reason: 'L10 seam: concealing vegetation restricts infected sight in the cure complex.',
    },
    'rules.infected.sprinterEvery': { levels: [3], reason: 'L3 seam: the encounter roster alternates runners with periodic sprinters.' },
    'rules.mega.profile.trail': { levels: [10], reason: 'L10 seam: armoured pursuit uses a respawning trail behind the courier.' },
    'rules.companion.brakeResponse': { levels: [7], reason: 'L7 seam: companion braking uses motion limits for convoy pacing.' },
    'rules.damage.courierMelee': { levels: [1], reason: 'L1 seam: tutorial courier melee replaces roster values with tutorial tuning.' },
    'rules.props.serviceGate': {
      levels: [6],
      reason: 'Nullable archetype matching compares against the catalog value; it does not select a level behavior.',
    },
    'rules.followers.briskSwayM': {
      levels: [7],
      reason: 'Zero is the authored no-sway amplitude; the same numeric data is used by the shared motion calculation.',
    },
    'rules.followers.swayM': {
      levels: [7],
      reason: 'Zero is the authored no-sway amplitude; the same numeric data is used by the shared motion calculation.',
    },
    'rules.mega.profile.armour': {
      levels: [10],
      reason: 'Mega armour parameters are profile data; damage consumes the optional armour phase and values as one authored profile.',
    },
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
