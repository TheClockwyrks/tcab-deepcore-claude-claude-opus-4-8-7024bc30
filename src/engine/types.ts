export const enum Kind {
  Bedrock = 0,
  Rock = 1,
  Ore = 2,
  Material = 3,
  Gas = 4,
  Lava = 5,
  Stone = 6,
  Tunnel = 7,
  Core = 8,
}

export const KIND_NAMES: Record<number, string> = {
  0: "bedrock",
  1: "rock",
  2: "ore",
  3: "material",
  4: "gas",
  5: "lava",
  6: "stone",
  7: "tunnel",
  8: "core",
};

export type Facing = "east" | "west";
export type MinerState =
  | "idle"
  | "walk"
  | "drill-down"
  | "drill-side"
  | "jetpack"
  | "fall"
  | "hurt"
  | "fuel-out";
