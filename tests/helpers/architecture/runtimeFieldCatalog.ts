/** Reviewed neutral geometry, numeric tuning, serialized state and measurements. Each field is named explicitly; new fields gain no exemption from their type alone. */
export const sharedRuntimeData: Readonly<Record<string, string>> = {
  'src/presentation/levelPresentation.ts:VehicleDurabilityReadout.label':
    'Durability panel text consumed uniformly for ordinary and authored vehicle readouts.',
  'src/presentation/levelPresentation.ts:VehicleDurabilityReadout.valueText':
    'Accessible health description rendered as ordinary text for every vehicle readout.',
  'src/presentation/levelPresentation.ts:VehicleDurabilityReadout.attributes':
    'Panel metadata emitted uniformly as DOM attributes without selecting gameplay behavior.',
  'src/data/audioCues.ts:TimedAudioCue.cue':
    'Ordinary cue identity supplied by offline schedules and interpreted uniformly by the audio graph.',
  'src/data/audioCues.ts:TimedAudioCue.time': 'Absolute offline playback time used arithmetically to schedule each ordinary audio cue.',
  'src/sim/ai/types.ts:InfectedSpecialAttack.projectile.radius':
    'Physical collision radius carried by every common and arena projectile and used arithmetically for swept contact.',
  'src/sim/ai/types.ts:InfectedSpecialAttack.projectile.range':
    'Travel distance carried by every common and arena projectile and used arithmetically for motion and expiry.',

  'src/data/infected.ts:InfectedAreaStrike.damage':
    'Damage magnitude supplied for every area-strike move and applied arithmetically by common hit resolution.',
  'src/sim/ai/infected/specials.ts:SpecialArea.dx': 'Unit x component of the attack direction, supplied by ordinary attack aiming.',
  'src/sim/ai/infected/specials.ts:SpecialArea.dz': 'Unit z component of the attack direction, supplied by ordinary attack aiming.',
  'src/sim/ai/infected/specials.ts:SpecialArea.radius': 'Physical attack radius used arithmetically by the common collision resolver.',

  'src/sim/nav/NavGrid.ts:NavGrid.center.x': 'World x coordinate of the common bounded navigation workspace.',
  'src/sim/nav/NavGrid.ts:NavGrid.center.z': 'World z coordinate of the common bounded navigation workspace.',
  'src/sim/nav/NavGrid.ts:NavGrid.ground.depth': 'Physical depth in cells of a common navigation ground grid.',
  'src/sim/nav/NavGrid.ts:NavGrid.ground.width': 'Physical width in cells of a common navigation ground grid.',
  'src/sim/steering/Unstick.ts:EscapeQuery.radius': 'Physical clearance radius consumed arithmetically by the common escape search.',
  'src/sim/steering/route.ts:StallMark.at': 'Tick timestamp used arithmetically by the common stall detector.',

  'src/data/barricades.ts:BarricadeTraits.vault':
    'Physical vault geometry and eligible climbers describe whether a barricade can be traversed by the common vault calculation.',
  'src/core/MotionResponse.ts:respond.limits.acceleration':
    'Acceleration magnitude bounds the common motion response vector; authored motion profiles supply physical rates.',
  'src/core/MotionResponse.ts:respond.limits.jerk':
    'Jerk magnitude bounds the change in acceleration in the common motion response for each authored motion profile.',
  'src/sim/level/levelTools.ts:LevelVehicleMotion.yaw':
    'Vehicle heading is recorded for every Scene Lab vehicle and converted uniformly for the report display.',
  'src/sim/level/levelTools.ts:LevelVehicleMotion.yawRateMaxDegS':
    'Maximum measured heading change is accumulated as telemetry and reported uniformly for every vehicle.',
  'src/sim/level/levelTools.ts:LevelVehicleMotion.overlaps':
    'Measured vehicle body overlap count is recorded as telemetry and reported uniformly across levels.',
  'src/sim/vehicles/Boarding.ts:BoardingConfig.approachMs':
    'Passenger approach speed sets travel distance per tick in the common boarding movement calculation.',
  'src/sim/vehicles/Boarding.ts:BoardingConfig.gapTicks':
    'Passenger admission interval is compared with elapsed ticks to pace the common boarding queue.',
  'src/sim/level/levelRules.ts:LevelRules.followers.startDelayScale':
    'Follower start delay multiplier scales the common distance-based delay; L5 and L7 tune departure pacing.',
  'src/sim/level/levelRules.ts:LevelRules.followers.swayM':
    'Follower sway amplitude scales the common lateral offset; L5 and L7 tune movement on their routes.',
  'src/sim/level/levelRules.ts:LevelRules.followers.trail.stepM':
    'Trail spacing determines the number of recorded points used to look ahead along the common follower path.',
  'src/data/barricades.ts:BarricadeTraits.attackCooldownTicks':
    'Physical cooldown offset added arithmetically to the shared infected attack cycle; L6 lengthens a barricade attack to match its 60-tick gate animation.',
  'src/data/barricades.ts:BarricadeTraits.braceHeightFactor':
    'Physical threshold multiplier used in the shared height comparison for barricade bracing; L4 and L6 tune the geometry of their distinct structures.',
  'src/sim/followers/motionStrategy.ts:FollowerTravelStrategy.plan.speed':
    'Travel speed the follower strategy supplies to the shared steering and arrival calculation.',
  'src/sim/followers/motionStrategy.ts:FollowerTravelStrategy.plan.waypointBrake':
    'Waypoint braking gain for routed walking (higher brakes later); the shared walk defaults to 4.',
  'src/sim/followers/motionStrategy.ts:FollowerTravelStrategy.plan.flowFromM':
    "Route distance beyond which the shared follower controller uses the strategy's flow field.",
  'src/presentation/levelPresentation.ts:SurvivorPanel.cue.z':
    "World Z of the survivor panel's authored cue, consumed by the shared HUD placement.",
  'src/presentation/levelPresentation.ts:SurvivorPanel.cue.x':
    "World X of the survivor panel's authored cue, consumed by the shared HUD placement.",
  'src/presentation/levelPresentation.ts:SurvivorPanel.cue.until':
    'Tick until which the panel cue stays visible; the shared HUD compares the world tick.',
  'src/presentation/levelPresentation.ts:LevelEnding.phaseTicks':
    'Ticks per ending phase, consumed by the shared ending timeline and its CSS delay.',
  'src/core/polyline.ts:routeAt.dz': 'Geometric tangent Z of a sampled planar route, consumed arithmetically by movement.',
  'src/core/polyline.ts:routeAt.dx': 'Geometric tangent X of a sampled planar route, consumed arithmetically by movement.',
  'src/audio/AudioGraph.ts:PlayOptions.distanceCutoffM':
    'Shared numeric data for PlayOptions.distanceCutoffM: Stop a positional one-shot once its listener leaves the authored hearing radius.',
  'src/audio/AudioGraph.ts:PlayOptions.time': 'Numeric PlayOptions.time value consumed by the common calculation for this record.',
  'src/audio/AudioGraph.ts:PlayOptions.fadeIn':
    'Loop fade-in seconds applied by the common audio graph gain envelope for positional vehicle and alarm beds.',
  'src/audio/AudioGraph.ts:PlayOptions.velocity':
    'Positional sound velocity supplied to the common audio Doppler and moving-emitter updates.',
  'src/audio/AudioGraph.ts:PlayOptions.fadeOut':
    'Loop release fade seconds applied by the common audio graph gain envelope before stopping a source.',
  'src/audio/AudioGraph.ts:PlayOptions.smooth':
    'Smoothing time constant applied to common audio gain, filter and playback-rate parameter ramps for level-driven loops.',
  'src/debug/audioHarness.ts:OfflineRender.stats.scoreVoices':
    'Numeric OfflineRender.stats.scoreVoices value consumed by the common calculation for this record.',
  'src/levels/L2/L2TruckDrive.ts:TruckRideState.rideS':
    'Numeric TruckRideState.rideS value consumed by the common calculation for this record.',
  'src/levels/L2/data.ts:TruckPathPoint.s': 'Numeric TruckPathPoint.s value consumed by the common calculation for this record.',
  'src/presentation/levelPresentation.ts:MarkerPoint.radius':
    'Numeric MarkerPoint.radius value consumed by the common calculation for this record.',
  'src/presentation/levelPresentation.ts:MarkerPoint.x': 'Numeric MarkerPoint.x value consumed by the common calculation for this record.',
  'src/presentation/levelPresentation.ts:MarkerPoint.z': 'Numeric MarkerPoint.z value consumed by the common calculation for this record.',
  'src/presentation/levelPresentation.ts:SurvivorPanel.target.id':
    'Numeric SurvivorPanel.target.id value consumed by the common calculation for this record.',
  'src/presentation/levelPresentation.ts:SurvivorPanel.target.x':
    'Numeric SurvivorPanel.target.x value consumed by the common calculation for this record.',
  'src/presentation/levelPresentation.ts:SurvivorPanel.target.z':
    'Numeric SurvivorPanel.target.z value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:AudioViewConfig.prefetchTaskBudget':
    'Shared numeric data for AudioViewConfig.prefetchTaskBudget: Maximum audio preparation tasks started while the view loads.',
  'src/presentation/levelViewConfig.ts:AudioViewConfig.quietDb':
    'Shared numeric data for AudioViewConfig.quietDb: Ambient one-shots and radio dialogue play this many dB quieter; undefined = full level.',
  'src/presentation/levelViewConfig.ts:BaseAlarmTuning.bedGain':
    'Numeric BaseAlarmTuning.bedGain value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:BaseAlarmTuning.fadeS':
    'Numeric BaseAlarmTuning.fadeS value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:BaseAlarmTuning.highHz':
    'Numeric BaseAlarmTuning.highHz value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:BaseAlarmTuning.holdS':
    'Numeric BaseAlarmTuning.holdS value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:BaseAlarmTuning.lowHz':
    'Numeric BaseAlarmTuning.lowHz value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:BaseAlarmTuning.periodS':
    'Numeric BaseAlarmTuning.periodS value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:BaseAlarmTuning.speakerGain':
    'Numeric BaseAlarmTuning.speakerGain value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:BoundaryRail.centerOffset':
    'Numeric BoundaryRail.centerOffset value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:BoundaryRail.centerScale':
    'Numeric BoundaryRail.centerScale value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:BoundaryRail.depthExtra':
    'Numeric BoundaryRail.depthExtra value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:BoundaryRail.heightOffset':
    'Numeric BoundaryRail.heightOffset value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:BoundaryRail.heightScale':
    'Numeric BoundaryRail.heightScale value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:BoundaryRail.widthExtra':
    'Numeric BoundaryRail.widthExtra value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:CameraViewConfig.revealRadiusM':
    'Shared numeric data for CameraViewConfig.revealRadiusM: Radius around the courier whose living infected the reveal disc clears.',
  'src/presentation/levelViewConfig.ts:CourierViewConfig.characterVariantBudget.background':
    'Numeric CourierViewConfig.characterVariantBudget.background value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:CourierViewConfig.characterVariantBudget.foreground':
    'Numeric CourierViewConfig.characterVariantBudget.foreground value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.backgroundBatchBudget':
    'Shared numeric data for CrowdViewConfig.backgroundBatchBudget: Maximum planned batches started by the background stream; on-demand batches are unaffected.',
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.bakeDeliveryWaitMs':
    'Shared numeric data for CrowdViewConfig.bakeDeliveryWaitMs: Maximum milliseconds to wait for a shipped crowd bake before falling back to the normal loading gate.',
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.bakeSliceMs':
    'Shared numeric data for CrowdViewConfig.bakeSliceMs: CPU time in milliseconds available to each crowd bake slice.',
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.castRefreshFrames':
    'Shared numeric data for CrowdViewConfig.castRefreshFrames: Maximum frames between crowd membership refreshes; entity revisions always refresh immediately.',
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.civilianCapacity.high':
    'Numeric CrowdViewConfig.civilianCapacity.high value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.civilianCapacity.low':
    'Numeric CrowdViewConfig.civilianCapacity.low value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.idleSoldierAimPitch':
    "Shared numeric data for CrowdViewConfig.idleSoldierAimPitch: Radians of muzzle elevation for an unengaged soldier's long gun.",
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.initialNearbyModelBudget':
    'Shared numeric data for CrowdViewConfig.initialNearbyModelBudget: Maximum nearby civilian models whose tiers join the loading barrier.',
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.livingHeroModelBudget':
    'Shared numeric data for CrowdViewConfig.livingHeroModelBudget: Maximum distinct living civilian models whose close tier is prepared at load.',
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.lowOffscreenMuzzleBudget':
    'Shared numeric data for CrowdViewConfig.lowOffscreenMuzzleBudget: Maximum off-screen muzzle solves between LOW render updates.',
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.lowPoseHoldDistanceM':
    "Shared numeric data for CrowdViewConfig.lowPoseHoldDistanceM: Distance beyond which LOW may hold a distant moving body's pose.",
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.nightFillVariantBudget':
    'Shared numeric data for CrowdViewConfig.nightFillVariantBudget: Maximum distinct night-fill variants per shared surface graph.',
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.preStreamWarmBudget':
    'Shared numeric data for CrowdViewConfig.preStreamWarmBudget: Maximum crowd batches warmed before the background stream starts.',
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.runnerGait.lurchScale':
    'Numeric CrowdViewConfig.runnerGait.lurchScale value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.runnerGait.maxLeanDeg':
    'Numeric CrowdViewConfig.runnerGait.maxLeanDeg value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.survivorHeroModelBudget':
    'Shared numeric data for CrowdViewConfig.survivorHeroModelBudget: Maximum distinct survivor models whose close tier is prepared at load.',
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.lowMergedShadowBudget':
    'Shared numeric data for DistrictViewConfig.lowMergedShadowBudget: Maximum merged slab shadow casters on LOW.',
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.lowTrackResolution':
    'Shared numeric data for DistrictViewConfig.lowTrackResolution: LOW ash and snow track mask width and height in pixels.',
  'src/presentation/levelViewConfig.ts:EffectsViewConfig.meleeTellMinRadius':
    'Shared numeric data for EffectsViewConfig.meleeTellMinRadius: Minimum radius of an infected melee telegraph, in metres.',
  'src/presentation/levelViewConfig.ts:EffectsViewConfig.smokePlumes.fromX':
    'Numeric EffectsViewConfig.smokePlumes.fromX value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:LoadingViewConfig.compileLanes.webgl':
    'Numeric LoadingViewConfig.compileLanes.webgl value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:LoadingViewConfig.compileLanes.webgpu':
    'Numeric LoadingViewConfig.compileLanes.webgpu value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:LoadingViewConfig.destructionPrewarmBudget':
    'Shared numeric data for LoadingViewConfig.destructionPrewarmBudget: Maximum number of district destruction objects prepared during loading.',
  'src/presentation/levelViewConfig.ts:LoadingViewConfig.initialLodPrefetchRadiusM':
    'Shared numeric data for LoadingViewConfig.initialLodPrefetchRadiusM: Radius whose LOD0 and LOD1 assets are prefetched on HIGH during load.',
  'src/presentation/levelViewConfig.ts:LoadingViewConfig.initialRouteRadiusM.webgl':
    'Numeric LoadingViewConfig.initialRouteRadiusM.webgl value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:LoadingViewConfig.initialRouteRadiusM.webgpu':
    'Numeric LoadingViewConfig.initialRouteRadiusM.webgpu value consumed by the common calculation for this record.',
  'src/presentation/levelViewConfig.ts:LoadingViewConfig.routeLodCap':
    'Shared numeric data for LoadingViewConfig.routeLodCap: LOD cap of district views prepared on the route while loading.',
  'src/presentation/levelViewConfig.ts:LoadingViewConfig.soloCorpsePagesPerLayout':
    'Shared numeric data for LoadingViewConfig.soloCorpsePagesPerLayout: Maximum corpse pages per shared layout drawn alone during WebGL warm-up.',
  'src/presentation/levelViewConfig.ts:LoadingViewConfig.streamingPrepareRadiusM':
    'Shared numeric data for LoadingViewConfig.streamingPrepareRadiusM: Maximum distance in metres prepared by the background district stream.',
  'src/presentation/levelViewConfig.ts:LoadingViewConfig.tierSwapDelayS':
    'Shared numeric data for LoadingViewConfig.tierSwapDelayS: Seconds of play before background tier swaps are admitted.',
  'src/presentation/soundArc.ts:ArcFrame.calmGain': 'Numeric ArcFrame.calmGain value consumed by the common calculation for this record.',
  'src/presentation/soundArc.ts:ArcFrame.chaosGain': 'Numeric ArcFrame.chaosGain value consumed by the common calculation for this record.',
  'src/presentation/soundArc.ts:ArcPlay.bearing':
    'Shared numeric data for ArcPlay.bearing: Seeded placement relative to the listener, filled from `range`.',
  'src/presentation/soundArc.ts:ArcPlay.distance': 'Numeric ArcPlay.distance value consumed by the common calculation for this record.',
  'src/presentation/soundArc.ts:ArcPlay.gain': 'Numeric ArcPlay.gain value consumed by the common calculation for this record.',
  'src/presentation/soundArc.ts:ArcPlay.lowpass': 'Numeric ArcPlay.lowpass value consumed by the common calculation for this record.',
  'src/presentation/soundArc.ts:ArcPlay.rate': 'Numeric ArcPlay.rate value consumed by the common calculation for this record.',
  'src/render/InteractionView.ts:InteractionPrompt.progress':
    'Numeric InteractionPrompt.progress value consumed by the common calculation for this record.',
  'src/render/InteractionView.ts:InteractionPrompt.range':
    'Numeric InteractionPrompt.range value consumed by the common calculation for this record.',
  'src/render/Lighting.ts:Lighting.reservedWeatherFeatures':
    'Shared numeric data for Lighting.reservedWeatherFeatures: Shader features reserved by the active level for weather that may arrive later.',
  'src/render/VehicleView.ts:VehicleView.presentedCrew.id':
    'Numeric VehicleView.presentedCrew.id value consumed by the common calculation for this record.',
  'src/render/View.ts:CameraPose.fovDeg': 'Numeric CameraPose.fovDeg value consumed by the common calculation for this record.',
  'src/render/View.ts:View.encounterScale': 'Numeric View.encounterScale value consumed by the common calculation for this record.',
  'src/render/View.ts:View.epilogueScale':
    'Shared numeric data for View.epilogueScale: Finale widening multiplies player zoom without locking wheel/pinch or follow input.',
  'src/render/View.ts:View.zoomFloor':
    "Shared numeric data for View.zoomFloor: Scripted minimum zoom ratio (rescue doors): the radius uses max(player zoom, floor), so an eased floor widens a close view continuously and returns to the player's own zoom without the 0.5x jump of the encounterScale zoom neutralization. 0 = off.",
  'src/render/characters/carTransition.ts:BoardingRoute.ticks':
    'Numeric BoardingRoute.ticks value consumed by the common calculation for this record.',
  'src/render/characters/carTransition.ts:BoardingRoute.x':
    'Numeric BoardingRoute.x value consumed by the common calculation for this record.',
  'src/render/characters/carTransition.ts:BoardingRoute.yaw':
    'Numeric BoardingRoute.yaw value consumed by the common calculation for this record.',
  'src/render/characters/carTransition.ts:BoardingRoute.z':
    'Numeric BoardingRoute.z value consumed by the common calculation for this record.',
  'src/render/districtArt.ts:DistrictArt.solidReveal.plainBelowX':
    'Numeric DistrictArt.solidReveal.plainBelowX value consumed by the common calculation for this record.',
  'src/presentation/levelPresentation.ts:RadarVoiceSign.x': 'World x of a radar voice sign, projected like every other radar mark.',
  'src/presentation/levelPresentation.ts:RadarVoiceSign.z': 'World z of a radar voice sign, projected like every other radar mark.',
  'src/sim/world/SolidGeometry.ts:SolidBox.x': 'Box centre x of a level barrier wall, resolved by the shared solid contact maths.',
  'src/sim/world/SolidGeometry.ts:SolidBox.y': 'Box centre height of a level barrier wall, resolved by the shared solid contact maths.',
  'src/sim/world/SolidGeometry.ts:SolidBox.z': 'Box centre z of a level barrier wall, resolved by the shared solid contact maths.',
  'src/sim/world/SolidGeometry.ts:SolidBox.halfX': 'Half extent along x of a level barrier wall, resolved by the shared solid contact maths.',
  'src/sim/world/SolidGeometry.ts:SolidBox.halfY': 'Half height of a level barrier wall, resolved by the shared solid contact maths.',
  'src/sim/world/SolidGeometry.ts:SolidBox.halfZ': 'Half extent along z of a level barrier wall, resolved by the shared solid contact maths.',
  'src/render/levelView.ts:LevelWorldCue.cue.x': 'Numeric LevelWorldCue.cue.x value consumed by the common calculation for this record.',
  'src/render/levelView.ts:LevelWorldCue.cue.z': 'Numeric LevelWorldCue.cue.z value consumed by the common calculation for this record.',
  'src/render/levelView.ts:LevelWorldCue.layoutRevision':
    'Numeric LevelWorldCue.layoutRevision value consumed by the common calculation for this record.',
  'src/render/levelView.ts:LevelWorldCue.opacity':
    'Numeric LevelWorldCue.opacity value consumed by the common calculation for this record.',
  'src/render/levelView.ts:LevelWorldCue.priority':
    'Numeric LevelWorldCue.priority value consumed by the common calculation for this record.',
  'src/render/characters/motion/handoff.ts:deliveryStep.weight': 'How far she has taken the drawn step, 0 to 1.',
  'src/render/characters/motion/handoff.ts:deliveryStep.x': 'East part of the drawn step, in metres.',
  'src/render/characters/motion/handoff.ts:deliveryStep.z': 'South part of the drawn step, in metres.',
  'src/render/levelView.ts:StagedCourier.hold.tool': 'The scene object at the two grip points until the film figure draws its own copy.',
  'src/render/levelView.ts:StagedCourier.gives': 'The object she takes off its place, drawn there until the film figure holds its own copy.',
  'src/render/levelView.ts:StagedCourier.facingYaw': 'The way she faces while a film scene stages her.',
  'src/render/levelView.ts:StagedCourier.pose.shieldPhase': 'How far the hand before her eyes has come, in the light outside the cellar.',
  'src/render/levelView.ts:StagedCourier.seat.x': 'Place of the staged seat.',
  'src/render/levelView.ts:StagedCourier.seat.y': 'Height of the staged seat while she slides down.',
  'src/render/levelView.ts:StagedCourier.seat.yaw': 'The way the staged seat faces.',
  'src/render/levelView.ts:StagedCourier.seat.z': 'Place of the staged seat.',
  'src/render/levelView.ts:StagedHero.distance': 'Numeric StagedHero.distance value consumed by the common calculation for this record.',
  'src/render/levelView.ts:StagedHero.headTarget.pitch':
    'Numeric StagedHero.headTarget.pitch value consumed by the common calculation for this record.',
  'src/render/levelView.ts:StagedHero.headTarget.x':
    'Numeric StagedHero.headTarget.x value consumed by the common calculation for this record.',
  'src/render/levelView.ts:StagedHero.headTarget.z':
    'Numeric StagedHero.headTarget.z value consumed by the common calculation for this record.',
  'src/render/levelView.ts:StagedHero.speed': 'Numeric StagedHero.speed value consumed by the common calculation for this record.',
  'src/render/levelView.ts:StagedHero.x': 'Numeric StagedHero.x value consumed by the common calculation for this record.',
  'src/render/levelView.ts:StagedHero.y': 'Numeric StagedHero.y value consumed by the common calculation for this record.',
  'src/render/levelView.ts:StagedHero.yaw': 'Numeric StagedHero.yaw value consumed by the common calculation for this record.',
  'src/render/levelView.ts:StagedHero.z': 'Numeric StagedHero.z value consumed by the common calculation for this record.',
  'src/render/npc/RoutineProps.ts:StagedActorMotion.distance':
    'Numeric StagedActorMotion.distance value consumed by the common calculation for this record.',
  'src/render/npc/RoutineProps.ts:StagedActorMotion.radius':
    'Numeric StagedActorMotion.radius value consumed by the common calculation for this record.',
  'src/render/npc/RoutineProps.ts:StagedActorMotion.speed':
    'Numeric StagedActorMotion.speed value consumed by the common calculation for this record.',
  'src/render/npc/RoutineProps.ts:StagedActorMotion.x':
    'Numeric StagedActorMotion.x value consumed by the common calculation for this record.',
  'src/render/npc/RoutineProps.ts:StagedActorMotion.yaw':
    'Numeric StagedActorMotion.yaw value consumed by the common calculation for this record.',
  'src/render/npc/RoutineProps.ts:StagedActorMotion.z':
    'Numeric StagedActorMotion.z value consumed by the common calculation for this record.',
  'src/render/npc/RoutineProps.ts:TalkGesture.weight':
    'Numeric TalkGesture.weight value consumed by the common calculation for this record.',
  'src/render/npc/RoutineProps.ts:TalkGesture.yaw': 'Numeric TalkGesture.yaw value consumed by the common calculation for this record.',
  'src/sim/missions/types.ts:Anchor.yaw': 'Numeric Anchor.yaw value consumed by the common calculation for this record.',
  'src/core/MotionResponse.ts:respond.limits.omega':
    'Response frequency used arithmetically by the common jerk-limited motion integrator; omission uses the shared frequency.',
  'src/content/districts/validate.ts:resolveDecay.lights':
    'Resolved light-group identities consumed by common district decay and power lookup.',
  'src/data/audioCues.ts:AudioCue.category': 'Audio routing category consumed by the common cue mixer.',
  'src/data/audioCues.ts:AudioCue.initial': 'Initial cue-playback data consumed by the common audio cue player.',
  'src/data/audioCues.ts:AudioCue.loop':
    'Looping flag carried by every cue definition and used uniformly by the common audio cue player for looping sources.',
  'src/data/lights.ts:LightAnchor.angle': 'Cone angle used by common authored-light placement and rendering.',
  'src/data/lights.ts:LightAnchor.strobe': 'Authored blink pattern (glTF light animation) that the common LightField strobes for any anchor.',
  'src/sim/district/decor.ts:DecorSpot.id': 'Authored placement identity used by the common decor registry.',
  'src/sim/interact/fireGeometry.ts:FireGeometry.layouts':
    'Authored district geometry used by the common segment-footprint fire barrier test.',
  'src/sim/interact/fireGeometry.ts:FireGeometry.lines': 'Authored line segments used by the common fire barrier intersection test.',
  'src/sim/level/level.ts:LevelCampaign.saveRecord.key': 'Named campaign record slot used by the common level-owned save codec registry.',
  'src/sim/level/levelRules.ts:LevelRules.allies.restingDeck':
    'Authored deck bounds and resting positions used by the common squad-slot geometry.',
  'src/sim/level/levelRules.ts:LevelRules.allies.restingDeck.spots':
    'Authored resting positions used by the common squad-slot calculation.',
  'src/sim/level/levelRules.ts:LevelRules.allies.restingDeck.x0': 'Minimum horizontal coordinate of the authored squad resting deck.',
  'src/sim/level/levelRules.ts:LevelRules.allies.restingDeck.x1': 'Maximum horizontal coordinate of the authored squad resting deck.',
  'src/sim/level/levelRules.ts:LevelRules.allies.squadPace':
    'Numeric pace multipliers and lead distances supplied to the common squad follow calculation.',
  'src/sim/level/levelRules.ts:LevelRules.civilians.infectedCrowdModels':
    'Authored model identities used by the common infected crowd appearance lookup.',
  'src/sim/level/levelRules.ts:LevelRules.civilians.nativeInfectedModels':
    'Authored native model identities used by the common infected appearance lookup.',
  'src/sim/level/levelRules.ts:LevelRules.director.spawnQuotas':
    'Numeric population constraints by authored region supplied to the common spawn quota calculation.',
  'src/sim/level/levelRules.ts:LevelRules.director.spawnQuotas.archetypes':
    'Archetype identities associated with the common regional population constraints.',
  'src/sim/level/levelRules.ts:LevelRules.director.spawnQuotas.exemptVariants':
    'Variant identities excluded from the common regional quota count.',
  'src/sim/level/levelRules.ts:LevelRules.director.spawnQuotas.regions':
    'Numeric population constraints indexed by authored region identity.',
  'src/sim/level/levelRules.ts:LevelRules.perception.concealingAreas':
    'Authored spatial strips and cover models used by the common perception cover test.',
  'src/sim/level/levelRules.ts:LevelRules.perception.concealingAreas.district':
    'District identity used to position a common perception cover strip.',
  'src/sim/level/levelRules.ts:LevelRules.perception.concealingAreas.models':
    'Model identities forming an authored perception cover strip.',
  'src/sim/level/levelRules.ts:LevelRules.props.displacedExclusions':
    'Authored spatial regions excluded by the common displaced-prop placement query.',
  'src/sim/level/levelRules.ts:LevelRules.props.raisedSlots':
    'World-space heights indexed by barricade slot identity for common obstacle placement.',
  'src/sim/level/levelRules.ts:LevelRules.respawn.mercy':
    'Numeric retry radii and durations indexed by checkpoint identity for the common retry calculation.',
  'src/sim/level/levelRules.ts:LevelRules.vehicles': 'Authored numeric surface-speed constraints supplied to common vehicle movement.',
  'src/sim/level/levelRules.ts:LevelRules.vehicles.surfaceCaps':
    'Numeric speed constraints indexed by district and surface for common vehicle movement.',
  'src/sim/level/levelRules.ts:LevelRules.vehicles.surfaceCaps.district': 'District identity of a numeric surface-speed constraint.',
  'src/sim/level/levelRules.ts:LevelRules.vehicles.surfaceCaps.exemptSurfaces':
    'Surface identities excluded from a numeric surface-speed constraint.',
  'src/sim/level/levelRules.ts:LevelRules.weather.fogZones':
    'Authored position references and radii used by the common spatial fog calculation.',
  'src/sim/level/levelRules.ts:LevelRules.weather.fogZones.anchor': 'Anchor identity used to position a common spatial fog region.',
  'src/sim/level/levelRules.ts:LevelRules.world.anchorPowerGroups': 'Authored circuit identities used by common light-anchor power lookup.',
  'src/sim/level/levelRules.ts:LevelRules.world.clearExitAnchor': 'Anchor identity used to locate common displaced-prop exit clearance.',
  'src/sim/level/levelRules.ts:LevelRules.world.replacedPlacements':
    'Placement identities omitted by the common district placement registry.',
  'src/sim/level/levelRules.ts:LevelRules.world.walkableAreas': 'Authored rectangles supplied to the common walkable-geometry calculation.',
  'src/sim/missions/kit/props.ts:GunfireOptions.slot': 'Numeric event slot added to the common deterministic gunfire event identifier.',
  'src/sim/missions/kit/props.ts:GunfireOptions.slots': 'Numeric stride multiplied by the tick in the common gunfire event identifier.',
  'src/sim/missions/levelShell.ts:LevelPrefetch.actions': 'Action asset identities posted to the common prefetch worker.',
  'src/sim/missions/levelShell.ts:LevelPrefetch.assets.decay': 'Asset appearance variant posted to the common prefetch worker.',
  'src/sim/missions/levelShell.ts:LevelPrefetch.placementDecay': 'Asset-to-appearance metadata posted to the common prefetch worker.',
  'src/sim/missions/types.ts:MissionDef.gates.anchor': 'Anchor identity resolved by the common mission gate assembler.',
  'src/sim/missions/types.ts:MissionState.phase': 'Current phase maintained by the shared mission lifecycle.',
  'src/sim/missions/types.ts:MissionState.result': 'Outcome data maintained by the shared mission result lifecycle.',
  'src/sim/missions/types.ts:MissionState.timeOfDay': 'Current lighting/weather preset maintained by the common mission clock.',
  'src/sim/missions/types.ts:Trigger.anchor': 'Authored position identity evaluated by the common mission trigger engine.',
  'src/sim/missions/types.ts:Trigger.count': 'Numeric event-count threshold evaluated by the common mission trigger engine.',
  'src/sim/missions/types.ts:Trigger.seconds': 'Numeric duration evaluated by the common mission trigger clock.',
  'src/sim/missions/types.ts:Trigger.type': 'Trigger expression kind evaluated by the shared mission graph engine for every mission.',
  'src/sim/npc/Civilians.ts:CivilianSpawnOptions.model': 'Authored model identity supplied to the common civilian appearance factory.',
  'src/sim/npc/types.ts:AllyState.follow.breakFree': 'Optional term of the common follow order: catch up after a broken grab.',
  'src/sim/npc/types.ts:AllyState.follow.breakFree.beyondM': 'Leader distance from which the common follow order grants the catch-up.',
  'src/sim/npc/types.ts:AllyState.follow.breakFree.graceS': 'Duration of the catch-up in the common follow order.',
  'src/sim/npc/types.ts:AllyState.follow.breakFree.pressOnM': 'Leader distance from which a follower no longer stops for contact blows.',
  'src/sim/npc/types.ts:AllyState.follow.breakoutUntil': 'Deadline maintained by the common allied follow escape clock.',
  'src/sim/npc/types.ts:Civilian.vehicleYield.speed': 'Pace of the common run out of the way of a vehicle.',
  'src/sim/npc/types.ts:CivilianActivity.prop': 'Prop identity carried by the common civilian activity schedule.',
  'src/sim/outbreak/Outbreak.ts:PedestrianOptions.faces':
    'Authored appearance identities supplied to the common pedestrian appearance factory.',
  'src/sim/outbreak/allyCombatStrategy.ts:TargetOrder.score': 'Numeric target weight compared by the common allied target-order selector.',
  'src/sim/root/SimWorld.ts:SimWorld.storyLock.skip': 'Pending skip-input state maintained by the common story-lock lifecycle.',
  'src/sim/steering/TrapRescue.ts:TrapRescue.carriedActorIds':
    'Actor identities excluded from the ordinary rescue-nearest-body query while carried.',
  'src/sim/steering/steer.ts:ImmediateSolve.budget': 'Numeric A-star expansion budget supplied to the common bounded route solver.',
  'src/sim/world/ContactGeometry.ts:ContactGeometry.yield.belowMs':
    'Physical speed threshold supplied by the declared courier-yield geometry seam.',
  'src/sim/world/ContactGeometry.ts:ContactGeometry.yield.inputMax':
    'Input magnitude threshold supplied by the declared courier-yield geometry seam.',
  'src/sim/world/ContactGeometry.ts:ContactGeometry.space.radiusM':
    'Follower-to-courier spacing supplied by the declared courier-space geometry seam (first-person eye clearance).',
  'src/sim/world/Doors.ts:OpenDoor.at': 'Current door position consumed by common door animation and collision.',
  'src/sim/world/types.ts:ProgressionSnapshot.campaign': 'Serialized campaign state carried by the common world snapshot lifecycle.',
  'src/sim/world/types.ts:ProgressionSnapshot.pickups': 'Serialized pickup history carried by the common world snapshot lifecycle.',
  'src/content/districts/types.ts:PositionRef.x': 'Horizontal coordinate resolved by the common authored-position lookup.',
  'src/content/districts/types.ts:PositionRef.z': 'Depth coordinate resolved by the common authored-position lookup.',
  'src/data/actions/schema.ts:ActionDef.magazine': 'Magazine capacity supplied to the common ammunition and reload operation.',
  'src/data/actions/schema.ts:ActionDef.reloadTime': 'Reload duration supplied to the common weapon clock.',
  'src/data/minigun.ts:GunPlacement.x': 'Horizontal emplacement coordinate used by common mounted-gun placement.',
  'src/data/minigun.ts:GunPlacement.y': 'Vertical emplacement coordinate used by common mounted-gun placement.',
  'src/data/minigun.ts:GunPlacement.yaw': 'Emplacement rotation used by common mounted-gun placement.',
  'src/data/minigun.ts:GunPlacement.z': 'Depth emplacement coordinate used by common mounted-gun placement.',
  'src/data/weather.ts:WeatherPreset.flakes':
    'Flake intensity supplied by every weather preset and blended by the common weather calculation.',
  'src/data/weather.ts:WeatherPreset.fog': 'Fog intensity supplied by every weather preset and blended by the common weather calculation.',
  'src/sim/ai/Search.ts:HumanBrain.biteTargetId':
    'Current bite-target identity maintained by the shared human brain; zero means no current target.',
  'src/sim/ai/Search.ts:HumanBrain.cueUntil': 'Herd-cue deadline maintained by the shared human brain.',
  'src/sim/ai/Search.ts:HumanBrain.focusBiasM':
    'Distance bias added to the shared human-brain target score; omission uses the common zero bias.',
  'src/sim/ai/Search.ts:HumanBrain.seenTick': 'Tick of the last known target position of the shared human brain.',
  'src/sim/ai/Search.ts:HumanBrain.seenX': 'Last known horizontal target position: where the shared human brain searches.',
  'src/sim/ai/Search.ts:HumanBrain.seenZ': 'Last known depth target position: where the shared human brain searches.',
  'src/sim/ai/Search.ts:SearchPlan.originX': 'Horizontal origin of the shared search plan.',
  'src/sim/ai/Search.ts:SearchPlan.originZ': 'Depth origin of the shared search plan.',
  'src/sim/ai/types.ts:InfectedSpecialAttack.destination': 'Target position used by the shared special-attack movement step.',
  'src/sim/ai/types.ts:InfectedSpecialAttack.destination.x':
    'Horizontal target coordinate used by the shared special-attack movement step.',
  'src/sim/ai/types.ts:InfectedSpecialAttack.destination.z': 'Depth target coordinate used by the shared special-attack movement step.',
  'src/sim/ai/types.ts:InfectedSpecialAttack.impactTick': 'Impact deadline used by the common special-attack phase clock.',
  'src/sim/ai/types.ts:InfectedSpecialAttack.target.id': 'Target actor identity carried by the common special-attack record.',
  'src/sim/ai/types.ts:InfectedSpecialAttack.target.x': 'Horizontal target coordinate carried by the common special-attack record.',
  'src/sim/ai/types.ts:InfectedSpecialAttack.target.z': 'Depth target coordinate carried by the common special-attack record.',
  'src/sim/ai/types.ts:InfectedState.pressureTarget.id':
    'Temporary target identity consumed by the ordinary infected target-selection step.',
  'src/sim/ai/types.ts:InfectedState.pressureTarget.until': 'Expiry deadline consumed by the ordinary infected target-selection step.',
  'src/sim/combat/ActionRunner.ts:Attack.aim.y': 'Vertical aiming coordinate consumed by common projectile and hit-query geometry.',
  'src/sim/combat/HitQuery.ts:RayPoint.y': 'Vertical coordinate consumed by common ray-hit geometry.',
  'src/sim/district/loader.ts:ScenarioDefinition.ground': 'Ground-plane dimensions and origin used by common scenario assembly.',
  'src/sim/district/loader.ts:ScenarioDefinition.ground.center': 'Ground-plane origin used by common scenario assembly.',
  'src/sim/district/loader.ts:ScenarioDefinition.ground.center.x': 'Horizontal ground-plane origin used by common scenario assembly.',
  'src/sim/district/loader.ts:ScenarioDefinition.ground.center.z': 'Depth ground-plane origin used by common scenario assembly.',
  'src/sim/district/loader.ts:ScenarioDefinition.ground.depth': 'Ground-plane depth used by common scenario assembly.',
  'src/sim/district/loader.ts:ScenarioDefinition.ground.width': 'Ground-plane width used by common scenario assembly.',
  'src/sim/district/loader.ts:ScenarioDefinition.player': 'Initial courier pose used by the common scenario loader.',
  'src/sim/district/loader.ts:ScenarioDefinition.walls.playerHalfX': 'Horizontal collision half-extent supplied to common wall collision.',
  'src/sim/district/loader.ts:ScenarioDefinition.walls.playerHalfZ': 'Depth collision half-extent supplied to common wall collision.',
  'src/sim/followers/types.ts:TrailFormation.compressAfterRows':
    'Row index beyond which the common trail geometry applies rear-row compression.',
  'src/sim/followers/types.ts:TrailFormation.compressM': 'Spacing subtracted per compressed rear row in the common trail geometry.',
  'src/sim/interact/Interactables.ts:DeviceOptions.halfX': 'Horizontal device collision half-extent used by common device assembly.',
  'src/sim/interact/Interactables.ts:DeviceOptions.halfZ': 'Depth device collision half-extent used by common device assembly.',
  'src/sim/interact/Interactables.ts:DeviceOptions.holdTime': 'Required hold duration used by the common interaction progress calculation.',
  'src/sim/missions/events.ts:MissionEvent.to.x': 'Horizontal destination carried by the common mission movement event.',
  'src/sim/missions/events.ts:MissionEvent.to.z': 'Depth destination carried by the common mission movement event.',
  'src/sim/missions/levelShell.ts:ScreenFade.inS': 'Fade-in duration used by the common screen-opacity interpolation.',
  'src/sim/missions/levelShell.ts:ScreenFade.outS': 'Fade-out duration used by the common screen-opacity interpolation.',
  'src/sim/nav/NavGrid.ts:NavGrid.playerBounds.x0': 'Minimum horizontal coordinate of the common player navigation bounds.',
  'src/sim/nav/NavGrid.ts:NavGrid.playerBounds.x1': 'Maximum horizontal coordinate of the common player navigation bounds.',
  'src/sim/nav/NavGrid.ts:NavGrid.playerBounds.z0': 'Minimum depth coordinate of the common player navigation bounds.',
  'src/sim/nav/NavGrid.ts:NavGrid.playerBounds.z1': 'Maximum depth coordinate of the common player navigation bounds.',
  'src/sim/outbreak/HouseEmergence.ts:HouseDoor.door': 'Refuge-door identifier used by common house emergence.',
  'src/sim/outbreak/HouseEmergence.ts:HouseDoor.floor': 'Sampled porch-floor heights used by common emergence movement interpolation.',
  'src/sim/outbreak/HouseEmergence.ts:HouseDoor.house': 'Building placement identifier used by common house emergence.',
  'src/sim/outbreak/HouseEmergence.ts:HouseDoor.nx': 'Horizontal component of the doorway outward normal.',
  'src/sim/outbreak/HouseEmergence.ts:HouseDoor.nz': 'Depth component of the doorway outward normal.',
  'src/sim/outbreak/HouseEmergence.ts:HouseDoor.queuePendingResidents': 'Whether those waiting for their admission stay behind the door of a common emergence.',
  'src/sim/outbreak/HouseEmergence.ts:HouseDoor.width': 'Clear opening of the door used by common house emergence.',
  'src/sim/outbreak/HouseEmergence.ts:HouseDoor.x': 'Horizontal doorway threshold coordinate used by common house emergence.',
  'src/sim/outbreak/HouseEmergence.ts:HouseDoor.z': 'Depth doorway threshold coordinate used by common house emergence.',
  'src/sim/outbreak/HouseEmergence.ts:HouseEmergence.walking.route':
    'Per-actor route coordinates consumed by the common house-emergence walk.',
  'src/sim/outbreak/types.ts:Refuge.id': 'Destination refuge identity used by the common civilian refuge lookup.',
  'src/sim/outbreak/types.ts:Refuge.x': 'Horizontal refuge position used by common civilian routing.',
  'src/sim/outbreak/types.ts:Refuge.z': 'Depth refuge position used by common civilian routing.',
  'src/sim/outbreak/types.ts:RefugeApproach.doorway': 'Door through which whoever takes refuge in the common outbreak walks in.',
  'src/sim/outbreak/types.ts:RefugeApproach.entryWaitTicks': 'Numeric waiting duration used by the common refuge-entry clock.',
  'src/sim/outbreak/types.ts:RefugeApproach.reachM': 'Physical arrival radius used by common refuge approach.',
  'src/sim/outbreak/types.ts:RefugeApproach.stopM': 'Physical stopping distance used by common refuge approach.',
  'src/sim/world/types.ts:EntitySnapshot.combat.allyResist':
    'Damage coefficient for non-courier attackers; omission uses the common unit multiplier.',
  'src/sim/world/types.ts:EntitySnapshot.combat.attacking':
    'Current action state maintained by the shared combat step for every fighting actor.',
  'src/sim/world/types.ts:EntitySnapshot.combat.damageMultiplier': 'Actor damage coefficient multiplied by the common damage operation.',
  'src/sim/world/types.ts:EntitySnapshot.combat.radius': 'Actor body radius consumed by shared combat hit tests.',
  'src/sim/world/types.ts:EntitySnapshot.combat.reaction':
    'Current reaction pose intent and swept knockback endpoints consumed by ordinary reaction presentation.',
  'src/sim/world/types.ts:EntitySnapshot.combat.staggerUntil': 'Stagger deadline maintained by the shared combat clock.',
  'src/sim/ai/infected/InfectedSystem.ts:AuthoredOrder.detourRadiusM':
    'Numeric detour radius supplied to the common authored-order route solver.',
  'src/sim/ai/infected/InfectedSystem.ts:AuthoredOrder.goalRadiusM':
    'Destination clearance radius supplied to the common authored-order route solver.',
  'src/sim/ai/infected/InfectedSystem.ts:AuthoredOrder.navigationRadiusM':
    'Body clearance radius supplied to the common authored-order route solver.',
  'src/sim/ai/infected/InfectedSystem.ts:AuthoredOrder.paceScale':
    'Numeric pace multiplier supplied to the common authored-order movement step.',
  'src/sim/ai/infected/InfectedSystem.ts:AuthoredOrder.targetId': 'Target actor identity carried by the common authored-order record.',
  'src/sim/combat/Damage.ts:DamageEvent.hitStopMs':
    'Duration in milliseconds supplied to the common damage hit-stop calculation; zero is an immediate continuation.',
  'src/sim/followers/types.ts:CompanionFollow.phase.leadS':
    'Lead time multiplied by the courier velocity in the common companion follow calculation.',
  'src/sim/followers/types.ts:CompanionFollow.phase.paceMs': 'Numeric companion pace used by the shared follow movement calculation.',
  'src/sim/followers/types.ts:CompanionFollow.phase.paceWithinM': 'Distance threshold for the common companion pace calculation.',
  'src/sim/followers/types.ts:FollowPlan.farRouteM': 'Physical courier-distance threshold for the common far-route calculation.',
  'src/sim/followers/types.ts:FormationPlan.compressAfterRows':
    'Row index beyond which the common formation geometry applies rear-row compression.',
  'src/sim/followers/types.ts:FormationPlan.compressM': 'Spacing subtracted per compressed rear row in the common formation geometry.',
  'src/sim/followers/types.ts:FormationPlan.forwardM': 'Forward offset applied to the common formation slot position.',
  'src/sim/followers/types.ts:FormationPlan.regroup.backM': 'Backward distance of the declared regroup slot.',
  'src/sim/followers/types.ts:FormationPlan.regroup.beyondM': 'Physical separation distance used to choose the declared regroup slot.',
  'src/sim/followers/types.ts:FormationPlan.regroup.sideM': 'Sideways distance of the declared regroup slot.',
  'src/sim/followers/types.ts:PaceRule.courier.farK': 'Distant courier-speed multiplier for the declared shared pace calculation.',
  'src/sim/followers/types.ts:PaceRule.courier.movingMs': 'Measured courier-speed threshold for the pace calculation.',
  'src/sim/followers/types.ts:PaceRule.courier.nearK': 'Nearby courier-speed multiplier for the declared shared pace calculation.',
  'src/sim/followers/types.ts:PaceRule.courier.splitM': 'Physical distance dividing nearby and distant pace bands.',
  'src/sim/followers/types.ts:PaceRule.courier.withinM': 'Physical distance within which the courier pace bands apply.',
  'src/sim/followers/types.ts:TrailFormation.firstM': 'Distance of the first row behind the courier on the walked trail.',
  'src/sim/followers/types.ts:TrailFormation.rowM': 'Spacing multiplied by the follower row index on the walked trail.',
  'src/sim/followers/types.ts:TrailFormation.sideM': 'Spacing multiplied by the follower column index on the walked trail.',
  'src/content/districts/types.ts:Aabb.navFootprint':
    'Oriented planar collision geometry consumed by the common collision and navigation calculations.',
  'src/content/districts/types.ts:Aabb.navFootprint.halfX': 'Horizontal half-extent used to construct the oriented navigation footprint.',
  'src/content/districts/types.ts:Aabb.navFootprint.halfZ': 'Depth half-extent used to construct the oriented navigation footprint.',
  'src/content/districts/types.ts:Aabb.navFootprint.x': 'Horizontal origin of the oriented navigation footprint.',
  'src/content/districts/types.ts:Aabb.navFootprint.yaw': 'Yaw used to rotate the oriented navigation footprint.',
  'src/content/districts/types.ts:Aabb.navFootprint.z': 'Depth origin of the oriented navigation footprint.',
  'src/content/districts/types.ts:DistrictGameplay.photoSpots.name':
    'Authored photo-position label consumed by the common photo-spot lookup.',
  'src/content/districts/types.ts:DistrictGameplay.photoSpots.offset':
    'Three-dimensional camera offset used to frame an authored photo target.',
  'src/content/districts/types.ts:DistrictGameplay.photoSpots.target':
    'Authored position reference resolved by the common district anchor lookup.',
  'src/content/districts/types.ts:DistrictGameplay.spawnVolumes.center':
    'Authored spawn center resolved by the common district anchor lookup.',
  'src/content/districts/types.ts:DistrictGameplay.spawnVolumes.radius':
    'Authored spawn radius consumed by the common spatial spawn calculation.',
  'src/content/districts/types.ts:DistrictLayout.bounds':
    'Exported district boundary polygon consumed by common layout and navigation calculations.',
  'src/content/districts/types.ts:DistrictLayout.buildings':
    'Exported building instances consumed by the common district renderer and collision assembly.',
  'src/content/districts/types.ts:DistrictLayout.buildings.label':
    'Authored building label supplied to common map and district presentation.',
  'src/content/districts/types.ts:DistrictLayout.decorations':
    'Baked micro-dressing positions consumed by common density and layout validation.',
  'src/content/districts/types.ts:DistrictLayout.layers.disableLights':
    'Light-group identifiers disabled by the common layout-layer filter.',
  'src/content/districts/types.ts:DistrictLayout.layers.remove': 'Placement identifiers removed by the common layout-layer filter.',
  'src/content/districts/types.ts:DistrictLayout.layers.tier': 'Quality tier associated with the common layout-layer record.',
  'src/content/districts/types.ts:DistrictLayout.surfaces': 'Exported surface polygons consumed by common terrain and contact lookup.',
  'src/content/districts/types.ts:DistrictLayout.zones': 'Named gameplay polygons consumed by common spatial zone lookup.',
  'src/data/buildingDoors.ts:Doorway.door.x': 'Horizontal doorway coordinate consumed by common door placement.',
  'src/data/buildingDoors.ts:Doorway.door.z': 'Depth doorway coordinate consumed by common door placement.',
  'src/sim/interact/Barricades.ts:BarricadeSlot.a': 'First endpoint used by common barricade placement geometry.',
  'src/sim/interact/Barricades.ts:BarricadeSlot.a.x': 'Horizontal coordinate of the first barricade endpoint.',
  'src/sim/interact/Barricades.ts:BarricadeSlot.a.z': 'Depth coordinate of the first barricade endpoint.',
  'src/sim/interact/Barricades.ts:BarricadeSlot.b': 'Second endpoint used by common barricade placement geometry.',
  'src/sim/interact/Barricades.ts:BarricadeSlot.b.x': 'Horizontal coordinate of the second barricade endpoint.',
  'src/sim/interact/Barricades.ts:BarricadeSlot.b.z': 'Depth coordinate of the second barricade endpoint.',
  'src/sim/interact/Barricades.ts:BarricadeSlot.depth': 'Authored obstacle depth used by common barricade geometry.',
  'src/sim/interact/Barricades.ts:BarricadeSlot.groupId': 'Authored obstacle-group identifier used by common barricade grouping.',
  'src/sim/interact/Barricades.ts:BarricadeSlot.height': 'Authored obstacle height used by common barricade geometry.',
  'src/sim/interact/Barricades.ts:BarricadeSlot.id': 'Authored obstacle identifier used by common barricade lookup.',
  'src/sim/interact/Barricades.ts:BarricadeSlot.initialHp': 'Initial obstacle health supplied to the common barricade damage operation.',
  'src/sim/steering/PickupPlacement.ts:Hull.x': 'Hull origin used by common pickup clearance geometry.',
  'src/sim/steering/PickupPlacement.ts:Hull.yaw': 'Hull rotation used by common pickup clearance geometry.',
  'src/sim/steering/PickupPlacement.ts:Hull.z': 'Hull origin used by common pickup clearance geometry.',
  'src/sim/npc/walkOut.ts:OpenDoorway.x': 'Horizontal place of an open doorway that somebody walks out through.',
  'src/sim/npc/walkOut.ts:OpenDoorway.z': 'Depth place of an open doorway that somebody walks out through.',
  'src/sim/npc/walkOut.ts:OpenDoorway.nx': 'Way out of the doorway, horizontal part.',
  'src/sim/npc/walkOut.ts:OpenDoorway.nz': 'Way out of the doorway, depth part.',
  'src/sim/npc/walkOut.ts:OpenDoorway.half': 'Half the width of the opening, for the lane of the common walk out.',
  'src/sim/npc/walkOut.ts:OpenDoorway.depth': 'Thickness of the wall outside the doorway, for the lane of the common walk out.',
  'src/sim/npc/walkOut.ts:OpenDoorway.inside': 'How far the lane reaches into the building in the common walk out.',
  'src/sim/npc/walkOut.ts:WalkOut.at': 'Tick from which the common walk out leads somebody.',
  'src/sim/npc/walkOut.ts:WalkOut.floor': 'Height of the floor inside, that the common walk out steps down from.',
  'src/sim/npc/walkOut.ts:WalkOut.path': 'Places on the way out that the common walk out leads along.',
  'src/sim/npc/walkOut.ts:WalkOut.foot': 'How far along the common walk out the last step down reaches.',
  'src/sim/npc/walkOut.ts:WalkOut.path.x': 'Horizontal place on the way that the common walk out leads along.',
  'src/sim/npc/walkOut.ts:WalkOut.path.z': 'Depth place on the way that the common walk out leads along.',
  'src/sim/npc/walkOut.ts:WalkOut.steps': 'Where the common walk out goes down from the floor inside to the street.',
  'src/sim/npc/walkOut.ts:WalkOut.speed': 'Pace of the common walk out.',
  'src/sim/world/solidTypes.ts:Point.yaw': 'Authored point rotation used by common oriented geometry.',
  'src/render/game/Horizon.ts:SkyPalette.zenith': 'Colour overhead, first stop of the gradient the common street sky is painted with.',
  'src/render/game/Horizon.ts:SkyPalette.horizon': 'Colour low over the roofs, last stop of the gradient the common street sky is painted with.',
  'src/render/game/Horizon.ts:SkyPalette.cloud': 'Colour and strength of the clouds painted into the common street sky.',
  'src/render/game/Horizon.ts:SkyPalette.hills': 'Colour of the far hill line painted into the common street sky.',
  'src/render/game/Horizon.ts:SkyPalette.town': 'Colour of the far house line painted into the common street sky.',
  'src/render/game/Horizon.ts:SkyPalette.trees': 'Colour of the far tree line painted into the common street sky.',
  'src/render/shots.ts:Shot.frame': 'Placing of one authored picture of a scene, consumed by the common shot camera.',
  'src/render/shots.ts:Shot.size': 'Kind of one authored picture of a scene, consumed by the common shot camera.',
  'src/render/shots.ts:Sees.at': 'Heads and things that a picture has to show, asked by the shot camera while it looks for its place.',
  'src/render/shots.ts:Sees.free': 'Whether the lens may stand at a point, asked by the shot camera while it looks for its place.',
  'src/render/shots.ts:Sees.covered': 'Scenery without collision between the lens and a point, asked by the shot camera while it looks for its place.',
  'src/render/shots.ts:Point3.y': 'Height of a point that the shot camera looks from or at.',
  'src/render/shots.ts:Point.x': 'Place of a point that the shot camera looks from or at.',
  'src/render/shots.ts:Point.z': 'Place of a point that the shot camera looks from or at.',
  'src/render/FilmScene.ts:Take.sees': 'Whom one picture of a scene has to show, handed to the shot camera while it looks for its place.',
  'src/core/InputFrame.ts:InputFrame.brake':
    'Logical vehicle-brake input, supplied by ordinary input devices and consumed by the common driving step.',
  'src/core/InputFrame.ts:InputFrame.drive': 'Logical vehicle axes carried by the common input frame for every driving device.',
  'src/core/InputFrame.ts:InputFrame.drive.steer': 'Signed steering axis carried by the common input frame.',
  'src/core/InputFrame.ts:InputFrame.drive.throttle': 'Signed throttle axis carried by the common input frame.',
  'src/core/InputFrame.ts:InputFrame.move': 'Screen-relative walking vector consumed by the common locomotion step.',
  'src/core/InputFrame.ts:InputFrame.selectedActiveSlot':
    'Requested carried-list index consumed by the common loadout selection operation.',
  'src/core/InputFrame.ts:InputFrame.selectedLegacyWeaponKey':
    'Recorded legacy weapon shortcut consumed by the shared replay/input decoder.',
  'src/core/InputFrame.ts:InputFrame.selectedPositionWeaponKey': 'Recorded rack position consumed by the shared replay/input decoder.',
  'src/core/InputFrame.ts:InputFrame.selectedSlot': 'Requested rack side and slot consumed by the common loadout selection operation.',
  'src/core/InputFrame.ts:InputFrame.selectedWeaponKey':
    'Requested fixed weapon shortcut consumed by the common loadout selection operation.',
  'src/core/InputFrame.ts:InputFrame.selector': 'Signed rack-cycle pulse consumed by the common loadout selection operation.',
  'src/core/InputFrame.ts:InputFrame.swapLast':
    'Logical last-weapon input consumed by the same loadout selection operation for every device.',
  'src/sim/missions/types.ts:MissionResult.damage': 'Measured damage supplied to the common result presentation and save record.',
  'src/sim/missions/types.ts:MissionResult.deaths': 'Observed death count supplied to the common result presentation and save record.',
  'src/sim/missions/types.ts:MissionResult.kills': 'Observed kill count supplied to the common result presentation and save record.',
  'src/sim/missions/types.ts:MissionResult.knockdowns':
    'Observed knockdown count supplied to the common result presentation and save record.',
  'src/sim/missions/types.ts:MissionResult.optionalObjectives':
    'Completed optional-objective identifiers supplied to common mission result bookkeeping.',
  'src/sim/missions/types.ts:MissionResult.time': 'Elapsed mission ticks supplied to the common result presentation and save record.',
  'src/sim/steering/Unstick.ts:UnstickPolicy.radius': 'Body radius used by the shared pocket-escape clearance search.',
  'src/sim/steering/steer.ts:SteerOptions.gain': 'Brake gain multiplied by remaining travel distance in the shared steering solver.',
  'src/sim/steering/steer.ts:SteerOptions.nav': 'Navigation-grid instance supplied to every invocation of the shared steering solver.',
  'src/sim/steering/steer.ts:SteerOptions.radius': 'Body clearance radius supplied to every invocation of the shared steering solver.',
  'src/sim/steering/steer.ts:SteerOptions.solve':
    'Queued or immediate bounded-search data consumed by the common steering solver across actor roles.',
  'src/sim/steering/steer.ts:SteerOptions.speed': 'Travel speed supplied to every invocation of the shared steering solver.',
  'src/sim/steering/steer.ts:SteerOptions.stop': 'Arrival distance used in the shared steering distance calculation.',
  'src/sim/steering/steer.ts:SteerOptions.unstick':
    'Escape radius and motion coefficients supplied to every invocation of the shared steering solver.',
  'src/sim/vehicles/Boarding.ts:BoardingConfig.budget': 'Numeric A-star expansion budget for the common boarding walk.',
  'src/sim/vehicles/Boarding.ts:BoardingConfig.fallback.admitM':
    'Admission distance compared against actual body distance by the common fallback boarding walk.',
  'src/sim/vehicles/Boarding.ts:BoardingConfig.fallback.budget': 'Numeric route expansion budget for the common fallback boarding walk.',
  'src/sim/vehicles/Boarding.ts:BoardingConfig.fallback.ms': 'Travel speed used arithmetically by the common fallback boarding walk.',
  'src/sim/vehicles/Boarding.ts:BoardingConfig.farM': 'Distance threshold used to scale the common boarding route budget.',
  'src/sim/vehicles/Boarding.ts:BoardingConfig.stallTicks': 'Duration threshold for the common boarding stall-recovery clock.',
  'src/sim/vehicles/Boarding.ts:BoardingOrder.signals': 'Caller-supplied receipt namespace used by the shared boarding event emitter.',
  'src/sim/vehicles/Boarding.ts:BoardingSpot.vehicleId': 'Destination vehicle identifier associated with an authored boarding position.',
  'src/sim/vehicles/Boarding.ts:BoardingState.assisting': 'Member identifiers receiving the common stalled-boarding recovery walk.',
  'src/sim/vehicles/Boarding.ts:BoardingState.boarded':
    'Ordered member identifiers maintained by the shared boarding service for every boarding group.',
  'src/sim/vehicles/Boarding.ts:BoardingState.entering': 'Per-member admission-start ticks maintained by the shared boarding service.',
  'src/sim/vehicles/Boarding.ts:BoardingState.from': 'Per-member starting poses maintained by the shared boarding transition.',
  'src/sim/vehicles/Boarding.ts:BoardingState.lastEnterAt': 'Most recent admission tick used by the shared boarding cadence calculation.',
  'src/sim/vehicles/Boarding.ts:BoardingState.progress': 'Per-member stall and recovery state maintained by the shared boarding service.',
  'src/sim/vehicles/Boarding.ts:BoardingState.spots': 'Stable per-member queue indices maintained by the shared boarding service.',
  'src/sim/vehicles/climbIn.ts:Tread.up': 'Height of a vehicle step above the ground, used by the common way in and out.',
  'src/sim/vehicles/climbIn.ts:Tread.x': 'Horizontal place of a vehicle step, used by the common way in and out.',
  'src/sim/vehicles/climbIn.ts:Tread.z': 'Depth place of a vehicle step, used by the common way in and out.',
  'src/sim/vehicles/types.ts:CarTransition.carId': 'Vehicle identifier carried by the common vehicle transition event.',
  'src/sim/vehicles/types.ts:CarTransition.from': 'Starting pose carried by the common vehicle transition event.',
  'src/sim/vehicles/types.ts:CarTransition.kind': 'Entry or exit phase carried by the common vehicle transition event.',
  'src/sim/vehicles/types.ts:CarTransition.side': 'Door side carried by the common vehicle transition event.',
  'src/sim/vehicles/types.ts:CarTransition.tick': 'Simulation tick carried by the common vehicle transition event.',
  'src/sim/vehicles/types.ts:VehiclePassenger.from': 'Starting pose interpolated by the shared passenger transition operation.',
  'src/sim/vehicles/types.ts:VehiclePassenger.id': 'Actor identifier used by the common passenger store.',
  'src/sim/vehicles/types.ts:VehiclePassenger.pauseUntil': 'Deadline used by the shared passenger transition clock.',
  'src/sim/vehicles/types.ts:VehiclePassenger.phase':
    'Entry, seated or exit state maintained by the shared passenger transition operation.',
  'src/sim/vehicles/types.ts:VehiclePassenger.seat': 'Seat index used by the common vehicle passenger positioning operation.',
  'src/sim/vehicles/types.ts:VehiclePassenger.side': 'Door side used by the shared passenger transition geometry.',
  'src/sim/vehicles/types.ts:VehiclePassenger.started': 'Start tick used by the shared passenger transition clock.',
  'src/sim/vehicles/types.ts:VehiclePassenger.to': 'Destination pose interpolated by the shared passenger transition operation.',
  'src/sim/level/levelRules.ts:LevelRules.allies.civilianGuardM':
    'Civilian guard engagement radius (m) around the guard or its haven; shared defence compares distances.',
  'src/sim/level/levelRules.ts:LevelRules.allies.finishAreas.reachM':
    'Attack reach (m) within an authored finishing area; shared combat compares it with the target distance.',
  'src/sim/level/levelRules.ts:LevelRules.allies.regroupBeyondMaxM':
    'Extra distance (m) beyond the follow band that ends a remote fight while the leader moves.',
  'src/sim/level/levelRules.ts:LevelRules.allies.squadPace.calmSecondRow':
    'Calm second-row slot geometry read by the shared squad formation arithmetic.',
  'src/sim/level/levelRules.ts:LevelRules.allies.squadPace.calmSecondRow.behindM':
    'Depth behind the leader of the calm second formation row in the shared slot arithmetic.',
  'src/sim/level/levelRules.ts:LevelRules.allies.squadPace.calmSecondRow.laneM':
    'Side offset of the calm second formation row in the shared slot arithmetic.',
  'src/sim/level/levelRules.ts:LevelRules.allies.squadPace.catchUpScale':
    'Pace multiplier of a calm officer at the outer edge of the follow band, applied by the shared formation solver.',
  'src/sim/level/levelRules.ts:LevelRules.allies.squadPace.leadBaseM':
    'Base lead distance (m) of a moving squad slot, added by the shared formation solver.',
  'src/sim/level/levelRules.ts:LevelRules.allies.squadPace.leadDivisor':
    'Divisor applied to leader speed to derive the slot lead; shared formation arithmetic.',
  'src/sim/level/levelRules.ts:LevelRules.allies.squadPace.leadMaxM':
    'Upper clamp (m) on the formation lead, applied with Math.min for every level.',
  'src/sim/level/levelRules.ts:LevelRules.allies.squadPace.regroupScale':
    'Multiplier applied to the regroup distance in the shared formation solver.',
  'src/sim/level/levelRules.ts:LevelRules.allies.squadPace.sidestepScale':
    'Multiplier applied to the squad sidestep offset in the shared formation solver.',
  'src/sim/level/levelRules.ts:LevelRules.civilians.survivorPickupM':
    'Shared rule defaults and overrides supply civilians.survivorPickupM: Maximum ground-weapon pickup distance for following survivors (m); 0 reaches only an item underfoot.',
  'src/sim/level/levelRules.ts:LevelRules.companion.farRouteBudget':
    'Route budget for a dog more than 6 m away; the shared default uses the ordinary budget.',
  'src/sim/level/levelRules.ts:LevelRules.companion.leadMovingS':
    'Shared rule defaults and overrides supply companion.leadMovingS: Moving lead time (s) for the companion.',
  'src/sim/level/levelRules.ts:LevelRules.companion.leadUnderThreatS':
    'Lead (s) when the courier sprints with infected near the dog; the shared default uses the base lead.',
  'src/sim/level/levelRules.ts:LevelRules.companion.minPaceMs':
    'Shared rule defaults and overrides supply companion.minPaceMs: Minimum follow pace (m/s).',
  'src/sim/level/levelRules.ts:LevelRules.director.characterCaps':
    'Character cap a rising body must leave room under; the shared population budget falls back to no cap.',
  'src/sim/level/levelRules.ts:LevelRules.director.fallbackFrameScale':
    'Frame scale used before camera position is known, multiplied into the off-screen guard radius.',
  'src/sim/level/levelRules.ts:LevelRules.director.frameMarginM':
    'Shared rule defaults and overrides supply director.frameMarginM: Spawns keep this guard band (m) outside the camera frame.',
  'src/sim/level/levelRules.ts:LevelRules.director.frameRadiusM':
    'Shared rule defaults and overrides supply director.frameRadiusM: Minimum camera radius (m) protected by off-screen tests, plus scale before camera position is known.',
  'src/sim/level/levelRules.ts:LevelRules.followers.briskSwayM':
    'Sway amplitude (m) while tracking briskly; the shared default uses the ordinary swayM.',
  'src/sim/level/levelRules.ts:LevelRules.infected.alphaHpScale':
    'Shared rule defaults and overrides supply infected.alphaHpScale: Alpha health factor.',
  'src/sim/level/levelRules.ts:LevelRules.infected.concealedPathCost':
    'Shared rule defaults and overrides supply infected.concealedPathCost: Infected navigation cost multiplier inside concealing cover; 1 is ordinary ground cost.',
  'src/sim/level/levelRules.ts:LevelRules.infected.outrunGapM':
    'Forward gap (m) compared with the chaser-to-courier distance before a region chaser releases its target.',
  'src/sim/level/levelRules.ts:LevelRules.infected.pressInterruptM':
    'Distance (m) inside which another noticed person interrupts a directed approach; shared reactions compare it.',
  'src/sim/level/levelRules.ts:LevelRules.infected.retirementDistanceM':
    'Minimum courier distance (m) compared when retiring an idle off-screen infected to free a slot.',
  'src/sim/level/levelRules.ts:LevelRules.infected.routeBudget':
    'Shared rule defaults and overrides supply infected.routeBudget: A* expansion budget per tick for the infected routes.',
  'src/sim/level/levelRules.ts:LevelRules.perception.concealingAreas.maxX':
    'Maximum X bound of an authored cover strip; the shared point-in-strip test compares against it.',
  'src/sim/level/levelRules.ts:LevelRules.perception.concealingAreas.minX':
    'Minimum X bound of an authored cover strip; the shared point-in-strip test compares against it.',
  'src/sim/level/levelRules.ts:LevelRules.perception.courierPriorityM':
    "Extra target weight (m) added to the courier's perception score; the shared default uses the system's pressure bias.",
  'src/sim/level/levelRules.ts:LevelRules.perception.concealedRustleM':
    'Shared rule defaults and overrides supply perception.concealedRustleM: hearing radius (m) of a courier running through concealing cover.',
  'src/sim/level/levelRules.ts:LevelRules.perception.hearingM':
    'Shared rule defaults and overrides supply perception.hearingM: Radius of the close awareness (m).',
  'src/sim/level/levelRules.ts:LevelRules.perception.shotHearingM':
    "Shared rule defaults and overrides supply perception.shotHearingM: Maximum shot answering radius (m), capped by the shot's own audible radius.",
  'src/sim/level/levelRules.ts:LevelRules.perception.shotRushM':
    'Shared rule defaults and overrides supply perception.shotRushM: Maximum distance (m) at which a human infected rushes a heard shot.',
  'src/sim/level/levelRules.ts:LevelRules.respawn.threatDelayS':
    'Seconds the infected ignore the respawned courier; the shared respawn clock falls back to the retry mercy delay.',
  'src/sim/level/levelRules.ts:LevelRules.vehicles.surfaceCaps.capMs':
    'Surface speed limit (m/s) compared against the car speed by the shared movement rule.',
  'src/sim/level/levelRules.ts:LevelRules.weather.fogZones.radiusM':
    'Radius (m) of an authored fog region, consumed by shared atmosphere interpolation.',
  'src/sim/level/levelRules.ts:LevelRules.world.districtWallThicknessM':
    "Shared rule defaults and overrides supply world.districtWallThicknessM: Thickness (m) of the walls sealing the district's outer boundary.",
  'src/sim/level/labFixture.ts:LabCureProbe.boundaryFrames': 'Number of observed frames at the cure boundary.',
  'src/sim/level/labFixture.ts:LabCureProbe.chargeTicks': 'Observed console-charge duration for the Scene Lab report.',
  'src/sim/level/labFixture.ts:LabCureProbe.creditsFrames': 'Number of observed frames displaying credits.',
  'src/sim/level/labFixture.ts:LabCureProbe.fanFrames': 'Number of observed frames with active cure fans.',
  'src/sim/level/labFixture.ts:LabCureProbe.health': 'Measured actor health indexed by actor identifier.',
  'src/sim/level/labFixture.ts:LabCureProbe.healthyDamage': 'Measured damage to healthy actors during the cure fixture.',
  'src/sim/level/labFixture.ts:LabCureProbe.insideFrames': 'Number of observed frames inside the cure radius.',
  'src/sim/level/labFixture.ts:LabCureProbe.insideMisses': 'Number of observed cure samples inside the radius that missed an actor.',
  'src/sim/level/labFixture.ts:LabCureProbe.last':
    'Last observed position and sampled state, used to measure changes between Scene Lab frames.',
  'src/sim/level/labFixture.ts:LabCureProbe.last.angles':
    'Last observed position and sampled state, used to measure changes between Scene Lab frames.',
  'src/sim/level/labFixture.ts:LabCureProbe.last.charge':
    'Last observed position and sampled state, used to measure changes between Scene Lab frames.',
  'src/sim/level/labFixture.ts:LabCureProbe.last.x':
    'Last observed position and sampled state, used to measure changes between Scene Lab frames.',
  'src/sim/level/labFixture.ts:LabCureProbe.last.z':
    'Last observed position and sampled state, used to measure changes between Scene Lab frames.',
  'src/sim/level/labFixture.ts:LabCureProbe.lateDeaths': 'Number of observed deaths after the cure release.',
  'src/sim/level/labFixture.ts:LabCureProbe.mistPuffs': 'Observed cure-mist particle count for the Scene Lab report.',
  'src/sim/level/labFixture.ts:LabCureProbe.outsideAdvance': 'Measured console-charge advance while outside the cure radius.',
  'src/sim/level/labFixture.ts:LabCureProbe.outsideFrames': 'Number of observed frames outside the cure radius.',
  'src/sim/level/labFixture.ts:LabCureProbe.playableTravel': 'Measured courier travel during playable ending frames.',
  'src/sim/level/labFixture.ts:LabCureProbe.pullScale': 'Measured cure-fan draw scale for the Scene Lab report.',
  'src/sim/level/labFixture.ts:LabCureProbe.radius': 'Measured cure effect radius for the Scene Lab report.',
  'src/sim/level/labFixture.ts:LabCureProbe.releaseCount': 'Number of observed cure releases.',
  'src/sim/level/labFixture.ts:LabCureProbe.samples':
    'Observed frame, position, state and distance samples collected for the Scene Lab report.',
  'src/sim/level/labFixture.ts:LabCureProbe.samples.charge':
    'Observed frame, position, state and distance samples collected for the Scene Lab report.',
  'src/sim/level/labFixture.ts:LabCureProbe.samples.distance':
    'Observed frame, position, state and distance samples collected for the Scene Lab report.',
  'src/sim/level/labFixture.ts:LabCureProbe.samples.fanLevel':
    'Observed frame, position, state and distance samples collected for the Scene Lab report.',
  'src/sim/level/labFixture.ts:LabCureProbe.samples.frame':
    'Observed frame, position, state and distance samples collected for the Scene Lab report.',
  'src/sim/level/labFixture.ts:LabCureProbe.samples.phase':
    'Observed frame, position, state and distance samples collected for the Scene Lab report.',
  'src/sim/level/labFixture.ts:LabCureProbe.samples.radius':
    'Observed frame, position, state and distance samples collected for the Scene Lab report.',
  'src/sim/level/labFixture.ts:LabCureProbe.smokeOverBudget': 'Number of observed frames exceeding the smoke budget.',
  'src/sim/level/labFixture.ts:LabCureProbe.survivors': 'Observed survivor count at the cure ending.',
  'src/sim/level/labFixture.ts:LabCureProbe.titleFrames': 'Number of observed frames displaying the ending title.',
  'src/sim/level/labFixture.ts:LabGunProbe.dismountTicks': 'Observed dismount durations collected for the Scene Lab report.',
  'src/sim/level/labFixture.ts:LabGunProbe.feetMin': 'Smallest measured courier foot height during the mounted-gun fixture.',
  'src/sim/level/labFixture.ts:LabGunProbe.firstRoundFrame': 'Frame index of the first observed mounted-gun round.',
  'src/sim/level/labFixture.ts:LabGunProbe.heatPeak': 'Largest measured mounted-gun heat.',
  'src/sim/level/labFixture.ts:LabGunProbe.hudFrames': 'Number of observed frames containing the mounted-gun HUD.',
  'src/sim/level/labFixture.ts:LabGunProbe.hudHeatErrorMax': 'Largest measured difference between HUD heat and simulated gun heat.',
  'src/sim/level/labFixture.ts:LabGunProbe.lockedFrames': 'Number of observed frames with a locked mounted gun.',
  'src/sim/level/labFixture.ts:LabGunProbe.mountedFrames': 'Number of observed mounted frames.',
  'src/sim/level/labFixture.ts:LabGunProbe.rounds': 'Observed mounted-gun round count for the Scene Lab report.',
  'src/sim/level/labFixture.ts:LabMegaProbe.distanceMinM': 'Smallest measured distance to the pursuit target.',
  'src/sim/level/labFixture.ts:LabMegaProbe.last':
    'Last observed position and sampled state, used to measure changes between Scene Lab frames.',
  'src/sim/level/labFixture.ts:LabMegaProbe.last.mode':
    'Last observed position and sampled state, used to measure changes between Scene Lab frames.',
  'src/sim/level/labFixture.ts:LabMegaProbe.last.x':
    'Last observed position and sampled state, used to measure changes between Scene Lab frames.',
  'src/sim/level/labFixture.ts:LabMegaProbe.last.z':
    'Last observed position and sampled state, used to measure changes between Scene Lab frames.',
  'src/sim/level/labFixture.ts:LabMegaProbe.modes': 'Counts of sampled pursuit modes for the Scene Lab report.',
  'src/sim/level/labFixture.ts:LabMegaProbe.samples':
    'Observed frame, position, state and distance samples collected for the Scene Lab report.',
  'src/sim/level/labFixture.ts:LabMegaProbe.samples.band':
    'Observed frame, position, state and distance samples collected for the Scene Lab report.',
  'src/sim/level/labFixture.ts:LabMegaProbe.samples.d':
    'Observed frame, position, state and distance samples collected for the Scene Lab report.',
  'src/sim/level/labFixture.ts:LabMegaProbe.samples.frame':
    'Observed frame, position, state and distance samples collected for the Scene Lab report.',
  'src/sim/level/labFixture.ts:LabMegaProbe.samples.mode':
    'Observed frame, position, state and distance samples collected for the Scene Lab report.',
  'src/sim/level/labFixture.ts:LabMegaProbe.speeds': 'Observed movement speeds collected for the Scene Lab report.',
  'src/sim/level/labFixture.ts:LabMegaProbe.stepFrame': 'Frame index of the largest observed displacement.',
  'src/sim/level/labFixture.ts:LabMegaProbe.stepMaxM': 'Largest observed displacement between sampled frames.',
  'src/sim/level/labFixture.ts:LabMegaProbe.stuckLevelMax': 'Largest observed stuck counter collected for the Scene Lab report.',
  'src/core/findClear.ts:Point.x': 'Every ring-search point supplies an x coordinate, added to the sampled horizontal offset.',
  'src/core/findClear.ts:Point.z': 'Every ring-search point supplies a z coordinate, added to the sampled depth offset.',
  'src/core/findClear.ts:Ring.startAngle':
    'The ring-search angular origin offsets its trig samples; omission uses the common zero-angle origin.',
  'src/sim/world/ClearanceVolumes.ts:ClearanceVolume.length':
    'Every clearance hull supplies its length to the same expanded OBB distance calculation.',
  'src/sim/world/ClearanceVolumes.ts:ClearanceVolume.width':
    'Every clearance hull supplies its width to the same expanded OBB distance calculation.',
  'src/sim/world/ClearanceVolumes.ts:ClearanceVolume.marginM':
    'Every clearance hull supplies its expansion margin to the same OBB distance calculation.',
  'src/sim/world/ClearanceVolumes.ts:ClearanceVolumes.footprint':
    'The common clearance solver stores humanoid, quadruped and seated-pose dimensions, initialized to zero on every world.',
  'src/sim/vehicles/VehicleBody.ts:DriveIntent.throttle':
    'Every drive intent supplies a signed throttle axis multiplied by the common vehicle engine force.',
  'src/sim/vehicles/VehicleBody.ts:VehicleBody.speed':
    'Every vehicle body maintains its measured speed for the common steering and force calculations.',
  'src/sim/vehicles/VehicleBody.ts:VehicleBody.forwardSpeed':
    'Every vehicle body maintains its signed forward speed for reversing and engine taper calculations.',
  'src/sim/vehicles/VehicleBody.ts:VehicleBody.steeringAngle':
    'Every vehicle body maintains its steering angle for the common wheel-steering integration.',
  'src/sim/vehicles/VehicleBody.ts:VehicleBody.overspeedDamp':
    'Every vehicle body supplies an overspeed damping coefficient, initialized to zero and applied arithmetically to excess speed.',
  'src/sim/vehicles/VehicleBody.ts:VehicleBody.wheels.rotation':
    'Per-wheel roll angle maintained by common vehicle integration or a kinematic scripted ride and drawn by the shared chassis view.',
  'src/sim/vehicles/VehicleBody.ts:VehicleBody.wheels.steer':
    'Per-wheel steer angle maintained by common vehicle integration or a kinematic scripted ride and drawn by the shared chassis view.',
  'src/sim/vehicles/VehicleBody.ts:VehicleBody.wheels.suspension':
    'Per-wheel suspension travel maintained by common vehicle integration or a kinematic scripted ride and drawn by the shared chassis view.',
  'src/sim/level/level.ts:Vec2.x': 'Every regroup position supplies its horizontal coordinate for distance and route calculations.',
  'src/sim/level/level.ts:Vec2.z': 'Every regroup position supplies its depth coordinate for distance and route calculations.',
};
