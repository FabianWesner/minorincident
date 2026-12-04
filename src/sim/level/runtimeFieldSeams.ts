/**
 * Exact owners of package-supplied runtime records read by shared code. This table is the runtime-field section of
 * levelSeams; the architecture guard independently discovers and checks every listed owner. Only non-contract records
 * belong here: a LevelController or LevelCampaign member and its sub-members are declared in `controllerContracts`
 * (seams.ts), never split into this file.
 */
export const runtimeFieldSeams = {
  'src/sim/ai/infected/infectedPolicy.ts:InfectedPolicyReply.claim': { levels: [10], reason: 'L10 claims the current actor lifecycle or separation decision through its concern hook.' },
  'src/sim/ai/infected/infectedPolicy.ts:InfectedPolicyReply.result': { levels: [10], reason: 'L10 supplies special admission and projectile-contact outcomes through its named concern hooks.' },
  'src/sim/ai/infected/infectedPolicy.ts:InfectedPolicyReply.shift': { levels: [10], reason: 'L10 supplies its resolved pursuit displacement through the separation concern hook.' },
  'src/sim/ai/infected/infectedPolicy.ts:InfectedPolicyReply.pickup': { levels: [10], reason: 'L10 supplies a physical projectile pickup through the projectile concern hook.' },
  'src/sim/combat/Damage.ts:DamageEvent.part': { levels: [10], reason: 'L10 clears ordinary limb targeting in the adjusted pursuit interruption hit.' },
  'src/sim/combat/damagePolicy.ts:DamagePolicyReply.hit': { levels: [10], reason: 'L10 supplies the adjusted hit through the declared admission or interruption concern.' },
  'src/sim/combat/damagePolicy.ts:DamagePolicyReply.stagger': { levels: [10], reason: 'L10 supplies actual remaining pursuit stagger through the declared response concern.' },
  'src/sim/combat/damagePolicy.ts:DamagePolicyReply.claim': { levels: [10], reason: 'L10 claims the current decision through its declared Damage concern hook.' },
  'src/sim/ai/types.ts:InfectedState.alphaType': { levels: [9, 10], reason: 'L9 clears its staged model subtype and L10 clears its pursuit subtype; both own their move scheduling after ordinary spawn.' },
  'src/data/infected.ts:AlphaMoveBand.above': { levels: [10], reason: 'L10 supplies the exclusive lower distance for its charge band to common Alpha range arithmetic.' },
  'src/data/infected.ts:AlphaMoveBand.min': { levels: [10], reason: 'L10 supplies the minimum distance for its pounce band to common Alpha range arithmetic.' },
  'src/data/infected.ts:AlphaMoveBand.max': { levels: [10], reason: 'L10 supplies maximum charge, grab and pounce distances to common Alpha range arithmetic.' },
  'src/sim/root/SimWorld.ts:SimWorld.level': { levels: [9, 10], reason: 'L9 and L10 bind owned vehicle or actor presentation in synthetic fixtures while preserving simulation rules and hooks.' },
  'src/sim/ai/types.ts:InfectedState.cooldown': { levels: [9, 10], reason: 'L9 supplies boarding grace and L10 resets its scripted pursuit phase attack deadline.' },
  'src/data/survivor.ts:SurvivorState.knockdown': { levels: [9, 10], reason: 'L9 resets crash knockdown and L10 applies its authored grab hold.' },
  'src/data/survivor.ts:SurvivorState.knockdown.started': { levels: [10], reason: 'L10 records the beginning of its grab hold.' },
  'src/data/survivor.ts:SurvivorState.knockdown.until': { levels: [10], reason: 'L10 records the release deadline of its grab hold.' },
  'src/sim/ai/types.ts:InfectedSpecialAttack.grabReleaseTick': { levels: [10], reason: 'L10 owns the release deadline of its pursuit grab.' },
  'src/sim/ai/types.ts:InfectedSpecialAttack.grabbedId': { levels: [10], reason: 'L10 owns the actor held by its pursuit grab.' },
  'src/sim/ai/types.ts:InfectedSpecialAttack.obstructionUntil': { levels: [10], reason: 'L10 owns its pursuit charge wall-impact recovery deadline.' },

  'src/core/MotionResponse.ts:MotionResponse.ax': { levels: [5, 10], reason: 'Authored recovery and coarse-to-detailed pursuit reset ordinary movement acceleration.' },
  'src/core/MotionResponse.ts:MotionResponse.az': { levels: [5, 10], reason: 'Authored recovery and coarse-to-detailed pursuit reset ordinary movement acceleration.' },
  'src/levels/L10/mega/pursuitTypes.ts:MegaPursuitState.mode': { levels: [10], reason: 'L10 owns pursuit phase transitions.' },
  'src/levels/L10/mega/pursuitTypes.ts:MegaPursuitState.stuck': { levels: [10], reason: 'L10 owns pursuit recovery state.' },
  'src/levels/L10/mega/pursuitTypes.ts:MegaPursuitState.stuck.level': { levels: [10], reason: 'L10 owns pursuit recovery escalation.' },
  'src/sim/level/level.ts:LevelWorldServices.dispose': { levels: [10], reason: 'L10 releases its world-owned pursuit when the world resets.' },
  'src/sim/nav/NavGrid.ts:NavGrid.mask': { levels: [10], reason: 'L10 supplies the resident-area mask for its bounded pursuit grid.' },
  'src/sim/steering/steer.ts:SteerOptions.stall': { levels: [10], reason: 'L10 replaces shared steering stall handling with its owned pursuit escalation.' },

  'src/sim/world/types.ts:EntitySnapshot.hidden': {
    levels: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    reason: 'Every package supplies actor visibility state to the common actor lifecycle; these are individually verified writers.',
  },
  'src/sim/world/types.ts:EntitySnapshot.emerging': {
    levels: [8, 9, 10],
    reason: 'L8, L9 and L10 stage authored actor emergence before normal movement begins.',
  },
  'src/sim/vehicles/types.ts:VehicleState.braking': {
    levels: [2, 8],
    reason: 'L2 and L8 initialize authored vehicle motion through the common braking state.',
  },
  'src/sim/outbreak/Outbreak.ts:PedestrianOptions.child': {
    levels: [2, 8],
    reason: 'L2 and L8 author child civilians through the common pedestrian factory.',
  },
  'src/sim/npc/types.ts:Civilian.eyesGlow': {
    levels: [2, 10],
    reason: 'L2 stages infected cast eyes; L10 supplies its cured actor appearance.',
  },
  'src/sim/npc/types.ts:Civilian.adult': {
    levels: [2, 10],
    reason: 'L2 and L10 supply adult or child cast identity to the common civilian actor record.',
  },
  'src/sim/level/worldFlags.ts:PopulationPolicy.strict': {
    levels: [1, 2, 3, 4, 5, 6, 7, 8, 10],
    reason: 'These controllers supply strict population admission independently of their ordinary cap arithmetic.',
  },
  'src/sim/level/level.ts:FollowerDefence.column': {
    levels: [6, 7],
    reason: 'L6 enables the authored moving-column defence; L7 explicitly supplies ordinary individual defence.',
  },
  'src/sim/interact/Interactables.ts:Interactable.enabled': {
    levels: [4, 6, 10],
    reason: 'L4, L6 and L10 control availability of their authored mission interactions.',
  },
  'src/sim/followers/types.ts:FormationPlan.natural': {
    levels: [7, 8],
    reason: 'L7 and L8 supply their trail and encounter formation spacing modes.',
  },
  'src/sim/followers/motionStrategy.ts:FollowerTravelStrategy.plan.routed': {
    levels: [3],
    reason: 'L3 selects routed travel for its authored allied column.',
  },
  'src/sim/ai/types.ts:InfectedState.hidden': {
    levels: [9, 10],
    reason: 'L9 and L10 stage authored attackers outside active perception before their encounter admits them.',
  },
  'src/sim/ai/Search.ts:SearchPlan.completeApproach': {
    levels: [3, 4],
    reason: 'L3 and L4 require authored attackers to finish their approach before ordinary search takes over.',
  },
  'src/sim/ai/Search.ts:HumanBrain.hasGoal': {
    levels: [1, 4, 10],
    reason: 'Authored navigation goal readiness uses the common search state; L1, L4 and L10 initialize or reset it.',
  },
  'src/levels/L9/durability.ts:VehicleState.floor': {
    levels: [9],
    reason: 'L9 supplies its crossing vehicle floor-contact state through the shared durability policy.',
  },
  'src/content/districts/types.ts:DistrictGameplay.retuneLight': {
    levels: [10],
    reason:
      "L10 supplies DistrictGameplay.retuneLight: The district's retune of an authored light anchor of a placement without its own `lightAnchor` (src/data/placedLights.ts).",
  },
  'src/levels/L1/labApi.ts:LevelTools.door-route': {
    levels: [1],
    reason: 'L1 provides door-route through the shared development tool registry.',
  },
  'src/levels/L1/labApi.ts:LevelTools.door-route-at': {
    levels: [1],
    reason: 'L1 provides door-route-at through the shared development tool registry.',
  },
  'src/levels/L1/labApi.ts:LevelTools.door-route-length': {
    levels: [1],
    reason: 'L1 provides door-route-length through the shared development tool registry.',
  },
  'src/levels/L1/labApi.ts:LevelTools.fixture-depot': {
    levels: [1],
    reason: 'L1 provides fixture-depot through the shared development tool registry.',
  },
  'src/levels/L1/labApi.ts:LevelTools.outbreak-fixture': {
    levels: [1],
    reason: 'L1 provides outbreak-fixture through the shared development tool registry.',
  },
  'src/levels/L1/labApi.ts:LevelTools.sandbox-radio': {
    levels: [1],
    reason: 'L1 provides sandbox-radio through the shared development tool registry.',
  },
  'src/sim/ai/types.ts:InfectedState.model': { levels: [4, 10], reason: 'L4 preserves transformed actor appearance and L10 temporarily substitutes the reference-capture model.' },
  'src/levels/L3/labApi.ts:LevelTools.fixture-army-boom': { levels: [3], reason: 'L3 stages its scene boom and owns admission and bystander clearance before closing.' },
  'src/levels/L10/labApi.ts:LevelTools.scene-fixture-camera': { levels: [10], reason: 'L10 applies production follow framing for its finale and pursuer scene fixtures.' },
  'src/levels/L10/labApi.ts:LevelTools.scene-fixture-campaign': { levels: [10], reason: 'L10 updates the campaign overlay during its finale fixture frames.' },
  'src/levels/L2/labApi.ts:LevelTools.truck-ride-remaining': { levels: [2], reason: 'L2 reports remaining authored ride distance from its owned truck driver state.' },
  'src/levels/L10/labApi.ts:LevelTools.scene-mega-sample': { levels: [10], reason: 'L10 samples pursuit movement and residency for the scene probe.' },
  'src/levels/L10/labApi.ts:LevelTools.scene-mega-report': { levels: [10], reason: 'L10 formats pursuit measurements and snapshots for scene reports.' },
  'src/levels/L10/labApi.ts:LevelTools.scene-mega-reference': { levels: [10], reason: 'L10 owns temporary pursuit actor models used by reference captures.' },
  'src/levels/L10/labApi.ts:LevelTools.cure-controller': {
    levels: [10],
    reason: 'L10 provides cure-controller through the shared development tool registry.',
  },
  'src/levels/L10/labApi.ts:LevelTools.cure-district': {
    levels: [10],
    reason: 'L10 provides cure-district through the shared development tool registry.',
  },
  'src/levels/L10/labApi.ts:LevelTools.cure-encounter-slots': {
    levels: [10],
    reason: 'L10 provides cure-encounter-slots through the shared development tool registry.',
  },
  'src/levels/L10/labApi.ts:LevelTools.cure-encounter-spot': {
    levels: [10],
    reason: 'L10 provides cure-encounter-spot through the shared development tool registry.',
  },
  'src/levels/L10/labApi.ts:LevelTools.cure-encounters': {
    levels: [10],
    reason: 'L10 provides cure-encounters through the shared development tool registry.',
  },
  'src/levels/L10/labApi.ts:LevelTools.cure-mission': {
    levels: [10],
    reason: 'L10 provides cure-mission through the shared development tool registry.',
  },
  'src/levels/L10/labApi.ts:LevelTools.cure-pursuit-route': {
    levels: [10],
    reason: 'L10 provides cure-pursuit-route through the shared development tool registry.',
  },
  'src/levels/L10/labApi.ts:LevelTools.cure-reached': {
    levels: [10],
    reason: 'L10 provides cure-reached through the shared development tool registry.',
  },
  'src/levels/L10/labApi.ts:LevelTools.cure-scene-ids': {
    levels: [10],
    reason: 'L10 provides cure-scene-ids through the shared development tool registry.',
  },
  'src/levels/L10/labApi.ts:LevelTools.fixture-finale': {
    levels: [10],
    reason: 'L10 provides fixture-finale through the shared development tool registry.',
  },
  'src/levels/L2/labApi.ts:LevelTools.fixture-rescue': {
    levels: [2],
    reason: 'L2 provides fixture-rescue through the shared development tool registry.',
  },
  'src/levels/L2/labApi.ts:LevelTools.rescue-controller': {
    levels: [2],
    reason: 'L2 provides rescue-controller through the shared development tool registry.',
  },
  'src/levels/L2/labApi.ts:LevelTools.rescue-truck-path': {
    levels: [2],
    reason: 'L2 provides rescue-truck-path through the shared development tool registry.',
  },
  'src/levels/L2/labApi.ts:LevelTools.truck-body-overlap': {
    levels: [2],
    reason: 'L2 provides truck-body-overlap through the shared development tool registry.',
  },
  'src/levels/L2/labApi.ts:LevelTools.truck-drive': {
    levels: [2],
    reason: 'L2 provides truck-drive through the shared development tool registry.',
  },
  'src/levels/L2/labApi.ts:LevelTools.truck-pose': {
    levels: [2],
    reason: 'L2 provides truck-pose through the shared development tool registry.',
  },
  'src/levels/L2/labApi.ts:LevelTools.truck-ride-install': {
    levels: [2],
    reason: 'L2 provides truck-ride-install through the shared development tool registry.',
  },
  'src/levels/L2/labApi.ts:LevelTools.truck-ride-pose': {
    levels: [2],
    reason: 'L2 provides truck-ride-pose through the shared development tool registry.',
  },
  'src/levels/L2/labApi.ts:LevelTools.truck-wall-overlap': {
    levels: [2],
    reason: 'L2 provides truck-wall-overlap through the shared development tool registry.',
  },
  'src/levels/L3/labApi.ts:LevelTools.army-boom': {
    levels: [3],
    reason: 'L3 provides army-boom through the shared development tool registry.',
  },
  'src/levels/L3/labApi.ts:LevelTools.collapse-anchors': {
    levels: [3],
    reason: 'L3 provides collapse-anchors through the shared development tool registry.',
  },
  'src/levels/L3/labApi.ts:LevelTools.collapse-collision': {
    levels: [3],
    reason: 'L3 provides collapse-collision through the shared development tool registry.',
  },
  'src/levels/L3/labApi.ts:LevelTools.fixture-rendezvous': {
    levels: [3],
    reason: 'L3 provides fixture-rendezvous through the shared development tool registry.',
  },
  'src/levels/L4/labApi.ts:LevelTools.convoy-footprint': {
    levels: [4],
    reason: 'L4 provides convoy-footprint through the shared development tool registry.',
  },
  'src/levels/L4/labApi.ts:LevelTools.convoy-overlap-sample': {
    levels: [4],
    reason: 'L4 provides convoy-overlap-sample through the shared development tool registry.',
  },
  'src/levels/L4/labApi.ts:LevelTools.convoy-overlaps': {
    levels: [4],
    reason: 'L4 provides convoy-overlaps through the shared development tool registry.',
  },
  'src/levels/L4/labApi.ts:LevelTools.fixture-convoy': {
    levels: [4],
    reason: 'L4 provides fixture-convoy through the shared development tool registry.',
  },
  'src/levels/L5/labApi.ts:LevelTools.fair-controller': {
    levels: [5],
    reason: 'L5 provides fair-controller through the shared development tool registry.',
  },
  'src/levels/L5/labApi.ts:LevelTools.fixture-aftermath': {
    levels: [5],
    reason: 'L5 provides fixture-aftermath through the shared development tool registry.',
  },
  'src/levels/L5/labApi.ts:LevelTools.scene-shutter-pose': {
    levels: [5],
    reason: 'L5 provides scene-shutter-pose through the shared development tool registry.',
  },
  'src/levels/L6/labApi.ts:LevelTools.fixture-subway': {
    levels: [6],
    reason: 'L6 provides fixture-subway through the shared development tool registry.',
  },
  'src/levels/L6/labApi.ts:LevelTools.twist-accents': {
    levels: [6],
    reason: 'L6 provides twist-accents through the shared development tool registry.',
  },
  'src/levels/L7/labApi.ts:LevelTools.fixture-night-group': {
    levels: [7],
    reason: 'L7 provides fixture-night-group through the shared development tool registry.',
  },
  'src/levels/L7/labApi.ts:LevelTools.night-departure': {
    levels: [7],
    reason: 'L7 provides night-departure through the shared development tool registry.',
  },
  'src/levels/L7/labApi.ts:LevelTools.night-departure-service': {
    levels: [7],
    reason: 'L7 provides night-departure-service through the shared development tool registry.',
  },
  'src/levels/L7/labApi.ts:LevelTools.night-encounters': {
    levels: [7],
    reason: 'L7 provides night-encounters through the shared development tool registry.',
  },
  'src/levels/L7/labApi.ts:LevelTools.night-services': {
    levels: [7],
    reason: 'L7 provides night-services through the shared development tool registry.',
  },
  'src/levels/L9/labApi.ts:LevelTools.crossing-controller': {
    levels: [9],
    reason: 'L9 provides crossing-controller through the shared development tool registry.',
  },
  'src/levels/L9/labApi.ts:LevelTools.crossing-mission': {
    levels: [9],
    reason: 'L9 provides crossing-mission through the shared development tool registry.',
  },
  'src/levels/L9/labApi.ts:LevelTools.crossing-scene-ids': {
    levels: [9],
    reason: 'L9 provides crossing-scene-ids through the shared development tool registry.',
  },
  'src/levels/L9/labApi.ts:LevelTools.fixture-crossing': {
    levels: [9],
    reason: 'L9 provides fixture-crossing through the shared development tool registry.',
  },
  'src/levels/L9/labApi.ts:LevelTools.vehicle-durability': {
    levels: [9],
    reason: 'L9 provides vehicle-durability through the shared development tool registry.',
  },
  'src/sim/level/labFixture.ts:LabEncounterHost.id': { levels: [10], reason: 'L10 interprets its authored encounter scene field before shared actor staging invokes the encounter host.' },
  'src/sim/level/labFixture.ts:LabEncounterHost.actors': {
    levels: [10],
    reason: 'L10 supplies LabEncounterHost.actors: The scene actors this encounter appends (empty for an unknown id).',
  },
  'src/sim/level/labFixture.ts:LabEncounterHost.place': {
    levels: [10],
    reason: 'L10 supplies LabEncounterHost.place: A clear spawn point near the authored slot (null when none).',
  },
  'src/sim/level/labFixture.ts:LabEncounterHost.spawned': {
    levels: [10],
    reason: 'L10 supplies LabEncounterHost.spawned: State a freshly spawned encounter actor starts in.',
  },
  'src/sim/level/labFixture.ts:LevelTools.scene-cure-sample': {
    levels: [10],
    reason: 'L10 provides scene-cure-sample through the shared development tool registry.',
  },
  'src/sim/level/labFixture.ts:LevelTools.scene-encounter': {
    levels: [10],
    reason: 'L10 provides scene-encounter through the shared development tool registry.',
  },
  'src/sim/level/performanceFixture.ts:LevelTools.performance-default': {
    levels: [1],
    reason: 'L1 provides performance-default through the shared development tool registry.',
  },
  'src/sim/locomotion/KinematicController.ts:KinematicController.movementMask': {
    levels: [6],
    reason:
      'L6 supplies KinematicController.movementMask: Confined authored floors also bound keyboard/joystick motion, including crowd push.',
  },
  'src/sim/missions/levelShell.ts:LevelShell.prefetchNextEarly': {
    levels: [2],
    reason:
      "L2 supplies LevelShell.prefetchNextEarly: The next level's assets start warming before this level's finish (a long ride with spare bandwidth).",
  },
  'src/sim/missions/levelShell.ts:LevelShell.takeHandOver': {
    levels: [7],
    reason:
      "L7 supplies LevelShell.takeHandOver: True once when the level's ending hands over to the next level directly (no result screen); the level marks it consumed.",
  },
  'src/sim/missions/levelShell.ts:LevelShell.touchInteract': {
    levels: [9],
    reason:
      'L9 supplies LevelShell.touchInteract: The level offers the interact action outside the shared interactables (a vehicle repair): shows the touch button.',
  },
  'src/sim/missions/levelShell.ts:LevelShell.warmup': {
    levels: [4],
    reason:
      'L4 supplies LevelShell.warmup: Warm-up run once per page behind the loading card (JIT warm-up of a cold set piece in a scratch world).',
  },
  'src/sim/missions/types.ts:MissionResult.companion': {
    levels: [7],
    reason: 'L7 supplies MissionResult.companion: Protected companion carried separately from the rescued human roster.',
  },
  'src/sim/npc/types.ts:AllyState.arenaWait': {
    levels: [8],
    reason: 'L8 supplies AllyState.arenaWait: Cage wait ownership, so the survivor group resumes its previous order on clear.',
  },
  'src/sim/outbreak/Outbreak.ts:OutbreakOptions.reachable': {
    levels: [4],
    reason:
      'L4 supplies OutbreakOptions.reachable: A refuge a person cannot get to (the solid military perimeter between them) is skipped when choosing where to flee.',
  },
  'src/sim/steering/steer.ts:SteerOptions.move': {
    levels: [10],
    reason: "L10 supplies SteerOptions.move: The body's motor: apply velocity (m/s).",
  },
  'src/sim/vehicles/Boarding.ts:BoardingOrder.onAboard': {
    levels: [9],
    reason: "L9 supplies BoardingOrder.onAboard: Called once a member is aboard (the level's own receipt).",
  },
  'src/sim/vehicles/Boarding.ts:BoardingOrder.via': {
    levels: [9],
    reason:
      'L9 supplies BoardingOrder.via: An authored waypoint on the walk-in (a detour round a closed gate); the spot itself when none applies.',
  },
  'src/data/lights.ts:LightAnchor.powerGroup': { levels: [10], reason: 'L10 binds authored light anchors to its finale power circuit.' },
  'src/sim/level/levelRules.ts:LevelRules.allies.finishAreas': {
    levels: [4],
    reason: 'L4 identifies the authored areas where armed allies may finish recovering Alphas.',
  },
  'src/sim/level/levelRules.ts:LevelRules.civilians.noiseEvents': {
    levels: [1],
    reason: 'L1 selects the common world events that alert its morning civilian population.',
  },
  'src/sim/level/levelRules.ts:LevelRules.infected.nativeContactArchetypes': {
    levels: [4],
    reason: 'L4 selects its native attackers for the common contact hold and conversion operation.',
  },
  'src/data/barricades.ts:BarricadeTraits.render.skip': {
    levels: [4],
    reason: 'The L4 wire wall is drawn by its own perimeter view.',
  },
  'src/data/barricades.ts:BarricadeTraitOverrides.render': {
    levels: [4],
    reason: 'L4 partially overrides render traits while retaining the ordinary asset and visibility defaults.',
  },
  'src/data/barricades.ts:BarricadeTraits.vault.climbers': {
    levels: [4],
    reason: 'The L4 wire-wall archetype names the infected archetypes that can vault it.',
  },
  'src/data/barricades.ts:BarricadeTraits.vault.maxHeight': {
    levels: [4],
    reason: 'The L4 wire-wall archetype supplies the height its climbers can vault.',
  },

  'src/sim/missions/types.ts:MissionDef.gates.open': {
    levels: [5],
    reason: 'L5 supplies its authored initial gate state while assembling the mission.',
  },
  'src/sim/missions/types.ts:ObjectiveDef.fail.trigger': {
    levels: [8],
    reason: 'L8 supplies the failure trigger of its authored arena objectives.',
  },
  'src/sim/missions/types.ts:ObjectiveDef.fail.reason': {
    levels: [8],
    reason: 'L8 supplies the failure reason of its authored arena objectives.',
  },
  'src/sim/missions/types.ts:ObjectiveDef.optional': {
    levels: [2],
    reason: 'L2 marks its authored optional rescue objectives for shared result bookkeeping.',
  },
  'src/sim/missions/types.ts:ObjectiveDef.ring': {
    levels: [2],
    reason: 'L2 supplies the ring presentation of its authored rescue objectives.',
  },
  'src/sim/npc/Civilians.ts:CivilianSpawnOptions.enclosureAnimal': {
    levels: [8],
    reason: 'L8 admits its authored enclosure animals through the common civilian actor factory.',
  },
  'src/sim/npc/types.ts:AllyState.cover': { levels: [3], reason: 'L3 stages its authored allied gun positions in the shared cover state.' },
  'src/sim/npc/types.ts:AllyState.forceClip': {
    levels: [2],
    reason: 'L2 supplies the authored crew animation during the fire-engine drive.',
  },
  'src/sim/npc/types.ts:AllyState.forceUntil': {
    levels: [2],
    reason: 'L2 supplies the deadline of its authored crew animation during the fire-engine drive.',
  },
  'src/sim/npc/types.ts:AllyState.melee': { levels: [4], reason: 'L4 controls melee eligibility for its authored convoy allies.' },
  'src/content/assets/destructionModel.ts:DestructionPolicy.bossBreakable': {
    levels: [8],
    reason: 'L8 permits its arena bosses to break authored encounter obstacles.',
  },
  'src/data/minigun.ts:GunPlacement.shielded': {
    levels: [10],
    reason: 'L10 supplies the protective shield on its authored mounted-gun emplacement.',
  },
  'src/data/survivor.ts:SurvivorState.knockdown.pinned': {
    levels: [8],
    reason: 'L8 pins the courier in its authored arena grab until the encounter releases her.',
  },
  'src/sim/destruction/Destruction.ts:DestructionObject.protected': {
    levels: [8],
    reason: 'L8 controls protection of its authored arena obstacles during encounter progression.',
  },
  'src/sim/district/continuity.ts:TownAftermath.props': {
    levels: [1],
    reason: 'L1 records its authored prop aftermath for later campaign district reconstruction.',
  },
  'src/sim/district/loader.ts:ScenarioDefinition.walls.navBlocker': {
    levels: [3],
    reason: 'L3 supplies authored route-blocking wall records for its checkpoint geometry.',
  },
  'src/sim/missions/levelShell.ts:LevelShell.heavyLoad': {
    levels: [8],
    reason: 'L8 requests heavy-load staging while the preceding level remains on screen.',
  },
  'src/sim/missions/story.ts:StoryShot.ending': { levels: [7], reason: 'L7 marks its authored departure shot as the mission ending.' },
  'src/sim/missions/types.ts:CinematicDef.followsCourier': {
    levels: [6],
    reason: 'L6 keeps its authored underground cinematic target following the courier.',
  },
  'src/sim/outbreak/HouseEmergence.ts:HouseEmergence.finishRoute': {
    levels: [10],
    reason: 'L10 requires its long authored emergence route to finish before ordinary AI takes over.',
  },
  'src/sim/progression/Campaign.ts:CampaignSave.levelResume': {
    levels: [10],
    reason: 'L10 publishes its live resume record through its authored campaign resume codec.',
  },
  'src/sim/progression/Campaign.ts:CampaignSave.pending': {
    levels: [9],
    reason: 'L9 clears pending rewards when committing its scripted campaign handover.',
  },
  'src/sim/progression/Campaign.ts:CampaignSave.rescuedSurvivors': {
    levels: [5],
    reason: 'L5 records the rescued survivor snapshots retained for campaign continuity.',
  },
  'src/sim/progression/Campaign.ts:CampaignSave.shelterEntry': {
    levels: [4],
    reason: 'L4 records the shelter doorway and heading used for its authored return entry.',
  },
  'src/sim/progression/Campaign.ts:CampaignSave.stationOccupants': {
    levels: [5],
    reason: 'L5 records the actors retained at the station for campaign continuity.',
  },
  'src/sim/progression/Campaign.ts:CampaignSave.world.infectionCleared': {
    levels: [10],
    reason: 'L10 records the released cure and ending progress for shared campaign continuity and presentation.',
  },
  'src/sim/root/SimWorld.ts:SimWorld.systems.combat': {
    levels: [1],
    reason: 'L1 installs the ordinary combat service when building its standalone night-street performance fixture.',
  },
  'src/sim/root/SimWorld.ts:SimWorld.systems.infected': {
    levels: [1],
    reason: 'L1 installs the ordinary infected service when building its standalone night-street performance fixture.',
  },
  'src/sim/ai/infected/InfectedSystem.ts:AuthoredOrder.holdsFocus': {
    levels: [8],
    reason: 'L8 holds encounter attackers on their authored target during the approach.',
  },
  'src/sim/ai/infected/InfectedSystem.ts:AuthoredOrder.nextLeg': {
    levels: [8],
    reason: 'L8 supplies the next waypoint of its authored animal approach order.',
  },
  'src/sim/ai/types.ts:InfectedSpawn.birds': {
    levels: [10],
    reason: 'L10 supplies the authored bird group for its finale infected spawn.',
  },
  'src/sim/ai/types.ts:InfectedSpawn.encounterRegion': {
    levels: [10],
    reason: 'L10 supplies the encounter-region identity for its authored finale spawns.',
  },
  'src/sim/ai/types.ts:InfectedSpawn.offNav': {
    levels: [9, 10],
    reason: 'L9 admits its authored crossing attackers outside ordinary navigation bounds.',
  },
  'src/sim/ai/types.ts:InfectedSpawn.pack': {
    levels: [7],
    reason: 'L7 supplies the authored pack identity used to group its evacuation pursuit actors.',
  },
  'src/sim/ai/types.ts:InfectedSpawn.perched': {
    levels: [10],
    reason: 'L10 stages authored infected in the perched state before their attack begins.',
  },
  'src/sim/combat/Damage.ts:DamageEvent.knockdown': {
    levels: [2, 10],
    reason: 'L2 requests a knockdown when its authored fire-engine drive hits an actor.',
  },
  'src/sim/combat/Damage.ts:DamageEvent.permanent': {
    levels: [8, 10],
    reason: 'L8 requests permanent lethal damage for its authored arena attack.',
  },
  'src/sim/followers/types.ts:BandPlan.ingress': {
    levels: [5],
    reason: 'L5 routes a following survivor through its authored shelter entry before ordinary cover reactions.',
  },
  'src/sim/followers/types.ts:CompanionFollow.shoulder': {
    levels: [8],
    reason: 'L8 supplies the escort shoulder spot beside the moving courier.',
  },
  'src/sim/followers/types.ts:CompanionFollow.threshold': {
    levels: [10],
    reason: 'L10 directs the companion through its hangar threshold before returning to ordinary follow.',
  },
  'src/sim/followers/types.ts:FollowPlan.aroundCourier': {
    levels: [6],
    reason: 'L6 asks its group to step around the stationary courier while she operates a gate.',
  },
  'src/sim/followers/types.ts:FollowPlan.band': {
    levels: [5],
    reason: 'L5 supplies its authored survivor band while escorting the neighbourhood group.',
  },
  'src/sim/followers/types.ts:FollowPlan.fallback': {
    levels: [6],
    reason: 'L6 supplies an alternate follower slot when the authored room route has no path.',
  },
  'src/sim/followers/types.ts:FollowPlan.offGrid': {
    levels: [6],
    reason: 'L6 removes its out-of-play followers from the shared spatial index.',
  },
  'src/sim/followers/types.ts:FollowPlan.unjam': {
    levels: [8],
    reason: 'L8 asks the shared escape solver to nudge separated followers after a stalled approach.',
  },
  'src/sim/followers/types.ts:FormationPlan.regroup': {
    levels: [8],
    reason: 'L8 supplies a short regroup slot for followers beyond its authored separation distance.',
  },
  'src/sim/followers/types.ts:FormationPlan.walkedHeading': {
    levels: [7],
    reason: 'L7 aligns its evacuation formation with the walked trail when the courier is slow.',
  },
  'src/sim/followers/types.ts:PaceRule.courier': {
    levels: [8],
    reason: 'L8 caps its formation pace against the nearby moving courier using its authored distance bands.',
  },
  'src/sim/followers/types.ts:TrailFormation.centreFallback': {
    levels: [7],
    reason: 'L7 falls back to the trail centre when a side-slot approach is blocked.',
  },
  'src/sim/followers/types.ts:TrailFormation.natural': {
    levels: [7, 8],
    reason: 'L7 supplies loosened evacuation slots and L8 supplies unloosened slots to the shared trail formation.',
  },
  'src/sim/level/worldFlags.ts:PopulationPolicy.downedExcluded': {
    levels: [4],
    reason: 'L4 excludes downed actors from its convoy population-policy count.',
  },
  'src/sim/locomotion/walk.ts:WalkPolicy.routed': {
    levels: [8],
    reason: 'L8 requests routed walking while an authored animal encounter follows its approach path.',
  },
  'src/sim/vehicles/Boarding.ts:BoardingWalk.admit': {
    levels: [2],
    reason: 'L2 controls when its crew may leave the boarding queue and enter the fire engine.',
  },
  'src/sim/vehicles/Boarding.ts:BoardingWalk.fallback': {
    levels: [9],
    reason: 'L9 requests the reachable-spot fallback walk for its evacuation boarding.',
  },
  'src/content/districts/types.ts:Aabb.navOnly': {
    levels: [3],
    reason: 'L3 supplies route-only boundaries that do not stop the courier physics body.',
  },
  'src/content/districts/types.ts:Placement.boomOpen': {
    levels: [3],
    reason: 'L3 raises its checkpoint boom while the mission owns the dynamic arm blocker.',
  },
  'src/content/districts/types.ts:Placement.decor': {
    levels: [10],
    reason: 'L10 marks its authored dressing as render-only decor with no collision or navigation footprint.',
  },
  'src/content/districts/types.ts:Placement.decorLights': {
    levels: [10],
    reason: 'L10 renders dressing lights without creating simulation lamps or affecting infected sight.',
  },
  'src/content/districts/types.ts:Placement.decorSolid': {
    levels: [10],
    reason: 'L10 retains courier collision on its authored decor while excluding crowd navigation blockers.',
  },
  'src/content/districts/types.ts:Placement.highOnly': {
    levels: [10],
    reason: 'L10 omits its optional loose dressing from the low-quality view.',
  },
  'src/content/districts/types.ts:Placement.l10Solid': {
    levels: [10],
    reason: 'L10 supplies solid recovery for authored props whose look collision record is missing.',
  },
  'src/content/districts/types.ts:StaticCollider.walkable': {
    levels: [3],
    reason: 'L3 marks its low checkpoint paving as walkable support instead of a planar obstacle.',
  },
  'src/sim/level/labFixture.ts:LabLayoutRules.compositionId': {
    levels: [1],
    reason: 'L1 stages its performance crop against its authored composition.',
  },
  'src/sim/level/labFixture.ts:LabLayoutRules.preserveLights': {
    levels: [6],
    reason: 'L6 retains its authored lighting arrangement when staging its underground Scene Lab crop.',
  },
  'src/sim/level/labFixture.ts:LabLayoutRules.protectedLights': {
    levels: [3],
    reason: 'L3 preserves its authored checkpoint light assets and rail joints in Scene Lab crops.',
  },
  'src/sim/level/labFixture.ts:LabLayoutRules.roomDistricts': {
    levels: [6],
    reason: 'L6 identifies the underground room districts included in its Scene Lab crop.',
  },
  'src/sim/level/labFixture.ts:LabLayoutRules.sourceLights': {
    levels: [6],
    reason: 'L6 requests the authored source lights when staging its underground Scene Lab crop.',
  },
  'src/sim/level/performanceFixture.ts:PerformanceFixture.anchor': {
    levels: [6],
    reason: 'L6 selects the authored anchor used to stage its performance fixture.',
  },
  'src/sim/level/performanceFixture.ts:PerformanceFixture.preservePose': {
    levels: [5],
    reason: 'L5 keeps the authored courier pose while installing its performance fixture.',
  },
  'src/sim/level/performanceFixture.ts:PerformanceFixture.stress': {
    levels: [1],
    reason: 'L1 requests the dense stress arrangement for its performance fixture.',
  },
  'src/sim/vehicles/Boarding.ts:BoardingConfig.fallback': {
    levels: [9],
    reason: 'L9 requests the authored fallback walk to the nearest reachable boarding spot.',
  },
  'src/sim/vehicles/Boarding.ts:BoardingConfig.idleTicks': {
    levels: [8],
    reason: 'L8 requests recovery when nobody has boarded during its authored idle window.',
  },
  'src/sim/vehicles/types.ts:Car.crashAt': {
    levels: [9],
    reason: 'The crossing records the APC crash point during its authored collision response.',
  },
  'src/sim/level/level.ts:LevelInfectedHooks.senses': {
    levels: [5],
    reason: 'L5 supplies neighbourhood hearing and tracking through its declared infected-senses hooks.',
  },
  'src/sim/level/level.ts:FollowerDefence.group': {
    levels: [6],
    reason: 'L6 directs uncollected followers to the moving subway leader while they regroup.',
  },
  'src/sim/level/level.ts:FollowerDefence.straggler': {
    levels: [6],
    reason: 'L6 marks its injured straggler so follower defence keeps that actor with its protector.',
  },
  'src/sim/level/level.ts:LevelCarryIn.carriedCompanion': {
    levels: [8],
    reason: 'L8 restores the companion handed over in the evacuation campaign result.',
  },
  'src/sim/level/level.ts:LevelInteraction.step': {
    levels: [10],
    reason: 'L10 identifies the mission step for its authored console-hold interaction.',
  },
  'src/sim/level/level.ts:LevelInteraction.trigger': {
    levels: [10],
    reason: 'L10 supplies the trigger for its authored console-hold interaction.',
  },
  'src/sim/level/level.ts:LevelInteraction.ring': {
    levels: [10],
    reason: 'L10 supplies the ring presentation for its authored console-hold interaction.',
  },
} as const;
