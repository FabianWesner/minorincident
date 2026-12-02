export const vehicleBoardingTicks = 60;
/** E31 shared APC durability, fixed ticks (60 Hz), distances measured from the hull. */
export const apcDurability = {
  contactDamage: 10,
  heavyImpactDamage: 10,
  elephantImpactDamage: 20,
  separation: 0.5,
  separationTicks: 15,
  attackDamage: 10,
  reach: 1.5,
  windupTicks: 36,
  cooldownTicks: 60,
  stoppedSpeed: 0.5,
  surroundReach: 3,
  surroundCount: 4,
  surroundQuadrants: 3,
  /** Ramming regular infected is free; heavy contacts cost a small amount, but never stall the hull. */
} as const;
/** L9 mission floor (PO 10-13): at 0 the APC keeps driving at this share of the healthy top speed until the scripted crash. */
export const apcFloor = { speedShare: 0.6, overspeedDamp: 0.015, obstacleContactGap: 0.1, stages: [0.75, 0.5, 0.25, 0] as const } as const;
/** E09 tuning in SI units; +X forward, +Y up, +Z left. */
export interface VehicleDef {
  /** Door centre in authored +X metres, shared by interaction and presentation. */
  doorX: number;
  /** Authored transport shell, independent of subsequent damage state. */
  bodyVariant?: string;
  /** Armoured transport (the APC): its own durability (apcDurability, no progression armour), no boost, infected contacts resolve
   * as hull hits, seated people are inside its armour (no infected melee) and its driver's own rockets never damage it. */
  armoured?: true;
  /** A kinematic passenger ride resolves its swept contacts in its scripted driver. */
  scriptedRide?: true;
  /** Transport seats are visual capacity only; the campaign roster is never capped. */
  transport?: { entry?: { x: number; z: number }; seats: readonly { x: number; y: number; z: number }[] };
  /** Sill height for the visible step-up/down, in metres above the road. */
  stepHeight: number;
  /** How the vehicle view draws it (never read by the simulation). */
  view?: VehicleViewTraits;
  id: string;
  asset: string;
  mass: number;
  length: number;
  width: number;
  wheelbase: number;
  wheelRadius: number;
  suspension: number;
  stiffness: number;
  engineForce: number;
  topSpeed: number;
  steering: number;
  hp: number;
  ramStrength: number;
  emergency: boolean;
  /** Handling is in SI units, except grip/force multipliers and response rates (1/s). */
  handling: {
    highSpeedSteering: number;
    steeringResponse: number;
    engineTaperStart: number;
    reverseSpeed: number;
    brake: number;
    idleBrake: number;
    handbrake: number;
    grip: number;
    driftGrip: number;
    compression: number;
    relaxation: number;
    suspensionTravel: number;
    suspensionResponse: number;
    centerOfMass: number;
    flipDelay: number;
    flipLift: number;
    flipTorque: number;
  };
}
const sedan: VehicleDef = {
  doorX: 0.35,
  stepHeight: 0.12,
  id: 'vehicle.sedan',
  asset: 'veh.sedan-red',
  mass: 1200,
  length: 4.2,
  width: 1.8,
  wheelbase: 2.7,
  wheelRadius: 0.34,
  suspension: 0.3,
  stiffness: 40,
  engineForce: 3000,
  topSpeed: 16,
  steering: 0.42,
  hp: 300,
  ramStrength: 1,
  emergency: false,
  handling: {
    highSpeedSteering: 0.18,
    steeringResponse: 10,
    engineTaperStart: 0.35,
    reverseSpeed: 6,
    brake: 0.16,
    idleBrake: 0.004,
    handbrake: 0.08,
    grip: 3,
    driftGrip: 0.65,
    compression: 4.4,
    relaxation: 2.3,
    suspensionTravel: 0.25,
    suspensionResponse: 25,
    centerOfMass: -0.3,
    flipDelay: 3,
    flipLift: 3,
    flipTorque: 4,
  },
};
/** The cargo bicycle retains capsule collision and click navigation; these tune its direct steering and frame lean. */
/** reverseMs: a rider backs a bicycle up at walking pace; full-speed reverse with A/D held drew 10 m loops (r2-bike). */
export const bicycleHandling = {
  slowTurnRadius: 1.6,
  fastTurnRadius: 6,
  steeringResponse: 8,
  maxSteering: 0.5,
  leanResponse: 8,
  maxLean: 0.32,
  reverseMs: 1.8,
} as const;
/** View traits of a vehicle. */
export interface VehicleViewTraits {
  /** Placeholder body colour while its model is not integrated (default: emergency white, else survivor red). */
  placeholderPaint?: import('./palette').PaletteToken;
  /** How a seated rider fits: body scale `fit` (default 1), a rider with the shorter-armed (female) rig `shortArmsFit` and
   * lean `shortArmsLean` (default -0.5) toward a high steering column, and the seat slide (default 0.2 m). */
  seat?: { fit?: number; shortArmsFit?: number; shortArmsLean?: number; slide?: number };
  /** Carries a roof ladder (drawn on the placeholder). */
  ladder?: true;
}
export const vehicles: readonly VehicleDef[] = [
  { ...sedan, view: { seat: { fit: 0.85 } } },
  {
    ...sedan,
    id: 'vehicle.military-apc',
    armoured: true,
    // Its authored seat already fits the narrow cab: the generic car-seat slide put her shoes in the firewall.
    view: { seat: { slide: 0 } },
    asset: 'veh.military-apc',
    bodyVariant: 'unarmed',
    doorX: 0.71,
    stepHeight: 0.62,
    mass: 6000,
    length: 5.69,
    width: 2.95,
    wheelbase: 3.69,
    wheelRadius: 0.6,
    suspension: 0.3,
    engineForce: 13500,
    topSpeed: 18,
    steering: 0.5,
    hp: 1000,
    ramStrength: 3,
    transport: {
      entry: { x: -3.35, z: 0 },
      seats: [
        { x: -0.55, y: 1.28, z: 0.55 },
        { x: -0.55, y: 1.28, z: -0.55 },
        { x: -1.35, y: 1.28, z: 0.55 },
        { x: -1.35, y: 1.28, z: -0.55 },
        { x: -2.15, y: 1.28, z: 0.55 },
        { x: -2.15, y: 1.28, z: -0.55 },
      ],
    },
  },
  {
    ...sedan,
    id: 'vehicle.pickup',
    view: { seat: { fit: 0.85, shortArmsFit: 0.95, shortArmsLean: -0.65 } },
    doorX: 0.005,
    stepHeight: 0.32,
    asset: 'veh.pickup-red',
    mass: 1800,
    length: 5.2,
    wheelbase: 3.2,
    engineForce: 4300,
    hp: 450,
    ramStrength: 1.5,
  },
  {
    ...sedan,
    id: 'vehicle.suv',
    view: { seat: { fit: 0.85 } },
    doorX: 0.03,
    stepHeight: 0.28,
    asset: 'veh.suv-dark',
    mass: 2000,
    engineForce: 4700,
    hp: 500,
    ramStrength: 1.6,
  },
  {
    ...sedan,
    id: 'vehicle.police',
    doorX: 0.38,
    stepHeight: 0.12,
    asset: 'veh.police-sedan',
    emergency: true,
    hp: 400,
    view: { seat: { fit: 0.62 } },
  },
  {
    ...sedan,
    id: 'vehicle.ambulance',
    doorX: 1.12,
    stepHeight: 0.55,
    asset: 'veh.ambulance',
    emergency: true,
    mass: 3000,
    length: 6,
    width: 2.1,
    wheelbase: 3.6,
    engineForce: 6500,
    topSpeed: 14,
    hp: 650,
    ramStrength: 2,
  },
  {
    ...sedan,
    id: 'vehicle.school-bus',
    view: { placeholderPaint: 'schoolBusYellow' },
    doorX: 1.4,
    stepHeight: 0.42,
    asset: 'veh.school-bus',
    mass: 7000,
    length: 8,
    width: 2.4,
    wheelbase: 5,
    engineForce: 13000,
    topSpeed: 12,
    steering: 0.55,
    handling: { ...sedan.handling, highSpeedSteering: 0.32 },
    hp: 1200,
    ramStrength: 3,
  },
  {
    ...sedan,
    id: 'vehicle.fire-engine',
    scriptedRide: true,
    view: { seat: { fit: 0.72 }, ladder: true },
    doorX: 1.95,
    stepHeight: 0.65,
    asset: 'veh.fire-engine',
    emergency: true,
    mass: 8000,
    length: 7.4,
    width: 2.1,
    wheelbase: 4.5,
    engineForce: 15000,
    topSpeed: 13,
    steering: 0.55,
    handling: { ...sedan.handling, highSpeedSteering: 0.3 },
    hp: 1600,
    ramStrength: 5,
  },
];
export const vehicleNodes = [
  'body',
  'wheelFL',
  'wheelFR',
  'wheelRL',
  'wheelRR',
  'lightsFront',
  'lightsBrake',
  'driverSeat',
  'exitL',
  'exitR',
] as const;
export function requiredVehicleNodes(def: VehicleDef): string[] {
  return [
    ...vehicleNodes,
    ...(def.emergency ? ['sirenL', 'sirenR'] : []),
    ...(def.id === 'vehicle.fire-engine' ? ['ladder'] : []),
    ...(def.transport ? def.transport.seats.map((_, i) => `passenger${i}`) : []),
  ];
}
export function validateVehicle(def: VehicleDef): void {
  if (!def.id.startsWith('vehicle.') || !def.asset.startsWith('veh.') || typeof def.emergency !== 'boolean')
    throw new Error('Invalid vehicle identity');
  for (const key of [
    'mass',
    'length',
    'width',
    'wheelbase',
    'wheelRadius',
    'suspension',
    'stiffness',
    'engineForce',
    'topSpeed',
    'steering',
    'hp',
    'ramStrength',
  ] as const)
    if (!Number.isFinite(def[key]) || def[key] <= 0) throw new Error(`Invalid vehicle ${key}`);
  if (!Number.isFinite(def.doorX) || Math.abs(def.doorX) >= def.length / 2 || !Number.isFinite(def.stepHeight) || def.stepHeight < 0)
    throw new Error('Invalid vehicle doorway');
  if (
    def.transport &&
    (!def.transport.seats.length ||
      def.transport.seats.some(
        p => ![p.x, p.y, p.z].every(Number.isFinite) || Math.abs(p.x) >= def.length / 2 || Math.abs(p.z) >= def.width / 2 || p.y <= 0,
      ))
  )
    throw new Error('Invalid transport seats');
  if (def.wheelbase >= def.length || def.steering >= Math.PI / 2) throw new Error('Invalid vehicle geometry');
  for (const [key, value] of Object.entries(def.handling))
    if (!Number.isFinite(value) || (key === 'centerOfMass' ? value >= 0 : value <= 0)) throw new Error(`Invalid vehicle handling ${key}`);
  if (def.handling.highSpeedSteering > def.steering || def.handling.engineTaperStart >= 1 || def.handling.driftGrip >= def.handling.grip)
    throw new Error('Invalid vehicle handling range');
}
for (const def of vehicles) validateVehicle(def);
/** The vehicle's data, or undefined for any other archetype. */
export function vehicleTraits(archetype: string | undefined): VehicleDef | undefined {
  return vehicles.find(v => v.id === archetype);
}
export function vehicleDef(id: string): VehicleDef {
  const def = vehicles.find(v => v.id === id);
  if (!def) throw new Error(`Unknown vehicle ${id}`);
  return def;
}
