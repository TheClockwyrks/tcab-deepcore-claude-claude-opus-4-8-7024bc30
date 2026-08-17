// All fixed simulation numbers, transcribed from the specs. Logical-pixel space,
// 1280x720 stage, 60 Hz fixed step.

export const STAGE_W = 1280;
export const STAGE_H = 720;
export const STATUS_H = 56;
export const VIEW_X = 0;
export const VIEW_Y = STATUS_H;
export const VIEW_W = 1280;
export const VIEW_H = STAGE_H - STATUS_H; // 664

export const TILE = 80;
export const COLS = 32; // 0..31, cols 0 and 31 bedrock border
export const PLAY_COL_MIN = 1;
export const PLAY_COL_MAX = 30;
export const WORLD_W = COLS * TILE; // 2560

export const TICK_HZ = 60;
export const DT = 1 / TICK_HZ;

export const METERS_PER_ROW = 5;

// World sizes: core row = round(500 * scale)
export const WORLD_SIZES = {
  quick: { scale: 0.5, coreRow: 250, thrustFactor: 2.0 },
  standard: { scale: 1.0, coreRow: 500, thrustFactor: 1.0 },
  marathon: { scale: 2.0, coreRow: 1000, thrustFactor: 0.67 },
} as const;
export type WorldSize = keyof typeof WORLD_SIZES;

export type Band = "topsoil" | "rockbed" | "deepstone" | "coreshell";
export const BANDS: Band[] = ["topsoil", "rockbed", "deepstone", "coreshell"];

// Band hardness -> tile max health
export const BAND_HEALTH: Record<Band, number> = {
  topsoil: 4,
  rockbed: 8,
  deepstone: 12,
  coreshell: 16,
};

// Movement
export const WALK_SPEED = 250; // px/s lateral (ground and air)
export const GRAVITY = 1500; // px/s^2
export const FALL_TERMINAL_EMPTY = 950;
export const FALL_TERMINAL_HEAVY = 1600; // at full lift limit
export const MINER_W = 44;
export const MINER_H = 68;

// Fall impact
export const IMPACT_SAFE_SPEED = 700;
export const IMPACT_SLOPE = 0.1; // hull per px/s beyond threshold (linear ramp base)
export const IMPACT_QUAD = 0.00018; // small superlinear term

// Fuel
export const THRUST_BURN_FULL = 5.0; // fuel/s at lift-off / heavy grind
export const THRUST_BURN_CRUISE = 2.0; // fuel/s once cruising
export const CRUISE_THRESHOLD = 900; // upward speed above which cruise rate applies
export const LATERAL_AIR_BURN = 2.0; // fuel/s drifting in air
export const LIFE_SUPPORT_BURN = 0.4; // fuel/s underground
export const FUEL_PER_HIT = 0.25;
export const DRILL_HIT_INTERVAL = 0.125; // s per drill hit
export const LOW_FUEL_FRAC = 0.2;
export const LOW_HULL_FRAC = 0.25;

// Lava
export const LAVA_CONTACT_DPS = 32; // hull/s before radiator
export const LAVA_DRILL_LUMP = { deepstone: 60, coreshell: 100 } as const;

// Gas: keyed to fraction of descent; standard depth = frac * 2500
export const GAS_MIN_DAMAGE = 60;
export const GAS_SLOPE = 0.182; // hull per (standard) meter
export const GAS_REF_START_M = 630; // rockbed top in standard
export const STANDARD_CORE_M = 2500;

// Core sample
export const CORE_TIMER = 90; // seconds
export const CORE_JETTISON_BLAST_TILES = 3;

// Upgrade tiers (index 0 == tier 1)
export const UPGRADE_PRICES = [0, 300, 750, 1900, 4100]; // price to reach tier index
export const SCANNER_PRICES = [0, 300, 750];

export const FUEL_MAX = [100, 175, 275, 400, 550];
export const DRILL_DMG = [1, 1.5, 2.5, 3.5, 5];
export const CARGO_SLOTS = [15, 25, 40, 70, 120];
export const HULL_MAX = [100, 150, 220, 320, 450];
export const JET_MAX_CARGO = [350, 1100, 2850, 7400, 12700];
export const JET_CLIMB = [950, 1010, 1080, 1150, 1230];
export const JET_ACCEL = [1200, 1270, 1350, 1440, 1540];
export const RADIATOR_EFF = [0, 0.25, 0.45, 0.65, 0.8];
export const SCANNER_RANGE = [0, 10, 32]; // tiles

export const JET_TOPSPEED_FLOOR = 0.58; // top speed at lift limit (fraction of empty cap)

// Fuel depot pricing
export const FUEL_PRICE = 1; // credits per fuel unit
export const REPAIR_PRICE = 1; // credits per hull point
export const FUEL_BUY_INCREMENT = 25;
export const REPAIR_BUY_INCREMENT = 25;

// ---- Ore ----
export interface OreDef {
  id: string;
  name: string;
  value: number;
  weight: number;
  peakF: number; // peak position as fraction of descent
  minF: number; // shallowest fraction it appears
  widthF: number; // half-width of triangular curve
  amp: number; // curve peak amplitude in the weighted roll
  isGem?: boolean;
  band?: Band; // for gems: the band they belong to
  color: string;
}

export const ORES: OreDef[] = [
  { id: "ferron", name: "Ferron", value: 28, weight: 10, peakF: 0.008, minF: 0, widthF: 0.32, amp: 1.0, color: "#b8794a" },
  { id: "marlite", name: "Marlite", value: 46, weight: 14, peakF: 0.09, minF: 0, widthF: 0.3, amp: 0.9, color: "#c9a24a" },
  { id: "cuprite", name: "Cuprite", value: 65, weight: 18, peakF: 0.19, minF: 0.02, widthF: 0.28, amp: 0.85, color: "#4fb0a0" },
  { id: "argenite", name: "Argenite", value: 150, weight: 24, peakF: 0.36, minF: 0.16, widthF: 0.26, amp: 0.8, color: "#cdd6e0" },
  { id: "cobaltine", name: "Cobaltine", value: 240, weight: 31, peakF: 0.49, minF: 0.28, widthF: 0.24, amp: 0.72, color: "#6a70b8" },
  { id: "voltite", name: "Voltite", value: 380, weight: 39, peakF: 0.61, minF: 0.42, widthF: 0.22, amp: 0.66, color: "#5a8cff" },
  { id: "halcite", name: "Halcite", value: 560, weight: 48, peakF: 0.72, minF: 0.54, widthF: 0.2, amp: 0.58, color: "#b6d84a" },
  { id: "pyronium", name: "Pyronium", value: 820, weight: 58, peakF: 0.87, minF: 0.66, widthF: 0.2, amp: 0.5, color: "#ff8a3a" },
  { id: "cindrite", name: "Cindrite", value: 1250, weight: 70, peakF: 0.94, minF: 0.78, widthF: 0.18, amp: 0.4, color: "#ff4a2a" },
  { id: "adamite", name: "Adamite", value: 1900, weight: 84, peakF: 0.97, minF: 0.8, widthF: 0.3, amp: 0.09, color: "#8affda" },
];

export const GEMS: OreDef[] = [
  { id: "verdite", name: "Verdite", value: 450, weight: 48, peakF: 0.375, minF: 0.25, widthF: 0.25, amp: 0.02, isGem: true, band: "rockbed", color: "#3fbf6a" },
  { id: "roselite", name: "Roselite", value: 1140, weight: 78, peakF: 0.625, minF: 0.5, widthF: 0.25, amp: 0.02, isGem: true, band: "deepstone", color: "#ff5a7a" },
  { id: "aurite", name: "Aurite", value: 2460, weight: 116, peakF: 0.875, minF: 0.75, widthF: 0.25, amp: 0.018, isGem: true, band: "coreshell", color: "#ffd23a" },
];

export const ALL_MINERALS: Record<string, OreDef> = {};
for (const o of [...ORES, ...GEMS]) ALL_MINERALS[o.id] = o;

// Generation densities
export const ORE_DENSITY = 0.15; // fraction of eligible rock cells that carry ore
export const FIRST_ORE_ROW = 4; // no ore in rows 1..3

// Rocket components
export interface RocketComp {
  id: string;
  name: string;
  credits: number;
  material: "resonite" | "cryenite" | "core-sample" | null;
}
export const ROCKET_COMPONENTS: RocketComp[] = [
  { id: "hull-frame", name: "Hull Frame", credits: 4000, material: null },
  { id: "fuel-cells", name: "Fuel Cells", credits: 7500, material: null },
  { id: "guidance", name: "Guidance Unit", credits: 3000, material: "resonite" },
  { id: "thruster", name: "Thruster Assembly", credits: 6000, material: "cryenite" },
  { id: "ignition", name: "Ignition Core", credits: 5000, material: "core-sample" },
];

// Field supplies
export interface ItemDef {
  id: string;
  name: string;
  price: number;
  desc: string;
}
export const ITEMS: ItemDef[] = [
  { id: "dynamite", name: "Dynamite", price: 300, desc: "Clears a 3x3 block around you." },
  { id: "plastic-explosives", name: "Plastic Explosives", price: 1000, desc: "Clears a 5x5 block around you." },
  { id: "quantum-teleporter", name: "Quantum Teleporter", price: 1500, desc: "Risky warp to the surface." },
  { id: "matter-transmitter", name: "Matter Transmitter", price: 8000, desc: "Safe warp to the surface." },
  { id: "nanobots", name: "Regenerative Nanobots", price: 4000, desc: "Repairs 20 hull." },
  { id: "emergency-fuel", name: "Emergency Fuel", price: 2000, desc: "Refuels 30 fuel." },
];
export const ITEM_IDS = ITEMS.map((i) => i.id);

// Upgrade track ids
export const TRACKS = ["fuel", "drill", "cargo", "hull", "jetpack", "radiator", "scanner"] as const;
export type Track = (typeof TRACKS)[number];
