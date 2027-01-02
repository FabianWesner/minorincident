/** Declared one-level presentation seams. Keep the owner and reason beside the view contract they justify. */
export const levelViewSeams = {
  'presentation.config.crowd.distantAlpha': { dispatch: 'level', levels: ['L4'], reason: 'The breach Alphas are visible down the street before reaching the usual crowd range.' },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.civilianAlarm': { dispatch: 'level', levels: ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10'], reason: 'Scripted evacuation phases signal danger even for calm followers.' },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.fullRateCastLimit': { dispatch: 'level', levels: ['L7', 'L8'], reason: 'In a packed escort preserve full detail near the player and bound secondary gait solves and shadow submissions.' },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.platform': { dispatch: 'level', levels: ['L4'], reason: 'The quartermaster stands on a raised wooden step at the supply counter.' },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.platform.x': { dispatch: 'level', levels: ['L4'], reason: 'East coordinate of the quartermaster’s step.' },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.platform.z': { dispatch: 'level', levels: ['L4'], reason: 'South coordinate of the quartermaster’s step.' },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.platform.halfX': { dispatch: 'level', levels: ['L4'], reason: 'Half the width of the quartermaster’s step.' },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.platform.halfZ': { dispatch: 'level', levels: ['L4'], reason: 'Half the depth of the quartermaster’s step.' },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.platform.topM': { dispatch: 'level', levels: ['L4'], reason: 'The top of the step supports the quartermaster’s feet during the handoff.' },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.vehiclesOnSide': { dispatch: 'level', levels: ['L3'], reason: 'Wrecks lie on their sides at the pile-ups while retaining the authored roadblock footprints.' },
  'src/presentation/levelViewConfig.ts:AccentFire.preburnS': { dispatch: 'level', levels: ['L2', 'L4', 'L7', 'L9'], reason: 'Smoke is already rising from the stopped vehicles on arrival.' },
  'src/presentation/levelViewConfig.ts:AccentFire.radiance': { dispatch: 'level', levels: ['L2', 'L4', 'L7', 'L9'], reason: 'Burning vehicles illuminate the rescue and evacuation routes.' },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.crownRadiusScale': { dispatch: 'level', levels: ['L2'], reason: 'Prune the tree overlooking the rescue lane while preserving its trunk and collision.' },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.modelBaseOffsetsM': { dispatch: 'level', levels: ['L2', 'L3'], reason: 'Align the rescue bridge with the road and loose debris with the raised pavements.' },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.tiledWalls': { dispatch: 'level', levels: ['L6'], reason: 'Close walls and retaining faces share glazed relief where the lens comes close.' },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.section': { dispatch: 'level', levels: ['L6'], reason: 'Rooms under a roof are shown sawn open from above.' },
  'src/presentation/levelViewConfig.ts:SectionPlan.floor': { dispatch: 'level', levels: ['L6'], reason: 'Floor of the rooms, from which the height of the cut is counted.' },
  'src/presentation/levelViewConfig.ts:SectionPlan.stair': { dispatch: 'level', levels: ['L6'], reason: 'The cut climbs with the stairs to the street.' },
  'src/presentation/levelViewConfig.ts:SectionPlan.stair.x': { dispatch: 'level', levels: ['L6'], reason: 'Where the stairs begin and end.' },
  'src/presentation/levelViewConfig.ts:SectionPlan.stair.rise': { dispatch: 'level', levels: ['L6'], reason: 'Height of the street over the platform.' },
  'src/presentation/levelViewConfig.ts:SectionPlan.over': { dispatch: 'level', levels: ['L6'], reason: 'Height of the cut through the far walls.' },
  'src/presentation/levelViewConfig.ts:SectionPlan.near': { dispatch: 'level', levels: ['L6'], reason: 'Walls on the lens side that would hide the rooms.' },
  'src/presentation/levelViewConfig.ts:SectionPlan.nearOver': { dispatch: 'level', levels: ['L6'], reason: 'Height that is left of the walls on the lens side.' },
  'src/presentation/levelViewConfig.ts:SectionPlan.openX': { dispatch: 'level', levels: ['L6'], reason: 'Beyond it there is open sky and nothing is cut.' },
  'src/render/district/DistrictDressing.ts:PavingNodes.wallMap': { dispatch: 'level', levels: ['L6'], reason: 'Facings in front of the shelter walls carry the same glazed relief and are cut with them.' },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.dressedPlacements': { dispatch: 'level', levels: ['L6'], reason: 'Fit shelter bedding at authored anchors.' },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.backdropParking': { dispatch: 'level', levels: ['L8'], reason: 'Park the embedded sedan on the inaccessible service road outside the wall.' },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.modelAssets': { dispatch: 'level', levels: ['L1', 'L2', 'L3', 'L5', 'L8'], reason: 'Use the staffed clinic, local street furniture, debris and a dropped prop in place of the held model.' },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.civilianCorpseLod': { dispatch: 'level', levels: ['L6', 'L7'], reason: 'Budget fallen bystanders for crowded retreats and evacuations.' },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.civilianCorpseLod.low': { dispatch: 'level', levels: ['L6', 'L7'], reason: 'Use distant detail for fallen bystanders on the low evacuation setting.' },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.civilianCorpseLod.high': { dispatch: 'level', levels: ['L6', 'L7'], reason: 'Freeze detailed bodies at eye height and middle detail in the evacuation crowd.' },
  'src/presentation/levelViewConfig.ts:EffectsViewConfig.ashOpacity': { dispatch: 'level', levels: ['L5', 'L7'], reason: 'Limit ash deposits to preserve road markings, wrecks and evacuation crowds at full accumulation.' },
  'src/presentation/levelViewConfig.ts:EffectsViewConfig.ambientFires': { dispatch: 'level', levels: ['L2'], reason: 'The route passes burning buildings before the player arrives. Persistent fire uses the blast pool without gameplay hazards.' },
  'src/presentation/levelViewConfig.ts:ActorViewConfig.modelAssets': { dispatch: 'level', levels: ['L4', 'L9'], reason: 'Moving tankers use the bowser body instead of the parked bulk carrier.' },
  'src/presentation/levelViewConfig.ts:ActorViewConfig.twoHandedProp': { dispatch: 'level', levels: ['L1'], reason: 'The courier and technician pass an object that must stay centred between their grips.' },
  'src/presentation/levelViewConfig.ts:CourierViewConfig.outfit': { dispatch: 'level', levels: ['L1'], reason: 'The opening route equips the survivor with the courier uniform before field gear is available.' },
  'src/presentation/levelViewConfig.ts:ActorViewConfig.companionModel': { dispatch: 'level', levels: ['L1'], reason: 'The delivery harness changes to a travelling kit after the rescue.' },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.copingStone': { dispatch: 'level', levels: ['L2', 'L5'], reason: 'The raised apron and torn pavement need non-emissive stone edging.' },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.platform': { dispatch: 'level', levels: ['L4'], reason: 'The quartermaster stands on a wooden step that is not part of the baked street.' },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.platform.x': { dispatch: 'level', levels: ['L4'], reason: 'Centre of the wooden step behind the counter.' },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.platform.z': { dispatch: 'level', levels: ['L4'], reason: 'Centre of the wooden step across the counter.' },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.platform.halfX': { dispatch: 'level', levels: ['L4'], reason: 'Half the length of the wooden step.' },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.platform.halfZ': { dispatch: 'level', levels: ['L4'], reason: 'Half the depth of the wooden step.' },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.platform.topM': { dispatch: 'level', levels: ['L4'], reason: 'Standing height on the wooden step.' },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.steps': { dispatch: 'level', levels: ['L1'], reason: 'The entrance pad extends past its visible step. Soles need the actual contact profile.' },
  'src/presentation/levelViewConfig.ts:SurfaceStep.x': { dispatch: 'level', levels: ['L1'], reason: 'Centre of the step across the doorway.' },
  'src/presentation/levelViewConfig.ts:SurfaceStep.halfWidth': { dispatch: 'level', levels: ['L1'], reason: 'Half the clear opening that the stone supports.' },
  'src/presentation/levelViewConfig.ts:SurfaceStep.height': { dispatch: 'level', levels: ['L1'], reason: 'Standing height on the landing.' },
  'src/presentation/levelViewConfig.ts:SurfaceStep.landingZ': { dispatch: 'level', levels: ['L1'], reason: 'Rear sample for the transfer onto the landing.' },
  'src/presentation/levelViewConfig.ts:SurfaceStep.lipZ': { dispatch: 'level', levels: ['L1'], reason: 'Crest of the stone under the front shoe.' },
  'src/presentation/levelViewConfig.ts:SurfaceStep.edgeZ': { dispatch: 'level', levels: ['L1'], reason: 'Boundary where the visible sole drops to the apron.' },
  'src/presentation/levelViewConfig.ts:SurfaceStep.pavingZ': { dispatch: 'level', levels: ['L1'], reason: 'Front sample for the transfer off the stone.' },
  'src/presentation/levelViewConfig.ts:SurfaceStep.apronEndZ': { dispatch: 'level', levels: ['L1'], reason: 'End of the mismatch between pad and visible apron.' },
  'src/presentation/levelViewConfig.ts:LightingViewConfig.contactSamples': { dispatch: 'level', levels: ['L1'], reason: 'The sunlit forecourt needs extra short-range contact shadows.' },
  'src/presentation/levelViewConfig.ts:LightingViewConfig.contactSamples.high': { dispatch: 'level', levels: ['L1'], reason: 'The detailed tier samples the full depth neighbourhood.' },
  'src/presentation/levelViewConfig.ts:LightingViewConfig.contactSamples.low': { dispatch: 'level', levels: ['L1'], reason: 'The low tier shades the same creases with half the depth samples.' },
  'src/render/LightField.ts:FieldLight.aimZ': { dispatch: 'level', levels: ['L6'], reason: 'Battery lamps project toward the shelter aisle.' },
  'src/render/LightField.ts:FieldLight.facadeZ': { dispatch: 'level', levels: ['L6'], reason: 'Battery lights need a wall-facing cutoff behind the camp.' },
  'src/render/LightField.ts:FieldLight.x': { dispatch: 'level', levels: ['L7'], reason: 'The evacuation searchlight sweeps its pool along the x axis.' },
  'src/render/LightField.ts:FieldLight.z': { dispatch: 'level', levels: ['L7'], reason: 'The evacuation searchlight sweeps its pool along the z axis.' },
  'src/render/View.ts:View.streetCutaway': { dispatch: 'level', levels: ['L2', 'L5', 'L8', 'L10'], reason: 'Boarding the fire truck, the metro shutter, the zoo departure, the reveal of the Mega and the closing shot take the picture from the street cameras.' },
  'src/render/View.ts:View.returnsTo': { dispatch: 'level', levels: ['L10'], reason: 'The figures at the console stay drawn while the wave is filmed on its own stage far away.' },
  'src/render/View.ts:View.simPointer': { dispatch: 'level', levels: ['L9'], reason: 'From the cab and from behind the vehicle the pointer steers on the follow rig plane.' },
  'src/render/View.ts:View.rideEyes': { dispatch: 'level', levels: ['L9'], reason: 'The crossing has its own lens for the eyes of whoever drives.' },
  'src/render/View.ts:View.outlook': { dispatch: 'level', levels: ['L2', 'L9', 'L10'], reason: 'The market entrances, road ahead of a fast vehicle and landmark at a bend need framing beyond the player.' },
  'src/render/View.ts:View.playLens': { dispatch: 'level', levels: ['L9'], reason: 'The cab view can steer the display lens independently of the spawn director.' },
  'src/render/PaletteMaterial.ts:ShadingMasks.road': { dispatch: 'level', levels: ['L1'], reason: 'The residential gutter shader supplies the asphalt mask directly on its shaded material.' },
  'src/render/levelView.ts:LevelView.lighting': { dispatch: 'level', levels: ['L1', 'L10', 'L2', 'L3', 'L4', 'L5', 'L7', 'L8', 'L9'], reason: 'Morning bounce, rescue haze, the cure grade, lifting afternoon haze, siege light, dust, moonlight and driving haze follow the final weather write.' },
  'src/render/characters/motion/briefingPose.ts:Greeting.seconds': { dispatch: 'level', levels: ['L1'], reason: 'The greeting uses display time while the briefing holds the simulation.' },
  'src/render/characters/motion/startle.ts:Noise.tick': { dispatch: 'level', levels: ['L1'], reason: 'Elapsed ticks align the companion reaction with the blast.' },
  'src/render/characters/emotion/field.ts:EmotionField.speakingToCourier': { dispatch: 'level', levels: ['L1'], reason: 'In the two parcel scenes the clerk and the technician look at the courier while they speak.' },
  'src/render/npc/RoutineProps.ts:StagedPose.waveAt': { dispatch: 'level', levels: ['L1', 'L4'], reason: 'The depot clerk waves from the tick at which his farewell in the parcel scene starts, the neighbours of Fairhaven at the convoy.' },
  'src/render/npc/NpcView.ts:NpcView.noise': { dispatch: 'level', levels: ['L1'], reason: 'The companion turns to face the sound of the blast.' },
  'src/render/npc/NpcView.ts:NpcView.greeting': { dispatch: 'level', levels: ['L1'], reason: 'The bench actors share the briefing gesture clock.' },
  'src/render/npc/NpcView.ts:NpcView.parcel': { dispatch: 'level', levels: ['L1'], reason: 'The companion tracks the handover while the courier steps back.' },
  'presentation.reviewSpots.spots': { dispatch: 'level', levels: ['L1'], reason: 'L1 contributes the agreed photo review positions used by the shared camera panel and QA capture.' },
  'src/presentation/levelPresentation.ts:LevelPresentation.reviewSpots': { dispatch: 'level', levels: ['L1'], reason: 'The active level supplies its photo review positions to shared camera tooling.' },
  'src/presentation/levelPresentation.ts:ReviewSpotsPresentation.spots': { dispatch: 'level', levels: ['L1'], reason: 'L1 owns the reviewed coordinates; SceneCameraFrame requests them from the active presentation.' },
  'src/audio/levelAudio.ts:LevelAudio.alliedFireGain': { dispatch: 'level', levels: ['L4', 'L7'], reason: 'Reduce massed plaza and evacuation volleys so nearby threats and the player remain audible.' },
  'src/audio/levelAudio.ts:LevelAudio.lineVoices': { dispatch: 'level', levels: ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L8', 'L9', 'L10'], reason: 'The approved recordings of each level; L7 has no line that somebody says aloud.' },
  'src/audio/levelAudio.ts:LevelAudio.lines': { dispatch: 'level', levels: ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L8', 'L9', 'L10'], reason: 'Finds the recording of a line that comes to the screen as bare text; L7 has nobody who speaks aloud.' },
  'src/audio/levelAudio.ts:LevelAudio.recording': { dispatch: 'level', levels: ['L6', 'L9', 'L10'], reason: 'There somebody else may stand in for a speaker who is gone, or a line has a second reader.' },
  'src/audio/levelAudio.ts:LevelAudio.leftScene': { dispatch: 'level', levels: ['L10'], reason: 'The hangar conversation is the only recorded scene the courier can walk out of.' },
  'src/audio/Surroundings.ts:SurroundingSound.when': { dispatch: 'level', levels: ['L4', 'L10'], reason: 'The plaza sounds inhabited until its defense lines fall, then burnt out; on the farms the cure brings the birds. Other lists play all level long.' },
  'src/audio/levelAudio.ts:LevelAudio.synthesis': { dispatch: 'level', levels: ['L10'], reason: 'L10 owns the procedural source recipe for its farm-effect sprite category.' },
  'src/audio/levelAudio.ts:LevelAudio.vehicleEngine': { dispatch: 'level', levels: ['L9'], reason: 'L9 owns staged engine roughness and suppresses fire audio while the escape hull remains driveable.' },
  'presentation.vehicle.smokeColumn': { dispatch: 'level', levels: ['L9'], reason: 'L9 supplies stage-three and stage-four persistent exhaust parameters for its driveable escape hull.' },
  'presentation.lighting.fireSources': { dispatch: 'level', levels: ['L4'], reason: 'Camp and street light sources appear as the defense lines fail and clear at the stair.' },
  'presentation.vehicle.damageEffects': { dispatch: 'level', levels: ['L9'], reason: 'L9 replaces ordinary smoke and fire bursts with its staged exhaust while keeping the hull driveable.' },
  'presentation.vehicle.headlightsExpected': { dispatch: 'level', levels: ['L9'], reason: 'L9 excludes its deliberately failed damage-stage lamps from ordinary headlight acceptance.' },
  'presentation.vehicle.durabilityReadout': { dispatch: 'level', levels: ['L9'], reason: 'L9 formats the barely-functional armour-floor readout and accessibility metadata.' },
  'presentation.vehicle.rumble': { dispatch: 'level', levels: ['L9'], reason: 'L9 marks its boost strips as rumble strips for the shared ride feel (cab buzz, drone).' },
  'presentation.vehicle.exitHint': { dispatch: 'level', levels: ['L9'], reason: 'L9 hides the exit prompt while the authored escape floor prevents disembarking.' },
  'presentation.vehicle.damageVisibility': { dispatch: 'level', levels: ['L9'], reason: 'L9 suppresses door markers and ordinary smoke for its staged escape hull.' },

  'presentation.actor.attackCue': { dispatch: 'level', levels: ['L10'], reason: 'L10 submits the pursuit roar shake and smoke through common effect capabilities.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.attackCue': { dispatch: 'level', levels: ['L10'], reason: 'L10 submits the pursuit roar shake and smoke through common effect capabilities.' },
  'presentation.actor.telegraphLength': { dispatch: 'level', levels: ['L10'], reason: 'L10 supplies the physical range of pursuit throw and charge tells.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.telegraphLength': { dispatch: 'level', levels: ['L10'], reason: 'L10 supplies the physical range of pursuit throw and charge tells.' },
  'presentation.actor.telegraphShape': { dispatch: 'level', levels: ['L10'], reason: 'L10 supplies the pursuit grab ground shape.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.telegraphShape': { dispatch: 'level', levels: ['L10'], reason: 'L10 supplies the pursuit grab ground shape.' },
  'presentation.actor.landingRing': { dispatch: 'level', levels: ['L10'], reason: 'L10 presents its committed pursuit pounce as a landing ring.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.landingRing': { dispatch: 'level', levels: ['L10'], reason: 'L10 presents its committed pursuit pounce as a landing ring.' },
  'presentation.actor.telegraphKind': { dispatch: 'level', levels: ['L10'], reason: 'L10 presents its pursuit grab as an area attack.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.telegraphKind': { dispatch: 'level', levels: ['L10'], reason: 'L10 presents its pursuit grab as an area attack.' },
  'presentation.actor.telegraphSound': { dispatch: 'level', levels: ['L10'], reason: 'L10 selects its close-grab voice instead of the model prop-rip cue.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.telegraphSound': { dispatch: 'level', levels: ['L10'], reason: 'L10 selects its close-grab voice instead of the model prop-rip cue.' },
  'presentation.actor.usesAlphaMoves': { dispatch: 'level', levels: ['L10'], reason: 'L10 keeps its pursuit actor on the authored pursuit motion instead of ordinary Alpha clips.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.usesAlphaMoves': { dispatch: 'level', levels: ['L10'], reason: 'L10 keeps its pursuit actor on the authored pursuit motion instead of ordinary Alpha clips.' },
  'presentation.actor.physicalAttack': { dispatch: 'level', levels: ['L10'], reason: 'L10 selects its pursuit grab as a full-body physical pose.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.physicalAttack': { dispatch: 'level', levels: ['L10'], reason: 'L10 selects its pursuit grab as a full-body physical pose.' },
  'presentation.actor.threatDistance': { dispatch: 'level', levels: ['L10'], reason: 'L10 supplies distance to its persistent pursuer for view inspection.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.threatDistance': { dispatch: 'level', levels: ['L10'], reason: 'L10 supplies distance to its persistent pursuer for view inspection.' },
  'presentation.actor.occludesCourier': { dispatch: 'level', levels: ['L10'], reason: 'L10 selects its persistent pursuer for courier foreground intersection.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.occludesCourier': { dispatch: 'level', levels: ['L10'], reason: 'L10 selects its persistent pursuer for courier foreground intersection.' },
  'presentation.actor.occlusionRadius': { dispatch: 'level', levels: ['L10'], reason: 'L10 supplies the pursuit body envelope used by courier reveal geometry.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.occlusionRadius': { dispatch: 'level', levels: ['L10'], reason: 'L10 supplies the pursuit body envelope used by courier reveal geometry.' },
  'presentation.actor.barDimensions': { dispatch: 'level', levels: ['L10'], reason: 'The finale owns the wider pursuit health-bar geometry.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.mandatoryBar': { dispatch: 'level', levels: ['L10', 'L9'], reason: 'L10 excludes its pursuit bar until the finale presentation reveals it, L9 the staged Mega.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.barDimensions': { dispatch: 'level', levels: ['L10'], reason: 'L10 supplies the wider pursuit health-bar geometry.' },
  'src/audio/levelAudio.ts:LevelMusic.pursuit.band': { dispatch: 'level', levels: ['L10'], reason: 'L10 supplies the current pursuit proximity band to its score and bare audio fixtures.' },
  'src/render/levelView.ts:DistrictOverview.landmarks': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies and disposes its authored district overview landmarks.',
  },
  'src/render/levelView.ts:DistrictOverview.dispose': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies and disposes its authored district overview landmarks.',
  },
  'src/presentation/soundArc.ts:SoundArc.update': {
    dispatch: 'level', levels: ['L1'],
    reason: 'L1 supplies its authored accident sound arc and its timed ambience frames.',
  },
  'src/presentation/soundArc.ts:SoundArc.phase': {
    dispatch: 'level', levels: ['L1'],
    reason: 'L1 supplies its authored accident sound arc and its timed ambience frames.',
  },
  'src/presentation/soundArc.ts:SoundArc.beds.interior': {
    dispatch: 'level', levels: ['L1'],
    reason: 'L1 supplies its authored accident sound arc and its timed ambience frames.',
  },
  'src/presentation/soundArc.ts:SoundArc.beds.chaos': {
    dispatch: 'level', levels: ['L1'],
    reason: 'L1 supplies its authored accident sound arc and its timed ambience frames.',
  },
  'src/presentation/soundArc.ts:SoundArc.beds.calm': {
    dispatch: 'level', levels: ['L1'],
    reason: 'L1 supplies its authored accident sound arc and its timed ambience frames.',
  },
  'src/presentation/soundArc.ts:SoundArc.beds': {
    dispatch: 'level', levels: ['L1'],
    reason: 'L1 supplies its authored accident sound arc and its timed ambience frames.',
  },
  'src/presentation/levelPresentation.ts:SurvivorPanel.target': {
    dispatch: 'level', levels: ['L6'],
    reason: 'L6 supplies the waiting follower target in its authored panel.',
  },
  'src/presentation/levelPresentation.ts:SurvivorPanel.prompt': {
    dispatch: 'level', levels: ['L5'],
    reason: 'L5 supplies its authored survivor-search panel and cue state.',
  },
  'src/presentation/levelPresentation.ts:SurvivorPanel.cue.key': {
    dispatch: 'level', levels: ['L5'],
    reason: 'L5 supplies its authored survivor-search panel and cue state.',
  },
  'src/presentation/levelPresentation.ts:SurvivorPanel.cue': {
    dispatch: 'level', levels: ['L5'],
    reason: 'L5 supplies its authored survivor-search panel and cue state.',
  },
  'src/presentation/levelPresentation.ts:SurvivorPanel.countHidden': {
    dispatch: 'level', levels: ['L5'],
    reason: 'L5 supplies its authored survivor-search panel and cue state.',
  },
  'src/presentation/levelPresentation.ts:SurvivorPanel.count': {
    dispatch: 'level', levels: ['L5'],
    reason: 'L5 supplies its authored survivor-search panel and cue state.',
  },
  'src/presentation/levelPresentation.ts:SurvivorPanel.signs': {
    dispatch: 'level', levels: ['L5'],
    reason: 'L5 supplies the radar voice signs of its hidden survivors in the survivor-search panel.',
  },
  'src/presentation/levelPresentation.ts:RadarVoiceSign.key': {
    dispatch: 'level', levels: ['L5'],
    reason: 'L5 keys each radar voice sign by the survivor whose sign of life it marks.',
  },
  'src/presentation/levelPresentation.ts:RadarVoiceSign.kind': {
    dispatch: 'level', levels: ['L5'],
    reason: 'L5 marks a heard survivor at its source and an unheard one only as an edge hint.',
  },
  'src/presentation/levelPresentation.ts:RadarVoiceSign.active': {
    dispatch: 'level', levels: ['L5'],
    reason: 'L5 flags a voice sign as pulsing while its survivor is currently sounding.',
  },
  'src/render/levelView.ts:LevelWorldCue.direction': {
    dispatch: 'level', levels: ['L5'],
    reason: 'L5 appends the compass direction to its survivor sign-of-life cue line.',
  },
  'src/presentation/levelPresentation.ts:SurvivorPanel.clear': {
    dispatch: 'level', levels: ['L8'],
    reason: 'L5 supplies its authored survivor-search panel and cue state.',
  },
  'src/presentation/levelPresentation.ts:ObjectivePresentation.resultStats': {
    dispatch: 'level', levels: ['L5', 'L6', 'L7', 'L8'],
    reason: 'The rescue levels count their own group on the shared result card (saved [of total], lost).',
  },
  'src/presentation/resultStats.ts:LevelResultStats.lost': {
    dispatch: 'level', levels: ['L5', 'L6', 'L7', 'L8'],
    reason: 'The rescue levels count their own named group on the shared result card (saved of total, lost).',
  },
  'src/presentation/resultStats.ts:LevelResultStats.savedOf': {
    dispatch: 'level', levels: ['L5', 'L6'],
    reason: 'The rescue levels count their own named group on the shared result card (saved of total, lost).',
  },
  'src/presentation/levelPresentation.ts:ObjectivePresentation.resultCard.campaignEnd': {
    dispatch: 'level', levels: ['L6'],
    reason: 'L6 controls campaign continuation on its authored result card.',
  },
  'src/presentation/levelPresentation.ts:LevelEnding.phase': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies the finale title, credits and closing phase to the shared ending renderer.',
  },
  'src/audio/AudioGraph.ts:PlayOptions.loop': {
    dispatch: 'level', levels: ['L3', 'L5'],
    reason: 'The precinct alarm plays one sweep while the ruins retain authored looping sounds.',
  },
  'src/audio/levelAudio.ts:LevelAudio.afterCue': {
    dispatch: 'level', levels: ['L4'],
    reason: "L4 supplies LevelAudio.afterCue: After an event's generic cue played (score escalation on a story beat).",
  },
  'src/audio/levelAudio.ts:LevelMusic.finaleStreams': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies LevelMusic.finaleStreams: Recordings the finale plays instead (`MusicBeat.finale`).',
  },
  'src/audio/levelAudio.ts:LevelMusic.pursuit': {
    dispatch: 'level', levels: ['L10'],
    reason:
      "L10 supplies LevelMusic.pursuit: The pursuit score: the finale recordings, the looping heartbeat cue under danger, the hunt's own floors, and a sanctuary where the score drops to calm.",
  },
  'src/audio/levelAudio.ts:LevelMusic.pursuit.heartbeat': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies its authored LevelMusic.pursuit.heartbeat through this shared contract.',
  },
  'src/audio/levelAudio.ts:LevelMusic.pursuit.sanctuary': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies its authored LevelMusic.pursuit.sanctuary through this shared contract.',
  },
  'src/audio/levelAudio.ts:LevelMusic.ready': {
    dispatch: 'level', levels: ['L5'],
    reason:
      'L5 supplies LevelMusic.ready: A story-gated score: ambience until this is true, then the calm recording; no intensity, quiet stingers.',
  },
  'src/audio/levelAudio.ts:LevelMusic.released': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies LevelMusic.released: The story has released the score: the director treats the level as complete.',
  },
  'src/audio/levelAudio.ts:MusicBeat.finale': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies MusicBeat.finale: The finale recordings play (`LevelMusic.finaleStreams`).',
  },
  'src/audio/levelAudio.ts:MusicBeat.hunted': {
    dispatch: 'level', levels: ['L10'],
    reason:
      "L10 supplies MusicBeat.hunted: The hunt (pursuit score): the floor follows the pursuer's band instead of `minimum` (0.5 near or while `reveal`, 0.25 approaching), danger holds 4 s.",
  },
  'src/audio/levelAudio.ts:MusicBeat.over': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies MusicBeat.over: The pursuit is over: no heartbeat under danger.',
  },
  'src/audio/levelAudio.ts:MusicBeat.reveal': {
    dispatch: 'level', levels: ['L10'],
    reason: "L10 supplies MusicBeat.reveal: The pursuer's reveal plays (hunt floor 0.5).",
  },
  'src/presentation/levelPresentation.ts:LevelOcclusion.reveal': {
    dispatch: 'level', levels: ['L5'],
    reason: 'L5 supplies LevelOcclusion.reveal: An objective point the courier reveal must clear.',
  },
  'src/presentation/levelPresentation.ts:LevelOcclusion.wholeBuildings': {
    dispatch: 'level', levels: ['L3', 'L5', 'L10'],
    reason: 'Hide the entire foreground building where a lens cut would still obscure the group.',
  },
  'src/presentation/levelPresentation.ts:LevelPresentation.actor': {
    dispatch: 'level', levels: ['L8', 'L9', 'L10'],
    reason: 'L8 supplies its authored LevelPresentation.actor through this shared contract.',
  },
  'src/presentation/levelPresentation.ts:SurvivorPanel.target.name': {
    dispatch: 'level', levels: ['L7'],
    reason: 'L7 supplies its authored SurvivorPanel.target.name through this shared contract.',
  },
  'src/presentation/levelViewConfig.ts:ActorViewConfig.bodilessArchetypes': {
    dispatch: 'level', levels: ['L6'],
    reason:
      'L6 supplies ActorViewConfig.bodilessArchetypes: Interactable archetypes drawn by a level view of their own: the shared interaction view gives them no body (keyed by scenario).',
  },
  'src/presentation/levelViewConfig.ts:ActorViewConfig.futurePetModels': {
    dispatch: 'level', levels: ['L9'],
    reason: 'L9 supplies ActorViewConfig.futurePetModels: Pet models to load and warm for walkers that can appear later.',
  },
  'src/presentation/levelViewConfig.ts:ActorViewConfig.initialEscortModels': {
    dispatch: 'level', levels: ['L1'],
    reason: 'L1 supplies ActorViewConfig.initialEscortModels: Escort models prepared even when no corresponding actor is present yet.',
  },
  'src/presentation/levelViewConfig.ts:AudioViewConfig.baseAlarm': {
    dispatch: 'level', levels: ['L4'],
    reason: 'L4 supplies AudioViewConfig.baseAlarm: The base alarm at the first turn.',
  },
  'src/presentation/levelViewConfig.ts:AudioViewConfig.siren': {
    dispatch: 'level', levels: ['L4'],
    reason: 'L4 supplies AudioViewConfig.siren: the town-hall air-raid siren the courier sounds at the army post (PO 2026-12-17).',
  },
  'src/presentation/levelViewConfig.ts:AudioViewConfig.beds': {
    dispatch: 'level', levels: ['L6', 'L10'],
    reason: 'Replace residential ambience with station hum underground and wind on the farm road.',
  },
  'src/presentation/levelViewConfig.ts:AudioViewConfig.levelCues': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies AudioViewConfig.levelCues: Shared cues it plays from its own views (the cure recording uses the shipped L6 recording bank); their banks load with the level.',
  },
  'src/presentation/levelViewConfig.ts:AudioViewConfig.scareCues': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies AudioViewConfig.scareCues: Cues of the `scare` stinger (one picked per second of sim time).',
  },
  'src/presentation/levelViewConfig.ts:AudioViewConfig.warpedDiegetics': {
    dispatch: 'level', levels: ['L6'],
    reason:
      "L6 supplies AudioViewConfig.warpedDiegetics: Diegetic loops that play warped (slower, detuned) in this level (keyed by the event's level).",
  },
  'src/presentation/levelViewConfig.ts:BaseAlarmTuning.speakers': {
    dispatch: 'level', levels: ['L4'],
    reason: 'L4 supplies its authored BaseAlarmTuning.speakers through this shared contract.',
  },
  'src/presentation/levelViewConfig.ts:BaseAlarmTuning.trigger': {
    dispatch: 'level', levels: ['L4'],
    reason: 'L4 supplies BaseAlarmTuning.trigger: The event that starts it.',
  },
  'src/presentation/levelViewConfig.ts:BoundaryRail.token': {
    dispatch: 'level', levels: ['L2', 'L3', 'L7'],
    reason: 'The rescue checkpoint uses hazard paint while the evacuation corridor uses concrete.',
  },
  'src/presentation/levelViewConfig.ts:CourierViewConfig.characterVariantBudget': {
    dispatch: 'level', levels: ['L1'],
    reason:
      'L1 supplies CourierViewConfig.characterVariantBudget: Maximum character variants prepared during foreground and background loading.',
  },
  'src/presentation/levelViewConfig.ts:CourierViewConfig.headAccessories': {
    dispatch: 'level', levels: ['L6'],
    reason: 'L6 supplies CourierViewConfig.headAccessories: Head-mounted models available to the courier.',
  },
  'src/presentation/levelViewConfig.ts:CourierViewConfig.storyProp': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies CourierViewConfig.storyProp: Asset id of a story prop the courier model can carry on her backpack.',
  },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.castLooks': {
    dispatch: 'level', levels: ['L4'],
    reason:
      'L4 supplies CrowdViewConfig.castLooks: Looks the level dresses its infected in: each joins the cast, and `npc.*` looks load as crowd models.',
  },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.civilianCapacity': {
    dispatch: 'level', levels: ['L7'],
    reason: "L7 supplies CrowdViewConfig.civilianCapacity: Pose rows per civilian model by tier (the level's population bound).",
  },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.corpseTierModels': {
    dispatch: 'level', levels: ['L3', 'L6'],
    reason: 'Prepare the selected frozen body tier for scripted casualties during load.',
  },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.heroModels': {
    dispatch: 'level', levels: ['L4'],
    reason: 'L4 supplies CrowdViewConfig.heroModels: Close-tier civilian models every unstaged load prepares.',
  },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.loadingBatches': {
    dispatch: 'level', levels: ['L8'],
    reason:
      'L8 supplies CrowdViewConfig.loadingBatches: Batches the loading card waits for although no actor of them exists yet (opening shot), as [model, LOD].',
  },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.loadingModels': {
    dispatch: 'level', levels: ['L8'],
    reason: 'L8 supplies CrowdViewConfig.loadingModels: Civilian models loaded behind the loading card (a later story actor).',
  },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.megaLooks': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies CrowdViewConfig.megaLooks: The Mega greyed by the bridge fire, and burning once he breaks into the finale.',
  },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.openingModels': {
    dispatch: 'level', levels: ['L7', 'L10'],
    reason: 'Prepare wave costumes and immediate encounters before combat starts.',
  },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.pairedAnimalSpecies': {
    dispatch: 'level', levels: ['L8'],
    reason:
      'L8 supplies CrowdViewConfig.pairedAnimalSpecies: Species whose healthy and infected forms share the animated animal surface and loading plan.',
  },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.runnerGait': {
    dispatch: 'level', levels: ['L10'],
    reason:
      'L10 supplies CrowdViewConfig.runnerGait: Runner gait: lurch scale and the body lean limit while moving (degrees); undefined = the default gait.',
  },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.filmModels': { dispatch: 'level', levels: ['L1'], reason: 'The parcel scene cuts straight to the depot clerk in close-up, so his close tier is loaded before play.' },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.stagedModels': {
    dispatch: 'level', levels: ['L1'],
    reason: 'L1 supplies CrowdViewConfig.stagedModels: Civilian models the staged loading card prepares besides the nearby ones.',
  },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.boundaryRails': {
    dispatch: 'level', levels: ['L2', 'L3', 'L7'],
    reason: 'Emergency districts replace the residential pickets with guardrails or concrete barriers.',
  },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.runtimeFrontageEdits': {
    dispatch: 'level', levels: ['L1'],
    reason:
      "L1 supplies DistrictViewConfig.runtimeFrontageEdits: Id prefix of the level's runtime frontage edits, drawn on top of the baked district markers (keyed by composition); undefined = none.",
  },
  'src/presentation/levelViewConfig.ts:EffectsViewConfig.groundFog': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies EffectsViewConfig.groundFog: Low ground-fog sources near the courier until the cure is released.',
  },
  'src/presentation/levelViewConfig.ts:EffectsViewConfig.smokePlumes': {
    dispatch: 'level', levels: ['L3'],
    reason:
      'L3 supplies EffectsViewConfig.smokePlumes: Persistent smoke columns east of `fromX` (authored plumes chosen by their projected stems).',
  },
  'src/presentation/levelViewConfig.ts:EffectsViewConfig.smokePlumes.plumes': {
    dispatch: 'level', levels: ['L3'],
    reason: 'L3 supplies its authored EffectsViewConfig.smokePlumes.plumes through this shared contract.',
  },
  'src/presentation/levelViewConfig.ts:HeadAccessory.fits': {
    dispatch: 'level', levels: ['L6'],
    reason: 'L6 supplies its authored HeadAccessory.fits through this shared contract.',
  },
  'src/presentation/levelViewConfig.ts:HeadAccessory.id': {
    dispatch: 'level', levels: ['L6'],
    reason: 'L6 supplies its authored HeadAccessory.id through this shared contract.',
  },
  'src/presentation/levelViewConfig.ts:HeadAccessory.materialKey': {
    dispatch: 'level', levels: ['L6'],
    reason: 'L6 supplies its authored HeadAccessory.materialKey through this shared contract.',
  },
  'src/presentation/levelViewConfig.ts:HeadAccessory.name': {
    dispatch: 'level', levels: ['L6'],
    reason: 'L6 supplies its authored HeadAccessory.name through this shared contract.',
  },
  'src/presentation/levelViewConfig.ts:LevelViewConfig.camera': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies LevelViewConfig.camera: Camera reveal configuration.',
  },
  'src/presentation/levelViewConfig.ts:LoadingViewConfig.compileLanes': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies LoadingViewConfig.compileLanes: Foreground compile lanes by backend; undefined = the default.',
  },
  'src/presentation/levelViewConfig.ts:LoadingViewConfig.initialRouteRadiusM': {
    dispatch: 'level', levels: ['L6'],
    reason: 'L6 supplies LoadingViewConfig.initialRouteRadiusM: Route radius prepared on HIGH during load, by rendering backend.',
  },
  'src/presentation/levelViewConfig.ts:LoadingViewConfig.openingPickup': {
    dispatch: 'level', levels: ['L10'],
    reason:
      'L10 supplies LoadingViewConfig.openingPickup: A pickup that appears with the opening encounter: its held and ground models load with the level.',
  },
  'src/presentation/soundArc.ts:ArcFrame.muffled': {
    dispatch: 'level', levels: ['L1'],
    reason: 'L1 supplies ArcFrame.muffled: Fire-station interior: ambience is muffled.',
  },
  'src/presentation/soundArc.ts:ArcFrame.plays': {
    dispatch: 'level', levels: ['L1'],
    reason:
      'L1 supplies ArcFrame.plays: Cues due this update, in order. `range` = [min, max] metres around the listener (omitted: non-spatial).',
  },
  'src/presentation/soundArc.ts:ArcFrame.ringing': {
    dispatch: 'level', levels: ['L1'],
    reason: 'L1 supplies ArcFrame.ringing: True on the frame the ringing starts (service applies the low-pass dip).',
  },
  'src/presentation/soundArc.ts:ArcPlay.cue': { dispatch: 'level', levels: ['L1'], reason: 'L1 supplies its authored ArcPlay.cue through this shared contract.' },
  'src/presentation/soundArc.ts:ArcPlay.haptic': { dispatch: 'level', levels: ['L1'], reason: 'L1 supplies ArcPlay.haptic: A controller rumble with the cue.' },
  'src/render/DistrictView.ts:DistrictView.overview': {
    dispatch: 'level', levels: ['L10'],
    reason:
      'L10 supplies DistrictView.overview: Ending panorama: retain the coarse whole-level terrain and a bounded set of LOD2 landmarks.',
  },
  'src/render/InteractionView.ts:InteractionPresentation.assetId': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies its authored InteractionPresentation.assetId through this shared contract.',
  },
  'src/render/InteractionView.ts:InteractionPresentation.caption': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies its authored InteractionPresentation.caption through this shared contract.',
  },
  'src/render/InteractionView.ts:InteractionPresentation.prompt': {
    dispatch: 'level', levels: ['L6'],
    reason: 'L6 supplies its authored InteractionPresentation.prompt through this shared contract.',
  },
  'src/render/InteractionView.ts:InteractionPresentation.ring': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies its authored InteractionPresentation.ring through this shared contract.',
  },
  'src/render/InteractionView.ts:InteractionPrompt.caption': {
    dispatch: 'level', levels: ['L6'],
    reason: 'L6 supplies its authored InteractionPrompt.caption through this shared contract.',
  },
  'src/render/InteractionView.ts:InteractionPrompt.label': {
    dispatch: 'level', levels: ['L6'],
    reason: 'L6 supplies its authored InteractionPrompt.label through this shared contract.',
  },
  'src/render/InteractionView.ts:InteractionPrompt.selectable': {
    dispatch: 'level', levels: ['L6'],
    reason: 'L6 supplies its authored InteractionPrompt.selectable through this shared contract.',
  },
  'src/render/InteractionView.ts:InteractionPrompt.stand': {
    dispatch: 'level', levels: ['L6'],
    reason: 'L6 supplies its authored InteractionPrompt.stand through this shared contract.',
  },
  'src/render/LightField.ts:FieldLight.id': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies its authored FieldLight.id through this shared contract.',
  },
  'src/render/Lighting.ts:Lighting.panorama': {
    dispatch: 'level', levels: ['L4', 'L10'],
    reason: 'The high arrival and ending shots need clear air down to the ground plane.',
  },
  'src/render/VehicleView.ts:VehicleView.presentedCrew': {
    dispatch: 'level', levels: ['L2'],
    reason: 'L2 supplies its authored VehicleView.presentedCrew through this shared contract.',
  },
  'src/render/VehicleView.ts:VehicleView.presentedCrew.crewIds': {
    dispatch: 'level', levels: ['L2'],
    reason: 'L2 supplies its authored VehicleView.presentedCrew.crewIds through this shared contract.',
  },
  'src/render/VehicleView.ts:VehicleView.presentedCrew.seated': {
    dispatch: 'level', levels: ['L2'],
    reason: 'L2 supplies its authored VehicleView.presentedCrew.seated through this shared contract.',
  },
  'src/render/View.ts:View.airborne': {
    dispatch: 'level', levels: ['L9'],
    reason: 'L9 supplies View.airborne: The APC is in the air off a ramp; the follow camera widens a little so the landing stays in frame.',
  },
  'src/render/View.ts:View.encounterFreeZoom': {
    dispatch: 'level', levels: ['L3'],
    reason: 'L3 supplies View.encounterFreeZoom: Yard defense retains player zoom while its encounter scale pulls back.',
  },
  'src/render/View.ts:View.framing': {
    dispatch: 'level', levels: ['L10'],
    reason:
      'L10 supplies View.framing: Level framing by place (road regions): radius multiplier and FOV from the focus point, eased over ~1.5 s, applied instantly on re-poses and teleports. Player zoom multiplies on top, so every zoom level scales from it.',
  },
  'src/render/district/DistrictOcclusion.ts:DistrictOcclusion.marketRescueCutaway': {
    dispatch: 'level', levels: ['L2'],
    reason: 'L2 supplies DistrictOcclusion.marketRescueCutaway: Visible indoor rescue beat uses the existing roof cutaway.',
  },
  'src/render/districtArt.ts:DistrictArt.heightOnlyTerrain': {
    dispatch: 'level', levels: ['L9', 'L10'],
    reason: 'The rebuilt route covers the entire terrain and still needs the original height samples for wheel and foot contacts.',
  },
  'src/render/districtArt.ts:DistrictArt.backdropHole': {
    dispatch: 'level', levels: ['L9', 'L10'],
    reason: 'L9 and L10 supply DistrictArt.backdropHole: the crash-site gully both open on, a sunken stretch the backdrop plane must leave open, district-local [x0, x1, z0, z1].',
  },
  'src/render/districtArt.ts:DistrictArt.burningOnArrival': {
    dispatch: 'level', levels: ['L10'],
    reason:
      'L10 supplies DistrictArt.burningOnArrival: The accent fires were burning before the courier arrived: wreck smoke shows on its first visible frame and a camera snap reframes it at once.',
  },
  'src/render/districtArt.ts:DistrictArt.decalAtlas': {
    dispatch: 'level', levels: ['L10'],
    reason: "L10 supplies DistrictArt.decalAtlas: The decal atlas the district's decals sample (4x4 cells).",
  },
  'src/render/districtArt.ts:DistrictArt.decalShelter': {
    dispatch: 'level', levels: ['L10'],
    reason:
      'L10 supplies DistrictArt.decalShelter: Placement id of the destructible building whose intact roof keeps its roof decals (`roof`) drawn.',
  },
  'src/render/districtArt.ts:DistrictArt.decals': {
    dispatch: 'level', levels: ['L10'],
    reason: "L10 supplies DistrictArt.decals: Decals of the district's vignettes.",
  },
  'src/render/districtArt.ts:DistrictArt.dressing': {
    dispatch: 'level', levels: ['L3', 'L4', 'L5'],
    reason: 'Terrace trim, quay walls and cellar yard details attach to the district root after the ground is built.',
  },
  'src/render/districtArt.ts:DistrictArt.freestandingSigns': {
    dispatch: 'level', levels: ['L2'],
    reason:
      'L2 supplies DistrictArt.freestandingSigns: Building id prefixes whose facade sign stands free on two posts in front of the building (an entrance marker).',
  },
  'src/render/districtArt.ts:DistrictArt.scatterIndex': {
    dispatch: 'level', levels: ['L10'],
    reason:
      'L10 supplies DistrictArt.scatterIndex: Scatter index of a decor placement (LOW draws only the even ones); undefined = not scattered.',
  },
  'src/render/districtArt.ts:DistrictArt.searchlight': {
    dispatch: 'level', levels: ['L10'],
    reason:
      'L10 supplies DistrictArt.searchlight: A sweeping searchlight (placement id): its spot beams sweep, and while the focus is inside `landmarkX` (world x range) and over 40 m away, a thin distant beam keeps it legible as a landmark.',
  },
  'src/render/districtArt.ts:DistrictArt.searchlight.landmarkX': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies its authored DistrictArt.searchlight.landmarkX through this shared contract.',
  },
  'src/render/districtArt.ts:DistrictArt.searchlight.placement': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies its authored DistrictArt.searchlight.placement through this shared contract.',
  },
  'src/render/districtArt.ts:DistrictArt.solidReveal': {
    dispatch: 'level', levels: ['L6'],
    reason:
      'L6 supplies DistrictArt.solidReveal: The courier reveal uses the clean silhouette cut and the wide keep band in this district, except west of `plainBelowX` (world x), where the ordinary feathered cut keeps the reveal free of a hard edge.',
  },
  'src/render/districtArt.ts:DistrictArt.surfaces': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies DistrictArt.surfaces: Extra ground surfaces drawn as asphalt and kept out of the grass (an evacuation lane).',
  },
  'src/render/levelView.ts:LevelMapRegion.bounds': {
    dispatch: 'level', levels: ['L8'],
    reason: 'L8 supplies its authored LevelMapRegion.bounds through this shared contract.',
  },
  'src/render/levelView.ts:LevelMapRegion.threatIds': {
    dispatch: 'level', levels: ['L8'],
    reason: 'L8 supplies its authored LevelMapRegion.threatIds through this shared contract.',
  },
  'src/render/levelView.ts:LevelView.capture': {
    dispatch: 'level',
    levels: ['L9'],
    reason: 'The driver can see the same scene through a rear camera while steering with the main view.',
  },
  'src/render/levelView.ts:LevelView.camera': {
    dispatch: 'level', levels: ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10'],
    reason: 'Each view places its display camera around the current player or ride.',
  },
  'src/render/levelView.ts:LevelView.courierOccluded': {
    dispatch: 'level', levels: ['L2', 'L8'],
    reason: 'These packages supply the concrete view lifecycle implementations for their authored scene.',
  },
  'src/render/levelView.ts:LevelView.rideFocus': {
    dispatch: 'level', levels: ['L2', 'L8'],
    reason: 'The fire truck ride and the climb over the fallen bull supply the camera focus for where she is drawn.',
  },
  'src/render/levelView.ts:LevelView.scenery': {
    dispatch: 'level', levels: ['L5', 'L6', 'L7', 'L8', 'L10'],
    reason: 'These packages supply the concrete view lifecycle implementations for their authored scene.',
  },
  'src/render/levelView.ts:LevelView.story': {
    dispatch: 'level', levels: ['L1', 'L2', 'L4', 'L6', 'L10'],
    reason: 'These packages supply the concrete view lifecycle implementations for their authored scene.',
  },
  'src/render/levelView.ts:LevelView.warm': {
    dispatch: 'level', levels: ['L1', 'L6', 'L9', 'L10'],
    reason: 'These packages supply the concrete view lifecycle implementations for their authored scene.',
  },
  'src/render/levelView.ts:StagedCourier.downed': {
    dispatch: 'level', levels: ['L9'],
    reason: 'L9 supplies its authored StagedCourier.downed through this shared contract.',
  },
  'src/render/levelView.ts:StagedCourier.exchange': {
    dispatch: 'level', levels: ['L2', 'L4', 'L5'],
    reason: 'She reaches the axe rack, gun counter, siren, key or shotgun shelf before taking hold.',
  },
  'src/render/levelView.ts:StagedCourier.exchange.step': {
    dispatch: 'level', levels: ['L2', 'L4', 'L5'],
    reason: 'The last step puts the grips within reach of both hands.',
  },
  'src/render/levelView.ts:StagedCourier.seat': {
    dispatch: 'level', levels: ['L4', 'L10'],
    reason: 'L4 and L10 supply their authored StagedCourier.seat through this shared contract.',
  },
  'src/render/levelView.ts:StagedCourier.atEase': {
    dispatch: 'level', levels: ['L4'],
    reason: 'L4 keeps her pistol away in the peaceful camp while everything else she does goes on.',
  },
  'src/render/levelView.ts:StagedCourier.stowed': {
    dispatch: 'level', levels: ['L2', 'L4', 'L5', 'L7', 'L9'],
    reason: 'The courier puts her weapon away while her hands are occupied.',
  },
  'src/render/levelView.ts:StagedHero.headTarget': {
    dispatch: 'level', levels: ['L4', 'L7', 'L10'],
    reason: 'L4, L7 and L10 supply their authored StagedHero.headTarget through this shared contract.',
  },
  'src/render/npc/RoutineProps.ts:StagedActorMotion.clearance': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies its authored StagedActorMotion.clearance through this shared contract.',
  },
  'src/render/npc/RoutineProps.ts:StagedPose.bracedWrists': {
    dispatch: 'level', levels: ['L2'],
    reason: 'L2 supplies the engine-wash crew pose with authored wrist targets for the shared two-handed nozzle grip.',
  },
  'src/render/npc/RoutineProps.ts:TalkGesture.clip': {
    dispatch: 'level', levels: ['L10'],
    reason: 'L10 supplies its authored TalkGesture.clip through this shared contract.',
  },
  'presentation.actor.traits': { dispatch: 'level', levels: ['L8'], reason: 'The zoo supplies encounter actor visibility and figure scale to shared views.' },
  'presentation.story.ending': { dispatch: 'level', levels: ['L10'], reason: 'The finale coordinates paused credits, HUD and health bars across view updates.' },
  'LevelHudHost.suppressBark': {
    dispatch: 'level', levels: ['L1'],
    reason: 'The tutorial suppresses a shared bark already represented by its level-owned story caption.',
  },
  'LevelView.diagnostics': {
    dispatch: 'level', levels: ['L3'],
    reason: 'The L3 checkpoint props own their static coach passengers; QA reads them through this view diagnostic port.',
  },
  'LevelView.power': { dispatch: 'level', levels: ['L6'], reason: 'The subway view answers the shared lighting pass with its authored metro circuits.' },
  'LevelView.capture': { dispatch: 'level', levels: ['L9'], reason: 'The rear camera composites the live road into the cab monitor.' },
  'LevelView.captureTarget': { dispatch: 'level', levels: ['L9'], reason: 'Hidden compiles also build the cab monitor pass graphs.' },
  'LevelView.courierPose': { dispatch: 'level', levels: ['L10'], reason: 'The finale supplies the courier pose during its authored cure ending.' },
  'LevelView.frame': { dispatch: 'level', levels: ['L1'], reason: 'The lab accident adds its real-time overlay after shared effects advance.' },
  'LevelView.flash': { dispatch: 'level', levels: ['L1'], reason: 'The lab accident contributes its authored flash to the shared overlay.' },
  'LevelViews.overview': { dispatch: 'level', levels: ['L10'], reason: 'The finale uses the cure district panorama during its epilogue.' },
  'LevelViews.soundArc': { dispatch: 'level', levels: ['L1'], reason: 'The opening level owns its authored music arc.' },
  'LevelViewHost.wideFraming': { dispatch: 'level', levels: ['L10'], reason: 'The finale reads the optional QA camera framing override.' },
  'LevelViewHost.presentBoardingRoute': { dispatch: 'level', levels: ['L2'], reason: 'The fire truck view supplies its authored timed door approach.' },
  'LevelViewHost.presentSpeakingPassengers': { dispatch: 'level', levels: ['L9'], reason: 'The crossing view turns live speakers toward the driver.' },
  'LevelViewHost.postEffect': { dispatch: 'level', levels: ['L1'], reason: 'The lab accident configures its authored screen effect.' },
  'LevelViewHost.setCourierOverlaysVisible': { dispatch: 'level', levels: ['L1'], reason: 'The parcel scenes take the arrow and bar over the courier out of the picture.' },
  'LevelViewHost.setCourierLampState': { dispatch: 'level', levels: ['L6'], reason: 'The subway view drives the courier lamp from its flashlight state.' },
  'LevelViewHost.prewarmVehicleWreck': { dispatch: 'level', levels: ['L9'], reason: 'The crossing prewarms the vehicle that its crash sequence destroys.' },
  'LevelViewHost.prewarmFutureVehicles': { dispatch: 'level', levels: ['L4'], reason: 'The convoy prepares its authored vehicles before the encounter.' },
  'LevelViewHost.warmHidden': { dispatch: 'level', levels: ['L10'], reason: 'The finale compiles a detached cure-scene batch before it becomes visible.' },
  'LevelViewHost.stageWarmup': { dispatch: 'level', levels: ['L10'], reason: 'The finale schedules its incremental hidden-root warm-up.' },
  'LevelViewHost.prepareAround': { dispatch: 'level', levels: ['L10'], reason: 'The finale prepares district detail around its authored ending point.' },
  'NpcView.setAlarm': { dispatch: 'level', levels: ['L1'], reason: 'People watching the Annex react to its warning light and alarm bell.' },
  'NpcView.setCompanionRestDelay': { dispatch: 'level', levels: ['L10'], reason: 'The finale controls when its companion settles between authored beats.' },
  'NpcView.setConversationObstacles': { dispatch: 'level', levels: ['L10'], reason: 'The finale supplies its moving obstacles for conversation placement.' },
  'NpcView.setConversationStarts': { dispatch: 'level', levels: ['L8'], reason: 'The zoo supplies authored conversation starting positions.' },
  'NpcView.setIdleClips': { dispatch: 'level', levels: ['L10'], reason: 'The finale supplies authored idle animation clips.' },
  'NpcView.setSpokenStoryClips': { dispatch: 'level', levels: ['L8'], reason: 'The zoo supplies clips timed to its spoken story.' },
  'NpcView.setStagedMotions': { dispatch: 'level', levels: ['L10'], reason: 'The finale supplies staged motion for its actors.' },
  'NpcView.setTalkGestures': { dispatch: 'level', levels: ['L10'], reason: 'The finale supplies gestures for its conversations.' },
  'ActionView.restingWeapon': { dispatch: 'level', levels: ['L5'], reason: 'The cellar shelf stages its own gun while the pickup ring remains visible.' },
  'ActionView.showRifleTorch': { dispatch: 'level', levels: ['L10'], reason: 'The finale controls its staged rifle light.' },
  'CharacterView.showStoryProp': { dispatch: 'level', levels: ['L10'], reason: 'The finale presents the cure story prop.' },
  'DistrictView.updateBoomGates': { dispatch: 'level', levels: ['L3'], reason: 'The rendezvous raises the checkpoint boom gate.' },
  'DistrictView.setCanopyThinning': { dispatch: 'level', levels: ['L8'], reason: 'The zoo clears canopy around its encounter.' },
  'DistrictView.setMachineryActive': { dispatch: 'level', levels: ['L10'], reason: 'The finale activates the cure machinery.' },
  'DistrictView.marketDoors': { dispatch: 'level', levels: ['L2'], reason: 'The market view presents the authored doors opening.' },
  'HealthBars.setMandatoryExclusions': { dispatch: 'level', levels: ['L10'], reason: 'The finale hides excluded encounter health bars.' },
  'HealthBars.setUnoccludedEntities': { dispatch: 'level', levels: ['L7'], reason: 'The escort keeps follower health bars visible.' },
  'LevelViews.vehicleDamageModel': { dispatch: 'entity', levels: ['L10', 'L9'], reason: 'One shared staged-armour model (render/apcDamage) for the L9 escape hull and the L10 crash-site wreck of that hull.' },
  'LevelViews.interactionObjectFactory': { dispatch: 'level', levels: ['L6'], reason: 'The subway supplies its service-gate model, material treatment, pose and warm-up through the level view registry.' },
  'src/render/levelView.ts:InteractionObjectFactory.forArchetype': { dispatch: 'level', levels: ['L6'], reason: 'L6 selects its gate leaf by the authored barricade archetype.' },
  'src/render/levelView.ts:InteractionObjectFactory.prewarm': { dispatch: 'level', levels: ['L6'], reason: 'L6 warms every supported gate leaf detail tier before level entry.' },
  'src/render/levelView.ts:InteractionObjectView.assetId': { dispatch: 'level', levels: ['L6'], reason: 'L6 supplies the gate asset used to choose its view detail tier.' },
  'src/render/levelView.ts:InteractionObjectView.create': { dispatch: 'level', levels: ['L6'], reason: 'L6 loads and prepares the authored gate leaf model.' },
  'src/render/levelView.ts:InteractionObjectView.pose': { dispatch: 'level', levels: ['L6'], reason: 'L6 poses its gate leaf from the barricade state.' },
  'src/render/levelView.ts:InteractionObjectView.prepare': { dispatch: 'level', levels: ['L6'], reason: 'L6 applies the solid frame and open steel-grid material to its gate leaf.' },
  'Lighting.set': { dispatch: 'level', levels: ['L6'], reason: 'Northgate changes from subway to city lighting at the landing before the escape trigger.' },
  'Lighting.setStaticLampBrightness': { dispatch: 'level', levels: ['L10'], reason: 'The cure route fades in powered street lamps, pools and reflections together at dusk.' },
  'MissionUI.hidePanel': { dispatch: 'level', levels: ['L9'], reason: 'The crossing hides its panel during progression.' },
  'MissionUI.setFullFrame': { dispatch: 'level', levels: ['L4'], reason: 'The convoy view presents its cinematic frame.' },
  'MissionUI.setRetryFailure': { dispatch: 'level', levels: ['L8'], reason: 'The zoo displays its vehicle failure reason.' },
} as const;
