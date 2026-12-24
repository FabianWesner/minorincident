/**
 * View traits of the figures (people, infected, animals, the courier's bodies): how each one is drawn and how it stands, moves, falls,
 * loses a limb and lies, where that differs from the shared crowd. `assetView` in viewTraits.ts reads them with those of every other asset.
 */
export interface FigureViewTraits {
  /** Standing height relative to the heroine's measured height (children). */
  readonly heightRatio?: number;
  /** Its authored cane: removed from the shared civilian geometry, or held as a rigid prop (and kept on the corpse). */
  readonly authoredCane?: 'remove' | 'hold';
  /** Extra sole clearance (m) of the weighted shoe edge over its contact target. */
  readonly soleClearanceM?: number;
  /** A shoe under the road bends its own knee; the pelvis does not hop for it. */
  readonly legSoles?: true;
  /** Stands with each foot this far outside its hip, in metres, knees out over the shoes. Strides land as usual. */
  readonly wideStance?: number;
  /** His rig rests one ankle higher than the other: plant each shoe by its own. */
  readonly ownAnkles?: true;
  /** Hit, he keeps his jaw above a high collar instead of folding his face into it. */
  readonly chinUp?: true;
  /** A blow on the knees raises a sinking palm from the shoulder instead of folding the elbow out. */
  readonly straightPalms?: true;
  /** How far (m) the back of a thick head of hair may sink into the road, so the body itself lies down. */
  readonly headSinkM?: number;
  /** Lying on a broad back, the neck is high above the road: how far (rad) the head rests forward on the chest, tipped to one side (motion/headTip.ts). */
  readonly headTip?: number;
  /** Lying on the road, raised arms and legs come down to rest. 'pack' also falls round a deep box on the back (motion/packFalls.ts),
   * 'sprawled' does that in bulky clothes, arms and legs flung wide,
   * 'shins' keeps every bone at length while the body turns over and lets big shoes down to the road from the knee,
   * 'rolled' does so too and keeps the arms with the chest while it rolls onto the face,
   * 'heels' brings thick shoes down to the road, rises in beats and tells the backward and sideways deaths apart. */
  readonly limpFalls?: true | 'pack' | 'sprawled' | 'shins' | 'rolled' | 'heels';
  /** Falling, a resident sinks evenly over a shoe or knee that props the body up, instead of hopping over it and dragging the shoe. */
  readonly evenFalls?: true;
  /** Right wrist in the rest pose (m), where a cut hand ends when the rig's hand joints sit out at the fingertips. */
  readonly wristCut?: readonly [number, number, number];
  /** The forearm joint sits in the palm and carries the whole hand: a cut hand folds that joint too. */
  readonly palmForeArm?: true;
  /** How far (rad) that hand may bend and twist against its arm before it eases to a stop (motion/softWrists.ts). */
  readonly wristBend?: number;
  /** How far (rad) a resident's forearm may twist against its upper arm before that turns along: more wrings a wide sleeve
   * to a thread at the elbow (motion/softWrists.ts). */
  readonly elbowTwist?: number;
  /** A lost arm or leg goes at its triangles and shows the raw stump cap instead of folding into the clothes. 'joints': so does
   * every hand, forearm, shin and head, and the caps show their own colours (assets/crowdParts.ts markJointCuts). 'folded': limbs still fold away, and the
   * figure's own raw end appears only then. 'painted': as true, but the caps show their own colours. */
  readonly stumpCaps?: true | 'painted' | 'joints' | 'folded';
  /** Right shoulder stump in the rest pose (m), where a cut arm ends when the rig's arm joints sit down at the elbows. */
  readonly shoulderCut?: readonly [number, number, number];
  /** Raw end of the upper arm, drawn out of the cloth by the skin's share in the lost forearm. In the frame of shoulderCut. */
  readonly shoulderWound?: readonly [number, number, number];
  /** The sleeve closes over the raw ends of the upper arms: the wound is painted on the shoulder. */
  readonly closedShoulder?: true;
  /** Where a lost head folds away in the rest pose (m), when its joint stands above the collar and would leave a pointed neck. */
  readonly headCut?: readonly [number, number, number];
  /** How this figure moves is its own: outfits that borrow its rig do not take it over. */
  readonly ownMotion?: true;
  /** Right hip stump in the rest pose (m), where a cut leg ends when the rig's leg joints sit outside the seat. */
  readonly hipCut?: readonly [number, number, number];
  /** Metres up the limb where a lost forearm, hand or shin folds away, behind the raw end the figure models there.
   * A pair gives the forearm a longer way of its own, where a wide sleeve would close over its raw end. */
  readonly cutInset?: number | readonly [limbs: number, elbow: number];
  /** An apron whose front hangs partly on the unused backpack socket and is laid over the legs as they are drawn. */
  readonly lapApron?: boolean;
  /** An apron that is laid over the lap in the finished rows only, by its small share on the unused backpack socket (motion/apron.ts layLap). */
  readonly spreadApron?: true;
  /** Metres below the knee where a cut shin's foot joint folds: flesh with a small foot share comes out under the cloth. */
  readonly shinDrop?: number;
  /** Right shoulder as drawn, in the rest pose (m): a resident's arms turn about it and its mirror instead of the rig's, which sits higher (motion/drawnShoulders.ts). */
  readonly shoulderPivot?: readonly [number, number, number];
  /** Joints of the drawn right arm in the rest pose, when the rig's own sit beside it (motion/armSockets.ts). Read per outfit, not per rig. */
  readonly armSockets?: { readonly shoulder: readonly [number, number, number]; readonly wrist: readonly [number, number, number]; readonly fold: number; readonly knuckles?: readonly [number, number, number] };
  /** Hip, knee and ankle of each drawn leg in the rest pose, when the rig's own sit elsewhere (motion/legSockets.ts). Read per outfit. */
  readonly legSockets?: Record<'L' | 'R', readonly [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]]>;
  /** Middle of the capped head in the rest pose and the distance (m) a swinging arm keeps from it (motion/headRoom.ts). Read per outfit. */
  readonly headRoom?: readonly [x: number, y: number, z: number, radius: number];
  /** Keeps its claws raised or its thick arms spread instead of letting them hang (motion/hangingArms.ts). Read per outfit. */
  readonly wideArms?: true;
  /** How far (rad) the arms swing with each stride where the shared shuffle holds them nearly still. */
  readonly armSwing?: number;
  /** Wears no hat accessory (its hair piece clips through every hat). */
  readonly noHats?: true;
  /** Its turned infected look is drawn by the infected crowd rather than kept on the pedestrian body. */
  readonly roleModel?: true;
  /** Fitted eye emission is painted into albedo alpha instead of separate geometry. */
  readonly irisMask?: true;
  /** Its idle row stands on one leg: the contact solver leaves the raised foot alone. */
  readonly raisesFoot?: true;
  /** Seed tints multiply this figure's painted hair and suit. */
  readonly paintedTints?: true;
  /** Soften this figure's snapping strikes and staggers. 'long': spread the swing further, where a short arm whips round in two frames. */
  readonly easedStrikes?: true | 'long';
  /** Its shoes leave and meet the road gradually (GaitStyle.softSteps). */
  readonly softSteps?: true;
  /** Running steps (cycles/s) of a heavy body: fewer and longer than the crowd's patter. */
  readonly runCadence?: number;
  /** Metres of one step cycle walking and running, and the speed (m/s) from which it runs: a small body whose hands and feet stay planted. */
  readonly strides?: readonly [walk: number, run: number, from: number];
  /** A heavy belly that rolls with the gait, with an arm that gathers speed into the swing. It cannot fold over: a crumple goes down sideways. */
  readonly heavyBelly?: true;
  /** Stands and walks on bent knees, claws low while biting (src/render/characters/motion/crouched.ts). 'wide' plants the feet
   * apart, spreads the arms and keeps its own crawl. */
  readonly crouched?: true | 'wide';
  /** An outfit that stands and shuffles on bent knees where the rig it borrows stands straight (motion/crouched.ts). */
  readonly bentKnees?: true;
  /** A rig whose knee pivots sit just above the ankles: the shin is drawn between thigh and foot (motion/softShins.ts). */
  readonly softShins?: true;
  /** The front of her skirt hangs on the unused backpack socket and follows both thighs in every step (motion/apron.ts).
   * 'draped': half of the front is borne by that socket, which lays it over the knees.
   * 'kneeFall': the same, and when she sits the hem falls over the knees.
   * 'loose': all of its cloth is named by that socket. It bears no weight on the road, and stays whole when a leg goes. */
  readonly hangingSkirt?: true | 'loose' | 'draped' | 'kneeFall';
  /** An earlier, softer swing (default onset 0.28) and room for big hands above the road, in metres.
   * `ease`: the elbow turns out over this height above that room, instead of in one frame on reaching it.
   * `steadyElbow`: an arm caught by that height keeps bending in its own plane.
   * `claw`: fingers drawn curled under the palm open towards the blow. Where the right ones point at rest, and how far they open (rad). */
  readonly strikeCare?: {
    readonly onset: number;
    readonly wrist: number;
    readonly ease?: number;
    readonly steadyElbow?: true;
    readonly claw?: { readonly fingers: readonly [number, number, number]; readonly open: number };
  };
  /** The strikes of an outfit whose borrowed rig keeps its motion to itself (`ownMotion`): what `easedStrikes` and `strikeCare` say elsewhere. */
  readonly ownStrikes?: { readonly eased?: FigureViewTraits['easedStrikes']; readonly care?: FigureViewTraits['strikeCare'] };
  /** Hands drawn hanging from the wrist: how far (degrees) they rise in a standing reach or shove. */
  readonly handRaise?: number;
  /** Fitted albedo labels for crowd hair, clothing and any sewn-in cap. */
  readonly crowdOutfit?: 'separates' | 'dress';
  /** The pedestrian body a turned civilian of this infected look keeps. */
  readonly civilianModel?: string;
  /** Not prewarmed as an infected crowd hero (its officer LOD2 batch is warmed with the officers). */
  readonly skipsInfectedHeroPrewarm?: true;
  /** Night fill of the heavy silhouettes: their own uniforms instead of the shared look shader state. */
  readonly nightFill?: 'armored' | 'heavy';
  /** Wears the K9 vest. */
  readonly k9Vest?: true;
  /** Falls prone, face down with limbs laid out (Alpha bodies, the knuckle-walking gorilla). */
  readonly proneDeath?: true;
  /** A proneDeath body that keeps its backward falls face up. 'authored' reuses its own plain fall for them. */
  readonly supineFalls?: true | 'authored';
  /** The turning collapse and rise lie on the back, the charge sprints (motion/slightAlpha.ts). 'crumple' also dies that way
   * where the shared crumple would fold it through its own chest. 'loose' settles every fall, the charge and the leap on the
   * figure's own drawn surface (motion/slackBody.ts). */
  readonly slackCollapse?: true | 'crumple' | 'loose';
  /** With slackCollapse: while he sickens his raised forearms stay ahead of the elbows. */
  readonly forearmsAhead?: true;
  /** Sharpest knee (deg) of thick legs in heavy boots while it collapses, gathers into a crouch and gets up. */
  readonly kneeFold?: number;
  /** How far behind his shoes he sits before he rises, in leg lengths (0.66): thick trousers and tall boots need more room. */
  readonly sitBack?: number;
  /** Keeps the motion traits of the `ownMotion` rig it wears. */
  readonly rigMotion?: true;
  /** Crumples onto the back: with 'loose' where the prone half turn would tear a stiff collar from the neck, with limpFalls where
   * the head of a body lying on its face hides behind a high back. */
  readonly crumpleBack?: true;
  /** With 'loose': crumples over his knees and flat on his face, without folding the head into the chest or turning round (long face, stiff cap). */
  readonly firmNeck?: true;
  /** A body tips over and gathers speed instead of dropping flat within a few rows (with slackCollapse 'loose' or limpFalls). */
  readonly pacedFalls?: true;
  /** Flung, his boots swing up over a few rows more: they took one. */
  readonly evenFling?: true;
  /** Wears no shared head piece at all, neither hat, hair nor glasses: the figure's own cap or hair fills the place.
   * On an Alpha, its head joint carries only the head and hair, so a lost head takes all of it. 'stump' also reads the place of the cut from the authored neck cap. */
  readonly ownHead?: true | 'stump';
  /** Crawls on knees and palms as authored. The gait's foot planting would stand it up on its soles.
   * 'broad' keeps a deep chest and thick thighs off the road.
   * 'dragged' hauls a big belly along on both arms with the legs trailing, and sits up before it rises (motion/bulkyBody.ts).
   * 'fists' also carry it after a leg is lost: the body stays at its height. */
  readonly kneeCrawl?: true | 'fists' | 'broad' | 'dragged';
  /** With kneeCrawl: opens the elbows and knees, where thick cloth on short limbs would fold flat. Height of the shoulders (m), how far
   * ahead of them the palms bear (m) and how far they swing about that place (m), the bend added to the knee's at rest and how far the
   * hands turn in, in line with the forearm, and how far the wrists lift the fingers (rad). */
  readonly crawlStretch?: { readonly shoulders: number; readonly ahead: number; readonly reach: number; readonly knee: number; readonly handsIn: number; readonly wrist: number };
  /** Falls, kneels, sits and pries as a man in a wide cap or helmet and bulky gear (turnoutPoses.ts). */
  readonly turnoutGear?: true;
  /** Wears a visor or a deep pack: falls rest on the pack, gestures keep the gloves off the face and blows are spread wider.
   * 'cups': he waves with a low elbow, so the sleeve stays clear of his big ear cups. */
  readonly clearVisor?: true | 'cups';
  /** Runs with high knees: the height in metres its boots swing through (GaitStyle.highStep). */
  readonly highStep?: number;
  /** The courier's body for tier gear on a vehicle seat. */
  readonly courierBody?: 'female' | 'male';
  /** Keeps its high texture atlas on the low tier (the reduced atlas shifts its night coat colour). */
  readonly fullAtlasOnLow?: true;
  /** Colour of the daylight on its grazing edges (dark fur would turn beige under the common warm edge). */
  readonly edgeLight?: readonly [number, number, number];
  /** Drawn in the crowd as painted: the entity's skin, hair and cloth tints leave it alone. */
  readonly authoredPaint?: true;
  /** Infected eyes that are whole red balls without an iris. */
  readonly redEyeballs?: true;
  /** The Mega's broad body at a smaller size: it moves like him. */
  readonly megaMoves?: true;
  /** How far a blow throws back an animal: the pitch of its trunk and the nod of its head, as shares of a biped's recoil. */
  readonly recoil?: { readonly trunk: number; readonly nod: number };
  /** Its rows place its own feet on long jointed legs: a paw solver would tear them off the shoulder or drag them back under the body. */
  readonly ownLegs?: true;
  /** Several tonnes that rear, stamp and charge over their feet: a signature pose never pushes one under the road, and is added to the
   * atlas row before the blend. After the blend it would stack on the outgoing pose, which already holds it. */
  readonly heavyTread?: true;
  /** A lioness: the pride's moves without the weight of a mane. */
  readonly maneless?: true;
  /** Strength of the coloured night outline of a living figure (shared: 0.25). */
  readonly outline?: number;
  /** A crowd-skinned asset whose LOD bounds are measured on the whole model, not its `skin_body`. */
  readonly wholeBounds?: true;
}

const alphaBody: FigureViewTraits = { proneDeath: true };
const megaBody: FigureViewTraits = { ...alphaBody, supineFalls: true };
const heavy: FigureViewTraits = { nightFill: 'heavy' };
/** They do not rear on their hind legs when hit. */
const elephant: FigureViewTraits = { ownLegs: true, heavyTread: true, recoil: { trunk: 0.12, nod: 0.4 } };
/** A full recoil pitches the barrel so far on its planted legs that the chest mane tears into streaks and a thick neck stretches straight up. */
const lion: FigureViewTraits = { ownLegs: true, recoil: { trunk: 0.2, nod: 0.4 } };
/** Its long trunk would rear up and drag its hind hooves under the road. */
const zebra: FigureViewTraits = { recoil: { trunk: 0.09, nod: 0.4 } };
/** Its long neck of fur and planted hands follow a blow only a little. */
const monkey: FigureViewTraits = { recoil: { trunk: 0.14, nod: 0.2 } };

export const figureViewTraits: Readonly<Record<string, FigureViewTraits>> = {
  // Its falls are authored in the bake (knuckle-walker.ts), so the runtime death repair leaves them alone.
  'inf.gorilla': { fullAtlasOnLow: true, edgeLight: [0.4, 0.12, 0.024] },
  'amb.elephant': { ...elephant, edgeLight: [0.68, 0.39, 0.18] },
  'amb.gorilla': { edgeLight: [0.2, 0.11, 0.05] },
  'inf.monkey': { ...monkey, edgeLight: [0.5, 0.26, 0.1], redEyeballs: true, strides: [0.44, 1.98, 2.6] },
  'amb.monkey': { ...monkey, edgeLight: [0.4, 0.2, 0.08], strides: [0.44, 1.98, 1.3] },
  'char.corgi': { wholeBounds: true },
  'npc.civilian-adult-f': { ownHead: true, shoulderPivot: [0.005, 0.95, 0.15], crowdOutfit: 'dress', hangingSkirt: 'kneeFall', noHats: true, shoulderCut: [-0.004, 0.955, 0.09], headCut: [0, 0.99, 0], cutInset: 0.03, kneeCrawl: true, edgeLight: [0.32, 0.2, 0.09] },
  'npc.civilian-adult-m': { ownHead: true, cutInset: 0.075, shoulderPivot: [-0.01, 1.01, 0.145], crowdOutfit: 'separates' },
  'npc.civilian-man-a': { ownHead: true, shoulderPivot: [-0.02, 0.985, 0.15], crowdOutfit: 'separates', strikeCare: { onset: 0.28, wrist: 0.2 }, stumpCaps: 'folded', shoulderCut: [-0.02, 0.99, 0.11], headCut: [0.004, 1.06, 0], cutInset: 0.075, kneeCrawl: true, edgeLight: [0.2, 0.13, 0.065] },
  'npc.civilian-man-b': { ownHead: true, crowdOutfit: 'separates', edgeLight: [0.2, 0.13, 0.065], shoulderCut: [-0.012, 0.942, 0.145], cutInset: 0.09 },
  'npc.civilian-woman-a': { ownHead: true, evenFalls: true, shoulderPivot: [0.005, 0.95, 0.15], crowdOutfit: 'dress', hangingSkirt: 'kneeFall', noHats: true, shoulderCut: [-0.004, 0.955, 0.09], headCut: [0, 0.99, 0], cutInset: 0.03, kneeCrawl: true, edgeLight: [0.2, 0.13, 0.065] },
  'npc.civilian-man-a.aftermath': { shoulderPivot: [-0.02, 0.985, 0.15], crowdOutfit: 'separates', strikeCare: { onset: 0.28, wrist: 0.2 }, stumpCaps: 'folded', shoulderCut: [-0.02, 0.99, 0.11], headCut: [0.004, 1.06, 0], cutInset: 0.075, kneeCrawl: true, edgeLight: [0.2, 0.13, 0.065] },
  'npc.marcus.aftermath': { softSteps: true, shoulderPivot: [-0.02, 0.985, 0.15], easedStrikes: true, strikeCare: { onset: 0.17, wrist: 0.2, ease: 0.16 }, stumpCaps: 'folded', shoulderCut: [-0.02, 0.99, 0.11], headCut: [0.004, 1.06, 0], cutInset: 0.075, kneeCrawl: true, edgeLight: [0.2, 0.13, 0.065] },
  'npc.civilian-man-b.aftermath': { crowdOutfit: 'separates', edgeLight: [0.2, 0.13, 0.065], shoulderCut: [-0.012, 0.931, 0.143], cutInset: 0.09 },
  'npc.civilian-woman-b.aftermath': { shoulderPivot: [0, 1.008, 0.145], crowdOutfit: 'separates', noHats: true, stumpCaps: 'folded', shoulderCut: [-0.004, 0.998, 0.098], headCut: [0, 1.073, 0], cutInset: 0.06, kneeCrawl: true, edgeLight: [0.05, 0.03, 0.018] },
  'npc.shelter-survivor.sitting': { ownHead: true, crowdOutfit: 'separates', shoulderPivot: [-0.002, 1.004, 0.168], strikeCare: { onset: 0.28, wrist: 0.2 }, stumpCaps: 'folded', shoulderCut: [-0.028, 0.99, 0.12], headCut: [0, 1.02, 0], cutInset: 0.06, kneeCrawl: true, outline: 0.08, edgeLight: [0.09, 0.062, 0.036] },
  'npc.shelter-survivor.lying': { ownHead: true, crowdOutfit: 'separates', shoulderPivot: [-0.002, 1.004, 0.168], strikeCare: { onset: 0.28, wrist: 0.2 }, stumpCaps: 'folded', shoulderCut: [-0.028, 0.99, 0.12], headCut: [0, 1.02, 0], cutInset: 0.06, kneeCrawl: true, outline: 0.08, edgeLight: [0.045, 0.031, 0.018] },
  'npc.shelter-survivor.bandaged': { ownHead: true, shoulderPivot: [-0.02, 0.98, 0.18], crowdOutfit: 'separates', shoulderCut: [-0.028, 0.99, 0.12], closedShoulder: true, cutInset: 0.1, kneeCrawl: true, outline: 0.08, edgeLight: [0.09, 0.062, 0.036] },
  'npc.civilian-kid': { ownHead: true, crowdOutfit: 'separates', heightRatio: 1.4744 / 1.8, shoulderCut: [0.01, 0.753, 0.129], cutInset: 0.06 },
  'npc.lab-tech-a': { shoulderPivot: [0, 0.935, 0.205], shoulderCut: [-0.002, 0.9, 0.13], headCut: [0.012, 0.975, 0], cutInset: 0.03, kneeCrawl: true, runCadence: 2.1, highStep: 1, outline: 0.08, edgeLight: [0.028, 0.022, 0.022] },
  'npc.lab-tech-b': { shoulderPivot: [-0.005, 0.948, 0.202], strikeCare: { onset: 0.28, wrist: 0.2 }, shoulderCut: [-0.002, 0.915, 0.232], headCut: [0.0125, 1.016, 0], cutInset: [0.03, 0.077], elbowTwist: 0.5, kneeCrawl: true, runCadence: 2.1, highStep: 1, outline: 0.02, edgeLight: [0.008, 0.007, 0.007] },
  'npc.depot-clerk': { ownHead: true, spreadApron: true, shoulderPivot: [0, 0.955, 0.175], shoulderCut: [-0.004, 0.945, 0.1], cutInset: 0.03, kneeCrawl: true, edgeLight: [0.12, 0.062, 0.036] },
  'npc.dale.aftermath': { shoulderPivot: [-0.015, 0.955, 0.155], shoulderCut: [-0.017, 0.93, 0.1], shoulderWound: [-0.026, 1.045, 0.583], cutInset: 0.045, strikeCare: { onset: 0.1, wrist: 0.14 }, edgeLight: [0.13, 0.08, 0.038] },
  'npc.sam.aftermath': { shoulderPivot: [-0.015, 0.955, 0.155], shoulderCut: [-0.017, 0.93, 0.1], shoulderWound: [-0.026, 1.045, 0.583], cutInset: 0.045, strikeCare: { onset: 0.1, wrist: 0.14 }, edgeLight: [0.13, 0.08, 0.038] },
  'npc.brother': { ownHead: true, heightRatio: 1.4265 / 1.8, kneeCrawl: true, edgeLight: [0.2, 0.13, 0.065] },
  'npc.civilian-elderly': { ownHead: true, shoulderPivot: [-0.015, 1.015, 0.165], crowdOutfit: 'separates', authoredCane: 'remove', soleClearanceM: 0.001 },
  'npc.mr-okafor.aftermath': { shoulderPivot: [-0.015, 0.885, 0.16], authoredCane: 'hold', soleClearanceM: 0.001, stumpCaps: 'folded', shoulderCut: [-0.022, 0.885, 0.165], cutInset: 0.05, kneeCrawl: true, edgeLight: [0.16, 0.1, 0.05] },
  'npc.civilian-woman-b': { ownHead: true, shoulderPivot: [0, 0.975, 0.145], crowdOutfit: 'separates', noHats: true, stumpCaps: 'folded', shoulderCut: [-0.004, 0.965, 0.095], headCut: [0, 1.05, 0], cutInset: 0.06, kneeCrawl: true, edgeLight: [0.05, 0.03, 0.018] },
  'npc.mrs-alvarez': { ownHead: true, shoulderPivot: [0, 1.02, 0.15], noHats: true, lapApron: true, shoulderCut: [-0.004, 1.02, 0.06], cutInset: 0.03, kneeCrawl: true, edgeLight: [0.05, 0.03, 0.018] },
  'npc.police-officer': { cutInset: 0.05, shoulderPivot: [-0.015, 0.99, 0.15], skipsInfectedHeroPrewarm: true, edgeLight: [0.2, 0.13, 0.065], turnoutGear: true, kneeCrawl: true },
  'npc.lab-guard': { strikeCare: { onset: 0.28, wrist: 0.2 }, edgeLight: [0.16, 0.1, 0.05], turnoutGear: true, kneeCrawl: true, runCadence: 2.1, shoulderCut: [-0.008, 0.965, 0.09], headCut: [0, 1.05, 0], cutInset: 0.05 },
  'npc.national-guard': { cutInset: 0.05, turnoutGear: true, kneeCrawl: true },
  'npc.paramedic': { ownHead: true, cutInset: 0.03, shoulderPivot: [0, 1.005, 0.145], turnoutGear: true, kneeCrawl: true, clearVisor: true, highStep: 0.27, edgeLight: [0.36, 0.225, 0.11] },
  'npc.mia.aftermath': { shoulderPivot: [0, 0.965, 0.155], hangingSkirt: 'loose', noHats: true, shoulderCut: [-0.004, 0.969, 0.092], headCut: [0, 1.004, 0], cutInset: 0.03, kneeCrawl: true, edgeLight: [0.2, 0.13, 0.065] },
  'npc.rosa.aftermath': { shoulderPivot: [0, 1, 0.145], noHats: true, stumpCaps: 'folded', shoulderCut: [0, 1.03, 0.14], headCut: [0.002, 1.06, 0], cutInset: 0.06, turnoutGear: true, kneeCrawl: true, clearVisor: true, highStep: 0.27, edgeLight: [0.12, 0.078, 0.04] },
  'npc.firefighter-alive': { cutInset: 0.05, shoulderPivot: [0, 0.985, 0.15], turnoutGear: true, kneeCrawl: true, clearVisor: true },
  'npc.helicopter-pilot': { ownHead: true, edgeLight: [0.2, 0.13, 0.065], stumpCaps: 'folded', turnoutGear: true, kneeCrawl: true, clearVisor: 'cups', highStep: 0.25, kneeFold: 60, sitBack: 0.9, shoulderCut: [-0.005, 0.955, 0.1], headCut: [0, 1.04, 0], cutInset: 0.05, strikeCare: { onset: 0.28, wrist: 0.23 } },
  'amb.flamingo': { raisesFoot: true },
  'inf.flamingo': { irisMask: true },
  'inf.common-worker': {
    roleModel: true,
    paintedTints: true,
    easedStrikes: true,
    crouched: true,
    kneeCrawl: true,
    legSoles: true,
    limpFalls: true,
    slackCollapse: true,
    strikeCare: { onset: 0.19, wrist: 0.23 },
  },
  // Also the construction worker, who shares this rig. Its baked crawl was a standing fold whose legs blew up.
  'inf.firefighter': {
    kneeCrawl: true,
    easedStrikes: true,
    legSoles: true,
    ownAnkles: true,
    straightPalms: true,
    chinUp: true,
    headSinkM: 0.03,
    limpFalls: 'rolled',
    evenFling: true,
    slackCollapse: true,
    strikeCare: { onset: 0.1, wrist: 0.2 },
  },
  'inf.delivery-driver': { paintedTints: true, kneeCrawl: true, easedStrikes: true, limpFalls: 'pack', wristCut: [0.12, 0.805, 0.354], shoulderCut: [-0.01, 1.05, 0.268] },
  // Drawn on the delivery driver's rig with his own paint.
  'inf.baseball-cap': {
    paintedTints: true,
    kneeCrawl: true,
    straightPalms: true,
    easedStrikes: true,
    limpFalls: 'shins',
    slackCollapse: true,
    palmForeArm: true,
    wristBend: 0.9,
    stumpCaps: 'painted',
    cutInset: 0.09,
    wristCut: [0.024, 0.765, 0.375],
    shoulderCut: [-0.078, 1.0, 0.17],
  },
  // The skater and teen skater wear her rig, but keep their own motion.
  'inf.jogger': { ownMotion: true, paintedTints: true, kneeCrawl: true, easedStrikes: true, strikeCare: { onset: 0.16, wrist: 0.12 }, limpFalls: 'heels', headSinkM: 0.09, legSoles: true, wristCut: [-0.042, 0.649, 0.343], shoulderCut: [-0.066, 0.727, 0.122], palmForeArm: true, stumpCaps: 'folded', cutInset: 0.2, hipCut: [-0.03, 0.455, 0.08], armSockets: { shoulder: [-0.069, 0.731, 0.125], wrist: [-0.032, 0.628, 0.366], fold: 0.85 }, legSockets: { R: [[-0.026, 0.46, 0.09], [-0.046, 0.325, 0.154], [-0.058, 0.198, 0.228]], L: [[-0.058, 0.46, -0.09], [-0.126, 0.325, -0.144], [-0.150, 0.198, -0.213]] } },
  // Drawn on the jogger's rig with his own paint and joints; he crawls and strikes as she does.
  'inf.sprinter': { rigMotion: true, firmNeck: true, paintedTints: true, kneeCrawl: true, easedStrikes: true, strikeCare: { onset: 0.16, wrist: 0.12 }, slackCollapse: 'loose', pacedFalls: true, headSinkM: 0.012, legSoles: true, wristCut: [-0.042, 0.649, 0.343], shoulderCut: [-0.08, 0.815, 0.118], palmForeArm: true, stumpCaps: 'folded', cutInset: 0.2, hipCut: [-0.022, 0.455, 0.08], armSockets: { shoulder: [-0.083, 0.822, 0.132], wrist: [-0.032, 0.628, 0.366], fold: 0.85 }, legSockets: { R: [[-0.012, 0.46, 0.095], [-0.034, 0.33, 0.162], [-0.049, 0.182, 0.211]], L: [[-0.06, 0.46, -0.092], [-0.124, 0.33, -0.152], [-0.141, 0.182, -0.201]] } },
  // Drawn on the jogger's rig with his own paint.
  'inf.skater': { rigMotion: true, paintedTints: true, kneeCrawl: true, palmForeArm: true, stumpCaps: 'painted', wristCut: [0.05, 0.754, 0.29], shoulderCut: [-0.06, 0.835, 0.1], cutInset: 0.06, slackCollapse: 'loose', pacedFalls: true, ownStrikes: { eased: 'long', care: { onset: 0.17, wrist: 0.14, claw: { fingers: [0.443, -0.734, -0.515], open: 0.95 } } }, handRaise: 40, headRoom: [0.01, 1.12, 0, 0.225], armSockets: { shoulder: [-0.05, 0.83, 0.165], wrist: [0.06, 0.738, 0.3], fold: 0.85, knuckles: [0.061, 0.68, 0.397] }, legSoles: true, legSockets: { R: [[0, 0.46, 0.09], [0, 0.305, 0.172], [-0.008, 0.165, 0.226]], L: [[-0.034, 0.46, -0.09], [-0.1, 0.305, -0.17], [-0.106, 0.165, -0.224]] } },
  'inf.teen-skater': {
    paintedTints: true,
    edgeLight: [0.13, 0.085, 0.05],
    stumpCaps: 'joints',
    kneeCrawl: true,
    straightPalms: true,
    easedStrikes: true,
    slackCollapse: 'loose',
    pacedFalls: true,
    strikeCare: { onset: 0.1, wrist: 0.14 },
  },
  'inf.nurse': {
    roleModel: true,
    paintedTints: true,
    kneeCrawl: true,
    easedStrikes: true,
    legSoles: true,
    headSinkM: 0.17,
    limpFalls: 'shins',
    shoulderCut: [-0.04, 0.892, 0.13],
    slackCollapse: true,
    strikeCare: { onset: 0.1, wrist: 0.12 },
  },
  'inf.cashier': {
    roleModel: true,
    paintedTints: true,
    edgeLight: [0.3, 0.2, 0.13],
    kneeCrawl: true,
    easedStrikes: true,
    legSoles: true,
    headSinkM: 0.17,
    limpFalls: true,
    strikeCare: { onset: 0.1, wrist: 0.12 },
    armSwing: -0.5,
  },
  // Drawn on the cashier's rig with her own paint. The gaits, crawl and strikes follow the cashier's traits.
  'inf.college-student': {
    paintedTints: true,
    ownHead: true,
    bentKnees: true,
    softShins: true,
    limpFalls: true,
    slackCollapse: true,
    edgeLight: [0.2, 0.135, 0.085],
    stumpCaps: 'joints',
    wristCut: [0.13, 0.632, 0.367],
  },
  'inf.suburban-mom': {
    wideArms: true,
    civilianModel: 'npc.civilian-woman-a',
    paintedTints: true,
    edgeLight: [0.2, 0.13, 0.07],
    palmForeArm: true,
    wristCut: [0.029, 0.99, 0.292],
    shoulderCut: [0.012, 1.085, 0.15],
    cutInset: 0.12,
    stumpCaps: true,
    kneeCrawl: true,
    straightPalms: true,
    easedStrikes: true,
    slackCollapse: 'loose',
    strikeCare: { onset: 0.1, wrist: 0.2 },
  },
  // On the butcher's body, at five eighths of his size.
  'inf.bathrobe-neighbor': {
    headTip: 1,
    civilianModel: 'npc.civilian-woman-a',
    paintedTints: true,
    kneeCrawl: 'dragged',
    edgeLight: [0.2, 0.13, 0.07],
    crouched: 'wide',
    easedStrikes: true,
    legSoles: true,
    ownAnkles: true,
    chinUp: true,
    limpFalls: 'rolled',
    slackCollapse: true,
    kneeFold: 92,
    forearmsAhead: true,
    wideStance: 0.09,
    strikeCare: { onset: 0.1, wrist: 0.21 },
  },
  'inf.armored-football': {
    headTip: 0.95,
    nightFill: 'armored',
    cutInset: 0.17,
    paintedTints: true,
    edgeLight: [0.1, 0.07, 0.045],
    kneeCrawl: 'broad',
    easedStrikes: true,
    legSoles: true,
    ownAnkles: true,
    straightPalms: true,
    headSinkM: 0.03,
    limpFalls: 'rolled',
    slackCollapse: true,
    kneeFold: 104,
    strikeCare: { onset: 0.1, wrist: 0.26 },
  },
  // On the butcher's body, a little larger.
  'inf.brute': {
    headTip: 0.65,
    ...heavy,
    runCadence: 2.1,
    kneeCrawl: 'dragged',
    edgeLight: [0.2, 0.13, 0.07],
    easedStrikes: true,
    legSoles: true,
    ownAnkles: true,
    chinUp: true,
    limpFalls: 'rolled',
    slackCollapse: true,
    stumpCaps: 'folded',
    shoulderCut: [-0.02, 1.58, 0.35],
    cutInset: 0.12,
    pacedFalls: true,
    crumpleBack: true,
    strikeCare: { onset: 0.1, wrist: 0.2 },
  },
  'inf.hazmat': {
    headTip: 1.1,
    redEyeballs: true,
    stumpCaps: true,
    cutInset: 0.12,
    shinDrop: 1.6,
    paintedTints: true,
    edgeLight: [0.1, 0.07, 0.045],
    kneeCrawl: true,
    crawlStretch: { shoulders: 0.35, ahead: 0.3, reach: 0.06, knee: 0.5, handsIn: 0.25, wrist: 0.75 },
    easedStrikes: true,
    legSoles: true,
    ownAnkles: true,
    straightPalms: true,
    chinUp: true,
    headSinkM: 0.03,
    limpFalls: 'sprawled',
    slackCollapse: true,
    kneeFold: 108,
    strikeCare: { onset: 0.1, wrist: 0.26 },
  },
  'inf.riot-cop': {
    headTip: 0.9,
    cutInset: 0.17,
    shinDrop: 1.6,
    paintedTints: true,
    edgeLight: [0.2, 0.13, 0.07],
    kneeCrawl: true,
    easedStrikes: true,
    legSoles: true,
    ownAnkles: true,
    straightPalms: true,
    chinUp: true,
    headSinkM: 0.03,
    limpFalls: 'rolled',
    slackCollapse: true,
    kneeFold: 82,
    strikeCare: { onset: 0.1, wrist: 0.26 },
  },
  'inf.butcher': {
    headTip: 0.8,
    ...heavy,
    runCadence: 2.1,
    kneeCrawl: 'dragged',
    edgeLight: [0.2, 0.13, 0.07],
    easedStrikes: true,
    legSoles: true,
    ownAnkles: true,
    chinUp: true,
    limpFalls: 'rolled',
    slackCollapse: true,
    strikeCare: { onset: 0.1, wrist: 0.2 },
  },
  // On the butcher's body, at three quarters of his size.
  'inf.bbq-dad': {
    headTip: 1.1,
    paintedTints: true,
    kneeCrawl: 'dragged',
    edgeLight: [0.27, 0.16, 0.08],
    crouched: 'wide',
    // No bend is too much for him: this only keeps the arm he leans on from flipping under its shoulder in a low blow.
    wristBend: Math.PI,
    easedStrikes: true,
    legSoles: true,
    ownAnkles: true,
    chinUp: true,
    limpFalls: 'rolled',
    slackCollapse: true,
    forearmsAhead: true,
    strikeCare: { onset: 0.1, wrist: 0.16 },
  },
  'inf.bloated': {
    headTip: 1.15,
    ...heavy,
    heavyBelly: true,
    paintedTints: true,
    redEyeballs: true,
    easedStrikes: true,
    kneeCrawl: 'dragged',
    edgeLight: [0.26, 0.14, 0.07],
    legSoles: true,
    ownAnkles: true,
    chinUp: true,
    limpFalls: 'rolled',
    slackCollapse: true,
    strikeCare: { onset: 0.1, wrist: 0.23, steadyElbow: true },
    softSteps: true,
    stumpCaps: 'joints',
    wristCut: [0.092, 0.634, 0.42],
    legSockets: {
      R: [[-0.02, 0.56, 0.17], [-0.01, 0.35, 0.215], [-0.03, 0.14, 0.238]],
      L: [[-0.02, 0.56, -0.17], [-0.01, 0.35, -0.215], [-0.03, 0.14, -0.238]],
    },
  },
  'inf.screamer': {
    ...heavy,
    paintedTints: true,
    edgeLight: [0.2, 0.13, 0.07],
    palmForeArm: true,
    limpFalls: 'shins',
    stumpCaps: 'joints',
    kneeCrawl: true,
    straightPalms: true,
    easedStrikes: true,
    slackCollapse: 'loose',
    strikeCare: { onset: 0.1, wrist: 0.2 },
  },
  'inf.crawler': { wideArms: true, paintedTints: true, edgeLight: [0.028, 0.02, 0.016], redEyeballs: true, stumpCaps: 'joints', wristCut: [0.48, 0.12, 0.39], headRoom: [0.22, 0.78, 0, 0.41], legSoles: true, softSteps: true },
  // The infected dogs carry their own authored recoil. The layer peaks within two frames, so it only leans them away.
  'inf.dog': { redEyeballs: true, recoil: { trunk: 0.1, nod: 0.2 } },
  'amb.zebra': zebra,
  'inf.zebra': { ...zebra, redEyeballs: true },
  'amb.lion': { ownLegs: true },
  'amb.lioness': { ownLegs: true },
  'inf.lion': { ...lion, redEyeballs: true },
  'inf.lioness': { ...lion, cutInset: 0.1, maneless: true },
  'inf.elephant': { ...elephant, redEyeballs: true },
  'inf.dog-k9': { k9Vest: true },
  // He falls like the Mega: a death on the back stays face up instead of flipping onto the face. The turning collapse lies there too.
  'inf.alpha': {
    wideArms: true,
    headTip: 0.7,
    megaMoves: true,
    ...megaBody,
    authoredPaint: true,
    redEyeballs: true,
    ownHead: true,
    kneeCrawl: 'broad',
    slackCollapse: 'crumple',
    edgeLight: [0.3, 0.165, 0.075],
  },
  'inf.alpha-worker': {
    ...megaBody,
    headTip: 0.5,
    redEyeballs: true,
    ownHead: 'stump',
    // A lost arm folds away inside the vest, behind the raw end.
    shoulderCut: [0.02, 1.605, 0.317],
    cutInset: 0.13,
    kneeCrawl: true,
    easedStrikes: true,
    slackCollapse: 'loose',
    crumpleBack: true,
    runCadence: 2.05,
    edgeLight: [0.1, 0.065, 0.035],
  },
  'inf.alpha-hoodie': { wideArms: true, ...alphaBody, supineFalls: 'authored', ownHead: true, kneeCrawl: true },
  'inf.alpha-fire': {
    headTip: 0.8,
    ...megaBody,
    ownHead: 'stump',
    // A lost arm folds away inside the coat, behind the raw end.
    shoulderCut: [0.12, 1.53, 0.24],
    cutInset: 0.13,
    kneeCrawl: true,
    easedStrikes: true,
    slackCollapse: 'loose',
    crumpleBack: true,
    runCadence: 2.05,
    legSoles: true,
    edgeLight: [0.12, 0.07, 0.035],
  },
  // Falls face up and ends flat, crawls on knees and palms, and lies down to turn instead of folding onto his head.
  'inf.alpha-suit': {
    wideArms: true,
    ...megaBody,
    redEyeballs: true,
    ownHead: 'stump',
    // A lost arm folds into the chest, behind the raw end.
    shoulderCut: [0.12, 1.49, 0.18],
    cutInset: 0.1,
    stumpCaps: 'folded',
    kneeCrawl: true,
    easedStrikes: true,
    slackCollapse: 'loose',
    edgeLight: [0.13, 0.095, 0.07],
  },
  'inf.mega-alpha': { ...megaBody, wideArms: true, headTip: 0.6 },
  'inf.mega-alpha-ashen': { ...megaBody, wideArms: true, headTip: 0.6 },
  'inf.mega-alpha-ember': { ...megaBody, wideArms: true, headTip: 0.6 },
  'char.courier-female': { courierBody: 'female' },
  'char.courier-male': { courierBody: 'male' },
};
