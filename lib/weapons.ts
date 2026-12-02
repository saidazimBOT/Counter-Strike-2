export type Team = "T" | "CT";
export type WeaponSlot = 1 | 2 | 3 | 4;
export type WeaponCategory = "pistol" | "smg" | "shotgun" | "rifle" | "sniper" | "c4" | "grenade";
export type BarrelAxis = "+x" | "-x" | "+z" | "-z" | "upright";

export type WeaponId =
  | "AssaultRifle_01"
  | "AssaultRifle_02"
  | "AssaultRifle_03"
  | "AssaultRifle2_1"
  | "SMG_1"
  | "SMG_2"
  | "Shotgun_3"
  | "Sniper_1"
  | "Pistol_1"
  | "ModularPistol"
  | "Hand_grenade"
  | "Molotov"
  | "C4";

export type GearId = "kevlar" | "kevlar_helmet" | "defuse_kit";

export interface WeaponTransformConfig {
  targetSize: number;
  barrelAxis: BarrelAxis;
  position: [number, number, number];
  /** Subtle viewmodel cant after the model is already normalized to point strictly along -Z */
  rotation: [number, number, number];
  adsPosition: [number, number, number];
  adsFov: number;
  muzzleLocalOffset: [number, number, number];
}

export interface WeaponDef {
  id: WeaponId;
  name: string;
  shortName: string;
  description: string;
  slot: WeaponSlot;
  category: WeaponCategory;
  modelPath: string;
  price: number;
  team: Team | "BOTH";
  damage: number;
  headMultiplier: number;
  armorPenetration: number;
  fireRate: number;
  automatic: boolean;
  burstCount?: number;
  magazineSize: number;
  reserveAmmo: number;
  reloadTime: number;
  pellets: number;
  baseSpread: number;
  moveSpread: number;
  crouchSpreadMult: number;
  adsSpreadMult: number;
  recoilKickPitch: number;
  recoilKickYaw: number;
  recoilPattern: [number, number][];
  moveSpeedMult: number;
  killReward: number;
  range: number;
  viewModel: WeaponTransformConfig;
}

export interface GearDef {
  id: GearId;
  name: string;
  description: string;
  price: number;
  team: Team | "BOTH";
}

/**
 * Returns the Y rotation needed to rotate a model's verified local barrel axis
 * so that the barrel points strictly along -Z (forward away from camera).
 */
export function getBarrelToNegZRotationY(axis: BarrelAxis): number {
  switch (axis) {
    case "+x":
      return Math.PI / 2;
    case "-x":
      return -Math.PI / 2;
    case "+z":
      return Math.PI;
    case "-z":
    case "upright":
    default:
      return 0;
  }
}

export const WEAPON_CONFIG: Record<WeaponId, WeaponDef> = {
  AssaultRifle_01: {
    id: "AssaultRifle_01",
    name: "AK-47",
    shortName: "AK-47",
    description: "Heavy assault rifle: 1-tap headshot & high damage",
    slot: 1,
    category: "rifle",
    modelPath: "/models/AssaultRifle_01.glb",
    price: 2700,
    team: "BOTH",
    damage: 36,
    headMultiplier: 4.0,
    armorPenetration: 0.775,
    fireRate: 10,
    automatic: true,
    magazineSize: 30,
    reserveAmmo: 90,
    reloadTime: 2.3,
    pellets: 1,
    baseSpread: 0.0022,
    moveSpread: 0.048,
    crouchSpreadMult: 0.48,
    adsSpreadMult: 0.42,
    recoilKickPitch: 0.022,
    recoilKickYaw: 0.012,
    recoilPattern: [
      [0.018, 0.001], [0.021, -0.002], [0.025, 0.003], [0.028, -0.004], [0.030, 0.006],
      [0.026, 0.012], [0.021, 0.017], [0.017, 0.018], [0.013, 0.012], [0.010, -0.014],
      [0.009, -0.022], [0.008, -0.022], [0.008, -0.015], [0.007, 0.010], [0.007, 0.018],
    ],
    moveSpeedMult: 0.86,
    killReward: 300,
    range: 150,
    viewModel: {
      targetSize: 0.65,
      barrelAxis: "-z",
      position: [0.24, -0.22, -0.45],
      rotation: [0.015, 0.03, 0],
      adsPosition: [0.0, -0.145, -0.34],
      adsFov: 52,
      muzzleLocalOffset: [0, 0.035, -0.34],
    },
  },
  AssaultRifle_02: {
    id: "AssaultRifle_02",
    name: "M4A4",
    shortName: "M4A4",
    description: "Balanced tactical rifle with crisp spray control",
    slot: 1,
    category: "rifle",
    modelPath: "/models/AssaultRifle_02.glb",
    price: 3100,
    team: "BOTH",
    damage: 33,
    headMultiplier: 4.0,
    armorPenetration: 0.7,
    fireRate: 11.1,
    automatic: true,
    magazineSize: 30,
    reserveAmmo: 90,
    reloadTime: 2.2,
    pellets: 1,
    baseSpread: 0.0018,
    moveSpread: 0.042,
    crouchSpreadMult: 0.48,
    adsSpreadMult: 0.38,
    recoilKickPitch: 0.017,
    recoilKickYaw: 0.008,
    recoilPattern: [
      [0.013, 0.001], [0.016, -0.001], [0.019, 0.002], [0.021, -0.003], [0.023, 0.004],
      [0.020, 0.008], [0.017, 0.012], [0.013, 0.013], [0.010, -0.009], [0.008, -0.016],
      [0.007, -0.017], [0.006, -0.012], [0.006, 0.009], [0.005, 0.015], [0.005, 0.014],
    ],
    moveSpeedMult: 0.88,
    killReward: 300,
    range: 150,
    viewModel: {
      targetSize: 0.65,
      barrelAxis: "+z",
      position: [0.24, -0.22, -0.45],
      rotation: [0.015, 0.03, 0],
      adsPosition: [0.0, -0.145, -0.34],
      adsFov: 52,
      muzzleLocalOffset: [0, 0.035, -0.34],
    },
  },
  AssaultRifle_03: {
    id: "AssaultRifle_03",
    name: "M4A1-S",
    shortName: "M4A1-S",
    description: "Fast fire rate tactical rifle with ultra-low recoil",
    slot: 1,
    category: "rifle",
    modelPath: "/models/AssaultRifle_03.glb",
    price: 2550,
    team: "BOTH",
    damage: 29,
    headMultiplier: 4.0,
    armorPenetration: 0.68,
    fireRate: 13.0,
    automatic: true,
    magazineSize: 30,
    reserveAmmo: 90,
    reloadTime: 2.1,
    pellets: 1,
    baseSpread: 0.0018,
    moveSpread: 0.038,
    crouchSpreadMult: 0.48,
    adsSpreadMult: 0.38,
    recoilKickPitch: 0.012,
    recoilKickYaw: 0.006,
    recoilPattern: [
      [0.010, 0.0], [0.012, 0.001], [0.014, -0.002], [0.015, 0.003], [0.013, 0.007],
      [0.011, -0.008], [0.009, -0.010], [0.008, 0.007], [0.007, 0.009], [0.007, -0.007],
    ],
    moveSpeedMult: 0.9,
    killReward: 300,
    range: 145,
    viewModel: {
      targetSize: 0.65,
      barrelAxis: "-z",
      position: [0.24, -0.22, -0.45],
      rotation: [0.015, 0.03, 0],
      adsPosition: [0.0, -0.145, -0.33],
      adsFov: 54,
      muzzleLocalOffset: [0, 0.035, -0.34],
    },
  },
  AssaultRifle2_1: {
    id: "AssaultRifle2_1",
    name: "FAMAS",
    shortName: "FAMAS",
    description: "3-round burst precision rifle: razor-tight accuracy",
    slot: 1,
    category: "rifle",
    modelPath: "/models/AssaultRifle2_1.glb",
    price: 2050,
    team: "BOTH",
    damage: 34,
    headMultiplier: 4.0,
    armorPenetration: 0.74,
    fireRate: 3.4,
    automatic: false,
    burstCount: 3,
    magazineSize: 25,
    reserveAmmo: 75,
    reloadTime: 2.2,
    pellets: 1,
    baseSpread: 0.0015,
    moveSpread: 0.036,
    crouchSpreadMult: 0.45,
    adsSpreadMult: 0.3,
    recoilKickPitch: 0.013,
    recoilKickYaw: 0.005,
    recoilPattern: [[0.009, 0.0], [0.011, 0.001], [0.013, -0.001]],
    moveSpeedMult: 0.89,
    killReward: 300,
    range: 155,
    viewModel: {
      targetSize: 0.65,
      barrelAxis: "+x",
      position: [0.24, -0.22, -0.45],
      rotation: [0.015, 0.03, 0],
      adsPosition: [0.0, -0.145, -0.33],
      adsFov: 50,
      muzzleLocalOffset: [0, 0.035, -0.34],
    },
  },
  SMG_1: {
    id: "SMG_1",
    name: "MP9",
    shortName: "MP9",
    description: "Rapid-fire compact SMG with high run-and-gun mobility",
    slot: 1,
    category: "smg",
    modelPath: "/models/SMG_1.glb",
    price: 1250,
    team: "BOTH",
    damage: 25,
    headMultiplier: 3.5,
    armorPenetration: 0.58,
    fireRate: 14.5,
    automatic: true,
    magazineSize: 30,
    reserveAmmo: 120,
    reloadTime: 1.9,
    pellets: 1,
    baseSpread: 0.0045,
    moveSpread: 0.022,
    crouchSpreadMult: 0.55,
    adsSpreadMult: 0.5,
    recoilKickPitch: 0.01,
    recoilKickYaw: 0.006,
    recoilPattern: [
      [0.008, 0.002], [0.010, -0.003], [0.011, 0.004], [0.010, -0.005], [0.009, 0.007],
    ],
    moveSpeedMult: 0.96,
    killReward: 600,
    range: 90,
    viewModel: {
      targetSize: 0.52,
      barrelAxis: "+x",
      position: [0.24, -0.22, -0.45],
      rotation: [0.015, 0.03, 0],
      adsPosition: [0.0, -0.145, -0.33],
      adsFov: 56,
      muzzleLocalOffset: [0, 0.03, -0.27],
    },
  },
  SMG_2: {
    id: "SMG_2",
    name: "P90",
    shortName: "P90",
    description: "50-round high-capacity SMG built for close-quarters rush",
    slot: 1,
    category: "smg",
    modelPath: "/models/SMG_2.glb",
    price: 1750,
    team: "BOTH",
    damage: 26,
    headMultiplier: 3.5,
    armorPenetration: 0.65,
    fireRate: 14.0,
    automatic: true,
    magazineSize: 50,
    reserveAmmo: 100,
    reloadTime: 2.3,
    pellets: 1,
    baseSpread: 0.0042,
    moveSpread: 0.02,
    crouchSpreadMult: 0.55,
    adsSpreadMult: 0.48,
    recoilKickPitch: 0.01,
    recoilKickYaw: 0.006,
    recoilPattern: [
      [0.008, -0.002], [0.009, 0.003], [0.011, -0.004], [0.010, 0.005], [0.009, -0.005],
    ],
    moveSpeedMult: 0.94,
    killReward: 600,
    range: 95,
    viewModel: {
      targetSize: 0.55,
      barrelAxis: "+x",
      position: [0.24, -0.22, -0.45],
      rotation: [0.015, 0.03, 0],
      adsPosition: [0.0, -0.145, -0.33],
      adsFov: 56,
      muzzleLocalOffset: [0, 0.03, -0.29],
    },
  },
  Shotgun_3: {
    id: "Shotgun_3",
    name: "Nova Shotgun",
    shortName: "Nova",
    description: "Close-range 9-pellet pump shotgun ($900 kill reward)",
    slot: 1,
    category: "shotgun",
    modelPath: "/models/Shotgun_3.glb",
    price: 1050,
    team: "BOTH",
    damage: 22,
    headMultiplier: 2.5,
    armorPenetration: 0.5,
    fireRate: 1.4,
    automatic: false,
    magazineSize: 8,
    reserveAmmo: 32,
    reloadTime: 2.4,
    pellets: 9,
    baseSpread: 0.045,
    moveSpread: 0.06,
    crouchSpreadMult: 0.78,
    adsSpreadMult: 0.75,
    recoilKickPitch: 0.05,
    recoilKickYaw: 0.016,
    recoilPattern: [[0.042, 0.004], [0.042, -0.004]],
    moveSpeedMult: 0.88,
    killReward: 900,
    range: 55,
    viewModel: {
      targetSize: 0.65,
      barrelAxis: "+x",
      position: [0.24, -0.22, -0.45],
      rotation: [0.015, 0.03, 0],
      adsPosition: [0.0, -0.15, -0.35],
      adsFov: 60,
      muzzleLocalOffset: [0, 0.03, -0.34],
    },
  },
  Sniper_1: {
    id: "Sniper_1",
    name: "AWP",
    shortName: "AWP",
    description: "High-powered bolt-action sniper: 1-shot kill & scope zoom",
    slot: 1,
    category: "sniper",
    modelPath: "/models/Sniper_1.glb",
    price: 4750,
    team: "BOTH",
    damage: 115,
    headMultiplier: 4.0,
    armorPenetration: 0.975,
    fireRate: 0.75,
    automatic: false,
    magazineSize: 5,
    reserveAmmo: 30,
    reloadTime: 3.1,
    pellets: 1,
    baseSpread: 0.0005,
    moveSpread: 0.095,
    crouchSpreadMult: 0.35,
    adsSpreadMult: 0.02,
    recoilKickPitch: 0.06,
    recoilKickYaw: 0.01,
    recoilPattern: [[0.05, 0.0]],
    moveSpeedMult: 0.8,
    killReward: 100,
    range: 200,
    viewModel: {
      targetSize: 0.78,
      barrelAxis: "-z",
      position: [0.24, -0.22, -0.45],
      rotation: [0.015, 0.03, 0],
      adsPosition: [0.0, -0.16, -0.30],
      adsFov: 26,
      muzzleLocalOffset: [0, 0.04, -0.4],
    },
  },
  Pistol_1: {
    id: "Pistol_1",
    name: "Desert Eagle",
    shortName: "Deagle",
    description: "High-caliber sidearm: 1-tap headshot at any range",
    slot: 2,
    category: "pistol",
    modelPath: "/models/Pistol_1.glb",
    price: 700,
    team: "BOTH",
    damage: 53,
    headMultiplier: 4.0,
    armorPenetration: 0.93,
    fireRate: 4.4,
    automatic: false,
    magazineSize: 7,
    reserveAmmo: 35,
    reloadTime: 2.0,
    pellets: 1,
    baseSpread: 0.0025,
    moveSpread: 0.038,
    crouchSpreadMult: 0.48,
    adsSpreadMult: 0.4,
    recoilKickPitch: 0.046,
    recoilKickYaw: 0.014,
    recoilPattern: [[0.038, 0.004], [0.042, -0.006], [0.044, 0.007]],
    moveSpeedMult: 0.93,
    killReward: 300,
    range: 135,
    viewModel: {
      targetSize: 0.28,
      barrelAxis: "+x",
      position: [0.24, -0.22, -0.45],
      rotation: [0.015, 0.03, 0],
      adsPosition: [0.0, -0.14, -0.35],
      adsFov: 58,
      muzzleLocalOffset: [0, 0.035, -0.16],
    },
  },
  ModularPistol: {
    id: "ModularPistol",
    name: "Glock-18",
    shortName: "Glock-18",
    description: "Animated Slide, Trigger & Mag tactical starter pistol",
    slot: 2,
    category: "pistol",
    modelPath: "/models/ModularPistol.glb",
    price: 0,
    team: "BOTH",
    damage: 32,
    headMultiplier: 4.0,
    armorPenetration: 0.52,
    fireRate: 6.4,
    automatic: false,
    magazineSize: 15,
    reserveAmmo: 90,
    reloadTime: 1.85,
    pellets: 1,
    baseSpread: 0.003,
    moveSpread: 0.022,
    crouchSpreadMult: 0.52,
    adsSpreadMult: 0.45,
    recoilKickPitch: 0.015,
    recoilKickYaw: 0.005,
    recoilPattern: [[0.012, 0.0], [0.013, 0.002], [0.013, -0.002]],
    moveSpeedMult: 0.96,
    killReward: 300,
    range: 110,
    viewModel: {
      targetSize: 0.28,
      barrelAxis: "+x",
      position: [0.24, -0.22, -0.45],
      rotation: [0.015, 0.03, 0],
      adsPosition: [0.0, -0.14, -0.35],
      adsFov: 60,
      muzzleLocalOffset: [0, 0.035, -0.16],
    },
  },
  Hand_grenade: {
    id: "Hand_grenade",
    name: "HE Grenade",
    shortName: "HE Frag",
    description: "3-second fuse fragmentation grenade with bounce physics",
    slot: 3,
    category: "grenade",
    modelPath: "/models/Hand_grenade.glb",
    price: 300,
    team: "BOTH",
    damage: 98,
    headMultiplier: 1,
    armorPenetration: 0.6,
    fireRate: 1,
    automatic: false,
    magazineSize: 1,
    reserveAmmo: 0,
    reloadTime: 0,
    pellets: 1,
    baseSpread: 0,
    moveSpread: 0,
    crouchSpreadMult: 1,
    adsSpreadMult: 1,
    recoilKickPitch: 0,
    recoilKickYaw: 0,
    recoilPattern: [[0, 0]],
    moveSpeedMult: 0.98,
    killReward: 300,
    range: 11,
    viewModel: {
      targetSize: 0.18,
      barrelAxis: "upright",
      position: [0.24, -0.22, -0.45],
      rotation: [0.08, -0.2, 0],
      adsPosition: [0.2, -0.2, -0.4],
      adsFov: 68,
      muzzleLocalOffset: [0, 0, -0.1],
    },
  },
  Molotov: {
    id: "Molotov",
    name: "Molotov",
    shortName: "Molotov",
    description: "Shatters on impact creating an incendiary DoT fire zone",
    slot: 3,
    category: "grenade",
    modelPath: "/models/Molotov.glb",
    price: 400,
    team: "BOTH",
    damage: 40,
    headMultiplier: 1,
    armorPenetration: 1,
    fireRate: 1,
    automatic: false,
    magazineSize: 1,
    reserveAmmo: 0,
    reloadTime: 0,
    pellets: 1,
    baseSpread: 0,
    moveSpread: 0,
    crouchSpreadMult: 1,
    adsSpreadMult: 1,
    recoilKickPitch: 0,
    recoilKickYaw: 0,
    recoilPattern: [[0, 0]],
    moveSpeedMult: 0.98,
    killReward: 300,
    range: 6,
    viewModel: {
      targetSize: 0.18,
      barrelAxis: "upright",
      position: [0.24, -0.22, -0.45],
      rotation: [0.08, -0.15, 0.05],
      adsPosition: [0.2, -0.2, -0.4],
      adsFov: 68,
      muzzleLocalOffset: [0, 0, -0.1],
    },
  },
  C4: {
    id: "C4",
    name: "C4 Explosive",
    shortName: "C4 Bomb",
    description: "Hold E for 3s at Site A or B to plant (40s timer)",
    slot: 4,
    category: "c4",
    modelPath: "/models/C4.glb",
    price: 0,
    team: "T",
    damage: 500,
    headMultiplier: 1,
    armorPenetration: 1,
    fireRate: 1,
    automatic: false,
    magazineSize: 1,
    reserveAmmo: 0,
    reloadTime: 0,
    pellets: 1,
    baseSpread: 0,
    moveSpread: 0,
    crouchSpreadMult: 1,
    adsSpreadMult: 1,
    recoilKickPitch: 0,
    recoilKickYaw: 0,
    recoilPattern: [[0, 0]],
    moveSpeedMult: 1.0,
    killReward: 0,
    range: 0,
    viewModel: {
      targetSize: 0.18,
      barrelAxis: "upright",
      position: [0.22, -0.22, -0.43],
      rotation: [0.42, 0.2, 0.05],
      adsPosition: [0.22, -0.22, -0.43],
      adsFov: 70,
      muzzleLocalOffset: [0, 0, -0.1],
    },
  },
};

export const WEAPONS = WEAPON_CONFIG;

export const GEAR_ITEMS: Record<GearId, GearDef> = {
  kevlar: {
    id: "kevlar",
    name: "Kevlar Vest",
    description: "100 Body Armor — reduces incoming body bullet damage",
    price: 650,
    team: "BOTH",
  },
  kevlar_helmet: {
    id: "kevlar_helmet",
    name: "Kevlar + Helmet",
    description: "100 Body Armor + Headshot protection",
    price: 1000,
    team: "BOTH",
  },
  defuse_kit: {
    id: "defuse_kit",
    name: "Defuse Kit",
    description: "Halves C4 defuse time (10s → 5s)",
    price: 400,
    team: "CT",
  },
};

export const BUY_MENU_COLUMNS: {
  title: string;
  items: { type: "weapon" | "gear"; id: WeaponId | GearId }[];
}[] = [
  {
    title: "PISTOLS (SLOT 2)",
    items: [
      { type: "weapon", id: "ModularPistol" },
      { type: "weapon", id: "Pistol_1" },
    ],
  },
  {
    title: "SMG & SHOTGUN (SLOT 1)",
    items: [
      { type: "weapon", id: "Shotgun_3" },
      { type: "weapon", id: "SMG_1" },
      { type: "weapon", id: "SMG_2" },
    ],
  },
  {
    title: "RIFLES & SNIPER (SLOT 1)",
    items: [
      { type: "weapon", id: "AssaultRifle2_1" },
      { type: "weapon", id: "AssaultRifle_03" },
      { type: "weapon", id: "AssaultRifle_01" },
      { type: "weapon", id: "AssaultRifle_02" },
      { type: "weapon", id: "Sniper_1" },
    ],
  },
  {
    title: "UTILITY & GEAR",
    items: [
      { type: "weapon", id: "Hand_grenade" },
      { type: "weapon", id: "Molotov" },
      { type: "gear", id: "kevlar" },
      { type: "gear", id: "kevlar_helmet" },
      { type: "gear", id: "defuse_kit" },
    ],
  },
];

export const ALL_GLB_MODEL_PATHS = [
  "/models/AssaultRifle_01.glb",
  "/models/AssaultRifle_02.glb",
  "/models/AssaultRifle_03.glb",
  "/models/AssaultRifle2_1.glb",
  "/models/SMG_1.glb",
  "/models/SMG_2.glb",
  "/models/Shotgun_3.glb",
  "/models/Sniper_1.glb",
  "/models/Pistol_1.glb",
  "/models/ModularPistol.glb",
  "/models/Hand_grenade.glb",
  "/models/Molotov.glb",
  "/models/C4.glb",
] as const;

export const CHARACTER_MODEL_PATHS = [
  "/models/ct-swat.glb",
  "/models/t-soldier.glb",
] as const;

export const LOBBY_PROP_MODEL_PATHS = [
  "/models/lobby-farmhouse.glb",
  "/models/lobby-fern.glb",
  "/models/lobby-tank.glb",
  "/models/building-green.glb",
  "/models/barrier-fence.glb",
  "/models/castle-gate.glb",
  "/models/rock-path.glb",
  "/models/sandbag-wall.glb",
  "/models/door-round.glb",
  "/models/crate-quaternius.glb",
  "/models/concrete-barrier.glb",
  "/models/tin-barricade.glb",
  "/models/wall-quaternius.glb",
] as const;

export function calculateDamage(
  weapon: WeaponDef,
  hitbox: "head" | "body",
  targetArmor: number,
  targetHasHelmet: boolean,
  distance: number
): { hpDamage: number; armorDamage: number } {
  const falloffFactor =
    weapon.category === "shotgun"
      ? Math.max(0.25, 1 - (distance / weapon.range) * 0.75)
      : weapon.category === "sniper"
        ? 1.0
        : Math.max(0.75, 1 - (distance / weapon.range) * 0.25);

  let dmg = weapon.damage * falloffFactor;
  if (hitbox === "head") {
    dmg *= weapon.headMultiplier;
  }

  const protectedByArmor =
    targetArmor > 0 && (hitbox === "body" || (hitbox === "head" && targetHasHelmet));

  if (!protectedByArmor) {
    return { hpDamage: Math.round(dmg), armorDamage: 0 };
  }

  const hpDamage = Math.max(1, Math.round(dmg * weapon.armorPenetration));
  const armorDamage = Math.min(
    targetArmor,
    Math.max(1, Math.round(dmg * (1 - weapon.armorPenetration) * 0.65))
  );
  return { hpDamage, armorDamage };
}
