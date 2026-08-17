import { Rng } from "./rng";
import { World, generateWorld, bandOf, MINERAL_LIST } from "./world";
import { Kind, KIND_NAMES, Facing, MinerState } from "./types";
import * as C from "./constants";

export type Screen =
  | "title"
  | "mode-select"
  | "size-select"
  | "how-to-play"
  | "in-mine"
  | "paused"
  | "victory"
  | "game-over";
export type Panel =
  | null
  | "fuel-depot"
  | "ore-market"
  | "upgrade-shop"
  | "supply-depot"
  | "launch-pad"
  | "inventory";
export type Mode = "standard" | "hardcore";

export interface GameEvent {
  type: string;
  x?: number;
  y?: number;
  col?: number;
  row?: number;
  band?: string;
  ore?: string;
  mat?: string;
  power?: number;
}

export interface Note {
  text: string;
  t: number; // remaining seconds
  color?: string;
}

export interface BuildingInfo {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  sprite: string;
  panel: Panel | "save-pad";
}

const SURFACE_Y = C.TILE; // ground line = top of row 1

interface SaveData {
  version: number;
  seed: number;
  mode: Mode;
  size: C.WorldSize;
  credits: number;
  creditsEarned: number;
  deepestDepthMeters: number;
  tiers: Record<C.Track, number>;
  rocket: string[];
  items: Record<string, number>;
  cargo: Record<string, number>;
  resonite: number;
  cryenite: number;
  fuel: number;
  hull: number;
  minerCol: number;
  elapsed: number;
  // world diffs: cells changed from generated state
  diffs: [number, number, number][]; // col,row,kind (drilled tunnels)
}

const SAVE_KEY = "deepcore.save.v1";

export class Game {
  version = 1;
  screen: Screen = "title";
  panel: Panel = null;
  mode: Mode = "standard";
  size: C.WorldSize = "standard";
  autoStep = true;
  muted = false;
  simTime = 0;
  elapsed = 0;

  seed = 1;
  rng: Rng = new Rng(1);
  world!: World;

  credits = 0;
  creditsEarned = 0;
  deepestDepthMeters = 0;

  // miner
  mx = 0;
  my = 0;
  vx = 0;
  vy = 0;
  facing: Facing = "east";
  state: MinerState = "idle";
  grounded = false;
  fuel = 100;
  hull = 100;
  hurtTimer = 0;
  drillTimer = 0; // accumulator for hit cadence
  drillTarget: { col: number; row: number; dir: "down" | "left" | "right" } | null = null;
  drillingLava = false;

  tiers: Record<C.Track, number> = { fuel: 1, drill: 1, cargo: 1, hull: 1, jetpack: 1, radiator: 1, scanner: 1 };
  cargo: Record<string, number> = {};
  resonite = 0;
  cryenite = 0;
  coreSample = false;
  coreTimer: number | null = null;
  coreGround: { col: number; row: number; timer: number } | null = null;
  items: Record<string, number> = {};
  rocket: string[] = [];

  // camera
  camX = 0;
  camY = 0;
  leadPhase = 0;

  events: GameEvent[] = [];
  notes: Note[] = [];
  buildings: BuildingInfo[] = [];

  // menus
  menuIndex = 0;

  // hazard tips
  gasTipShown = false;
  lavaTipShown = false;
  tipCard: { kind: "gas" | "lava"; t: number; delay: number } | null = null;

  // deaths
  summary: null | {
    deepestDepthMeters: number;
    creditsEarned: number;
    elapsedSeconds: number;
    mode: Mode;
    componentsInstalled: number;
    deathCause: "fuel-out" | "hull-destroyed" | "core-detonation" | null;
  } = null;

  hasSave = false;
  private held = new Set<string>();
  cargoFullFlash = 0;
  private worldGenerated = false;

  constructor() {
    this.hasSave = this.readSaveExists();
  }

  // ---------- helpers ----------
  private t(track: C.Track): number {
    return this.tiers[track];
  }
  get maxFuel(): number {
    return C.FUEL_MAX[this.t("fuel") - 1];
  }
  get maxHull(): number {
    return C.HULL_MAX[this.t("hull") - 1];
  }
  get cargoCap(): number {
    return C.CARGO_SLOTS[this.t("cargo") - 1];
  }
  get liftLimit(): number {
    return C.JET_MAX_CARGO[this.t("jetpack") - 1];
  }
  get radiatorEff(): number {
    return C.RADIATOR_EFF[this.t("radiator") - 1];
  }
  get scannerRange(): number {
    return C.SCANNER_RANGE[this.t("scanner") - 1];
  }
  get thrustFactor(): number {
    return C.WORLD_SIZES[this.size].thrustFactor;
  }
  get slotsUsed(): number {
    let s = 0;
    for (const k in this.cargo) s += this.cargo[k];
    return s;
  }
  get loadKg(): number {
    let w = 0;
    for (const k in this.cargo) {
      const def = MINERAL_LIST.find((m) => m.id === k);
      if (def) w += def.weight * this.cargo[k];
    }
    return w;
  }
  get loadFraction(): number {
    return this.loadKg / this.liftLimit;
  }
  get overloaded(): boolean {
    return this.loadKg > this.liftLimit;
  }
  get minerCenterX(): number {
    return this.mx + C.MINER_W / 2;
  }
  get minerCenterY(): number {
    return this.my + C.MINER_H / 2;
  }
  get feetY(): number {
    return this.my + C.MINER_H;
  }
  get minerCol(): number {
    return Math.floor(this.minerCenterX / C.TILE);
  }
  get minerRow(): number {
    return Math.floor(this.minerCenterY / C.TILE);
  }
  get atSurface(): boolean {
    return this.feetY <= SURFACE_Y + 2;
  }
  get depthMeters(): number {
    return Math.max(0, Math.round((this.feetY - SURFACE_Y) / C.TILE) * C.METERS_PER_ROW);
  }

  // ---------- expedition lifecycle ----------
  startExpedition(mode: Mode, size: C.WorldSize) {
    this.mode = mode;
    this.size = size;
    const coreRow = C.WORLD_SIZES[size].coreRow;
    this.rng = new Rng(this.seed);
    this.world = generateWorld(coreRow, this.seed);
    this.worldGenerated = true;
    this.credits = 0;
    this.creditsEarned = 0;
    this.deepestDepthMeters = 0;
    this.tiers = { fuel: 1, drill: 1, cargo: 1, hull: 1, jetpack: 1, radiator: 1, scanner: 1 };
    this.cargo = {};
    this.resonite = 0;
    this.cryenite = 0;
    this.coreSample = false;
    this.coreTimer = null;
    this.coreGround = null;
    this.items = {};
    for (const id of C.ITEM_IDS) this.items[id] = 0;
    this.rocket = [];
    this.fuel = this.maxFuel;
    this.hull = this.maxHull;
    this.elapsed = 0;
    this.gasTipShown = false;
    this.lavaTipShown = false;
    this.tipCard = null;
    this.summary = null;
    this.notes = [];
    this.setupSurface();
    this.spawnAtSurface(this.spawnCol);
    this.screen = "in-mine";
    this.panel = null;
    this.state = "idle";
  }

  caveCol = 17;
  spawnCol = 7;
  private setupSurface() {
    // Layout the six buildings + cave mouth along the surface.
    const layout: { id: string; x: number; w: number; h: number; sprite: string; panel: Panel | "save-pad" }[] = [
      { id: "fuel-depot", x: 40, w: 160, h: 160, sprite: "fuel-depot", panel: "fuel-depot" },
      { id: "ore-market", x: 240, w: 160, h: 160, sprite: "ore-market", panel: "ore-market" },
      { id: "save-pad", x: 440, w: 160, h: 160, sprite: "save-pad", panel: "save-pad" },
      { id: "upgrade-shop", x: 640, w: 160, h: 160, sprite: "upgrade-shop", panel: "upgrade-shop" },
      { id: "supply-depot", x: 840, w: 160, h: 160, sprite: "supply-depot", panel: "supply-depot" },
      { id: "launch-pad", x: 1040, w: 220, h: 120, sprite: "launch-pad", panel: "launch-pad" },
    ];
    this.buildings = layout.map((b) => ({ ...b, y: SURFACE_Y - b.h }));
    // cave mouth column
    this.caveCol = 17;
    // carve the cave mouth opening a couple rows deep
    for (let r = 1; r <= 2; r++) {
      for (let c = this.caveCol; c <= this.caveCol + 1; c++) {
        const i = this.world.idx(c, r);
        this.world.kind[i] = Kind.Tunnel;
        this.world.health[i] = 0;
      }
    }
  }

  private spawnAtSurface(col: number) {
    this.mx = col * C.TILE + (C.TILE - C.MINER_W) / 2;
    this.my = SURFACE_Y - C.MINER_H;
    this.vx = 0;
    this.vy = 0;
    this.facing = "east";
    this.grounded = true;
    this.state = "idle";
    this.updateCamera(true);
  }

  reset(options?: { seed?: number }) {
    if (options && typeof options.seed === "number") this.seed = options.seed >>> 0;
    this.screen = "title";
    this.panel = null;
    this.autoStep = false;
    this.summary = null;
    this.menuIndex = 0;
    this.worldGenerated = false;
    this.hasSave = this.readSaveExists();
  }

  // ---------- fixed-step update ----------
  step(ticks: number) {
    if (!Number.isInteger(ticks) || ticks < 0) {
      throw new Error("step(ticks): ticks must be a non-negative integer");
    }
    this.autoStep = false;
    for (let i = 0; i < ticks; i++) this.tick();
  }

  // Advance from the render loop while autoStep is on.
  advanceRealtime(dtSeconds: number) {
    if (!this.autoStep) return;
    // clamp and run whole ticks
    let acc = Math.min(dtSeconds, 0.1);
    this.stepAccumulator += acc;
    let guard = 0;
    while (this.stepAccumulator >= C.DT && guard < 10) {
      this.tick();
      this.stepAccumulator -= C.DT;
      guard++;
    }
    if (guard >= 10) this.stepAccumulator = 0;
  }
  private stepAccumulator = 0;

  setAutoStep(enabled: boolean) {
    this.autoStep = !!enabled;
    this.stepAccumulator = 0;
  }

  private tick() {
    // Notes decay always
    for (const n of this.notes) n.t -= C.DT;
    this.notes = this.notes.filter((n) => n.t > 0);
    if (this.cargoFullFlash > 0) this.cargoFullFlash -= C.DT;

    if (this.screen !== "in-mine") return;
    if (this.panel && this.panel !== "inventory") {
      // Surface panels freeze world motion, but core timer still runs.
      this.tickCoreTimer();
      this.simTime += C.DT;
      return;
    }
    if (this.panel === "inventory") {
      // inventory freezes world but core timer runs
      this.tickCoreTimer();
      this.simTime += C.DT;
      return;
    }

    this.simTime += C.DT;
    this.elapsed += C.DT;
    if (this.hurtTimer > 0) this.hurtTimer -= C.DT;
    if (this.tipCard) {
      if (this.tipCard.delay > 0) this.tipCard.delay -= C.DT;
      else {
        this.tipCard.t -= C.DT;
        if (this.tipCard.t <= 0) this.tipCard = null;
      }
    }

    this.updateMiner();
    this.tickCoreTimer();
    this.updateCamera(false);

    // depth tracking
    const d = this.depthMeters;
    if (d > this.deepestDepthMeters) this.deepestDepthMeters = d;

    // death checks
    if (this.hull <= 0 && this.screen === "in-mine") this.die("hull-destroyed");
    else if (this.fuel <= 0 && !this.atSurface && this.screen === "in-mine") this.die("fuel-out");
  }

  private held_left() {
    return this.held.has("KeyA") || this.held.has("ArrowLeft");
  }
  private held_right() {
    return this.held.has("KeyD") || this.held.has("ArrowRight");
  }
  private held_down() {
    return this.held.has("KeyS") || this.held.has("ArrowDown");
  }
  private held_thrust() {
    return this.held.has("KeyW") || this.held.has("ArrowUp") || this.held.has("Space");
  }

  private blocks(col: number, row: number): boolean {
    const k = this.world.getKind(col, row);
    return (
      k === Kind.Bedrock ||
      k === Kind.Rock ||
      k === Kind.Ore ||
      k === Kind.Material ||
      k === Kind.Gas ||
      k === Kind.Stone ||
      k === Kind.Core ||
      k === Kind.Lava
    );
  }

  // Grounded if a solid tile sits at (or just below) the miner's feet. Sampling the
  // tile that contains feetY keeps the miner "grounded" while it sinks into a tile it
  // is drilling downward (the tile stays solid until it breaks).
  private computeGrounded(): boolean {
    const probeY = this.feetY + 1;
    const row = Math.floor(probeY / C.TILE);
    const cL = Math.floor((this.mx + 4) / C.TILE);
    const cR = Math.floor((this.mx + C.MINER_W - 4) / C.TILE);
    for (let c = cL; c <= cR; c++) {
      if (this.blocks(c, row)) return true;
    }
    return false;
  }

  private updateMiner() {
    const dt = C.DT;
    const left = this.held_left();
    const right = this.held_right();
    const down = this.held_down();
    const thrust = this.held_thrust() && this.fuel > 0;

    // grounded?
    this.grounded = this.computeGrounded();

    // facing
    if (left && !right) this.facing = "west";
    else if (right && !left) this.facing = "east";

    // ---- Drilling decision (only when grounded and not thrusting) ----
    let drillingNow = false;
    this.drillTarget = null;
    if (this.grounded && !thrust) {
      if (down && !left && !right) {
        drillingNow = this.tryDrillDown(dt);
      } else if (left || right) {
        drillingNow = this.tryDrillSide(left ? "left" : "right", dt);
      }
    }

    if (!drillingNow) {
      this.drillTimer = 0;
      // ---- Normal physics ----
      // horizontal
      let desiredVx = 0;
      if (left && !right) desiredVx = -C.WALK_SPEED;
      else if (right && !left) desiredVx = C.WALK_SPEED;
      this.vx = desiredVx;
      // lateral air fuel burn
      if (desiredVx !== 0 && !this.grounded && this.fuel > 0) {
        this.fuel = Math.max(0, this.fuel - C.LATERAL_AIR_BURN * dt);
      }

      // vertical
      const lf = Math.min(2, this.loadFraction);
      if (thrust) {
        const emptyAccel = C.JET_ACCEL[this.t("jetpack") - 1];
        const thrustForce = Math.max(0, C.GRAVITY + emptyAccel * (1 - lf));
        this.vy += (C.GRAVITY - thrustForce) * dt;
        // cap climb speed
        const climbTop = C.JET_CLIMB[this.t("jetpack") - 1] * (1 - (1 - C.JET_TOPSPEED_FLOOR) * Math.min(1, lf));
        if (this.vy < -climbTop) this.vy = -climbTop;
        // burn
        const vUp = Math.max(0, -this.vy);
        const rate = lerp(C.THRUST_BURN_FULL, C.THRUST_BURN_CRUISE, clamp01(vUp / C.CRUISE_THRESHOLD));
        this.fuel = Math.max(0, this.fuel - rate * this.thrustFactor * dt);
        this.events.push({ type: "thrust-active", x: this.minerCenterX, y: this.feetY });
      } else {
        this.vy += C.GRAVITY * dt;
        const term = lerp(C.FALL_TERMINAL_EMPTY, C.FALL_TERMINAL_HEAVY, Math.min(1, lf));
        if (this.vy > term) this.vy = term;
      }

      // life support underground
      if (!this.atSurface && this.fuel > 0) this.fuel = Math.max(0, this.fuel - C.LIFE_SUPPORT_BURN * dt);

      this.integrate(dt, thrust);
    }

    // lava contact
    this.checkLavaContact(dt);

    // state
    this.updateState(thrust, drillingNow);
  }

  private tryDrillDown(dt: number): boolean {
    const col = this.minerCol;
    const groundRow = Math.floor((this.feetY + 1) / C.TILE);
    if (!this.world.isMinable(col, groundRow)) {
      // could be stone/bedrock/tunnel below
      return false;
    }
    this.drillTarget = { col, row: groundRow, dir: "down" };
    const solidBelow = this.blocks(col, groundRow + 1) && this.world.getKind(col, groundRow + 1) !== Kind.Lava;
    const broke = this.applyDrill(col, groundRow, dt);
    const i = this.world.idx(col, groundRow);
    const maxH = this.world.maxHealthAt(groundRow);
    this.vy = 0;
    this.vx = 0;
    if (broke) {
      // snap flush onto the next tile so the shaft is continuous (unless open below)
      if (solidBelow) this.my = (groundRow + 1) * C.TILE - C.MINER_H;
      return true;
    }
    // smooth sink only when solid ground waits below
    if (solidBelow) {
      const frac = 1 - this.world.health[i] / maxH;
      this.my = groundRow * C.TILE + frac * C.TILE - C.MINER_H;
    }
    return true;
  }

  private tryDrillSide(dir: "left" | "right", dt: number): boolean {
    const standRow = Math.floor((this.feetY - 2) / C.TILE);
    const dirSign = dir === "left" ? -1 : 1;
    const sideCol = this.minerCol + dirSign;
    // Walk toward the wall first.
    const targetEdge = dir === "left" ? this.minerCol * C.TILE : (this.minerCol + 1) * C.TILE - C.MINER_W;
    const flush = dir === "left" ? this.mx <= targetEdge + 1.5 : this.mx >= targetEdge - 1.5;
    if (!this.world.isMinable(sideCol, standRow)) {
      // maybe move within tile then hit stone/bedrock -> just walk (no drill)
      this.walkTowardWall(dir, dt);
      return false;
    }
    if (!flush) {
      this.walkTowardWall(dir, dt);
      return false;
    }
    // snap flush, drill
    this.mx = clampX(targetEdge, this);
    this.vx = 0;
    this.drillTarget = { col: sideCol, row: standRow, dir };
    this.applyDrill(sideCol, standRow, dt);
    return true;
  }

  private walkTowardWall(dir: "left" | "right", dt: number) {
    const v = dir === "left" ? -C.WALK_SPEED : C.WALK_SPEED;
    this.vx = v;
    this.vy = 0; // grounded
    this.integrate(dt, false);
    this.drillTimer = 0;
  }

  // Apply drill damage on cadence; returns true if the tile broke this tick.
  private applyDrill(col: number, row: number, dt: number): boolean {
    this.drillTimer += dt;
    let broke = false;
    const band = this.world.band(row);
    while (this.drillTimer >= C.DRILL_HIT_INTERVAL) {
      this.drillTimer -= C.DRILL_HIT_INTERVAL;
      const i = this.world.idx(col, row);
      const k = this.world.kind[i];
      if (k === Kind.Bedrock || k === Kind.Stone || k === Kind.Tunnel) break;
      const dmg = C.DRILL_DMG[this.t("drill") - 1];
      this.world.health[i] -= dmg;
      this.world.damaged[i] = 1;
      this.fuel = Math.max(0, this.fuel - C.FUEL_PER_HIT);
      this.events.push({
        type: "drill-hit",
        col,
        row,
        band,
        x: col * C.TILE + C.TILE / 2,
        y: row * C.TILE + C.TILE / 2,
      });
      if (this.world.health[i] <= 0) {
        broke = true;
        this.breakTile(col, row, k);
        break;
      }
    }
    return broke;
  }

  private breakTile(col: number, row: number, kind: number) {
    const i = this.world.idx(col, row);
    const cx = col * C.TILE + C.TILE / 2;
    const cy = row * C.TILE + C.TILE / 2;
    if (kind === Kind.Core) {
      // inexhaustible: take a sample if none live; keep the tile.
      this.world.health[i] = this.world.maxHealthAt(row);
      if (!this.coreSample && !this.coreGround) {
        this.takeCoreSample();
      }
      return;
    }
    if (kind === Kind.Gas) {
      this.world.kind[i] = Kind.Tunnel;
      this.world.health[i] = 0;
      this.detonateGas(col, row);
      return;
    }
    if (kind === Kind.Lava) {
      this.world.kind[i] = Kind.Tunnel;
      this.world.health[i] = 0;
      const band = this.world.band(row);
      const lump = band === "coreshell" ? C.LAVA_DRILL_LUMP.coreshell : C.LAVA_DRILL_LUMP.deepstone;
      this.applyDamage(lump * (1 - this.radiatorEff), "lava");
      this.events.push({ type: "lava-embers", x: cx, y: cy });
      this.maybeLavaTip();
      return;
    }
    if (kind === Kind.Ore) {
      const oreId = this.world.oreId[i];
      const def = MINERAL_LIST[oreId];
      this.world.kind[i] = Kind.Tunnel;
      this.world.health[i] = 0;
      this.world.oreId[i] = -1;
      this.collectOre(def.id, cx, cy);
      return;
    }
    if (kind === Kind.Material) {
      const mat = this.world.material[i];
      this.world.kind[i] = Kind.Tunnel;
      this.world.health[i] = 0;
      this.world.material[i] = -1;
      if (mat === 0) this.resonite++;
      else this.cryenite++;
      this.events.push({ type: "material", x: cx, y: cy, mat: mat === 0 ? "resonite" : "cryenite" });
      this.notes.push({ text: (mat === 0 ? "Resonite" : "Cryenite") + " collected!", t: 3, color: "#4ad0ff" });
      return;
    }
    // plain rock
    this.world.kind[i] = Kind.Tunnel;
    this.world.health[i] = 0;
  }

  private collectOre(id: string, x: number, y: number) {
    if (this.slotsUsed >= this.cargoCap) {
      this.cargoFullFlash = 1.5;
      this.pushNote("CARGO FULL", "#ff5a52", 1.2);
      return;
    }
    this.cargo[id] = (this.cargo[id] || 0) + 1;
    const def = MINERAL_LIST.find((m) => m.id === id)!;
    this.events.push({ type: def.isGem ? "gem-pickup" : "ore-pickup", x, y, ore: id });
  }

  private detonateGas(col: number, row: number) {
    const cx = col * C.TILE + C.TILE / 2;
    const cy = row * C.TILE + C.TILE / 2;
    // damage scales with depth (fraction-keyed)
    const frac = row / this.world.coreRow;
    const stdDepth = frac * C.STANDARD_CORE_M;
    const dmg = Math.max(C.GAS_MIN_DAMAGE, C.GAS_MIN_DAMAGE + C.GAS_SLOPE * (stdDepth - C.GAS_REF_START_M));
    this.events.push({ type: "gas-explosion", x: cx, y: cy, col, row, power: dmg });
    // hull hit if miner adjacent (within ~2 tiles center distance)
    const dist = Math.hypot(this.minerCenterX - cx, this.minerCenterY - cy);
    if (dist < C.TILE * 1.6) {
      this.applyDamage(dmg, "gas");
      // knockback
      const dx = this.minerCenterX - cx;
      const dy = this.minerCenterY - cy;
      const m = Math.max(1, Math.hypot(dx, dy));
      this.vx += (dx / m) * 420;
      this.vy += (dy / m) * 420 - 120;
      this.maybeGasTip();
    }
  }

  private checkLavaContact(dt: number) {
    // expand AABB by 3px and test lava tiles
    const x0 = Math.floor((this.mx - 3) / C.TILE);
    const x1 = Math.floor((this.mx + C.MINER_W + 3) / C.TILE);
    const y0 = Math.floor((this.my - 3) / C.TILE);
    const y1 = Math.floor((this.my + C.MINER_H + 3) / C.TILE);
    let touching = false;
    let lx = 0,
      ly = 0;
    for (let r = y0; r <= y1; r++) {
      for (let c = x0; c <= x1; c++) {
        if (this.world.getKind(c, r) === Kind.Lava) {
          if (this.drillTarget && this.drillTarget.col === c && this.drillTarget.row === r) continue;
          touching = true;
          lx = c * C.TILE + C.TILE / 2;
          ly = r * C.TILE + C.TILE / 2;
        }
      }
    }
    if (touching) {
      this.applyDamage(C.LAVA_CONTACT_DPS * (1 - this.radiatorEff) * dt, "lava-contact");
      if (Math.random() < 0.3) this.events.push({ type: "lava-embers", x: lx, y: ly });
      this.maybeLavaTip();
    }
  }

  private integrate(dt: number, _thrust: boolean) {
    // move X
    let nx = this.mx + this.vx * dt;
    if (this.vx !== 0) {
      if (this.vx > 0) {
        const edge = nx + C.MINER_W;
        const col = Math.floor(edge / C.TILE);
        if (this.columnBlocked(col, this.my, this.my + C.MINER_H)) {
          nx = col * C.TILE - C.MINER_W - 0.01;
          this.vx = 0;
        }
      } else {
        const col = Math.floor(nx / C.TILE);
        if (this.columnBlocked(col, this.my, this.my + C.MINER_H)) {
          nx = (col + 1) * C.TILE + 0.01;
          this.vx = 0;
        }
      }
    }
    this.mx = nx;

    // move Y
    let ny = this.my + this.vy * dt;
    const prevVy = this.vy;
    if (this.vy > 0) {
      const edge = ny + C.MINER_H;
      const row = Math.floor(edge / C.TILE);
      if (this.rowBlocked(row, this.mx, this.mx + C.MINER_W)) {
        ny = row * C.TILE - C.MINER_H - 0.01;
        // landing impact
        this.onLand(prevVy);
        this.vy = 0;
        this.grounded = true;
      }
    } else if (this.vy < 0) {
      const row = Math.floor(ny / C.TILE);
      if (this.rowBlocked(row, this.mx, this.mx + C.MINER_W)) {
        ny = (row + 1) * C.TILE + 0.01;
        this.vy = 0;
      }
    }
    this.my = ny;
    // clamp within world horizontally
    this.mx = Math.max(C.TILE + 0.5, Math.min(this.mx, (C.COLS - 1) * C.TILE - C.MINER_W - 0.5));
  }

  private columnBlocked(col: number, top: number, bottom: number): boolean {
    const r0 = Math.floor((top + 1) / C.TILE);
    const r1 = Math.floor((bottom - 1) / C.TILE);
    for (let r = r0; r <= r1; r++) if (this.blocks(col, r)) return true;
    return false;
  }
  private rowBlocked(row: number, left: number, right: number): boolean {
    const c0 = Math.floor((left + 1) / C.TILE);
    const c1 = Math.floor((right - 1) / C.TILE);
    for (let c = c0; c <= c1; c++) if (this.blocks(c, row)) return true;
    return false;
  }

  private onLand(vy: number) {
    if (vy > C.IMPACT_SAFE_SPEED) {
      const excess = vy - C.IMPACT_SAFE_SPEED;
      const dmg = excess * C.IMPACT_SLOPE + excess * excess * C.IMPACT_QUAD;
      this.applyDamage(dmg, "impact");
      this.events.push({ type: "impact", x: this.minerCenterX, y: this.feetY, power: dmg });
    }
  }

  private applyDamage(amount: number, cause: string) {
    if (amount <= 0) return;
    this.hull = Math.max(0, this.hull - amount);
    this.hurtTimer = 0.35;
    this.events.push({ type: "hurt", x: this.minerCenterX, y: this.minerCenterY });
  }

  private maybeGasTip() {
    if (!this.gasTipShown) {
      this.gasTipShown = true;
      this.tipCard = { kind: "gas", t: 8, delay: 1.2 };
    }
  }
  private maybeLavaTip() {
    if (!this.lavaTipShown) {
      this.lavaTipShown = true;
      this.tipCard = { kind: "lava", t: 8, delay: 1.0 };
    }
  }

  private updateState(thrust: boolean, drilling: boolean) {
    if (this.fuel <= 0 && !this.atSurface && !this.grounded) {
      this.state = "fuel-out";
      return;
    }
    if (this.hurtTimer > 0.2) {
      this.state = "hurt";
      return;
    }
    if (drilling && this.drillTarget) {
      this.state = this.drillTarget.dir === "down" ? "drill-down" : "drill-side";
      return;
    }
    if (thrust && this.fuel > 0) {
      this.state = "jetpack";
      return;
    }
    if (!this.grounded && this.vy > 60) {
      this.state = "fall";
      return;
    }
    if (this.grounded && Math.abs(this.vx) > 10) {
      this.state = "walk";
      return;
    }
    this.state = "idle";
  }

  // ---------- core sample ----------
  private takeCoreSample() {
    this.coreSample = true;
    this.coreTimer = C.CORE_TIMER;
    this.events.push({ type: "core-extract", x: this.minerCenterX, y: this.minerCenterY });
    this.pushNote("CORE SAMPLE EXTRACTED — GET TO THE PAD!", "#ff4a2a", 4);
  }
  private tickCoreTimer() {
    if (this.coreSample && this.coreTimer !== null) {
      this.coreTimer -= C.DT;
      if (this.coreTimer <= 0) {
        this.coreSample = false;
        this.coreTimer = null;
        this.events.push({ type: "core-detonation", x: this.minerCenterX, y: this.minerCenterY });
        this.die("core-detonation");
      }
    } else if (this.coreGround) {
      this.coreGround.timer -= C.DT;
      if (this.coreGround.timer <= 0) {
        const gx = this.coreGround.col * C.TILE + C.TILE / 2;
        const gy = this.coreGround.row * C.TILE + C.TILE / 2;
        this.events.push({ type: "core-detonation", x: gx, y: gy });
        const dist = Math.hypot(this.minerCenterX - gx, this.minerCenterY - gy);
        this.coreGround = null;
        if (dist <= C.CORE_JETTISON_BLAST_TILES * C.TILE) {
          this.die("core-detonation");
        }
      }
    }
  }
  jettison() {
    if (!this.coreSample) return;
    this.coreSample = false;
    this.coreGround = { col: this.minerCol, row: Math.max(1, this.minerRow), timer: this.coreTimer ?? 0 };
    this.coreTimer = null;
    this.pushNote("Core Sample jettisoned — flee the blast!", "#ff8a3a", 3);
  }

  // ---------- death ----------
  private die(cause: "fuel-out" | "hull-destroyed" | "core-detonation") {
    if (this.screen !== "in-mine") return;
    this.events.push({ type: "death", x: this.minerCenterX, y: this.minerCenterY });
    this.coreSample = false;
    this.coreTimer = null;
    this.coreGround = null;
    this.summary = {
      deepestDepthMeters: this.deepestDepthMeters,
      creditsEarned: this.creditsEarned,
      elapsedSeconds: this.elapsed,
      mode: this.mode,
      componentsInstalled: this.rocket.length,
      deathCause: cause,
    };
    if (this.mode === "hardcore") this.deleteSave();
    this.screen = "game-over";
    this.panel = null;
    this.menuIndex = 0;
  }

  // ---------- economy ----------
  sell() {
    let earned = 0;
    for (const id in this.cargo) {
      const def = MINERAL_LIST.find((m) => m.id === id);
      if (def) earned += def.value * this.cargo[id];
    }
    if (earned > 0) {
      this.credits += earned;
      this.creditsEarned += earned;
      this.cargo = {};
      this.events.push({ type: "confirm" });
      this.pushNote(`Sold for ${earned} Cr`, "#ffd23a", 2.5);
    }
  }
  upgradePrice(track: C.Track): number | null {
    const cur = this.tiers[track];
    if (track === "scanner") {
      if (cur >= 3) return null;
      return C.SCANNER_PRICES[cur];
    }
    if (cur >= 5) return null;
    return C.UPGRADE_PRICES[cur];
  }
  buyUpgrade(track: C.Track): boolean {
    const price = this.upgradePrice(track);
    if (price === null) return false;
    if (this.credits < price) return false;
    this.credits -= price;
    const prevMaxFuel = this.maxFuel;
    const prevMaxHull = this.maxHull;
    this.tiers[track]++;
    // grant added capacity immediately
    if (track === "fuel") this.fuel += this.maxFuel - prevMaxFuel;
    if (track === "hull") this.hull += this.maxHull - prevMaxHull;
    this.events.push({ type: "confirm" });
    this.pushNote(`${trackLabel(track)} upgraded`, "#46d6e6", 2);
    return true;
  }
  buyFuel(units: number): boolean {
    const missing = this.maxFuel - this.fuel;
    let amount = Math.min(units, missing);
    if (amount <= 0) return false;
    const affordable = Math.floor(this.credits / C.FUEL_PRICE);
    amount = Math.min(amount, affordable);
    if (amount <= 0) return false;
    this.credits -= amount * C.FUEL_PRICE;
    this.fuel += amount;
    this.events.push({ type: "confirm" });
    return true;
  }
  buyRepair(points: number): boolean {
    const missing = this.maxHull - this.hull;
    let amount = Math.min(points, missing);
    if (amount <= 0) return false;
    const affordable = Math.floor(this.credits / C.REPAIR_PRICE);
    amount = Math.min(amount, affordable);
    if (amount <= 0) return false;
    this.credits -= amount * C.REPAIR_PRICE;
    this.hull += amount;
    this.events.push({ type: "confirm" });
    return true;
  }
  fillFuel() {
    this.buyFuel(this.maxFuel - this.fuel);
  }
  fullRepair() {
    this.buyRepair(this.maxHull - this.hull);
  }
  buyItem(id: string): boolean {
    const def = C.ITEMS.find((i) => i.id === id);
    if (!def) return false;
    if (this.credits < def.price) return false;
    this.credits -= def.price;
    this.items[id] = (this.items[id] || 0) + 1;
    this.events.push({ type: "confirm" });
    return true;
  }

  nextComponent(): C.RocketComp | null {
    const idx = this.rocket.length;
    if (idx >= C.ROCKET_COMPONENTS.length) return null;
    return C.ROCKET_COMPONENTS[idx];
  }
  canFabricate(): boolean {
    const comp = this.nextComponent();
    if (!comp) return false;
    if (this.credits < comp.credits) return false;
    if (comp.material === "resonite" && this.resonite < 1) return false;
    if (comp.material === "cryenite" && this.cryenite < 1) return false;
    if (comp.material === "core-sample" && !this.coreSample) return false;
    return true;
  }
  fabricate(): boolean {
    if (!this.canFabricate()) return false;
    const comp = this.nextComponent()!;
    this.credits -= comp.credits;
    if (comp.material === "resonite") this.resonite--;
    if (comp.material === "cryenite") this.cryenite--;
    if (comp.material === "core-sample") {
      this.coreSample = false;
      this.coreTimer = null;
    }
    this.rocket.push(comp.id);
    this.events.push({ type: "fabricate" });
    this.pushNote(`${comp.name} installed`, "#8affda", 3);
    return true;
  }
  canLaunch(): boolean {
    return this.rocket.length >= 5;
  }
  launch() {
    if (!this.canLaunch()) return;
    this.events.push({ type: "launch", x: this.minerCenterX, y: SURFACE_Y });
    this.summary = {
      deepestDepthMeters: this.deepestDepthMeters,
      creditsEarned: this.creditsEarned,
      elapsedSeconds: this.elapsed,
      mode: this.mode,
      componentsInstalled: 5,
      deathCause: null,
    };
    this.deleteSave();
    this.screen = "victory";
    this.panel = null;
    this.menuIndex = 0;
  }

  // ---------- field supplies ----------
  useItem(id: string): boolean {
    if ((this.items[id] || 0) <= 0) {
      this.pushNote("None held", "#93a2b2", 1.2);
      return false;
    }
    let ok = true;
    switch (id) {
      case "dynamite":
        this.blast(1);
        break;
      case "plastic-explosives":
        this.blast(2);
        break;
      case "quantum-teleporter":
        this.teleportRisky();
        break;
      case "matter-transmitter":
        this.teleportSafe();
        break;
      case "nanobots":
        if (this.hull >= this.maxHull) {
          this.pushNote("Hull already full", "#93a2b2", 1.2);
          ok = false;
        } else {
          this.hull = Math.min(this.maxHull, this.hull + 20);
          this.events.push({ type: "confirm" });
        }
        break;
      case "emergency-fuel":
        if (this.fuel >= this.maxFuel) {
          this.pushNote("Fuel already full", "#93a2b2", 1.2);
          ok = false;
        } else {
          this.fuel = Math.min(this.maxFuel, this.fuel + 30);
          this.events.push({ type: "confirm" });
        }
        break;
    }
    if (ok) this.items[id]--;
    return ok;
  }

  private blast(radius: number) {
    const cc = this.minerCol;
    const cr = Math.max(1, this.minerRow);
    const cx = cc * C.TILE + C.TILE / 2;
    const cy = cr * C.TILE + C.TILE / 2;
    this.events.push({ type: "gas-explosion", x: cx, y: cy, col: cc, row: cr, power: 0 });
    const gasCells: [number, number][] = [];
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        const c = cc + dc,
          r = cr + dr;
        if (c <= 0 || c >= C.COLS - 1 || r < 1 || r >= this.world.coreRow) continue;
        const i = this.world.idx(c, r);
        const k = this.world.kind[i];
        if (k === Kind.Bedrock || k === Kind.Material || k === Kind.Core) continue;
        if (k === Kind.Gas) {
          gasCells.push([c, r]);
          continue;
        }
        this.world.kind[i] = Kind.Tunnel;
        this.world.health[i] = 0;
        this.world.oreId[i] = -1;
      }
    }
    for (const [c, r] of gasCells) {
      this.world.kind[this.world.idx(c, r)] = Kind.Tunnel;
      this.detonateGas(c, r);
    }
  }

  private teleportRisky() {
    const heightTiles = this.rng.range(1, 8);
    this.mx = this.caveCol * C.TILE + (C.TILE - C.MINER_W) / 2;
    this.my = SURFACE_Y - heightTiles * C.TILE - C.MINER_H;
    this.vx = 0;
    this.vy = this.rng.range(150, 700);
    this.events.push({ type: "confirm" });
  }
  private teleportSafe() {
    this.spawnAtSurface(this.spawnCol);
    this.events.push({ type: "confirm" });
  }

  dropOre(id: string): boolean {
    if ((this.cargo[id] || 0) <= 0) return false;
    this.cargo[id]--;
    if (this.cargo[id] <= 0) delete this.cargo[id];
    return true;
  }

  // ---------- scanner ----------
  scannerState() {
    const range = this.scannerRange;
    if (range <= 0) return { locked: false, target: null as null | string, dirX: 0, dirY: 0, distanceTiles: null as null | number };
    let target: null | string = null;
    let need: number | null = null;
    if (this.resonite < 1) need = 0;
    else if (this.cryenite < 1) need = 1;
    else return { locked: false, target: null, dirX: 0, dirY: 0, distanceTiles: null };
    // find nearest matching material node
    let best: { col: number; row: number; d: number } | null = null;
    const mc = this.minerCol,
      mr = this.minerRow;
    for (let row = 1; row < this.world.coreRow; row++) {
      for (let col = 1; col < C.COLS - 1; col++) {
        const i = this.world.idx(col, row);
        if (this.world.kind[i] === Kind.Material && this.world.material[i] === need) {
          const d = Math.hypot(col - mc, row - mr);
          if (!best || d < best.d) best = { col, row, d };
        }
      }
    }
    if (!best || best.d > range) return { locked: false, target: null, dirX: 0, dirY: 0, distanceTiles: null };
    target = need === 0 ? "resonite" : "cryenite";
    const dx = best.col * C.TILE + C.TILE / 2 - this.minerCenterX;
    const dy = best.row * C.TILE + C.TILE / 2 - this.minerCenterY;
    const m = Math.max(1, Math.hypot(dx, dy));
    return { locked: true, target, dirX: dx / m, dirY: dy / m, distanceTiles: Math.round(best.d) };
  }

  // ---------- camera ----------
  updateCamera(instant: boolean) {
    // horizontal: centered
    const tcx = this.minerCenterX - C.VIEW_W / 2;
    // vertical lead based on time-in-direction
    let moveDir = 0;
    if (this.vy > 60) moveDir = 1;
    else if (this.vy < -60) moveDir = -1;
    if (this.grounded && Math.abs(this.vy) < 60) moveDir = 0;
    const target = moveDir;
    let rate = 0.5; // per second, full in ~2s
    if (target === 0) rate = 1.0;
    else if (this.leadPhase !== 0 && Math.sign(this.leadPhase) !== Math.sign(target)) rate = 3.0;
    const step = rate * C.DT;
    if (this.leadPhase < target) this.leadPhase = Math.min(target, this.leadPhase + step);
    else if (this.leadPhase > target) this.leadPhase = Math.max(target, this.leadPhase - step);
    const maxReach = C.VIEW_H / 2 - C.MINER_H - 20;
    const tcy = this.minerCenterY - C.VIEW_H / 2 + this.leadPhase * maxReach;

    if (instant) {
      this.camX = tcx;
      this.camY = tcy;
    } else {
      this.camX += (tcx - this.camX) * 0.16;
      this.camY += (tcy - this.camY) * 0.16;
    }
    // clamp
    this.camX = Math.max(0, Math.min(this.camX, C.WORLD_W - C.VIEW_W));
    const maxCamY = this.world.rows * C.TILE - C.VIEW_H;
    this.camY = Math.min(this.camY, maxCamY);
    // allow the camera to follow the miner up into the open sky (no real ceiling)
    const minCamY = -C.VIEW_H * 3;
    this.camY = Math.max(minCamY, this.camY);
  }

  // ---------- surface building activation ----------
  activateNearestBuilding(): boolean {
    if (!this.atSurface) return false;
    const b = this.buildingAt(this.minerCenterX);
    if (!b) return false;
    if (b.panel === "save-pad") {
      this.save();
      return true;
    }
    this.panel = b.panel as Panel;
    this.menuIndex = 0;
    return true;
  }
  buildingAt(x: number): BuildingInfo | null {
    for (const b of this.buildings) {
      if (x >= b.x - 20 && x <= b.x + b.w + 20) return b;
    }
    return null;
  }

  // ---------- save/load ----------
  save(): boolean {
    if (this.coreSample || this.coreGround) {
      this.pushNote("Cannot save while the Core Sample is unstable", "#ff5a52", 3);
      return false;
    }
    try {
      const diffs: [number, number, number][] = [];
      // record drilled tunnels (changed cells)
      // reconstruct baseline vs current: we saved seed+size, so diffs = tiles that are Tunnel but weren't originally.
      const base = generateWorld(this.world.coreRow, this.seed);
      // reapply cave mouth carve to base for parity
      for (let r = 1; r <= 2; r++)
        for (let c = this.caveCol; c <= this.caveCol + 1; c++) {
          base.kind[base.idx(c, r)] = Kind.Tunnel;
        }
      for (let i = 0; i < this.world.kind.length; i++) {
        if (this.world.kind[i] !== base.kind[i]) {
          const col = i % C.COLS;
          const row = Math.floor(i / C.COLS);
          diffs.push([col, row, this.world.kind[i]]);
        }
      }
      const data: SaveData = {
        version: 1,
        seed: this.seed,
        mode: this.mode,
        size: this.size,
        credits: this.credits,
        creditsEarned: this.creditsEarned,
        deepestDepthMeters: this.deepestDepthMeters,
        tiers: { ...this.tiers },
        rocket: [...this.rocket],
        items: { ...this.items },
        cargo: { ...this.cargo },
        resonite: this.resonite,
        cryenite: this.cryenite,
        fuel: this.fuel,
        hull: this.hull,
        minerCol: this.minerCol,
        elapsed: this.elapsed,
        diffs,
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      this.hasSave = true;
      this.pushNote("Expedition saved", "#46d6e6", 2.5);
      return true;
    } catch (e) {
      this.pushNote("Saving unavailable", "#93a2b2", 2);
      return false;
    }
  }
  private readSaveExists(): boolean {
    try {
      return !!localStorage.getItem(SAVE_KEY);
    } catch {
      return false;
    }
  }
  deleteSave() {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {}
    this.hasSave = false;
  }
  loadSave(): boolean {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw) as SaveData;
      this.seed = data.seed;
      this.mode = data.mode;
      this.size = data.size;
      this.rng = new Rng(this.seed);
      this.world = generateWorld(this.world?.coreRow ?? C.WORLD_SIZES[data.size].coreRow, this.seed);
      this.setupSurface();
      for (const [col, row, kind] of data.diffs) {
        const i = this.world.idx(col, row);
        this.world.kind[i] = kind;
        if (kind === Kind.Tunnel) this.world.health[i] = 0;
      }
      this.credits = data.credits;
      this.creditsEarned = data.creditsEarned;
      this.deepestDepthMeters = data.deepestDepthMeters;
      this.tiers = { ...data.tiers };
      this.rocket = [...data.rocket];
      this.items = { ...data.items };
      for (const id of C.ITEM_IDS) if (this.items[id] === undefined) this.items[id] = 0;
      this.cargo = { ...data.cargo };
      this.resonite = data.resonite;
      this.cryenite = data.cryenite;
      this.coreSample = false;
      this.coreTimer = null;
      this.coreGround = null;
      this.fuel = data.fuel;
      this.hull = data.hull;
      this.elapsed = data.elapsed;
      this.spawnAtSurface(this.spawnCol);
      this.worldGenerated = true;
      this.screen = "in-mine";
      this.panel = null;
      this.summary = null;
      return true;
    } catch {
      return false;
    }
  }

  // ---------- notes ----------
  pushNote(text: string, color?: string, t = 2) {
    this.notes.push({ text, color, t });
  }

  dismissTip() {
    this.tipCard = null;
  }

  // ---------- input ----------
  keyDown(code: string) {
    if (this.held.has(code)) {
      // still handle repeat for menus? no.
    }
    this.held.add(code);
    this.handleOneShot(code);
  }
  keyUp(code: string) {
    this.held.delete(code);
  }
  press(code: string) {
    this.keyDown(code);
    this.keyUp(code);
  }

  private handleOneShot(code: string) {
    const s = this.screen;
    if (s === "title" || s === "mode-select" || s === "size-select" || s === "victory" || s === "game-over" || s === "how-to-play") {
      this.menuKey(code);
      return;
    }
    if (s === "paused") {
      this.pauseKey(code);
      return;
    }
    if (s === "in-mine") {
      if (this.panel) {
        if (code === "Escape") {
          this.panel = null;
        } else if (this.panel === "inventory" && code === "KeyI") {
          this.panel = null;
        }
        return;
      }
      // tip card dismiss
      if (this.tipCard && (code === "Space" || code === "Escape")) {
        // Escape still pauses; Space dismisses
        if (code === "Space") {
          this.dismissTip();
          return;
        }
      }
      switch (code) {
        case "Escape":
          this.screen = "paused";
          this.menuIndex = 0;
          break;
        case "KeyE":
        case "Enter":
          this.activateNearestBuilding();
          break;
        case "KeyI":
          this.panel = "inventory";
          break;
        case "KeyM":
          this.muted = !this.muted;
          break;
        case "KeyJ":
          this.jettison();
          break;
        case "Digit1":
          this.useItem("dynamite");
          break;
        case "Digit2":
          this.useItem("plastic-explosives");
          break;
        case "Digit3":
          this.useItem("quantum-teleporter");
          break;
        case "Digit4":
          this.useItem("matter-transmitter");
          break;
        case "Digit5":
          this.useItem("nanobots");
          break;
        case "Digit6":
          this.useItem("emergency-fuel");
          break;
      }
    }
  }

  // menu handling for title/mode/size/how/victory/gameover
  menuOptions(): { label: string; action: string; sub?: string }[] {
    switch (this.screen) {
      case "title": {
        const opts: { label: string; action: string }[] = [];
        if (this.hasSave) opts.push({ label: "CONTINUE", action: "continue" });
        opts.push({ label: "NEW EXPEDITION", action: "new" });
        opts.push({ label: "HOW TO PLAY", action: "how" });
        return opts;
      }
      case "mode-select":
        return [
          { label: "STANDARD", action: "mode:standard", sub: "A death lets you restore from your last save and keep going." },
          { label: "HARDCORE", action: "mode:hardcore", sub: "A death deletes your save and ends the expedition." },
          { label: "BACK", action: "back" },
        ];
      case "size-select":
        return [
          { label: "QUICK", action: "size:quick", sub: "Core ~1250 m — a short expedition." },
          { label: "STANDARD", action: "size:standard", sub: "Core 2500 m — the reference mine." },
          { label: "MARATHON", action: "size:marathon", sub: "Core ~5000 m — a long haul." },
          { label: "BACK", action: "back" },
        ];
      case "how-to-play":
        return [{ label: "BACK", action: "back" }];
      case "victory":
        return [
          { label: "PLAY AGAIN", action: "again" },
          { label: "MENU", action: "menu" },
        ];
      case "game-over": {
        if (this.mode === "standard" && this.hasSave) {
          return [
            { label: "CONTINUE FROM SAVE", action: "continue" },
            { label: "MENU", action: "menu" },
          ];
        }
        return [
          { label: "PLAY AGAIN", action: "again" },
          { label: "MENU", action: "menu" },
        ];
      }
      default:
        return [];
    }
  }
  private menuKey(code: string) {
    const opts = this.menuOptions();
    if (code === "ArrowUp" || code === "KeyW") this.menuIndex = (this.menuIndex - 1 + opts.length) % opts.length;
    else if (code === "ArrowDown" || code === "KeyS") this.menuIndex = (this.menuIndex + 1) % opts.length;
    else if (code === "Enter" || code === "Space") this.menuSelect(opts[this.menuIndex].action);
    else if (code === "Escape") {
      if (this.screen === "mode-select") this.screen = "title";
      else if (this.screen === "size-select") this.screen = "mode-select";
      else if (this.screen === "how-to-play") this.screen = "title";
      this.menuIndex = 0;
    }
  }
  menuSelect(action: string) {
    switch (action) {
      case "continue":
        this.loadSave();
        break;
      case "new":
        this.screen = "mode-select";
        this.menuIndex = 0;
        break;
      case "how":
        this.screen = "how-to-play";
        this.menuIndex = 0;
        break;
      case "back":
        if (this.screen === "size-select") this.screen = "mode-select";
        else this.screen = "title";
        this.menuIndex = 0;
        break;
      case "again":
        this.seed = (this.seed + 0x9e3779b1) >>> 0;
        this.startExpedition(this.mode, this.size);
        break;
      case "menu":
        this.screen = "title";
        this.hasSave = this.readSaveExists();
        this.menuIndex = 0;
        break;
      default:
        if (action.startsWith("mode:")) {
          this.mode = action.slice(5) as Mode;
          this.screen = "size-select";
          this.menuIndex = 1; // default standard
        } else if (action.startsWith("size:")) {
          this.size = action.slice(5) as C.WorldSize;
          this.seed = (Math.floor(Math.random() * 0xffffffff)) >>> 0;
          this.startExpedition(this.mode, this.size);
        }
    }
  }
  private pauseKey(code: string) {
    const opts = ["resume", "restart", "quit"];
    if (code === "ArrowUp" || code === "KeyW") this.menuIndex = (this.menuIndex - 1 + opts.length) % opts.length;
    else if (code === "ArrowDown" || code === "KeyS") this.menuIndex = (this.menuIndex + 1) % opts.length;
    else if (code === "Escape") this.screen = "in-mine";
    else if (code === "Enter" || code === "Space") this.pauseSelect(opts[this.menuIndex]);
  }
  pauseSelect(action: string) {
    switch (action) {
      case "resume":
        this.screen = "in-mine";
        break;
      case "restart":
        this.seed = (Math.floor(Math.random() * 0xffffffff)) >>> 0;
        this.startExpedition(this.mode, this.size);
        break;
      case "quit":
        this.screen = "title";
        this.hasSave = this.readSaveExists();
        break;
    }
  }

  // ---------- control ops for instrumentation ----------
  teleport(col: number, row: number) {
    if (!this.world) return;
    this.mx = col * C.TILE + (C.TILE - C.MINER_W) / 2;
    this.my = row * C.TILE + (C.TILE - C.MINER_H) / 2;
    this.vx = 0;
    this.vy = 0;
    this.grounded = false;
    this.updateCamera(true);
  }
  setFuel(v: number) {
    this.fuel = Math.max(0, Math.min(v, this.maxFuel));
  }
  setHull(v: number) {
    this.hull = Math.max(0, Math.min(v, this.maxHull));
  }
  grantCredits(amount: number) {
    this.credits += amount;
  }
  grantGear(tiers: number | Partial<Record<C.Track, number>>) {
    const apply = (track: C.Track, tier: number) => {
      const max = track === "scanner" ? 3 : 5;
      const nt = Math.max(1, Math.min(max, Math.round(tier)));
      const prevMaxFuel = this.maxFuel;
      const prevMaxHull = this.maxHull;
      this.tiers[track] = nt;
      if (track === "fuel") this.fuel += this.maxFuel - prevMaxFuel;
      if (track === "hull") this.hull += this.maxHull - prevMaxHull;
    };
    if (typeof tiers === "number") {
      for (const tr of C.TRACKS) apply(tr, tiers);
    } else {
      for (const tr of C.TRACKS) if (tiers[tr] !== undefined) apply(tr, tiers[tr]!);
    }
  }
  addCargo(ore: string, count: number) {
    const def = MINERAL_LIST.find((m) => m.id === ore);
    if (!def) return;
    for (let i = 0; i < count; i++) {
      if (this.slotsUsed >= this.cargoCap) break;
      this.cargo[ore] = (this.cargo[ore] || 0) + 1;
    }
  }
  giveMaterial(kind: "resonite" | "cryenite") {
    if (kind === "resonite") this.resonite++;
    else this.cryenite++;
  }
  spawnCoreSample() {
    if (!this.coreSample && !this.coreGround) this.takeCoreSample();
  }
  setTile(col: number, row: number, spec: { kind: string; ore?: string; material?: string }) {
    if (!this.world || !this.world.inBounds(col, row)) return;
    const i = this.world.idx(col, row);
    const map: Record<string, Kind> = {
      rock: Kind.Rock,
      ore: Kind.Ore,
      material: Kind.Material,
      gas: Kind.Gas,
      lava: Kind.Lava,
      stone: Kind.Stone,
      tunnel: Kind.Tunnel,
      core: Kind.Core,
    };
    const k = map[spec.kind];
    if (k === undefined) return;
    this.world.kind[i] = k;
    this.world.oreId[i] = -1;
    this.world.material[i] = -1;
    if (k === Kind.Tunnel || k === Kind.Stone || k === Kind.Bedrock) this.world.health[i] = 0;
    else this.world.health[i] = this.world.maxHealthAt(row);
    if (k === Kind.Ore && spec.ore) {
      const idx = MINERAL_LIST.findIndex((m) => m.id === spec.ore);
      if (idx >= 0) this.world.oreId[i] = idx;
    }
    if (k === Kind.Material && spec.material) {
      this.world.material[i] = spec.material === "resonite" ? 0 : 1;
    }
  }
  setMuted(m: boolean) {
    this.muted = !!m;
  }
  openPanel(panel: string) {
    if (this.screen !== "in-mine") return;
    this.panel = panel as Panel;
  }
  openInventory() {
    if (this.screen !== "in-mine") return;
    this.panel = "inventory";
  }
  closePanel() {
    this.panel = null;
  }

  findTile(kind: string): { col: number; row: number } | null {
    if (!this.world) return null;
    const target = Object.entries(KIND_NAMES).find(([, v]) => v === kind)?.[0];
    if (target === undefined) return null;
    const tk = Number(target);
    let best: { col: number; row: number; d: number } | null = null;
    for (let row = 0; row < this.world.rows; row++) {
      for (let col = 0; col < C.COLS; col++) {
        if (this.world.kind[this.world.idx(col, row)] === tk) {
          const d = Math.hypot(col - this.minerCol, row - this.minerRow);
          if (!best || d < best.d) best = { col, row, d };
        }
      }
    }
    return best ? { col: best.col, row: best.row } : null;
  }
  tileAt(col: number, row: number) {
    if (!this.world || !this.world.inBounds(col, row)) return null;
    const i = this.world.idx(col, row);
    const k = this.world.kind[i];
    const minable = this.world.isMinable(col, row);
    const oreId = this.world.oreId[i];
    const mat = this.world.material[i];
    return {
      kind: KIND_NAMES[k],
      band: row >= 1 && row < this.world.coreRow ? bandOf(row, this.world.coreRow) : bandOf(Math.max(1, row), this.world.coreRow),
      ore: oreId >= 0 ? MINERAL_LIST[oreId].id : null,
      material: mat === 0 ? "resonite" : mat === 1 ? "cryenite" : null,
      health: minable ? this.world.health[i] : null,
      maxHealth: minable ? this.world.maxHealthAt(row) : null,
    };
  }

  // ---------- snapshot ----------
  snapshot() {
    const sc = this.scannerState();
    const ore: Record<string, number> = {};
    for (const k in this.cargo) if (this.cargo[k] > 0) ore[k] = this.cargo[k];
    return {
      version: 1,
      screen: this.screen,
      panel: this.panel,
      mode: this.mode,
      worldSize: this.size,
      autoStep: this.autoStep,
      muted: this.muted,
      simTime: this.simTime,
      hasSave: this.hasSave,
      credits: this.credits,
      creditsEarned: this.creditsEarned,
      depthMeters: this.worldGenerated ? this.depthMeters : 0,
      deepestDepthMeters: this.deepestDepthMeters,
      coreTimer: this.coreSample ? this.coreTimer : this.coreGround ? this.coreGround.timer : null,
      coreGround: this.coreGround ? { col: this.coreGround.col, row: this.coreGround.row } : null,
      camera: { x: this.camX, y: this.camY },
      miner: {
        x: this.mx,
        y: this.my,
        vx: this.vx,
        vy: this.vy,
        col: this.worldGenerated ? this.minerCol : 0,
        row: this.worldGenerated ? this.minerRow : 0,
        facing: this.facing,
        state: this.state,
        grounded: this.grounded,
        fuel: this.fuel,
        maxFuel: this.maxFuel,
        hull: this.hull,
        maxHull: this.maxHull,
        overloaded: this.overloaded,
        drilling: this.drillTarget
          ? {
              col: this.drillTarget.col,
              row: this.drillTarget.row,
              dir: this.drillTarget.dir,
              progress: this.drillProgress(),
            }
          : null,
      },
      cargo: {
        slotsUsed: this.slotsUsed,
        slotCap: this.cargoCap,
        loadKg: this.loadKg,
        liftLimitKg: this.liftLimit,
        ore,
      },
      satchel: {
        resonite: this.resonite,
        cryenite: this.cryenite,
        coreSample: this.coreSample,
      },
      tiers: { ...this.tiers },
      items: { ...this.items },
      rocket: {
        installed: [...this.rocket],
        nextComponent: this.nextComponent()?.id ?? null,
      },
      scanner: sc,
      summary: this.summary,
    };
  }
  private drillProgress(): number {
    if (!this.drillTarget) return 0;
    const i = this.world.idx(this.drillTarget.col, this.drillTarget.row);
    const maxH = this.world.maxHealthAt(this.drillTarget.row);
    return maxH > 0 ? 1 - this.world.health[i] / maxH : 0;
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
function clampX(x: number, g: Game): number {
  return Math.max(C.TILE + 0.5, Math.min(x, (C.COLS - 1) * C.TILE - C.MINER_W - 0.5));
}
export function trackLabel(track: C.Track): string {
  return { fuel: "Fuel Tank", drill: "Drill", cargo: "Cargo Bay", hull: "Hull", jetpack: "Jetpack", radiator: "Radiator", scanner: "Scanner" }[track];
}
