/** Declared one-level presentation seams. Keep the owner and reason beside the view contract they justify. */
export const levelViewSeams = {
  'src/audio/levelAudio.ts:LevelAudio.vehicleEngine': { levels: [9], reason: 'L9 owns staged engine roughness and suppresses fire audio while the escape hull remains driveable.' },
  'presentation.vehicle.smokeColumn': { levels: [9], reason: 'L9 supplies stage-three and stage-four persistent exhaust parameters for its driveable escape hull.' },
  'presentation.vehicle.damageEffects': { levels: [9], reason: 'L9 replaces ordinary smoke and fire bursts with its staged exhaust while keeping the hull driveable.' },
  'presentation.vehicle.headlightsExpected': { levels: [9], reason: 'L9 excludes its deliberately failed damage-stage lamps from ordinary headlight acceptance.' },
  'presentation.vehicle.durabilityReadout': { levels: [9], reason: 'L9 formats the barely-functional armour-floor readout and accessibility metadata.' },
  'presentation.vehicle.exitHint': { levels: [9], reason: 'L9 hides the exit prompt while the authored escape floor prevents disembarking.' },
  'presentation.vehicle.damageVisibility': { levels: [9], reason: 'L9 suppresses door markers and ordinary smoke for its staged escape hull.' },

  'presentation.actor.attackCue': { levels: [10], reason: 'L10 submits the pursuit roar shake and smoke through common effect capabilities.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.attackCue': { levels: [10], reason: 'L10 submits the pursuit roar shake and smoke through common effect capabilities.' },
  'presentation.actor.telegraphLength': { levels: [10], reason: 'L10 supplies the physical range of pursuit throw and charge tells.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.telegraphLength': { levels: [10], reason: 'L10 supplies the physical range of pursuit throw and charge tells.' },
  'presentation.actor.telegraphShape': { levels: [10], reason: 'L10 supplies the pursuit grab ground shape.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.telegraphShape': { levels: [10], reason: 'L10 supplies the pursuit grab ground shape.' },
  'presentation.actor.landingRing': { levels: [10], reason: 'L10 presents its committed pursuit pounce as a landing ring.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.landingRing': { levels: [10], reason: 'L10 presents its committed pursuit pounce as a landing ring.' },
  'presentation.actor.telegraphKind': { levels: [10], reason: 'L10 presents its pursuit grab as an area attack.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.telegraphKind': { levels: [10], reason: 'L10 presents its pursuit grab as an area attack.' },
  'presentation.actor.telegraphSound': { levels: [10], reason: 'L10 selects its close-grab voice instead of the model prop-rip cue.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.telegraphSound': { levels: [10], reason: 'L10 selects its close-grab voice instead of the model prop-rip cue.' },
  'presentation.actor.usesAlphaMoves': { levels: [10], reason: 'L10 keeps its pursuit actor on the authored pursuit motion instead of ordinary Alpha clips.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.usesAlphaMoves': { levels: [10], reason: 'L10 keeps its pursuit actor on the authored pursuit motion instead of ordinary Alpha clips.' },
  'presentation.actor.physicalAttack': { levels: [10], reason: 'L10 selects its pursuit grab as a full-body physical pose.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.physicalAttack': { levels: [10], reason: 'L10 selects its pursuit grab as a full-body physical pose.' },
  'presentation.actor.threatDistance': { levels: [10], reason: 'L10 supplies distance to its persistent pursuer for view inspection.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.threatDistance': { levels: [10], reason: 'L10 supplies distance to its persistent pursuer for view inspection.' },
  'presentation.actor.occludesCourier': { levels: [10], reason: 'L10 selects its persistent pursuer for courier foreground intersection.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.occludesCourier': { levels: [10], reason: 'L10 selects its persistent pursuer for courier foreground intersection.' },
  'presentation.actor.occlusionRadius': { levels: [10], reason: 'L10 supplies the pursuit body envelope used by courier reveal geometry.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.occlusionRadius': { levels: [10], reason: 'L10 supplies the pursuit body envelope used by courier reveal geometry.' },
  'presentation.actor.mandatoryBar': { levels: [10], reason: 'The finale owns when its pursuit health bar becomes mandatory.' },
  'presentation.actor.barDimensions': { levels: [10], reason: 'The finale owns the wider pursuit health-bar geometry.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.mandatoryBar': { levels: [10], reason: 'L10 excludes its pursuit bar until the finale presentation reveals it.' },
  'src/presentation/levelPresentation.ts:ActorPresentation.barDimensions': { levels: [10], reason: 'L10 supplies the wider pursuit health-bar geometry.' },
  'src/audio/levelAudio.ts:LevelMusic.pursuit.band': { levels: [10], reason: 'L10 supplies the current pursuit proximity band to its score and bare audio fixtures.' },
  'src/render/levelView.ts:DistrictOverview.landmarks': {
    levels: [10],
    reason: 'L10 supplies and disposes its authored district overview landmarks.',
  },
  'src/render/levelView.ts:DistrictOverview.dispose': {
    levels: [10],
    reason: 'L10 supplies and disposes its authored district overview landmarks.',
  },
  'src/presentation/soundArc.ts:SoundArc.update': {
    levels: [1],
    reason: 'L1 supplies its authored accident sound arc and its timed ambience frames.',
  },
  'src/presentation/soundArc.ts:SoundArc.phase': {
    levels: [1],
    reason: 'L1 supplies its authored accident sound arc and its timed ambience frames.',
  },
  'src/presentation/soundArc.ts:SoundArc.beds.interior': {
    levels: [1],
    reason: 'L1 supplies its authored accident sound arc and its timed ambience frames.',
  },
  'src/presentation/soundArc.ts:SoundArc.beds.chaos': {
    levels: [1],
    reason: 'L1 supplies its authored accident sound arc and its timed ambience frames.',
  },
  'src/presentation/soundArc.ts:SoundArc.beds.calm': {
    levels: [1],
    reason: 'L1 supplies its authored accident sound arc and its timed ambience frames.',
  },
  'src/presentation/soundArc.ts:SoundArc.beds': {
    levels: [1],
    reason: 'L1 supplies its authored accident sound arc and its timed ambience frames.',
  },
  'src/presentation/levelPresentation.ts:SurvivorPanel.target': {
    levels: [6],
    reason: 'L6 supplies the waiting follower target in its authored panel.',
  },
  'src/presentation/levelPresentation.ts:SurvivorPanel.prompt': {
    levels: [5],
    reason: 'L5 supplies its authored survivor-search panel and cue state.',
  },
  'src/presentation/levelPresentation.ts:SurvivorPanel.cue.key': {
    levels: [5],
    reason: 'L5 supplies its authored survivor-search panel and cue state.',
  },
  'src/presentation/levelPresentation.ts:SurvivorPanel.cue': {
    levels: [5],
    reason: 'L5 supplies its authored survivor-search panel and cue state.',
  },
  'src/presentation/levelPresentation.ts:SurvivorPanel.countHidden': {
    levels: [5],
    reason: 'L5 supplies its authored survivor-search panel and cue state.',
  },
  'src/presentation/levelPresentation.ts:SurvivorPanel.count': {
    levels: [5],
    reason: 'L5 supplies its authored survivor-search panel and cue state.',
  },
  'src/presentation/levelPresentation.ts:SurvivorPanel.clear': {
    levels: [8],
    reason: 'L5 supplies its authored survivor-search panel and cue state.',
  },
  'src/presentation/levelPresentation.ts:ObjectivePresentation.resultCard.campaignEnd': {
    levels: [6],
    reason: 'L6 controls campaign continuation on its authored result card.',
  },
  'src/presentation/levelPresentation.ts:LevelEnding.phase': {
    levels: [10],
    reason: 'L10 supplies the finale title, credits and closing phase to the shared ending renderer.',
  },
  'src/audio/AudioGraph.ts:PlayOptions.loop': {
    levels: [5],
    reason: 'L5 supplies its authored PlayOptions.loop through this shared contract.',
  },
  'src/audio/levelAudio.ts:LevelAudio.afterCue': {
    levels: [4],
    reason: "L4 supplies LevelAudio.afterCue: After an event's generic cue played (score escalation on a story beat).",
  },
  'src/audio/levelAudio.ts:LevelMusic.finaleStreams': {
    levels: [10],
    reason: 'L10 supplies LevelMusic.finaleStreams: Recordings the finale plays instead (`MusicBeat.finale`).',
  },
  'src/audio/levelAudio.ts:LevelMusic.pursuit': {
    levels: [10],
    reason:
      "L10 supplies LevelMusic.pursuit: The pursuit score: the finale recordings, the looping heartbeat cue under danger, the hunt's own floors, and a sanctuary where the score drops to calm.",
  },
  'src/audio/levelAudio.ts:LevelMusic.pursuit.heartbeat': {
    levels: [10],
    reason: 'L10 supplies its authored LevelMusic.pursuit.heartbeat through this shared contract.',
  },
  'src/audio/levelAudio.ts:LevelMusic.pursuit.sanctuary': {
    levels: [10],
    reason: 'L10 supplies its authored LevelMusic.pursuit.sanctuary through this shared contract.',
  },
  'src/audio/levelAudio.ts:LevelMusic.ready': {
    levels: [5],
    reason:
      'L5 supplies LevelMusic.ready: A story-gated score: ambience until this is true, then the calm recording; no stems, no intensity, quiet stingers.',
  },
  'src/audio/levelAudio.ts:LevelMusic.released': {
    levels: [10],
    reason: 'L10 supplies LevelMusic.released: The story has released the score: the director treats the level as complete.',
  },
  'src/audio/levelAudio.ts:MusicBeat.finale': {
    levels: [10],
    reason: 'L10 supplies MusicBeat.finale: The finale recordings play (`LevelMusic.finaleStreams`).',
  },
  'src/audio/levelAudio.ts:MusicBeat.hunted': {
    levels: [10],
    reason:
      "L10 supplies MusicBeat.hunted: The hunt (pursuit score): the floor follows the pursuer's band instead of `minimum` (0.5 near or while `reveal`, 0.25 approaching), danger holds 4 s and stems ramp in 1 s.",
  },
  'src/audio/levelAudio.ts:MusicBeat.over': {
    levels: [10],
    reason: 'L10 supplies MusicBeat.over: The pursuit is over: no heartbeat under danger.',
  },
  'src/audio/levelAudio.ts:MusicBeat.reveal': {
    levels: [10],
    reason: "L10 supplies MusicBeat.reveal: The pursuer's reveal plays (hunt floor 0.5).",
  },
  'src/presentation/levelPresentation.ts:LevelOcclusion.reveal': {
    levels: [5],
    reason: 'L5 supplies LevelOcclusion.reveal: An objective point the courier reveal must clear.',
  },
  'src/presentation/levelPresentation.ts:LevelOcclusion.wholeBuildings': {
    levels: [10],
    reason: 'L10 supplies its authored LevelOcclusion.wholeBuildings through this shared contract.',
  },
  'src/presentation/levelPresentation.ts:LevelPresentation.actor': {
    levels: [8, 10],
    reason: 'L8 supplies its authored LevelPresentation.actor through this shared contract.',
  },
  'src/presentation/levelPresentation.ts:SurvivorPanel.target.name': {
    levels: [7],
    reason: 'L7 supplies its authored SurvivorPanel.target.name through this shared contract.',
  },
  'src/presentation/levelViewConfig.ts:ActorViewConfig.bodilessArchetypes': {
    levels: [6],
    reason:
      'L6 supplies ActorViewConfig.bodilessArchetypes: Interactable archetypes drawn by a level view of their own: the shared interaction view gives them no body (keyed by scenario).',
  },
  'src/presentation/levelViewConfig.ts:ActorViewConfig.futurePetModels': {
    levels: [9],
    reason: 'L9 supplies ActorViewConfig.futurePetModels: Pet models to load and warm for walkers that can appear later.',
  },
  'src/presentation/levelViewConfig.ts:ActorViewConfig.initialEscortModels': {
    levels: [1],
    reason: 'L1 supplies ActorViewConfig.initialEscortModels: Escort models prepared even when no corresponding actor is present yet.',
  },
  'src/presentation/levelViewConfig.ts:AudioViewConfig.baseAlarm': {
    levels: [4],
    reason: 'L4 supplies AudioViewConfig.baseAlarm: The base alarm at the first turn.',
  },
  'src/presentation/levelViewConfig.ts:AudioViewConfig.beds': {
    levels: [6],
    reason: "L6 supplies AudioViewConfig.beds: Ambience beds instead of the tier's beds.",
  },
  'src/presentation/levelViewConfig.ts:AudioViewConfig.scareCues': {
    levels: [10],
    reason: 'L10 supplies AudioViewConfig.scareCues: Cues of the `scare` stinger (one picked per second of sim time).',
  },
  'src/presentation/levelViewConfig.ts:AudioViewConfig.warpedDiegetics': {
    levels: [6],
    reason:
      "L6 supplies AudioViewConfig.warpedDiegetics: Diegetic loops that play warped (slower, detuned) in this level (keyed by the event's level).",
  },
  'src/presentation/levelViewConfig.ts:BaseAlarmTuning.speakers': {
    levels: [4],
    reason: 'L4 supplies its authored BaseAlarmTuning.speakers through this shared contract.',
  },
  'src/presentation/levelViewConfig.ts:BaseAlarmTuning.trigger': {
    levels: [4],
    reason: 'L4 supplies BaseAlarmTuning.trigger: The event that starts it.',
  },
  'src/presentation/levelViewConfig.ts:BoundaryRail.token': {
    levels: [7],
    reason: 'L7 supplies its authored BoundaryRail.token through this shared contract.',
  },
  'src/presentation/levelViewConfig.ts:CourierViewConfig.characterVariantBudget': {
    levels: [1],
    reason:
      'L1 supplies CourierViewConfig.characterVariantBudget: Maximum character variants prepared during foreground and background loading.',
  },
  'src/presentation/levelViewConfig.ts:CourierViewConfig.headAccessories': {
    levels: [6],
    reason: 'L6 supplies CourierViewConfig.headAccessories: Head-mounted models available to the courier.',
  },
  'src/presentation/levelViewConfig.ts:CourierViewConfig.storyProp': {
    levels: [10],
    reason: 'L10 supplies CourierViewConfig.storyProp: Asset id of a story prop the courier model can carry on her backpack.',
  },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.castLooks': {
    levels: [4],
    reason:
      'L4 supplies CrowdViewConfig.castLooks: Looks the level dresses its infected in: each joins the cast, and `npc.*` looks load as crowd models.',
  },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.civilianCapacity': {
    levels: [7],
    reason: "L7 supplies CrowdViewConfig.civilianCapacity: Pose rows per civilian model by tier (the level's population bound).",
  },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.corpseTierModels': {
    levels: [3],
    reason:
      'L3 supplies CrowdViewConfig.corpseTierModels: Civilian models whose far corpse tier the loading card prepares (the whole cast freezes there).',
  },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.heroModels': {
    levels: [4],
    reason: 'L4 supplies CrowdViewConfig.heroModels: Close-tier civilian models every unstaged load prepares.',
  },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.loadingBatches': {
    levels: [8],
    reason:
      'L8 supplies CrowdViewConfig.loadingBatches: Batches the loading card waits for although no actor of them exists yet (opening shot), as [model, LOD].',
  },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.loadingModels': {
    levels: [8],
    reason: 'L8 supplies CrowdViewConfig.loadingModels: Civilian models loaded behind the loading card (a later story actor).',
  },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.openingModels': {
    levels: [10],
    reason: 'L10 supplies CrowdViewConfig.openingModels: Models the loading draw prepares for an encounter that starts right after Begin.',
  },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.pairedAnimalSpecies': {
    levels: [8],
    reason:
      'L8 supplies CrowdViewConfig.pairedAnimalSpecies: Species whose healthy and infected forms share the animated animal surface and loading plan.',
  },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.runnerGait': {
    levels: [10],
    reason:
      'L10 supplies CrowdViewConfig.runnerGait: Runner gait: lurch scale and the body lean limit while moving (degrees); undefined = the default gait.',
  },
  'src/presentation/levelViewConfig.ts:CrowdViewConfig.stagedModels': {
    levels: [1],
    reason: 'L1 supplies CrowdViewConfig.stagedModels: Civilian models the staged loading card prepares besides the nearby ones.',
  },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.boundaryRails': {
    levels: [7],
    reason: 'L7 supplies DistrictViewConfig.boundaryRails: Rail geometry and colors drawn along each boundary collider.',
  },
  'src/presentation/levelViewConfig.ts:DistrictViewConfig.runtimeFrontageEdits': {
    levels: [1],
    reason:
      "L1 supplies DistrictViewConfig.runtimeFrontageEdits: Id prefix of the level's runtime frontage edits, drawn on top of the baked district markers (keyed by composition); undefined = none.",
  },
  'src/presentation/levelViewConfig.ts:EffectsViewConfig.groundFog': {
    levels: [10],
    reason: 'L10 supplies EffectsViewConfig.groundFog: Low ground-fog sources near the courier until the cure is released.',
  },
  'src/presentation/levelViewConfig.ts:EffectsViewConfig.smokePlumes': {
    levels: [3],
    reason:
      'L3 supplies EffectsViewConfig.smokePlumes: Persistent smoke columns east of `fromX` (authored plumes chosen by their projected stems).',
  },
  'src/presentation/levelViewConfig.ts:EffectsViewConfig.smokePlumes.plumes': {
    levels: [3],
    reason: 'L3 supplies its authored EffectsViewConfig.smokePlumes.plumes through this shared contract.',
  },
  'src/presentation/levelViewConfig.ts:HeadAccessory.fits': {
    levels: [6],
    reason: 'L6 supplies its authored HeadAccessory.fits through this shared contract.',
  },
  'src/presentation/levelViewConfig.ts:HeadAccessory.id': {
    levels: [6],
    reason: 'L6 supplies its authored HeadAccessory.id through this shared contract.',
  },
  'src/presentation/levelViewConfig.ts:HeadAccessory.materialKey': {
    levels: [6],
    reason: 'L6 supplies its authored HeadAccessory.materialKey through this shared contract.',
  },
  'src/presentation/levelViewConfig.ts:HeadAccessory.name': {
    levels: [6],
    reason: 'L6 supplies its authored HeadAccessory.name through this shared contract.',
  },
  'src/presentation/levelViewConfig.ts:LevelViewConfig.camera': {
    levels: [10],
    reason: 'L10 supplies LevelViewConfig.camera: Camera reveal configuration.',
  },
  'src/presentation/levelViewConfig.ts:LoadingViewConfig.compileLanes': {
    levels: [10],
    reason: 'L10 supplies LoadingViewConfig.compileLanes: Foreground compile lanes by backend; undefined = the default.',
  },
  'src/presentation/levelViewConfig.ts:LoadingViewConfig.initialRouteRadiusM': {
    levels: [6],
    reason: 'L6 supplies LoadingViewConfig.initialRouteRadiusM: Route radius prepared on HIGH during load, by rendering backend.',
  },
  'src/presentation/levelViewConfig.ts:LoadingViewConfig.openingPickup': {
    levels: [10],
    reason:
      'L10 supplies LoadingViewConfig.openingPickup: A pickup that appears with the opening encounter: its held and ground models load with the level.',
  },
  'src/presentation/soundArc.ts:ArcFrame.muffled': {
    levels: [1],
    reason: 'L1 supplies ArcFrame.muffled: Fire-station interior: ambience is muffled.',
  },
  'src/presentation/soundArc.ts:ArcFrame.plays': {
    levels: [1],
    reason:
      'L1 supplies ArcFrame.plays: Cues due this update, in order. `range` = [min, max] metres around the listener (omitted: non-spatial).',
  },
  'src/presentation/soundArc.ts:ArcFrame.ringing': {
    levels: [1],
    reason: 'L1 supplies ArcFrame.ringing: True on the frame the ringing starts (service applies the low-pass dip).',
  },
  'src/presentation/soundArc.ts:ArcPlay.cue': { levels: [1], reason: 'L1 supplies its authored ArcPlay.cue through this shared contract.' },
  'src/presentation/soundArc.ts:ArcPlay.haptic': { levels: [1], reason: 'L1 supplies ArcPlay.haptic: A controller rumble with the cue.' },
  'src/render/DistrictView.ts:DistrictView.overview': {
    levels: [10],
    reason:
      'L10 supplies DistrictView.overview: Ending panorama: retain the coarse whole-level terrain and a bounded set of LOD2 landmarks.',
  },
  'src/render/InteractionView.ts:InteractionPresentation.assetId': {
    levels: [10],
    reason: 'L10 supplies its authored InteractionPresentation.assetId through this shared contract.',
  },
  'src/render/InteractionView.ts:InteractionPresentation.caption': {
    levels: [10],
    reason: 'L10 supplies its authored InteractionPresentation.caption through this shared contract.',
  },
  'src/render/InteractionView.ts:InteractionPresentation.prompt': {
    levels: [6],
    reason: 'L6 supplies its authored InteractionPresentation.prompt through this shared contract.',
  },
  'src/render/InteractionView.ts:InteractionPresentation.ring': {
    levels: [10],
    reason: 'L10 supplies its authored InteractionPresentation.ring through this shared contract.',
  },
  'src/render/InteractionView.ts:InteractionPrompt.caption': {
    levels: [6],
    reason: 'L6 supplies its authored InteractionPrompt.caption through this shared contract.',
  },
  'src/render/InteractionView.ts:InteractionPrompt.label': {
    levels: [6],
    reason: 'L6 supplies its authored InteractionPrompt.label through this shared contract.',
  },
  'src/render/InteractionView.ts:InteractionPrompt.selectable': {
    levels: [6],
    reason: 'L6 supplies its authored InteractionPrompt.selectable through this shared contract.',
  },
  'src/render/InteractionView.ts:InteractionPrompt.stand': {
    levels: [6],
    reason: 'L6 supplies its authored InteractionPrompt.stand through this shared contract.',
  },
  'src/render/LightField.ts:FieldLight.id': {
    levels: [10],
    reason: 'L10 supplies its authored FieldLight.id through this shared contract.',
  },
  'src/render/Lighting.ts:Lighting.panorama': {
    levels: [10],
    reason: 'L10 supplies Lighting.panorama: High camera needs clear air down to the whole-level ground plane.',
  },
  'src/render/VehicleView.ts:VehicleView.presentedCrew': {
    levels: [2],
    reason: 'L2 supplies its authored VehicleView.presentedCrew through this shared contract.',
  },
  'src/render/VehicleView.ts:VehicleView.presentedCrew.crewIds': {
    levels: [2],
    reason: 'L2 supplies its authored VehicleView.presentedCrew.crewIds through this shared contract.',
  },
  'src/render/VehicleView.ts:VehicleView.presentedCrew.seated': {
    levels: [2],
    reason: 'L2 supplies its authored VehicleView.presentedCrew.seated through this shared contract.',
  },
  'src/render/View.ts:View.airborne': {
    levels: [9],
    reason: 'L9 supplies View.airborne: The APC is in the air off a ramp; the follow camera widens a little so the landing stays in frame.',
  },
  'src/render/View.ts:View.encounterFreeZoom': {
    levels: [3],
    reason: 'L3 supplies View.encounterFreeZoom: Yard defense retains player zoom while its encounter scale pulls back.',
  },
  'src/render/View.ts:View.framing': {
    levels: [10],
    reason:
      'L10 supplies View.framing: Level framing by place (road regions): radius multiplier and FOV from the focus point, eased over ~1.5 s, applied instantly on re-poses and teleports. Player zoom multiplies on top, so every zoom level scales from it.',
  },
  'src/render/district/DistrictOcclusion.ts:DistrictOcclusion.marketRescueCutaway': {
    levels: [2],
    reason: 'L2 supplies DistrictOcclusion.marketRescueCutaway: Visible indoor rescue beat uses the existing roof cutaway.',
  },
  'src/render/districtArt.ts:DistrictArt.aprons': {
    levels: [10],
    reason: 'L10 supplies DistrictArt.aprons: Paved aprons, kerbs and puddles (district-local ground boxes).',
  },
  'src/render/districtArt.ts:DistrictArt.aprons.kerbs': {
    levels: [10],
    reason: 'L10 supplies its authored DistrictArt.aprons.kerbs through this shared contract.',
  },
  'src/render/districtArt.ts:DistrictArt.aprons.paving': {
    levels: [10],
    reason: 'L10 supplies its authored DistrictArt.aprons.paving through this shared contract.',
  },
  'src/render/districtArt.ts:DistrictArt.aprons.puddles': {
    levels: [10],
    reason: 'L10 supplies its authored DistrictArt.aprons.puddles through this shared contract.',
  },
  'src/render/districtArt.ts:DistrictArt.backdropHole': {
    levels: [9],
    reason: 'L9 supplies DistrictArt.backdropHole: A sunken stretch the backdrop plane must leave open, district-local [x0, x1, z0, z1].',
  },
  'src/render/districtArt.ts:DistrictArt.burningOnArrival': {
    levels: [10],
    reason:
      'L10 supplies DistrictArt.burningOnArrival: The accent fires were burning before the courier arrived: wreck smoke shows on its first visible frame and a camera snap reframes it at once.',
  },
  'src/render/districtArt.ts:DistrictArt.decalAtlas': {
    levels: [10],
    reason: "L10 supplies DistrictArt.decalAtlas: The decal atlas the district's decals sample (4x4 cells).",
  },
  'src/render/districtArt.ts:DistrictArt.decalShelter': {
    levels: [10],
    reason:
      'L10 supplies DistrictArt.decalShelter: Placement id of the destructible building whose intact roof keeps its roof decals (`roof`) drawn.',
  },
  'src/render/districtArt.ts:DistrictArt.decals': {
    levels: [10],
    reason: "L10 supplies DistrictArt.decals: Decals of the district's vignettes.",
  },
  'src/render/districtArt.ts:DistrictArt.dressing': {
    levels: [5],
    reason:
      'L5 supplies DistrictArt.dressing: Hand-built dressing added to the district root after its baked ground; returns the geometry it created.',
  },
  'src/render/districtArt.ts:DistrictArt.freestandingSigns': {
    levels: [2],
    reason:
      'L2 supplies DistrictArt.freestandingSigns: Building id prefixes whose facade sign stands free on two posts in front of the building (an entrance marker).',
  },
  'src/render/districtArt.ts:DistrictArt.scatterIndex': {
    levels: [10],
    reason:
      'L10 supplies DistrictArt.scatterIndex: Scatter index of a decor placement (LOW draws only the even ones); undefined = not scattered.',
  },
  'src/render/districtArt.ts:DistrictArt.searchlight': {
    levels: [10],
    reason:
      'L10 supplies DistrictArt.searchlight: A sweeping searchlight (placement id): its spot beams sweep, and while the focus is inside `landmarkX` (world x range) and over 40 m away, a thin distant beam keeps it legible as a landmark.',
  },
  'src/render/districtArt.ts:DistrictArt.searchlight.landmarkX': {
    levels: [10],
    reason: 'L10 supplies its authored DistrictArt.searchlight.landmarkX through this shared contract.',
  },
  'src/render/districtArt.ts:DistrictArt.searchlight.placement': {
    levels: [10],
    reason: 'L10 supplies its authored DistrictArt.searchlight.placement through this shared contract.',
  },
  'src/render/districtArt.ts:DistrictArt.solidReveal': {
    levels: [6],
    reason:
      'L6 supplies DistrictArt.solidReveal: The courier reveal uses the clean silhouette cut and the wide keep band in this district, except west of `plainBelowX` (world x), where the ordinary feathered cut keeps the reveal free of a hard edge.',
  },
  'src/render/districtArt.ts:DistrictArt.surfaces': {
    levels: [10],
    reason: 'L10 supplies DistrictArt.surfaces: Extra ground surfaces drawn as asphalt and kept out of the grass (an evacuation lane).',
  },
  'src/render/levelView.ts:LevelMapRegion.bounds': {
    levels: [8],
    reason: 'L8 supplies its authored LevelMapRegion.bounds through this shared contract.',
  },
  'src/render/levelView.ts:LevelMapRegion.threatIds': {
    levels: [8],
    reason: 'L8 supplies its authored LevelMapRegion.threatIds through this shared contract.',
  },
  'src/render/levelView.ts:LevelView.camera': {
    levels: [1, 2, 3, 5, 8, 9, 10],
    reason: 'These packages supply the concrete view lifecycle implementations for their authored scene.',
  },
  'src/render/levelView.ts:LevelView.courierOccluded': {
    levels: [2, 8],
    reason: 'These packages supply the concrete view lifecycle implementations for their authored scene.',
  },
  'src/render/levelView.ts:LevelView.scenery': {
    levels: [5, 6, 7, 8, 10],
    reason: 'These packages supply the concrete view lifecycle implementations for their authored scene.',
  },
  'src/render/levelView.ts:LevelView.story': {
    levels: [1, 2, 6, 10],
    reason: 'These packages supply the concrete view lifecycle implementations for their authored scene.',
  },
  'src/render/levelView.ts:LevelView.warm': {
    levels: [1, 6, 9],
    reason: 'These packages supply the concrete view lifecycle implementations for their authored scene.',
  },
  'src/render/levelView.ts:StagedCourier.downed': {
    levels: [9],
    reason: 'L9 supplies its authored StagedCourier.downed through this shared contract.',
  },
  'src/render/levelView.ts:StagedCourier.seat': {
    levels: [10],
    reason: 'L10 supplies its authored StagedCourier.seat through this shared contract.',
  },
  'src/render/levelView.ts:StagedCourier.stowed': {
    levels: [9],
    reason: 'L9 supplies its authored StagedCourier.stowed through this shared contract.',
  },
  'src/render/levelView.ts:StagedHero.headTarget': {
    levels: [10],
    reason: 'L10 supplies its authored StagedHero.headTarget through this shared contract.',
  },
  'src/render/npc/RoutineProps.ts:StagedActorMotion.clearance': {
    levels: [10],
    reason: 'L10 supplies its authored StagedActorMotion.clearance through this shared contract.',
  },
  'src/render/npc/RoutineProps.ts:TalkGesture.clip': {
    levels: [10],
    reason: 'L10 supplies its authored TalkGesture.clip through this shared contract.',
  },
  'presentation.actor.traits': { levels: [8], reason: 'The zoo supplies encounter actor visibility and figure scale to shared views.' },
  'presentation.story.ending': { levels: [10], reason: 'The finale coordinates paused credits, HUD and health bars across view updates.' },
  'LevelHudHost.suppressBark': {
    levels: [1],
    reason: 'The tutorial suppresses a shared bark already represented by its level-owned story caption.',
  },
  'LevelView.diagnostics': {
    levels: [3],
    reason: 'The L3 checkpoint props own their static coach passengers; QA reads them through this view diagnostic port.',
  },
  'LevelView.power': { levels: [6], reason: 'The subway view answers the shared lighting pass with its authored metro circuits.' },
  'LevelView.rideFocus': { levels: [2], reason: 'The fire truck story ride supplies its authored passenger camera focus.' },
  'LevelView.courierPose': { levels: [10], reason: 'The finale supplies the courier pose during its authored cure ending.' },
  'LevelView.lighting': { levels: [10], reason: 'The finale writes its authored last lighting state after shared weather.' },
  'LevelView.frame': { levels: [1], reason: 'The lab accident adds its real-time overlay after shared effects advance.' },
  'LevelView.flash': { levels: [1], reason: 'The lab accident contributes its authored flash to the shared overlay.' },
  'LevelViews.overview': { levels: [10], reason: 'The finale uses the cure district panorama during its epilogue.' },
  'LevelViews.soundArc': { levels: [1], reason: 'The opening level owns its authored music arc.' },
  'LevelViewHost.wideFraming': { levels: [10], reason: 'The finale reads the optional QA camera framing override.' },
  'LevelViewHost.quality': { levels: [10], reason: 'The finale selects authored pose detail for the active render tier.' },
  'LevelViewHost.flashReduction': { levels: [1], reason: 'The lab accident respects the player flash-reduction preference.' },
  'LevelViewHost.presentCourierOccupantVehicle': {
    levels: [4],
    reason: 'The convoy view identifies the current courier vehicle for reveal and visibility.',
  },
  'LevelViewHost.presentBoardingRoute': { levels: [2], reason: 'The fire truck view supplies its authored timed door approach.' },
  'LevelViewHost.presentSpeakingPassengers': { levels: [9], reason: 'The crossing view turns live speakers toward the driver.' },
  'LevelViewHost.presentHeroStages': { levels: [10], reason: 'The finale synchronizes authored hero poses for the closing scene.' },
  'LevelViewHost.setCourierOverlaysVisible': {
    levels: [1],
    reason: 'The lab accident controls the courier silhouette during its reveal.',
  },
  'LevelViewHost.postEffect': { levels: [1], reason: 'The lab accident configures its authored screen effect.' },
  'LevelViewHost.setCourierLampState': { levels: [6], reason: 'The subway view drives the courier lamp from its flashlight state.' },
  'LevelViewHost.prewarmVehicleWreck': { levels: [9], reason: 'The crossing prewarms the vehicle that its crash sequence destroys.' },
  'LevelViewHost.prewarmFutureVehicles': { levels: [4], reason: 'The convoy prepares its authored vehicles before the encounter.' },
  'LevelViewHost.warmHidden': { levels: [10], reason: 'The finale compiles a detached cure-scene batch before it becomes visible.' },
  'LevelViewHost.stageWarmup': { levels: [10], reason: 'The finale schedules its incremental hidden-root warm-up.' },
  'LevelViewHost.prepareAround': { levels: [10], reason: 'The finale prepares district detail around its authored ending point.' },
  'NpcView.setCompanionRestDelay': { levels: [10], reason: 'The finale controls when its companion settles between authored beats.' },
  'NpcView.setConversationObstacles': { levels: [10], reason: 'The finale supplies its moving obstacles for conversation placement.' },
  'NpcView.setConversationStarts': { levels: [8], reason: 'The zoo supplies authored conversation starting positions.' },
  'NpcView.setIdleClips': { levels: [10], reason: 'The finale supplies authored idle animation clips.' },
  'NpcView.setPreferredProps': { levels: [6], reason: 'The subway supplies preferred props for its survivors.' },
  'NpcView.setSpokenStoryClips': { levels: [8], reason: 'The zoo supplies clips timed to its spoken story.' },
  'NpcView.setStagedMotions': { levels: [10], reason: 'The finale supplies staged motion for its actors.' },
  'NpcView.setStagedPoses': { levels: [10], reason: 'The finale supplies staged poses for its actors.' },
  'NpcView.setTalkGestures': { levels: [10], reason: 'The finale supplies gestures for its conversations.' },
  'ActionView.showRifleTorch': { levels: [10], reason: 'The finale controls its staged rifle light.' },
  'CharacterView.showStoryProp': { levels: [10], reason: 'The finale presents the cure story prop.' },
  'DistrictView.updateBoomGates': { levels: [3], reason: 'The rendezvous raises the checkpoint boom gate.' },
  'DistrictView.setCanopyThinning': { levels: [8], reason: 'The zoo clears canopy around its encounter.' },
  'DistrictView.setMachineryActive': { levels: [10], reason: 'The finale activates the cure machinery.' },
  'DistrictView.eachPlacement': { levels: [10], reason: 'The finale animates its authored district placements.' },
  'DistrictView.hideAsset': { levels: [10], reason: 'The finale hides the collected cure pedestal.' },
  'DistrictView.marketDoors': { levels: [2], reason: 'The market view presents the authored doors opening.' },
  'HealthBars.setMandatoryExclusions': { levels: [10], reason: 'The finale hides excluded encounter health bars.' },
  'HealthBars.setUnoccludedEntities': { levels: [7], reason: 'The escort keeps follower health bars visible.' },
  'LevelViews.vehicleDamageModel': { levels: [9], reason: 'L9 selects staged armour deformation for its authored escape hull through the shared damage geometry helper.' },
  'LevelViews.interactionObjectFactory': { levels: [6], reason: 'The subway supplies its service-gate model, material treatment, pose and warm-up through the level view registry.' },
  'src/render/levelView.ts:InteractionObjectFactory.forArchetype': { levels: [6], reason: 'L6 selects its gate leaf by the authored barricade archetype.' },
  'src/render/levelView.ts:InteractionObjectFactory.prewarm': { levels: [6], reason: 'L6 warms every supported gate leaf detail tier before level entry.' },
  'src/render/levelView.ts:InteractionObjectView.assetId': { levels: [6], reason: 'L6 supplies the gate asset used to choose its view detail tier.' },
  'src/render/levelView.ts:InteractionObjectView.create': { levels: [6], reason: 'L6 loads and prepares the authored gate leaf model.' },
  'src/render/levelView.ts:InteractionObjectView.pose': { levels: [6], reason: 'L6 poses its gate leaf from the barricade state.' },
  'src/render/levelView.ts:InteractionObjectView.prepare': { levels: [6], reason: 'L6 applies the solid frame and open steel-grid material to its gate leaf.' },
  'Lighting.syncSceneFog': { levels: [10], reason: 'The finale synchronizes fog after cure lighting changes.' },
  'MissionUI.hidePanel': { levels: [9], reason: 'The crossing hides its panel during progression.' },
  'MissionUI.setFullFrame': { levels: [4], reason: 'The convoy view presents its cinematic frame.' },
  'MissionUI.setRetryFailure': { levels: [8], reason: 'The zoo displays its vehicle failure reason.' },
} as const;
