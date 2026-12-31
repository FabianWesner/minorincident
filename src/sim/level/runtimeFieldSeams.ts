/**
 * Exact owners of package-supplied runtime records read by shared code. This table is the runtime-field section of
 * levelSeams; the architecture guard independently discovers and checks every listed owner. Only non-contract records
 * belong here: a LevelController or LevelCampaign member and its sub-members are declared in `controllerContracts`
 * (seams.ts), never split into this file.
 */
export const runtimeFieldSeams = {
  'src/sim/missions/types.ts:MissionCheckpoint.entities': {
    levels: ['L10'],
    reason: 'L10 moves retained actors to the shorter cure route and removes actors from discarded road segments.',
  },
  'src/sim/missions/types.ts:MissionCheckpoint.fieldFire': {
    levels: ['L10'],
    reason: 'L10 drops saved field fires whose coordinates belong to the former cure road.',
  },
  'src/sim/missions/types.ts:MissionCheckpoint.vegetationFire': {
    levels: ['L10'],
    reason: 'L10 discards burning vegetation from the superseded crop layout during route migration.',
  },
  'src/sim/ai/infected/infectedPolicy.ts:InfectedPolicyReply.claim': { levels: ['L10'], reason: 'L10 claims the current actor lifecycle or separation decision through its concern hook.' },
  'src/sim/ai/infected/infectedPolicy.ts:InfectedPolicyReply.result': { levels: ['L10'], reason: 'L10 supplies special admission and projectile-contact outcomes through its named concern hooks.' },
  'src/sim/ai/infected/infectedPolicy.ts:InfectedPolicyReply.shift': { levels: ['L10'], reason: 'L10 supplies its resolved pursuit displacement through the separation concern hook.' },
  'src/sim/ai/infected/infectedPolicy.ts:InfectedPolicyReply.pickup': { levels: ['L10'], reason: 'L10 supplies a physical projectile pickup through the projectile concern hook.' },
  'src/sim/combat/Damage.ts:DamageEvent.part': { levels: ['L10'], reason: 'L10 clears ordinary limb targeting in the adjusted pursuit interruption hit.' },
  'src/sim/combat/damagePolicy.ts:DamagePolicyReply.hit': {
    levels: ['L9', 'L10'],
    reason: 'L9 protects the rider’s parts on the admitted hit. L10 adjusts hits for pursuit phases and interruptions.',
  },
  'src/sim/combat/damagePolicy.ts:DamagePolicyReply.stagger': { levels: ['L10'], reason: 'L10 supplies actual remaining pursuit stagger through the declared response concern.' },
  'src/sim/combat/damagePolicy.ts:DamagePolicyReply.claim': { levels: ['L10'], reason: 'L10 claims the current decision through its declared Damage concern hook.' },
  'src/sim/ai/types.ts:InfectedState.alphaType': { levels: ['L9', 'L10'], reason: 'L9 clears its staged model subtype and L10 clears its pursuit subtype; both own their move scheduling after ordinary spawn.' },
  'src/data/infected.ts:AlphaMoveBand.above': { levels: ['L10'], reason: 'L10 supplies the exclusive lower distance for its charge band to common Alpha range arithmetic.' },
  'src/data/infected.ts:AlphaMoveBand.min': { levels: ['L10'], reason: 'L10 supplies the minimum distance for its pounce band to common Alpha range arithmetic.' },
  'src/data/infected.ts:AlphaMoveBand.max': { levels: ['L10'], reason: 'L10 supplies maximum charge, grab and pounce distances to common Alpha range arithmetic.' },
  'src/sim/root/SimWorld.ts:SimWorld.level': { levels: ['L9', 'L10'], reason: 'L9 and L10 bind owned vehicle or actor presentation in synthetic fixtures while preserving simulation rules and hooks.' },
  'src/sim/ai/types.ts:InfectedState.cooldown': { levels: ['L9', 'L10'], reason: 'L9 supplies boarding grace and L10 resets its scripted pursuit phase attack deadline.' },
  'src/data/survivor.ts:SurvivorState.knockdown': { levels: ['L9', 'L10'], reason: 'L9 resets crash knockdown and L10 applies its authored grab hold.' },
  'src/data/survivor.ts:SurvivorState.knockdown.started': { levels: ['L10'], reason: 'L10 records the beginning of its grab hold.' },
  'src/data/survivor.ts:SurvivorState.knockdown.until': { levels: ['L10'], reason: 'L10 records the release deadline of its grab hold.' },
  'src/sim/ai/types.ts:InfectedSpecialAttack.grabReleaseTick': { levels: ['L10'], reason: 'L10 owns the release deadline of its pursuit grab.' },
  'src/sim/ai/types.ts:InfectedSpecialAttack.grabbedId': { levels: ['L10'], reason: 'L10 owns the actor held by its pursuit grab.' },
  'src/sim/ai/types.ts:InfectedSpecialAttack.obstructionUntil': { levels: ['L10'], reason: 'L10 owns its pursuit charge wall-impact recovery deadline.' },

  'src/core/MotionResponse.ts:MotionResponse.ax': { levels: ['L5', 'L10'], reason: 'Authored recovery and coarse-to-detailed pursuit reset ordinary movement acceleration.' },
  'src/core/MotionResponse.ts:MotionResponse.az': { levels: ['L5', 'L10'], reason: 'Authored recovery and coarse-to-detailed pursuit reset ordinary movement acceleration.' },
  'src/levels/L10/mega/pursuitTypes.ts:MegaPursuitState.mode': { levels: ['L10'], reason: 'L10 owns pursuit phase transitions.' },
  'src/levels/L10/mega/pursuitTypes.ts:MegaPursuitState.stuck': { levels: ['L10'], reason: 'L10 owns pursuit recovery state.' },
  'src/levels/L10/mega/pursuitTypes.ts:MegaPursuitState.stuck.level': { levels: ['L10'], reason: 'L10 owns pursuit recovery escalation.' },
  'src/sim/level/level.ts:LevelWorldServices.dispose': { levels: ['L10'], reason: 'L10 releases its world-owned pursuit when the world resets.' },
  'src/sim/nav/NavGrid.ts:NavGrid.mask': { levels: ['L10'], reason: 'L10 supplies the resident-area mask for its bounded pursuit grid.' },
  'src/sim/steering/steer.ts:SteerOptions.stall': { levels: ['L10'], reason: 'L10 replaces shared steering stall handling with its owned pursuit escalation.' },

  'src/sim/world/types.ts:EntitySnapshot.hidden': {
    levels: ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10'],
    reason: 'Every package supplies actor visibility state to the common actor lifecycle; these are individually verified writers.',
  },
  'src/sim/world/types.ts:EntitySnapshot.emerging': {
    levels: ['L8', 'L9', 'L10'],
    reason: 'L8, L9 and L10 stage authored actor emergence before normal movement begins.',
  },
  'src/sim/vehicles/types.ts:VehicleState.braking': {
    levels: ['L2', 'L8'],
    reason: 'L2 and L8 initialize authored vehicle motion through the common braking state.',
  },
  'src/sim/outbreak/Outbreak.ts:PedestrianOptions.child': {
    levels: ['L2', 'L8'],
    reason: 'L2 and L8 author child civilians through the common pedestrian factory.',
  },
  'src/sim/npc/types.ts:Civilian.ordered': { levels: ['L2'], reason: 'L2 marks the people from the market, who run as the rescue sends them.' },
  'src/sim/npc/types.ts:Civilian.eyesGlow': {
    levels: ['L2', 'L10'],
    reason: 'L2 stages infected cast eyes; L10 supplies its cured actor appearance.',
  },
  'src/sim/npc/types.ts:Civilian.adult': {
    levels: ['L2', 'L10'],
    reason: 'L2 and L10 supply adult or child cast identity to the common civilian actor record.',
  },
  'src/sim/level/worldFlags.ts:PopulationPolicy.strict': {
    levels: ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L10'],
    reason: 'These controllers supply strict population admission independently of their ordinary cap arithmetic.',
  },
  'src/sim/level/level.ts:FollowerDefence.column': {
    levels: ['L6', 'L7'],
    reason: 'L6 enables the authored moving-column defence; L7 explicitly supplies ordinary individual defence.',
  },
  'src/sim/interact/Interactables.ts:Interactable.enabled': {
    levels: ['L6', 'L10'],
    reason: 'L6 and L10 control availability of their authored mission interactions.',
  },
  'src/sim/interact/Interactables.ts:DeviceOptions.instant': {
    levels: ['L10'],
    reason: 'L10 spawns its authored breaker boxes as hold-to-reset devices rather than instant toggles.',
  },
  'src/sim/interact/Interactables.ts:Interactable.completed': {
    levels: ['L6', 'L10'],
    reason: 'L6 and L10 re-arm their authored mission devices when their authored cycles reset or recover.',
  },
  'src/sim/interact/Interactables.ts:Interactable.powered': {
    levels: ['L10'],
    reason: 'L10 marks its breaker boxes live or dark with the arena power trips.',
  },
  'src/sim/interact/Interactables.ts:Interactable.progress': {
    levels: ['L10'],
    reason: 'L10 resets breaker hold progress when a box goes dark or recovers its authored state.',
  },
  'src/sim/interact/Interactables.ts:Interactable.interruptedAt': {
    levels: ['L10'],
    reason: 'L10 clears an interrupted breaker hold when a box is tripped or restored to its start state.',
  },
  'src/sim/followers/types.ts:FormationPlan.natural': {
    levels: ['L7', 'L8'],
    reason: 'L7 and L8 supply their trail and encounter formation spacing modes.',
  },
  'src/sim/followers/motionStrategy.ts:FollowerTravelStrategy.plan.routed': {
    levels: ['L3'],
    reason: 'L3 selects routed travel for its authored allied column.',
  },
  'src/sim/ai/types.ts:InfectedState.hidden': {
    levels: ['L9', 'L10'],
    reason: 'L9 and L10 stage authored attackers outside active perception before their encounter admits them.',
  },
  'src/sim/ai/Search.ts:SearchPlan.completeApproach': {
    levels: ['L3', 'L4'],
    reason: 'L3 and L4 require authored attackers to finish their approach before ordinary search takes over.',
  },
  'src/sim/ai/Search.ts:HumanBrain.hasGoal': {
    levels: ['L1', 'L4', 'L10'],
    reason: 'Authored navigation goal readiness uses the common search state; L1, L4 and L10 initialize or reset it.',
  },
  'src/levels/L9/durability.ts:VehicleState.floor': {
    levels: ['L9'],
    reason: 'L9 supplies its crossing vehicle floor-contact state through the shared durability policy.',
  },
  'src/content/districts/types.ts:DistrictGameplay.retuneLight': {
    levels: ['L10'],
    reason:
      "L10 supplies DistrictGameplay.retuneLight: The district's retune of an authored light anchor of a placement without its own `lightAnchor` (src/data/placedLights.ts).",
  },
  'src/levels/L1/labApi.ts:LevelTools.door-route': {
    levels: ['L1'],
    reason: 'L1 provides door-route through the shared development tool registry.',
  },
  'src/levels/L1/labApi.ts:LevelTools.door-route-at': {
    levels: ['L1'],
    reason: 'L1 provides door-route-at through the shared development tool registry.',
  },
  'src/levels/L1/labApi.ts:LevelTools.door-route-length': {
    levels: ['L1'],
    reason: 'L1 provides door-route-length through the shared development tool registry.',
  },
  'src/levels/L1/labApi.ts:LevelTools.fixture-depot': {
    levels: ['L1'],
    reason: 'L1 provides fixture-depot through the shared development tool registry.',
  },
  'src/levels/L1/labApi.ts:LevelTools.outbreak-fixture': {
    levels: ['L1'],
    reason: 'L1 provides outbreak-fixture through the shared development tool registry.',
  },
  'src/levels/L1/labApi.ts:LevelTools.sandbox-radio': {
    levels: ['L1'],
    reason: 'L1 provides sandbox-radio through the shared development tool registry.',
  },
  'src/sim/ai/types.ts:InfectedState.model': { levels: ['L4', 'L10'], reason: 'L4 preserves transformed actor appearance and L10 temporarily substitutes the reference-capture model.' },
  'src/levels/L3/labApi.ts:LevelTools.fixture-army-boom': { levels: ['L3'], reason: 'L3 stages its scene boom and owns admission and bystander clearance before closing.' },
  'src/levels/L10/labApi.ts:LevelTools.scene-fixture-camera': { levels: ['L10'], reason: 'L10 applies production follow framing for its finale and pursuer scene fixtures.' },
  'src/levels/L10/labApi.ts:LevelTools.scene-fixture-campaign': { levels: ['L10'], reason: 'L10 updates the campaign overlay during its finale fixture frames.' },
  'src/levels/L2/labApi.ts:LevelTools.truck-ride-remaining': { levels: ['L2'], reason: 'L2 reports remaining authored ride distance from its owned truck driver state.' },
  'src/levels/L10/labApi.ts:LevelTools.scene-mega-sample': { levels: ['L10'], reason: 'L10 samples pursuit movement and residency for the scene probe.' },
  'src/levels/L10/labApi.ts:LevelTools.scene-mega-report': { levels: ['L10'], reason: 'L10 formats pursuit measurements and snapshots for scene reports.' },
  'src/levels/L10/labApi.ts:LevelTools.scene-mega-reference': { levels: ['L10'], reason: 'L10 owns temporary pursuit actor models used by reference captures.' },
  'src/levels/L10/labApi.ts:LevelTools.cure-controller': {
    levels: ['L10'],
    reason: 'L10 provides cure-controller through the shared development tool registry.',
  },
  'src/levels/L10/labApi.ts:LevelTools.cure-district': {
    levels: ['L10'],
    reason: 'L10 provides cure-district through the shared development tool registry.',
  },
  'src/levels/L10/labApi.ts:LevelTools.cure-encounter-slots': {
    levels: ['L10'],
    reason: 'L10 provides cure-encounter-slots through the shared development tool registry.',
  },
  'src/levels/L10/labApi.ts:LevelTools.cure-encounter-spot': {
    levels: ['L10'],
    reason: 'L10 provides cure-encounter-spot through the shared development tool registry.',
  },
  'src/levels/L10/labApi.ts:LevelTools.cure-encounters': {
    levels: ['L10'],
    reason: 'L10 provides cure-encounters through the shared development tool registry.',
  },
  'src/levels/L10/labApi.ts:LevelTools.cure-mission': {
    levels: ['L10'],
    reason: 'L10 provides cure-mission through the shared development tool registry.',
  },
  'src/levels/L10/labApi.ts:LevelTools.cure-pursuit-route': {
    levels: ['L10'],
    reason: 'L10 provides cure-pursuit-route through the shared development tool registry.',
  },
  'src/levels/L10/labApi.ts:LevelTools.cure-reached': {
    levels: ['L10'],
    reason: 'L10 provides cure-reached through the shared development tool registry.',
  },
  'src/levels/L10/labApi.ts:LevelTools.cure-scene-ids': {
    levels: ['L10'],
    reason: 'L10 provides cure-scene-ids through the shared development tool registry.',
  },
  'src/levels/L10/labApi.ts:LevelTools.fixture-finale': {
    levels: ['L10'],
    reason: 'L10 provides fixture-finale through the shared development tool registry.',
  },
  'src/levels/L2/labApi.ts:LevelTools.fixture-rescue': {
    levels: ['L2'],
    reason: 'L2 provides fixture-rescue through the shared development tool registry.',
  },
  'src/levels/L2/labApi.ts:LevelTools.rescue-controller': {
    levels: ['L2'],
    reason: 'L2 provides rescue-controller through the shared development tool registry.',
  },
  'src/levels/L2/labApi.ts:LevelTools.rescue-truck-path': {
    levels: ['L2'],
    reason: 'L2 provides rescue-truck-path through the shared development tool registry.',
  },
  'src/levels/L2/labApi.ts:LevelTools.truck-body-overlap': {
    levels: ['L2'],
    reason: 'L2 provides truck-body-overlap through the shared development tool registry.',
  },
  'src/levels/L2/labApi.ts:LevelTools.truck-drive': {
    levels: ['L2'],
    reason: 'L2 provides truck-drive through the shared development tool registry.',
  },
  'src/levels/L2/labApi.ts:LevelTools.truck-pose': {
    levels: ['L2'],
    reason: 'L2 provides truck-pose through the shared development tool registry.',
  },
  'src/levels/L2/labApi.ts:LevelTools.truck-ride-install': {
    levels: ['L2'],
    reason: 'L2 provides truck-ride-install through the shared development tool registry.',
  },
  'src/levels/L2/labApi.ts:LevelTools.truck-ride-pose': {
    levels: ['L2'],
    reason: 'L2 provides truck-ride-pose through the shared development tool registry.',
  },
  'src/levels/L2/labApi.ts:LevelTools.truck-wall-overlap': {
    levels: ['L2'],
    reason: 'L2 provides truck-wall-overlap through the shared development tool registry.',
  },
  'src/levels/L3/labApi.ts:LevelTools.army-boom': {
    levels: ['L3'],
    reason: 'L3 provides army-boom through the shared development tool registry.',
  },
  'src/levels/L3/labApi.ts:LevelTools.collapse-anchors': {
    levels: ['L3'],
    reason: 'L3 provides collapse-anchors through the shared development tool registry.',
  },
  'src/levels/L3/labApi.ts:LevelTools.collapse-collision': {
    levels: ['L3'],
    reason: 'L3 provides collapse-collision through the shared development tool registry.',
  },
  'src/levels/L3/labApi.ts:LevelTools.fixture-rendezvous': {
    levels: ['L3'],
    reason: 'L3 provides fixture-rendezvous through the shared development tool registry.',
  },
  'src/levels/L4/labApi.ts:LevelTools.convoy-footprint': {
    levels: ['L4'],
    reason: 'L4 provides convoy-footprint through the shared development tool registry.',
  },
  'src/levels/L4/labApi.ts:LevelTools.convoy-overlap-sample': {
    levels: ['L4'],
    reason: 'L4 provides convoy-overlap-sample through the shared development tool registry.',
  },
  'src/levels/L4/labApi.ts:LevelTools.convoy-overlaps': {
    levels: ['L4'],
    reason: 'L4 provides convoy-overlaps through the shared development tool registry.',
  },
  'src/levels/L4/labApi.ts:LevelTools.fixture-convoy': {
    levels: ['L4'],
    reason: 'L4 provides fixture-convoy through the shared development tool registry.',
  },
  'src/levels/L5/labApi.ts:LevelTools.fair-controller': {
    levels: ['L5'],
    reason: 'L5 provides fair-controller through the shared development tool registry.',
  },
  'src/levels/L5/labApi.ts:LevelTools.fixture-aftermath': {
    levels: ['L5'],
    reason: 'L5 provides fixture-aftermath through the shared development tool registry.',
  },
  'src/levels/L5/labApi.ts:LevelTools.scene-shutter-pose': {
    levels: ['L5'],
    reason: 'L5 provides scene-shutter-pose through the shared development tool registry.',
  },
  'src/levels/L6/labApi.ts:LevelTools.fixture-subway': {
    levels: ['L6'],
    reason: 'L6 provides fixture-subway through the shared development tool registry.',
  },
  'src/levels/L6/labApi.ts:LevelTools.twist-accents': {
    levels: ['L6'],
    reason: 'L6 provides twist-accents through the shared development tool registry.',
  },
  'src/levels/L7/labApi.ts:LevelTools.fixture-night-group': {
    levels: ['L7'],
    reason: 'L7 provides fixture-night-group through the shared development tool registry.',
  },
  'src/levels/L7/labApi.ts:LevelTools.night-departure': {
    levels: ['L7'],
    reason: 'L7 provides night-departure through the shared development tool registry.',
  },
  'src/levels/L7/labApi.ts:LevelTools.night-departure-service': {
    levels: ['L7'],
    reason: 'L7 provides night-departure-service through the shared development tool registry.',
  },
  'src/levels/L7/labApi.ts:LevelTools.night-encounters': {
    levels: ['L7'],
    reason: 'L7 provides night-encounters through the shared development tool registry.',
  },
  'src/levels/L7/labApi.ts:LevelTools.night-services': {
    levels: ['L7'],
    reason: 'L7 provides night-services through the shared development tool registry.',
  },
  'src/levels/L9/labApi.ts:LevelTools.crossing-controller': {
    levels: ['L9'],
    reason: 'L9 provides crossing-controller through the shared development tool registry.',
  },
  'src/levels/L9/labApi.ts:LevelTools.crossing-mission': {
    levels: ['L9'],
    reason: 'L9 provides crossing-mission through the shared development tool registry.',
  },
  'src/levels/L9/labApi.ts:LevelTools.crossing-scene-ids': {
    levels: ['L9'],
    reason: 'L9 provides crossing-scene-ids through the shared development tool registry.',
  },
  'src/levels/L9/labApi.ts:LevelTools.fixture-crossing': {
    levels: ['L9'],
    reason: 'L9 provides fixture-crossing through the shared development tool registry.',
  },
  'src/levels/L9/labApi.ts:LevelTools.vehicle-durability': {
    levels: ['L9'],
    reason: 'L9 provides vehicle-durability through the shared development tool registry.',
  },
  'src/sim/level/labFixture.ts:LabEncounterHost.id': { levels: ['L10'], reason: 'L10 interprets its authored encounter scene field before shared actor staging invokes the encounter host.' },
  'src/sim/level/labFixture.ts:LabEncounterHost.actors': {
    levels: ['L10'],
    reason: 'L10 supplies LabEncounterHost.actors: The scene actors this encounter appends (empty for an unknown id).',
  },
  'src/sim/level/labFixture.ts:LabEncounterHost.place': {
    levels: ['L10'],
    reason: 'L10 supplies LabEncounterHost.place: A clear spawn point near the authored slot (null when none).',
  },
  'src/sim/level/labFixture.ts:LabEncounterHost.spawned': {
    levels: ['L10'],
    reason: 'L10 supplies LabEncounterHost.spawned: State a freshly spawned encounter actor starts in.',
  },
  'src/sim/level/labFixture.ts:LevelTools.scene-cure-sample': {
    levels: ['L10'],
    reason: 'L10 provides scene-cure-sample through the shared development tool registry.',
  },
  'src/sim/level/labFixture.ts:LevelTools.scene-encounter': {
    levels: ['L10'],
    reason: 'L10 provides scene-encounter through the shared development tool registry.',
  },
  'src/sim/level/performanceFixture.ts:LevelTools.performance-default': {
    levels: ['L1'],
    reason: 'L1 provides performance-default through the shared development tool registry.',
  },
  'src/sim/locomotion/KinematicController.ts:KinematicController.movementMask': {
    levels: ['L6'],
    reason:
      'L6 supplies KinematicController.movementMask: Confined authored floors also bound keyboard/joystick motion, including crowd push.',
  },
  'src/sim/missions/levelShell.ts:LevelShell.prefetchNextEarly': {
    levels: ['L2'],
    reason:
      "L2 supplies LevelShell.prefetchNextEarly: The next level's assets start warming before this level's finish (a long ride with spare bandwidth).",
  },
  'src/sim/missions/levelShell.ts:LevelShell.takeHandOver': {
    levels: ['L7'],
    reason:
      "L7 supplies LevelShell.takeHandOver: True once when the level's ending hands over to the next level directly (no result screen); the level marks it consumed.",
  },
  'src/sim/missions/levelShell.ts:LevelShell.touchInteract': {
    levels: ['L9'],
    reason:
      'L9 supplies LevelShell.touchInteract: The level offers the interact action outside the shared interactables (a vehicle repair): shows the touch button.',
  },
  'src/sim/missions/levelShell.ts:LevelShell.warmup': {
    levels: ['L4'],
    reason:
      'L4 supplies LevelShell.warmup: Warm-up run once per page behind the loading card (JIT warm-up of a cold set piece in a scratch world).',
  },
  'src/sim/npc/types.ts:AllyState.arenaWait': {
    levels: ['L8'],
    reason: 'L8 supplies AllyState.arenaWait: Cage wait ownership, so the survivor group resumes its previous order on clear.',
  },
  'src/sim/steering/steer.ts:SteerOptions.move': {
    levels: ['L10'],
    reason: "L10 supplies SteerOptions.move: The body's motor: apply velocity (m/s).",
  },
  'src/sim/vehicles/Boarding.ts:BoardingOrder.onAboard': {
    levels: ['L9'],
    reason: "L9 supplies BoardingOrder.onAboard: Called once a member is aboard (the level's own receipt).",
  },
  'src/sim/vehicles/Boarding.ts:BoardingOrder.via': {
    levels: ['L9'],
    reason:
      'L9 supplies BoardingOrder.via: An authored waypoint on the walk-in (a detour round a closed gate); the spot itself when none applies.',
  },
  'src/data/lights.ts:LightAnchor.powerGroup': { levels: ['L10'], reason: 'L10 binds authored light anchors to its finale power circuit.' },
  'src/sim/level/levelRules.ts:LevelRules.allies.finishAreas': {
    levels: ['L4'],
    reason: 'L4 identifies the authored areas where armed allies may finish recovering Alphas.',
  },
  'src/sim/level/levelRules.ts:LevelRules.civilians.noiseEvents': {
    levels: ['L1'],
    reason: 'L1 selects the common world events that alert its morning civilian population.',
  },
  'src/sim/level/levelRules.ts:LevelRules.infected.nativeContactArchetypes': {
    levels: ['L4'],
    reason: 'L4 selects its native attackers for the common contact hold and conversion operation.',
  },
  'src/data/barricades.ts:BarricadeTraits.render.skip': {
    levels: ['L4'],
    reason: 'The L4 wire wall is drawn by its own perimeter view.',
  },
  'src/data/barricades.ts:BarricadeTraitOverrides.render': {
    levels: ['L4'],
    reason: 'L4 partially overrides render traits while retaining the ordinary asset and visibility defaults.',
  },
  'src/data/barricades.ts:BarricadeTraits.vault.climbers': {
    levels: ['L4'],
    reason: 'The L4 wire-wall archetype names the infected archetypes that can vault it.',
  },
  'src/data/barricades.ts:BarricadeTraits.vault.maxHeight': {
    levels: ['L4'],
    reason: 'The L4 wire-wall archetype supplies the height its climbers can vault.',
  },

  'src/sim/missions/types.ts:LevelResults.escapedSurvivors': { levels: ['L6', 'L7', 'L8'], reason: 'L6 through L8 report the escaped survivor group as neutral campaign result data; forward completion records that group once for the next level.' },
  'src/sim/missions/types.ts:MissionDef.gates.open': {
    levels: ['L5'],
    reason: 'L5 supplies its authored initial gate state while assembling the mission.',
  },
  'src/sim/missions/types.ts:ObjectiveDef.fail.trigger': {
    levels: ['L8'],
    reason: 'L8 supplies the failure trigger of its authored arena objectives.',
  },
  'src/sim/missions/types.ts:ObjectiveDef.fail.reason': {
    levels: ['L8'],
    reason: 'L8 supplies the failure reason of its authored arena objectives.',
  },
  'src/sim/missions/types.ts:GuaranteedWeapon.at': {
    levels: ['L5'],
    reason: 'L5 hands its cellar shotgun over when the look-out step starts rather than when it completes.',
  },
  'src/sim/missions/types.ts:GuaranteedWeapon.line': {
    levels: ['L5'],
    reason: 'L5 names the dialogue line shown when its cellar shotgun is handed over instead of picked up.',
  },
  'src/sim/missions/types.ts:ObjectiveDef.optional': {
    levels: ['L2'],
    reason: 'L2 marks its authored optional rescue objectives for shared result bookkeeping.',
  },
  'src/sim/missions/types.ts:ObjectiveDef.ring': {
    levels: ['L2'],
    reason: 'L2 supplies the ring presentation of its authored rescue objectives.',
  },
  'src/sim/npc/Civilians.ts:CivilianSpawnOptions.enclosureAnimal': {
    levels: ['L8'],
    reason: 'L8 admits its authored enclosure animals through the common civilian actor factory.',
  },
  'src/sim/npc/types.ts:AllyState.cover': { levels: ['L3'], reason: 'L3 stages its authored allied gun positions in the shared cover state.' },
  'src/sim/npc/types.ts:AllyState.forceClip': {
    levels: ['L2'],
    reason: 'L2 supplies the authored crew animation during the fire-engine drive.',
  },
  'src/sim/npc/types.ts:AllyState.forceUntil': {
    levels: ['L2'],
    reason: 'L2 supplies the deadline of its authored crew animation during the fire-engine drive.',
  },
  'src/sim/npc/types.ts:AllyState.melee': { levels: ['L4'], reason: 'L4 controls melee eligibility for its authored convoy allies.' },
  'src/sim/npc/types.ts:AllyState.radar': { levels: ['L4'], reason: 'L4 marks squad Bravo for the shared radar ally dots.' },
  'src/content/assets/destructionModel.ts:DestructionPolicy.bossBreakable': {
    levels: ['L8', 'L10'],
    reason: 'L8 and L10 permit their arena bosses to break authored encounter obstacles such as the finale perimeter wall.',
  },
  'src/data/minigun.ts:GunPlacement.shielded': {
    levels: ['L10'],
    reason: 'L10 supplies the protective shield on its authored mounted-gun emplacement.',
  },
  'src/data/survivor.ts:SurvivorState.knockdown.pinned': {
    levels: ['L8'],
    reason: 'L8 pins the courier in its authored arena grab until the encounter releases her.',
  },
  'src/sim/destruction/Destruction.ts:DestructionObject.protected': {
    levels: ['L8', 'L10'],
    reason: 'L8 and L10 control protection of their authored arena obstacles during encounter progression.',
  },
  'src/sim/district/continuity.ts:TownAftermath.props': {
    levels: ['L1'],
    reason: 'L1 records its authored prop aftermath for later campaign district reconstruction.',
  },
  'src/sim/district/loader.ts:ScenarioDefinition.walls.navBlocker': {
    levels: ['L3'],
    reason: 'L3 supplies authored route-blocking wall records for its checkpoint geometry.',
  },
  'src/sim/missions/levelShell.ts:LevelShell.heavyLoad': {
    levels: ['L8'],
    reason: 'L8 requests heavy-load staging while the preceding level remains on screen.',
  },
  'src/sim/missions/story.ts:StoryShot.ending': { levels: ['L7'], reason: 'L7 marks its authored departure shot as the mission ending.' },
  'src/sim/missions/types.ts:CinematicDef.followsCourier': {
    levels: ['L6'],
    reason: 'L6 keeps its authored underground cinematic target following the courier.',
  },
  'src/sim/outbreak/HouseEmergence.ts:HouseEmergence.finishRoute': {
    levels: ['L10'],
    reason: 'L10 requires its long authored emergence route to finish before ordinary AI takes over.',
  },
  'src/sim/progression/Campaign.ts:CampaignSave.levelResume': {
    levels: ['L10'],
    reason: 'L10 publishes its live resume record through its authored campaign resume codec.',
  },
  'src/sim/progression/Campaign.ts:CampaignSave.pending': {
    levels: ['L9'],
    reason: 'L9 clears pending rewards when committing its scripted campaign handover.',
  },
  'src/sim/progression/Campaign.ts:CampaignSave.world.infectionCleared': {
    levels: ['L10'],
    reason: 'L10 records the released cure and ending progress for shared campaign continuity and presentation.',
  },
  'src/sim/root/SimWorld.ts:SimWorld.storyLock.scripted': {
    levels: ['L4'],
    reason: 'L4 walks her the last steps to the supply counter while the quartermaster hands her the gun.',
  },
  'src/sim/root/SimWorld.ts:SimWorld.systems.combat': {
    levels: ['L1'],
    reason: 'L1 installs the ordinary combat service when building its standalone night-street performance fixture.',
  },
  'src/sim/root/SimWorld.ts:SimWorld.systems.infected': {
    levels: ['L1'],
    reason: 'L1 installs the ordinary infected service when building its standalone night-street performance fixture.',
  },
  'src/sim/ai/infected/InfectedSystem.ts:AuthoredOrder.holdsFocus': {
    levels: ['L8'],
    reason: 'L8 holds encounter attackers on their authored target during the approach.',
  },
  'src/sim/ai/infected/InfectedSystem.ts:AuthoredOrder.nextLeg': {
    levels: ['L8'],
    reason: 'L8 supplies the next waypoint of its authored animal approach order.',
  },
  'src/sim/ai/types.ts:InfectedSpawn.encounterRegion': {
    levels: ['L10'],
    reason: 'L10 supplies the encounter-region identity for its authored finale spawns.',
  },
  'src/sim/ai/types.ts:InfectedSpawn.offNav': {
    levels: ['L9', 'L10'],
    reason: 'L9 admits its authored crossing attackers outside ordinary navigation bounds.',
  },
  'src/sim/ai/types.ts:InfectedSpawn.pack': {
    levels: ['L7'],
    reason: 'L7 supplies the authored pack identity used to group its evacuation pursuit actors.',
  },
  'src/sim/ai/types.ts:InfectedSpawn.perched': {
    levels: ['L10'],
    reason: 'L10 stages authored infected in the perched state before their attack begins.',
  },
  'src/sim/combat/Damage.ts:DamageEvent.knockdown': {
    levels: ['L2', 'L10'],
    reason: 'L2 requests a knockdown when its authored fire-engine drive hits an actor.',
  },
  'src/sim/combat/Damage.ts:DamageEvent.permanent': {
    levels: ['L8', 'L9', 'L10'],
    reason: 'L8 requests permanent lethal damage for its authored arena attack; the L9 train smashes infected for good.',
  },
  'src/sim/world/SolidGeometry.ts:SolidBox.holdsBodies': {
    levels: ['L3'],
    reason: 'L3 keeps the people shot against its shut street gate on the street side: they press on a thin barrier with no room to fall behind them.',
  },
  'src/sim/followers/types.ts:BandPlan.ingress': {
    levels: ['L5'],
    reason: 'L5 routes a following survivor through its authored shelter entry before ordinary cover reactions.',
  },
  'src/sim/followers/types.ts:CompanionFollow.shoulder': {
    levels: ['L8'],
    reason: 'L8 supplies the escort shoulder spot beside the moving courier.',
  },
  'src/sim/followers/types.ts:CompanionFollow.threshold': {
    levels: ['L10'],
    reason: 'L10 directs the companion through its hangar threshold before returning to ordinary follow.',
  },
  'src/sim/followers/types.ts:FollowPlan.aroundCourier': {
    levels: ['L6'],
    reason: 'L6 asks its group to step around the stationary courier while she operates a gate.',
  },
  'src/sim/followers/types.ts:FollowPlan.band': {
    levels: ['L5'],
    reason: 'L5 supplies its authored survivor band while escorting the neighbourhood group.',
  },
  'src/sim/followers/types.ts:FollowPlan.fallback': {
    levels: ['L6'],
    reason: 'L6 supplies an alternate follower slot when the authored room route has no path.',
  },
  'src/sim/followers/types.ts:FollowPlan.offGrid': {
    levels: ['L6'],
    reason: 'L6 removes its out-of-play followers from the shared spatial index.',
  },
  'src/sim/followers/types.ts:FollowPlan.unjam': {
    levels: ['L8'],
    reason: 'L8 asks the shared escape solver to nudge separated followers after a stalled approach.',
  },
  'src/sim/followers/types.ts:FormationPlan.regroup': {
    levels: ['L8'],
    reason: 'L8 supplies a short regroup slot for followers beyond its authored separation distance.',
  },
  'src/sim/followers/types.ts:FormationPlan.walkedHeading': {
    levels: ['L7'],
    reason: 'L7 aligns its evacuation formation with the walked trail when the courier is slow.',
  },
  'src/sim/followers/types.ts:PaceRule.courier': {
    levels: ['L8'],
    reason: 'L8 caps its formation pace against the nearby moving courier using its authored distance bands.',
  },
  'src/sim/followers/types.ts:TrailFormation.centreFallback': {
    levels: ['L7'],
    reason: 'L7 falls back to the trail centre when a side-slot approach is blocked.',
  },
  'src/sim/followers/types.ts:TrailFormation.natural': {
    levels: ['L7', 'L8'],
    reason: 'L7 supplies loosened evacuation slots and L8 supplies unloosened slots to the shared trail formation.',
  },
  'src/sim/level/worldFlags.ts:PopulationPolicy.downedExcluded': {
    levels: ['L4'],
    reason: 'L4 excludes downed actors from its convoy population-policy count.',
  },
  'src/sim/locomotion/walk.ts:WalkPolicy.routed': {
    levels: ['L8'],
    reason: 'L8 requests routed walking while an authored animal encounter follows its approach path.',
  },
  'src/sim/vehicles/Boarding.ts:BoardingWalk.admit': {
    levels: ['L2'],
    reason: 'L2 controls when its crew may leave the boarding queue and enter the fire engine.',
  },
  'src/sim/vehicles/Boarding.ts:BoardingWalk.fallback': {
    levels: ['L9'],
    reason: 'L9 requests the reachable-spot fallback walk for its evacuation boarding.',
  },
  'src/content/districts/types.ts:Aabb.navOnly': {
    levels: ['L3'],
    reason: 'L3 supplies route-only boundaries that do not stop the courier physics body.',
  },
  'src/content/districts/types.ts:DistrictLayout.walkable': {
    levels: ['L6'],
    reason: 'L6 excludes the sealed pockets behind its solid station shell from the walk grid and spawn placement.',
  },
  'src/content/districts/types.ts:DistrictLayout.walkable.excluded': {
    levels: ['L6'],
    reason: 'L6 adds the undrawn pockets behind its station back wall and beside its hall as excluded walk-grid polygons.',
  },
  'src/content/districts/types.ts:Placement.boomOpen': {
    levels: ['L3'],
    reason: 'L3 raises its checkpoint boom while the mission owns the dynamic arm blocker.',
  },
  'src/content/districts/types.ts:Placement.decor': {
    levels: ['L10'],
    reason: 'L10 marks its authored dressing as render-only decor with no collision or navigation footprint.',
  },
  'src/content/districts/types.ts:Placement.decorLights': {
    levels: ['L10'],
    reason: 'L10 renders dressing lights without creating simulation lamps or affecting infected sight.',
  },
  'src/content/districts/types.ts:Placement.decorSolid': {
    levels: ['L10'],
    reason: 'L10 retains courier collision on its authored decor while excluding crowd navigation blockers.',
  },
  'src/content/districts/types.ts:Placement.highOnly': {
    levels: ['L10'],
    reason: 'L10 omits its optional loose dressing from the low-quality view.',
  },
  'src/content/districts/types.ts:Placement.l10Solid': {
    levels: ['L10'],
    reason: 'L10 supplies solid recovery for authored props whose look collision record is missing.',
  },
  'src/content/districts/types.ts:StaticCollider.walkable': {
    levels: ['L3'],
    reason: 'L3 marks its low checkpoint paving as walkable support instead of a planar obstacle.',
  },
  'src/sim/level/labFixture.ts:LabLayoutRules.compositionId': {
    levels: ['L1'],
    reason: 'L1 stages its performance crop against its authored composition.',
  },
  'src/sim/level/labFixture.ts:LabLayoutRules.preserveLights': {
    levels: ['L6'],
    reason: 'L6 retains its authored lighting arrangement when staging its underground Scene Lab crop.',
  },
  'src/sim/level/labFixture.ts:LabLayoutRules.protectedLights': {
    levels: ['L3'],
    reason: 'L3 preserves its authored checkpoint light assets and rail joints in Scene Lab crops.',
  },
  'src/sim/level/labFixture.ts:LabLayoutRules.roomDistricts': {
    levels: ['L6'],
    reason: 'L6 identifies the underground room districts included in its Scene Lab crop.',
  },
  'src/sim/level/labFixture.ts:LabLayoutRules.sourceLights': {
    levels: ['L6'],
    reason: 'L6 requests the authored source lights when staging its underground Scene Lab crop.',
  },
  'src/sim/level/performanceFixture.ts:PerformanceFixture.anchor': {
    levels: ['L6'],
    reason: 'L6 selects the authored anchor used to stage its performance fixture.',
  },
  'src/sim/level/performanceFixture.ts:PerformanceFixture.preservePose': {
    levels: ['L5'],
    reason: 'L5 keeps the authored courier pose while installing its performance fixture.',
  },
  'src/sim/level/performanceFixture.ts:PerformanceFixture.stress': {
    levels: ['L1'],
    reason: 'L1 requests the dense stress arrangement for its performance fixture.',
  },
  'src/sim/vehicles/Boarding.ts:BoardingConfig.fallback': {
    levels: ['L9'],
    reason: 'L9 requests the authored fallback walk to the nearest reachable boarding spot.',
  },
  'src/sim/vehicles/Boarding.ts:BoardingConfig.idleTicks': {
    levels: ['L8'],
    reason: 'L8 requests recovery when nobody has boarded during its authored idle window.',
  },
  'src/sim/vehicles/types.ts:Car.crashAt': {
    levels: ['L9'],
    reason: 'The crossing records the APC crash point during its authored collision response.',
  },
  'src/sim/level/level.ts:LevelInfectedHooks.senses': {
    levels: ['L4', 'L5'],
    reason: 'L4 senses nearby or firing soldiers after its siren; L5 supplies neighbourhood hearing and tracking through its declared infected-senses hooks.',
  },
  'src/sim/level/level.ts:FollowerDefence.group': {
    levels: ['L6'],
    reason: 'L6 directs uncollected followers to the moving subway leader while they regroup.',
  },
  'src/sim/level/level.ts:FollowerDefence.straggler': {
    levels: ['L6'],
    reason: 'L6 marks its injured straggler so follower defence keeps that actor with its protector.',
  },
  'src/sim/level/level.ts:LevelCarryIn.carriedCompanion': {
    levels: ['L8'],
    reason: 'L8 restores the companion handed over in the evacuation campaign result.',
  },
  'src/sim/level/level.ts:LevelInteraction.step': {
    levels: ['L10'],
    reason: 'L10 identifies the mission step for its authored console-hold interaction.',
  },
  'src/sim/level/level.ts:LevelInteraction.trigger': {
    levels: ['L10'],
    reason: 'L10 supplies the trigger for its authored console-hold interaction.',
  },
  'src/sim/level/level.ts:LevelInteraction.ring': {
    levels: ['L10'],
    reason: 'L10 supplies the ring presentation for its authored console-hold interaction.',
  },
} as const;
