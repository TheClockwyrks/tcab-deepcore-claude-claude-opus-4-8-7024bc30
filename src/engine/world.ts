import { Rng } from "./rng";
import { Kind } from "./types";
import {
  Band,
  BAND_HEALTH,
  COLS,
  ORES,
  GEMS,
  OreDef,
  ORE_DENSITY,
  FIRST_ORE_ROW,
  PLAY_COL_MAX,
  PLAY_COL_MIN,
} from "./constants";

export const MINERAL_LIST: OreDef[] = [...ORES, ...GEMS];
export function mineralIndex(id: string): number {
  return MINERAL_LIST.findIndex((m) => m.id === id);
}

export function bandOf(row: number, coreRow: number): Band {
  const f = row / coreRow;
  if (f <= 0.25) return "topsoil";
  if (f <= 0.5) return "rockbed";
  if (f <= 0.75) return "deepstone";
  return "coreshell";
}

export class World {
  coreRow: number;
  rows: number; // total rows including surface (0) and core chamber
  kind: Uint8Array;
  health: Float32Array; // current health (minable tiles); 0 for others
  oreId: Int8Array; // index into MINERAL_LIST, -1 none
  material: Int8Array; // 0 resonite, 1 cryenite, -1 none
  damaged: Uint8Array; // 1 if tile has taken any drill damage (persisted)
  coreCol = 15;

  constructor(coreRow: number) {
    this.coreRow = coreRow;
    this.rows = coreRow + 1;
    const n = this.rows * COLS;
    this.kind = new Uint8Array(n);
    this.health = new Float32Array(n);
    this.oreId = new Int8Array(n).fill(-1);
    this.material = new Int8Array(n).fill(-1);
    this.damaged = new Uint8Array(n);
  }

  idx(col: number, row: number): number {
    return row * COLS + col;
  }
  inBounds(col: number, row: number): boolean {
    return col >= 0 && col < COLS && row >= 0 && row < this.rows;
  }
  getKind(col: number, row: number): Kind {
    if (!this.inBounds(col, row)) return Kind.Bedrock;
    return this.kind[this.idx(col, row)] as Kind;
  }
  band(row: number): Band {
    return bandOf(row, this.coreRow);
  }
  maxHealthAt(row: number): number {
    return BAND_HEALTH[this.band(row)];
  }

  // Is the cell solid (blocks the miner)?
  isSolid(col: number, row: number): boolean {
    const k = this.getKind(col, row);
    return (
      k === Kind.Bedrock ||
      k === Kind.Rock ||
      k === Kind.Ore ||
      k === Kind.Material ||
      k === Kind.Gas ||
      k === Kind.Stone ||
      k === Kind.Core
    );
  }
  // Minable by the drill?
  isMinable(col: number, row: number): boolean {
    const k = this.getKind(col, row);
    return k === Kind.Rock || k === Kind.Ore || k === Kind.Material || k === Kind.Gas || k === Kind.Lava;
  }
  isOpen(col: number, row: number): boolean {
    return this.getKind(col, row) === Kind.Tunnel;
  }
}

export function generateWorld(coreRow: number, seed: number): World {
  const rng = new Rng(seed ^ 0x1a2b3c4d);
  const w = new World(coreRow);
  const { kind, health, oreId, material } = w;

  // 1) Fill playable rows with band rock; borders bedrock.
  for (let row = 0; row < w.rows; row++) {
    for (let col = 0; col < COLS; col++) {
      const i = w.idx(col, row);
      if (row === 0) {
        kind[i] = Kind.Tunnel; // surface / open sky handled specially
        continue;
      }
      if (col === 0 || col === COLS - 1) {
        kind[i] = Kind.Bedrock;
        continue;
      }
      if (row >= coreRow) {
        kind[i] = Kind.Bedrock; // floor
        continue;
      }
      kind[i] = Kind.Rock;
      health[i] = w.maxHealthAt(row);
    }
  }

  const minRow = 1;
  const maxRow = coreRow - 1;
  const fOf = (row: number) => row / coreRow;

  // Helper: set a rock cell if it is plain rock
  const isPlainRock = (col: number, row: number) => kind[w.idx(col, row)] === Kind.Rock;

  // 2) Unbreakable stone: rockbed down, denser with depth. Cap per row.
  for (let row = minRow; row <= maxRow; row++) {
    const band = w.band(row);
    if (band === "topsoil") continue;
    const f = fOf(row);
    // density: rockbed ~0.04 to coreshell ~0.14
    const dens = 0.02 + f * 0.14;
    let placed = 0;
    const cap = 6;
    for (let col = PLAY_COL_MIN; col <= PLAY_COL_MAX; col++) {
      if (placed >= cap) break;
      if (isPlainRock(col, row) && rng.chance(dens)) {
        kind[w.idx(col, row)] = Kind.Stone;
        health[w.idx(col, row)] = 0;
        placed++;
      }
    }
  }

  // 3) Lava: deepstone down, pools (blobs). Never a full-width wall.
  for (let row = minRow; row <= maxRow; row++) {
    const band = w.band(row);
    if (band !== "deepstone" && band !== "coreshell") continue;
    const f = fOf(row);
    const dens = band === "coreshell" ? 0.05 + (f - 0.75) * 0.35 : 0.02 + (f - 0.5) * 0.1;
    for (let col = PLAY_COL_MIN; col <= PLAY_COL_MAX; col++) {
      if (isPlainRock(col, row) && rng.chance(dens)) {
        // grow a small blob
        const bw = rng.int(1, 3);
        const bh = rng.int(1, 2);
        for (let dr = 0; dr < bh; dr++) {
          for (let dc = 0; dc < bw; dc++) {
            const cc = col + dc;
            const rr = row + dr;
            if (cc >= PLAY_COL_MIN && cc <= PLAY_COL_MAX && rr <= maxRow && isPlainRock(cc, rr)) {
              kind[w.idx(cc, rr)] = Kind.Lava;
              health[w.idx(cc, rr)] = w.maxHealthAt(rr);
            }
          }
        }
      }
    }
  }
  // Ensure no row is fully impassable (guarantee some rock per row)
  ensureRockPerRow(w, rng, minRow, maxRow);

  // 4) Gas pockets: rockbed down, rare, hidden (drawn as rock).
  for (let row = minRow; row <= maxRow; row++) {
    const band = w.band(row);
    if (band === "topsoil") continue;
    const f = fOf(row);
    const dens = 0.003 + f * 0.012;
    for (let col = PLAY_COL_MIN; col <= PLAY_COL_MAX; col++) {
      if (isPlainRock(col, row) && rng.chance(dens)) {
        kind[w.idx(col, row)] = Kind.Gas;
        health[w.idx(col, row)] = w.maxHealthAt(row);
      }
    }
  }

  // 5) Material nodes: exactly one Resonite in rockbed, one Cryenite in deepstone.
  placeMaterial(w, rng, "rockbed", 0);
  placeMaterial(w, rng, "deepstone", 1);

  // 6) A few small natural caverns for variety (not in first rows, not near materials).
  const cavernCount = Math.max(3, Math.floor(coreRow / 90));
  for (let n = 0; n < cavernCount; n++) {
    const row = rng.int(Math.floor(coreRow * 0.15), maxRow - 2);
    const col = rng.int(PLAY_COL_MIN + 1, PLAY_COL_MAX - 1);
    const rw = rng.int(2, 4);
    const rh = rng.int(1, 3);
    for (let dr = 0; dr < rh; dr++)
      for (let dc = 0; dc < rw; dc++) {
        const cc = col + dc,
          rr = row + dr;
        if (cc >= PLAY_COL_MIN && cc <= PLAY_COL_MAX && rr <= maxRow && isPlainRock(cc, rr)) {
          kind[w.idx(cc, rr)] = Kind.Tunnel;
          health[w.idx(cc, rr)] = 0;
        }
      }
  }

  // 7) Ore veins over remaining plain rock (rows >= FIRST_ORE_ROW), constant density.
  for (let row = FIRST_ORE_ROW; row <= maxRow; row++) {
    const f = fOf(row);
    for (let col = PLAY_COL_MIN; col <= PLAY_COL_MAX; col++) {
      if (!isPlainRock(col, row)) continue;
      if (!rng.chance(ORE_DENSITY)) continue;
      const ore = pickOre(w.band(row), f, rng);
      if (!ore) continue;
      const i = w.idx(col, row);
      kind[i] = Kind.Ore;
      oreId[i] = mineralIndex(ore.id);
      health[i] = w.maxHealthAt(row);
    }
  }

  // 8) The Core chamber: a bedrock-walled pocket at the bottom with the glowing Core.
  carveCoreChamber(w, rng);

  return w;
}

function ensureRockPerRow(w: World, _rng: Rng, minRow: number, maxRow: number) {
  for (let row = minRow; row <= maxRow; row++) {
    let rockCount = 0;
    for (let col = 1; col <= PLAY_COL_MAX; col++) {
      const k = w.kind[w.idx(col, row)];
      if (k === Kind.Rock || k === Kind.Ore || k === Kind.Gas) rockCount++;
    }
    // Guarantee at least 4 diggable non-lava/stone rock cells so a path always exists.
    let guard = 0;
    while (rockCount < 4 && guard < 40) {
      const col = 1 + (guard % PLAY_COL_MAX);
      const i = w.idx(col, row);
      if (w.kind[i] === Kind.Lava || w.kind[i] === Kind.Stone) {
        w.kind[i] = Kind.Rock;
        w.health[i] = w.maxHealthAt(row);
        rockCount++;
      }
      guard++;
    }
  }
}

function placeMaterial(w: World, rng: Rng, band: Band, mat: number) {
  const bandRows: number[] = [];
  for (let row = 1; row < w.coreRow; row++) if (w.band(row) === band) bandRows.push(row);
  // interior of the band, avoid the very first rows
  const lo = bandRows[Math.floor(bandRows.length * 0.15)];
  const hi = bandRows[Math.floor(bandRows.length * 0.85)];
  for (let attempt = 0; attempt < 200; attempt++) {
    const row = rng.int(lo, hi);
    const col = rng.int(PLAY_COL_MIN + 1, PLAY_COL_MAX - 1);
    const i = w.idx(col, row);
    if (w.kind[i] !== Kind.Rock) continue;
    w.kind[i] = Kind.Material;
    w.material[i] = mat;
    w.health[i] = w.maxHealthAt(row);
    // Ensure not enclosed by stone: force at least the four neighbors diggable
    for (const [dc, dr] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ] as const) {
      const nc = col + dc,
        nr = row + dr;
      if (nc <= 0 || nc >= COLS - 1 || nr < 1 || nr >= w.coreRow) continue;
      const ni = w.idx(nc, nr);
      if (w.kind[ni] === Kind.Stone) {
        w.kind[ni] = Kind.Rock;
        w.health[ni] = w.maxHealthAt(nr);
      }
    }
    return;
  }
}

function carveCoreChamber(w: World, rng: Rng) {
  const coreRow = w.coreRow;
  const coreCol = rng.int(10, 21);
  w.coreCol = coreCol;
  // Carve an open pocket two rows tall above the bedrock floor.
  const top = coreRow - 2;
  const bot = coreRow - 1;
  for (let r = top; r <= bot; r++) {
    for (let c = coreCol - 2; c <= coreCol + 2; c++) {
      if (c <= 0 || c >= COLS - 1) continue;
      const i = w.idx(c, r);
      w.kind[i] = Kind.Tunnel;
      w.health[i] = 0;
      w.oreId[i] = -1;
      w.material[i] = -1;
    }
  }
  // Bedrock walls to the left and right of the pocket.
  for (let r = top - 1; r <= bot; r++) {
    for (const c of [coreCol - 3, coreCol + 3]) {
      if (c <= 0 || c >= COLS - 1) continue;
      const i = w.idx(c, r);
      w.kind[i] = Kind.Bedrock;
      w.health[i] = 0;
    }
  }
  // The Core tile sits on the pocket floor.
  const ci = w.idx(coreCol, bot);
  w.kind[ci] = Kind.Core;
  w.health[ci] = w.maxHealthAt(bot);
}

function pickOre(band: Band, f: number, rng: Rng): OreDef | null {
  const candidates: { ore: OreDef; wt: number }[] = [];
  let total = 0;
  for (const ore of ORES) {
    if (f < ore.minF) continue;
    const tri = Math.max(0, 1 - Math.abs(f - ore.peakF) / ore.widthF);
    const wt = tri * ore.amp;
    if (wt > 0) {
      candidates.push({ ore, wt });
      total += wt;
    }
  }
  for (const gem of GEMS) {
    if (gem.band !== band) continue;
    if (f < gem.minF) continue;
    const tri = Math.max(0, 1 - Math.abs(f - gem.peakF) / gem.widthF);
    const wt = tri * gem.amp;
    if (wt > 0) {
      candidates.push({ ore: gem, wt });
      total += wt;
    }
  }
  if (total <= 0) return ORES[0];
  let r = rng.next() * total;
  for (const c of candidates) {
    r -= c.wt;
    if (r <= 0) return c.ore;
  }
  return candidates[candidates.length - 1].ore;
}
