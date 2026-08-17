import { Game, trackLabel } from "../engine/game";
import * as C from "../engine/constants";
import { Kind } from "../engine/types";
import { MINERAL_LIST } from "../engine/world";
import { assets } from "./assets";
import { audio } from "./audio";
import { ParticleManager } from "./particles";

const FONT = '"DejaVu Sans Mono", "Menlo", "Consolas", ui-monospace, monospace';

interface Hit {
  x: number;
  y: number;
  w: number;
  h: number;
  action: () => void;
}

const BAND_FILL: Record<string, string> = {
  topsoil: "#3a2c1f",
  rockbed: "#3a3d44",
  deepstone: "#20242c",
  coreshell: "#3a1512",
};

export class Renderer {
  ctx: CanvasRenderingContext2D;
  game: Game;
  particles = new ParticleManager();
  animTime = 0;
  private prevState = "";
  private stateTime = 0;
  shake = 0;
  shakeX = 0;
  shakeY = 0;
  hitRegions: Hit[] = [];
  private gasSeepTimer = 0;
  private gasSeepIndex = 0;
  private lowFuelTimer = 0;
  private coreBeepTimer = 0;
  overlayOn = false;
  launchAnim = 0;

  constructor(ctx: CanvasRenderingContext2D, game: Game) {
    this.ctx = ctx;
    this.game = game;
  }

  // ---------- event consumption (VFX + audio + shake) ----------
  consumeEvents(dt: number) {
    const g = this.game;
    for (const ev of g.events) {
      switch (ev.type) {
        case "drill-hit":
          // debris is handled by the continuous emitter below (not per-hit) for perf
          break;
        case "ore-pickup":
          this.particles.spawn("ore-sparkle", ev.x!, ev.y!);
          audio.play("ore-pickup", { gain: 0.7 });
          break;
        case "gem-pickup":
          this.particles.spawn("material-shimmer", ev.x!, ev.y!);
          audio.play("material-chime", { gain: 0.7, rate: 1.15 });
          break;
        case "material":
          this.particles.spawn("material-shimmer", ev.x!, ev.y!);
          audio.play("material-chime", { gain: 0.85 });
          break;
        case "gas-explosion":
          this.particles.spawn("gas-explosion", ev.x!, ev.y!);
          audio.play("gas-explosion", { gain: 0.9 });
          this.addShake(16);
          break;
        case "lava-embers":
          this.particles.spawn("lava-embers", ev.x!, ev.y!);
          if (Math.random() < 0.2) audio.play("lava-sizzle", { gain: 0.4 });
          break;
        case "impact":
          this.particles.spawn("impact-dust", ev.x!, ev.y!);
          audio.play("impact-thud", { gain: Math.min(1, 0.4 + (ev.power || 0) / 60) });
          this.addShake(Math.min(18, 4 + (ev.power || 0) * 0.25));
          break;
        case "core-extract":
          this.particles.spawn("core-extraction", ev.x!, ev.y!);
          audio.play("material-chime", { gain: 0.9, rate: 0.7 });
          this.addShake(8);
          break;
        case "core-detonation":
          this.particles.spawn("core-detonation", ev.x!, ev.y!);
          audio.play("gas-explosion", { gain: 1, rate: 0.6 });
          audio.play("death", { gain: 0.8 });
          this.addShake(30);
          break;
        case "launch":
          this.particles.emitter("launch-exhaust", ev.x!, ev.y! - 40, true);
          audio.play("launch-roar", { gain: 1 });
          this.addShake(14);
          this.launchAnim = 0;
          break;
        case "death":
          this.particles.spawn("death-burst", ev.x!, ev.y!);
          audio.play("death", { gain: 0.8 });
          this.addShake(12);
          break;
        case "confirm":
          audio.play("confirm", { gain: 0.6 });
          break;
        case "fabricate":
          audio.play("confirm", { gain: 0.8, rate: 0.9 });
          audio.play("material-chime", { gain: 0.5 });
          break;
        case "hurt":
          break;
      }
    }
    g.events.length = 0;

    // continuous loops & emitters
    const drilling = g.state === "drill-down" || g.state === "drill-side";
    const thrusting = g.state === "jetpack";
    audio.setLoop("drill-loop", drilling && g.screen === "in-mine", 0.5);
    audio.setLoop("thrust-loop", thrusting && g.screen === "in-mine", 0.45);
    // drill debris + jetpack exhaust emitters follow the miner
    if (drilling && g.drillTarget) {
      const tx = g.drillTarget.col * C.TILE + C.TILE / 2;
      const ty = g.drillTarget.row * C.TILE + C.TILE / 2;
      this.particles.emitter("drill-debris", tx, ty, true);
    } else {
      this.particles.emitter("drill-debris", 0, 0, false);
    }
    if (thrusting) {
      this.particles.emitter("jetpack-exhaust", g.minerCenterX, g.feetY + 6, true);
    } else {
      this.particles.emitter("jetpack-exhaust", 0, 0, false);
    }

    // gas seep round-robin over visible pockets
    if (g.screen === "in-mine" && g.autoStep !== undefined) {
      this.updateGasSeep(dt);
    }

    // low fuel alarm
    if (g.screen === "in-mine" && g.world && g.fuel > 0 && g.fuel < g.maxFuel * C.LOW_FUEL_FRAC && !g.atSurface) {
      this.lowFuelTimer -= dt;
      if (this.lowFuelTimer <= 0) {
        audio.play("low-fuel-alarm", { gain: 0.4 });
        this.lowFuelTimer = 2.0;
      }
    } else {
      this.lowFuelTimer = 0;
    }
    // core countdown beep, escalating
    if (g.coreSample && g.coreTimer !== null) {
      this.coreBeepTimer -= dt;
      if (this.coreBeepTimer <= 0) {
        audio.play("core-beep", { gain: 0.5 });
        const t = g.coreTimer;
        this.coreBeepTimer = t > 30 ? 1.5 : t > 10 ? 0.7 : 0.35;
      }
    } else {
      this.coreBeepTimer = 0;
    }
  }

  private updateGasSeep(dt: number) {
    const g = this.game;
    this.gasSeepTimer -= dt;
    if (this.gasSeepTimer > 0) return;
    // gather visible gas pockets
    const visible: [number, number][] = [];
    const c0 = Math.floor(g.camX / C.TILE);
    const c1 = Math.ceil((g.camX + C.VIEW_W) / C.TILE);
    const r0 = Math.floor(g.camY / C.TILE);
    const r1 = Math.ceil((g.camY + C.VIEW_H) / C.TILE);
    for (let r = Math.max(0, r0); r <= r1 && g.world && r < g.world.rows; r++) {
      for (let c = Math.max(0, c0); c <= c1 && c < C.COLS; c++) {
        if (g.world.getKind(c, r) === Kind.Gas) visible.push([c, r]);
      }
    }
    if (visible.length === 0) {
      this.gasSeepTimer = 0.5;
      return;
    }
    const [c, r] = visible[this.gasSeepIndex % visible.length];
    this.gasSeepIndex++;
    this.particles.spawn("gas-seep", c * C.TILE + C.TILE / 2, r * C.TILE + C.TILE / 2 - 10);
    this.gasSeepTimer = Math.max(0.4, 1.4 / Math.max(1, visible.length));
  }

  addShake(amp: number) {
    this.shake = Math.min(40, this.shake + amp);
  }

  // ---------- main draw ----------
  draw(dt: number) {
    this.animTime += dt;
    const g = this.game;
    if (g.state !== this.prevState) {
      this.stateTime = 0;
      this.prevState = g.state;
    }
    this.stateTime += dt;
    // shake decay
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 60);
      this.shakeX = (Math.random() * 2 - 1) * this.shake;
      this.shakeY = (Math.random() * 2 - 1) * this.shake;
    } else {
      this.shakeX = this.shakeY = 0;
    }
    this.particles.update(dt);

    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, C.STAGE_W, C.STAGE_H);
    ctx.fillStyle = "#05070a";
    ctx.fillRect(0, 0, C.STAGE_W, C.STAGE_H);
    this.hitRegions = [];

    const s = g.screen;
    if (s === "title") this.drawTitle();
    else if (s === "mode-select" || s === "size-select") this.drawChoiceMenu();
    else if (s === "how-to-play") this.drawHowTo();
    else {
      // in-mine / paused / victory / game-over all render the mine behind
      this.drawMine(dt);
      this.drawStatusBar();
      if (s === "in-mine") {
        if (g.panel) this.drawPanel();
        this.drawWorldHud();
      } else if (s === "paused") {
        this.drawPause();
      } else if (s === "victory") {
        this.drawVictory();
      } else if (s === "game-over") {
        this.drawGameOver();
      }
    }
    if (this.overlayOn) this.drawDebugOverlay();
  }

  // ---------- mine world ----------
  private drawMine(dt: number) {
    const g = this.game;
    if (!g.world) return;
    const ctx = this.ctx;
    const ox = -g.camX + this.shakeX;
    const oyBase = C.VIEW_Y - g.camY + this.shakeY;

    ctx.save();
    ctx.beginPath();
    ctx.rect(C.VIEW_X, C.VIEW_Y, C.VIEW_W, C.VIEW_H);
    ctx.clip();

    // background: sky above surface, dark below
    this.drawBackground(ox, oyBase);

    const c0 = Math.max(0, Math.floor(g.camX / C.TILE));
    const c1 = Math.min(C.COLS - 1, Math.ceil((g.camX + C.VIEW_W) / C.TILE));
    const r0 = Math.max(0, Math.floor((g.camY - C.VIEW_Y) / C.TILE) - 1);
    const r1 = Math.min(g.world.rows - 1, Math.ceil((g.camY + C.VIEW_H) / C.TILE) + 1);

    // pass 1: solid tiles
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        this.drawTile(c, r, ox, oyBase);
      }
    }
    // pass 2: tunnels + lava shaping (needs neighbor info)
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const k = g.world.getKind(c, r);
        if (k === Kind.Tunnel) this.drawTunnelCell(c, r, ox, oyBase);
        else if (k === Kind.Lava) this.drawLavaCell(c, r, ox, oyBase);
      }
    }
    // faint grid
    this.drawGrid(c0, c1, r0, r1, ox, oyBase);

    // surface buildings + rocket
    this.drawSurface(ox, oyBase);

    // ground item: jettisoned core
    if (g.coreGround) {
      const cx = g.coreGround.col * C.TILE + ox;
      const cy = g.coreGround.row * C.TILE + oyBase;
      const cs = assets.img("materials/core-sample");
      if (cs) ctx.drawImage(cs, cx + 16, cy + 16, 48, 48);
    }

    // particles behind miner? draw miner then particles on top mostly; drill debris behind, exhaust behind miner.
    this.particles.render(ctx, ox, oyBase);

    // miner
    this.drawMiner(ox, oyBase);

    ctx.restore();
  }

  private drawBackground(ox: number, oy: number) {
    const ctx = this.ctx;
    const g = this.game;
    // sky region: world y < SURFACE_Y
    const skyBottomScreen = C.TILE + oy; // y=SURFACE_Y in screen
    if (skyBottomScreen > C.VIEW_Y) {
      const grad = ctx.createLinearGradient(0, C.VIEW_Y, 0, Math.min(skyBottomScreen, C.STAGE_H));
      grad.addColorStop(0, "#141d2b");
      grad.addColorStop(1, "#1b2536");
      ctx.fillStyle = grad;
      ctx.fillRect(C.VIEW_X, C.VIEW_Y, C.VIEW_W, Math.min(skyBottomScreen, C.STAGE_H) - C.VIEW_Y);
      // stars
      ctx.fillStyle = "#2b3a52";
      for (let i = 0; i < 40; i++) {
        const sx = ((i * 137.5) % C.WORLD_W) + ox;
        const sy = C.VIEW_Y + ((i * 53.3) % (C.TILE * 0.9));
        if (sx > 0 && sx < C.STAGE_W && sy < skyBottomScreen) ctx.fillRect(sx, sy, 1, 1);
      }
    }
    // underground void behind tiles (rare gaps)
    const undergroundTop = Math.max(C.VIEW_Y, skyBottomScreen);
    if (undergroundTop < C.STAGE_H) {
      ctx.fillStyle = "#07090d";
      ctx.fillRect(C.VIEW_X, undergroundTop, C.VIEW_W, C.STAGE_H - undergroundTop);
    }
    // camp ground strip along the surface line
    const groundY = C.TILE + oy;
    if (groundY > C.VIEW_Y - 40 && groundY < C.STAGE_H) {
      ctx.fillStyle = "#2c2620";
      ctx.fillRect(C.VIEW_X, groundY, C.VIEW_W, 12);
      ctx.fillStyle = "#241f19";
      ctx.fillRect(C.VIEW_X, groundY + 12, C.VIEW_W, 6);
    }
  }

  private tileVariant(c: number, r: number, n: number): number {
    let h = (c * 73856093) ^ (r * 19349663);
    h = (h ^ (h >>> 13)) >>> 0;
    return h % n;
  }

  private drawTile(c: number, r: number, ox: number, oy: number) {
    const g = this.game;
    const k = g.world.getKind(c, r);
    if (k === Kind.Tunnel) return;
    const ctx = this.ctx;
    const x = c * C.TILE + ox;
    const y = r * C.TILE + oy;
    if (x + C.TILE < C.VIEW_X || x > C.STAGE_W || y + C.TILE < C.VIEW_Y || y > C.STAGE_H) return;
    const band = g.world.band(r);
    if (k === Kind.Bedrock) {
      const img = assets.img("tiles/bedrock");
      if (img) ctx.drawImage(img, x, y, C.TILE, C.TILE);
      else this.fillTile(x, y, "#0c0f14");
      return;
    }
    if (k === Kind.Stone) {
      const v = this.tileVariant(c, r, 2) + 1;
      const base = assets.img("tiles/" + band + "-" + (this.tileVariant(c, r, 3) + 1));
      if (base) ctx.drawImage(base, x, y, C.TILE, C.TILE);
      const img = assets.img("tiles/stone-" + v);
      if (img) ctx.drawImage(img, x, y, C.TILE, C.TILE);
      return;
    }
    if (k === Kind.Core) {
      const img = assets.img("materials/core");
      if (img) ctx.drawImage(img, x, y, C.TILE, C.TILE);
      return;
    }
    // rock / ore / material / gas => band tile
    const variant = this.tileVariant(c, r, 3) + 1;
    if (k === Kind.Material) {
      const mat = g.world.material[g.world.idx(c, r)];
      const img = assets.img("materials/" + (mat === 0 ? "resonite" : "cryenite"));
      if (img) ctx.drawImage(img, x, y, C.TILE, C.TILE);
    } else {
      const img = assets.img("tiles/" + band + "-" + variant);
      if (img) ctx.drawImage(img, x, y, C.TILE, C.TILE);
      else this.fillTile(x, y, BAND_FILL[band]);
      if (k === Kind.Ore) {
        const oreId = g.world.oreId[g.world.idx(c, r)];
        const def = MINERAL_LIST[oreId];
        const ov = assets.img("ore/" + def.id);
        if (ov) ctx.drawImage(ov, x, y, C.TILE, C.TILE);
      }
    }
    // damage overlay
    const i = g.world.idx(c, r);
    if (g.world.damaged[i] && g.world.isMinable(c, r)) {
      const maxH = g.world.maxHealthAt(r);
      const frac = 1 - g.world.health[i] / maxH;
      if (frac > 0.001) {
        const cracks = assets.img("tiles/cracks");
        if (cracks) {
          const nf = assets.frames("tiles/cracks");
          const fw = cracks.width / nf;
          const fi = Math.min(nf - 1, Math.floor(frac * nf));
          ctx.drawImage(cracks, fi * fw, 0, fw, cracks.height, x, y, C.TILE, C.TILE);
        }
      }
    }
  }

  private fillTile(x: number, y: number, color: string) {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(x, y, C.TILE, C.TILE);
  }

  private isOpenLike(c: number, r: number): boolean {
    const k = this.game.world.getKind(c, r);
    return k === Kind.Tunnel;
  }
  private isLava(c: number, r: number): boolean {
    return this.game.world.getKind(c, r) === Kind.Lava;
  }

  private drawInsetShape(
    x: number,
    y: number,
    openL: boolean,
    openR: boolean,
    openU: boolean,
    openD: boolean,
    lip: number
  ) {
    const ctx = this.ctx;
    const T = C.TILE;
    const rad = lip;
    ctx.beginPath();
    // central rounded rect
    this.roundRectPath(x + lip, y + lip, T - 2 * lip, T - 2 * lip, rad);
    ctx.fill();
    ctx.beginPath();
    if (openU) ctx.rect(x + lip, y, T - 2 * lip, lip + 1);
    if (openD) ctx.rect(x + lip, y + T - lip - 1, T - 2 * lip, lip + 1);
    if (openL) ctx.rect(x, y + lip, lip + 1, T - 2 * lip);
    if (openR) ctx.rect(x + T - lip - 1, y + lip, lip + 1, T - 2 * lip);
    ctx.fill();
  }

  private roundRectPath(x: number, y: number, w: number, h: number, r: number) {
    const ctx = this.ctx;
    r = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  private drawTunnelCell(c: number, r: number, ox: number, oy: number) {
    const ctx = this.ctx;
    const x = c * C.TILE + ox;
    const y = r * C.TILE + oy;
    if (x + C.TILE < C.VIEW_X || x > C.STAGE_W || y + C.TILE < C.VIEW_Y || y > C.STAGE_H) return;
    // base dirt lip: draw band dirt under (except surface row where it's sky)
    if (r >= 1 && r < this.game.world.coreRow) {
      const band = this.game.world.band(r);
      const variant = this.tileVariant(c, r, 3) + 1;
      const img = assets.img("tiles/" + band + "-" + variant);
      if (img) ctx.drawImage(img, x, y, C.TILE, C.TILE);
    }
    const openL = this.isOpenLike(c - 1, r);
    const openR = this.isOpenLike(c + 1, r);
    const openU = this.isOpenLike(c, r - 1);
    const openD = this.isOpenLike(c, r + 1);
    // dark interior with lip
    const lip = 11;
    ctx.save();
    ctx.beginPath();
    this.roundRectPath(x + lip, y + lip, C.TILE - 2 * lip, C.TILE - 2 * lip, lip);
    if (openU) ctx.rect(x + lip, y, C.TILE - 2 * lip, lip + 1);
    if (openD) ctx.rect(x + lip, y + C.TILE - lip - 1, C.TILE - 2 * lip, lip + 1);
    if (openL) ctx.rect(x, y + lip, lip + 1, C.TILE - 2 * lip);
    if (openR) ctx.rect(x + C.TILE - lip - 1, y + lip, lip + 1, C.TILE - 2 * lip);
    ctx.clip();
    const tun = assets.img("tiles/tunnel");
    if (tun) ctx.drawImage(tun, x, y, C.TILE, C.TILE);
    else this.fillTile(x, y, "#0a0d12");
    ctx.restore();
  }

  private drawLavaCell(c: number, r: number, ox: number, oy: number) {
    const ctx = this.ctx;
    const x = c * C.TILE + ox;
    const y = r * C.TILE + oy;
    if (x + C.TILE < C.VIEW_X || x > C.STAGE_W || y + C.TILE < C.VIEW_Y || y > C.STAGE_H) return;
    // dirt fringe base
    const band = this.game.world.band(r);
    const variant = this.tileVariant(c, r, 3) + 1;
    const base = assets.img("tiles/" + band + "-" + variant);
    if (base) ctx.drawImage(base, x, y, C.TILE, C.TILE);
    const openL = this.isLava(c - 1, r);
    const openR = this.isLava(c + 1, r);
    const openU = this.isLava(c, r - 1);
    const openD = this.isLava(c, r + 1);
    const lip = 9;
    ctx.save();
    ctx.beginPath();
    this.roundRectPath(x + lip, y + lip, C.TILE - 2 * lip, C.TILE - 2 * lip, lip);
    if (openU) ctx.rect(x + lip, y, C.TILE - 2 * lip, lip + 1);
    if (openD) ctx.rect(x + lip, y + C.TILE - lip - 1, C.TILE - 2 * lip, lip + 1);
    if (openL) ctx.rect(x, y + lip, lip + 1, C.TILE - 2 * lip);
    if (openR) ctx.rect(x + C.TILE - lip - 1, y + lip, lip + 1, C.TILE - 2 * lip);
    ctx.clip();
    const lava = assets.img("tiles/lava");
    if (lava) {
      const nf = assets.frames("tiles/lava");
      const fw = lava.width / nf;
      const fi = Math.floor(this.animTime * 8) % nf;
      ctx.drawImage(lava, fi * fw, 0, fw, lava.height, x, y, C.TILE, C.TILE);
    } else this.fillTile(x, y, "#ff5220");
    ctx.restore();
  }

  private drawGrid(c0: number, c1: number, r0: number, r1: number, ox: number, oy: number) {
    const ctx = this.ctx;
    ctx.strokeStyle = "rgba(255,255,255,0.05)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = c0; c <= c1 + 1; c++) {
      const x = Math.round(c * C.TILE + ox) + 0.5;
      ctx.moveTo(x, C.VIEW_Y);
      ctx.lineTo(x, C.STAGE_H);
    }
    for (let r = r0; r <= r1 + 1; r++) {
      const y = Math.round(r * C.TILE + oy) + 0.5;
      if (y < C.VIEW_Y) continue;
      ctx.moveTo(C.VIEW_X, y);
      ctx.lineTo(C.STAGE_W, y);
    }
    ctx.stroke();
  }

  private drawSurface(ox: number, oy: number) {
    const g = this.game;
    const ctx = this.ctx;
    // cave mouth
    const cm = assets.img("surface/cave-mouth");
    if (cm) {
      const cx = g.caveCol * C.TILE + ox - 40;
      const cy = C.TILE + oy - 120 + 40;
      ctx.drawImage(cm, cx, cy, 160, 120);
    }
    for (const b of g.buildings) {
      if (b.id === "launch-pad") continue; // draw pad + rocket together below
      const img = assets.img("surface/" + b.sprite);
      const bx = b.x + ox;
      const by = b.y + oy;
      if (bx + b.w < C.VIEW_X || bx > C.STAGE_W) continue;
      if (img) ctx.drawImage(img, bx, by, b.w, b.h);
      // label
      this.text(b.id.replace("-", " ").toUpperCase(), bx + b.w / 2, by - 6, 11, "#5d6b7a", "center");
    }
    // launch pad + rocket
    const lp = g.buildings.find((b) => b.id === "launch-pad");
    if (lp) {
      const pad = assets.img("surface/launch-pad");
      const bx = lp.x + ox;
      const by = lp.y + oy;
      if (pad) ctx.drawImage(pad, bx, by, lp.w, lp.h);
      const rocket = assets.img("rocket/stages");
      if (rocket) {
        const nf = assets.frames("rocket/stages");
        const fw = rocket.width / nf;
        let stage = g.rocket.length; // 0..5
        // launch animation raises the rocket
        let riseY = 0;
        if (g.screen === "victory") {
          stage = 5;
          riseY = -this.launchAnim * 900;
        }
        const rw = 120;
        const rh = 220;
        const rx = lp.x + lp.w / 2 - rw / 2 + ox;
        const ry = C.TILE + oy - rh + riseY;
        ctx.drawImage(rocket, stage * fw, 0, fw, rocket.height, rx, ry, rw, rh);
      }
    }
  }

  private drawMiner(ox: number, oy: number) {
    const g = this.game;
    if (!g.world) return;
    const ctx = this.ctx;
    const stateSheets: Record<string, string> = {
      idle: "miner/idle",
      walk: "miner/walk",
      "drill-down": "miner/drill-down",
      "drill-side": "miner/drill-side",
      jetpack: "miner/jetpack",
      fall: "miner/fall",
      hurt: "miner/hurt",
      "fuel-out": "miner/fuel-out",
    };
    const fpsMap: Record<string, number> = {
      idle: 4,
      walk: 12,
      "drill-down": 14,
      "drill-side": 14,
      jetpack: 12,
      fall: 8,
      hurt: 14,
      "fuel-out": 3,
    };
    const key = stateSheets[g.state] || "miner/idle";
    const img = assets.img(key);
    if (!img) return;
    const nf = assets.frames(key);
    const fw = img.width / nf;
    const fps = fpsMap[g.state] || 8;
    const fi = Math.floor(this.stateTime * fps) % nf;
    // hide during victory launch (miner boarded)
    if (g.screen === "victory" && this.launchAnim > 0.15) return;

    const spriteX = Math.round(g.mx + C.MINER_W / 2 - 40 + ox);
    const spriteY = Math.round(g.my + C.MINER_H - 76 + oy);
    ctx.save();
    if (g.facing === "west") {
      ctx.translate(spriteX + 40, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(img, fi * fw, 0, fw, img.height, -40, spriteY, 80, 80);
    } else {
      ctx.drawImage(img, fi * fw, 0, fw, img.height, spriteX, spriteY, 80, 80);
    }
    ctx.restore();
  }

  // ---------- HUD & overlays ----------
  private drawStatusBar() {
    const g = this.game;
    const ctx = this.ctx;
    ctx.fillStyle = "#0c1116";
    ctx.fillRect(0, 0, C.STAGE_W, C.STATUS_H);
    ctx.fillStyle = "#1a222b";
    ctx.fillRect(0, C.STATUS_H - 2, C.STAGE_W, 2);

    let x = 16;
    // Fuel
    x = this.gauge(x, "FUEL", g.fuel, g.maxFuel, "#ffcf4a", g.fuel < g.maxFuel * C.LOW_FUEL_FRAC, "fuel");
    // Hull
    x = this.gauge(x, "HULL", g.hull, g.maxHull, "#46d6e6", g.hull < g.maxHull * C.LOW_HULL_FRAC, "hull");
    // Cargo
    x = this.cargoGauge(x);
    // Credits
    x = this.stat(x, "CREDITS", String(Math.floor(g.credits)), "#ffd23a", "credits");
    // Depth
    x = this.stat(x, "DEPTH", g.depthMeters + " m", "#e8eef5", "depth");
    // Satchel
    x = this.satchel(x);
    // Rocket progress
    x = this.rocketMini(x);

    // right controls
    this.hudButton("BAG", C.STAGE_W - 190, 10, 56, () => (g.panel = g.panel === "inventory" ? null : "inventory"));
    this.hudButton("PAUSE", C.STAGE_W - 128, 10, 60, () => {
      if (g.screen === "in-mine") {
        g.screen = "paused";
        g.menuIndex = 0;
      }
    });
    this.hudButton(g.muted ? "UNMUTE" : "MUTE", C.STAGE_W - 62, 10, 56, () => {
      g.muted = !g.muted;
      audio.setMuted(g.muted);
    });
  }

  private gauge(x: number, label: string, val: number, max: number, color: string, alert: boolean, icon: string): number {
    const ctx = this.ctx;
    const ic = assets.img("icons/" + icon);
    if (ic) ctx.drawImage(ic, x, 18, 18, 18);
    const lx = x + (ic ? 22 : 0);
    this.text(label, lx, 12, 9, "#93a2b2", "left");
    const bw = 90;
    const by = 24;
    ctx.fillStyle = "#20262e";
    ctx.fillRect(lx, by, bw, 10);
    ctx.fillStyle = alert ? "#ff5a52" : color;
    ctx.fillRect(lx, by, Math.max(0, Math.min(1, val / max)) * bw, 10);
    ctx.strokeStyle = "#3a444f";
    ctx.strokeRect(lx + 0.5, by + 0.5, bw, 10);
    this.text(Math.round(val) + "/" + max, lx + bw + 6, 24, 10, alert ? "#ff5a52" : "#c9d3dd", "left");
    return lx + bw + 60;
  }

  private cargoGauge(x: number): number {
    const g = this.game;
    const ctx = this.ctx;
    const ic = assets.img("icons/cargo");
    if (ic) ctx.drawImage(ic, x, 18, 18, 18);
    const lx = x + 22;
    this.text("CARGO", lx, 12, 9, "#93a2b2", "left");
    const full = g.slotsUsed >= g.cargoCap;
    this.text(g.slotsUsed + "/" + g.cargoCap, lx, 24, 13, full ? "#ff5a52" : "#c48a52", "left");
    const kg = Math.round(g.loadKg) + "kg";
    if (g.overloaded) this.text("OVERLOAD", lx, 40, 10, "#ff5a52", "left");
    else this.text(kg, lx, 40, 10, "#7c8a99", "left");
    return lx + 80;
  }

  private stat(x: number, label: string, value: string, color: string, icon?: string): number {
    const ctx = this.ctx;
    let lx = x;
    if (icon) {
      const ic = assets.img("icons/" + icon);
      if (ic) ctx.drawImage(ic, x, 18, 18, 18);
      lx = x + 22;
    }
    this.text(label, lx, 12, 9, "#93a2b2", "left");
    this.text(value, lx, 24, 15, color, "left");
    return lx + Math.max(70, this.ctx.measureText(value).width + 30);
  }

  private satchel(x: number): number {
    const g = this.game;
    this.text("SATCHEL", x, 12, 9, "#93a2b2", "left");
    const ctx = this.ctx;
    const items = [
      { on: g.resonite > 0, icon: "resonite", label: "Res", color: "#4ad0ff" },
      { on: g.cryenite > 0, icon: "cryenite", label: "Cry", color: "#b98cff" },
      { on: g.coreSample, icon: "core", label: "Core", color: "#ff4a2a" },
    ];
    let ix = x;
    for (const it of items) {
      const ic = assets.img("icons/" + it.icon);
      if (ic) {
        ctx.globalAlpha = it.on ? 1 : 0.28;
        ctx.drawImage(ic, ix, 24, 16, 16);
        ctx.globalAlpha = 1;
      }
      this.text(it.label, ix + 18, 27, 10, it.on ? it.color : "#3f4a56", "left");
      ix += 18 + this.ctx.measureText(it.label).width + 10;
    }
    return ix + 6;
  }

  private rocketMini(x: number): number {
    const g = this.game;
    this.text("ROCKET", x, 12, 9, "#93a2b2", "left");
    const ctx = this.ctx;
    for (let i = 0; i < 5; i++) {
      const bx = x + i * 12;
      ctx.fillStyle = i < g.rocket.length ? "#ffd23a" : "#2b333c";
      ctx.fillRect(bx, 26, 9, 9);
      ctx.strokeStyle = "#3a444f";
      ctx.strokeRect(bx + 0.5, 26.5, 9, 9);
    }
    return x + 70;
  }

  private hudButton(label: string, x: number, y: number, w: number, action: () => void) {
    const ctx = this.ctx;
    const h = 30;
    ctx.fillStyle = "#1a222b";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "#3a444f";
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    this.text(label, x + w / 2, y + 10, 11, "#c9d3dd", "center");
    this.hitRegions.push({ x, y, w, h, action });
  }

  private drawWorldHud() {
    const g = this.game;
    // scanner indicator
    const sc = g.scannerState();
    if (sc.locked) {
      this.drawScanner(sc);
    }
    // core countdown
    if (g.coreSample && g.coreTimer !== null) {
      this.drawCoreTimer(g.coreTimer);
    }
    // notes
    this.drawNotes();
    // hazard tip card
    if (g.tipCard && g.tipCard.delay <= 0) this.drawTipCard();
    // cargo-full flash handled by note
  }

  private drawScanner(sc: any) {
    const ctx = this.ctx;
    const cx = C.STAGE_W / 2;
    const cy = C.VIEW_Y + 70;
    const ang = Math.atan2(sc.dirY, sc.dirX);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    const col = sc.target === "resonite" ? "#4ad0ff" : "#b98cff";
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(28, 0);
    ctx.lineTo(10, -10);
    ctx.lineTo(14, 0);
    ctx.lineTo(10, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    this.text(
      (sc.target === "resonite" ? "RESONITE" : "CRYENITE") + "  " + sc.distanceTiles + " tiles",
      cx,
      cy + 16,
      11,
      col,
      "center"
    );
  }

  private drawCoreTimer(t: number) {
    const ctx = this.ctx;
    const cx = C.STAGE_W / 2;
    const y = C.VIEW_Y + 14;
    const urgent = t < 20;
    const pulse = urgent ? 0.5 + 0.5 * Math.sin(this.animTime * 12) : 1;
    ctx.save();
    ctx.globalAlpha = urgent ? 0.7 + 0.3 * pulse : 1;
    ctx.fillStyle = "rgba(20,8,6,0.85)";
    ctx.fillRect(cx - 110, y, 220, 40);
    ctx.strokeStyle = urgent ? "#ff4a2a" : "#ff8a3a";
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - 110, y, 220, 40);
    this.text("⚠ CORE UNSTABLE", cx, y + 5, 11, "#ff8a3a", "center");
    const mm = Math.floor(t / 60);
    const ss = Math.floor(t % 60);
    this.text(mm + ":" + String(ss).padStart(2, "0"), cx, y + 18, 18, urgent ? "#ff4a2a" : "#ffd23a", "center");
    ctx.restore();
    this.text("[J] jettison", cx, y + 44, 9, "#93a2b2", "center");
  }

  private drawNotes() {
    const g = this.game;
    let y = C.STAGE_H - 40;
    for (let i = g.notes.length - 1; i >= 0; i--) {
      const n = g.notes[i];
      const a = Math.min(1, n.t);
      this.ctx.globalAlpha = a;
      this.text(n.text, C.STAGE_W / 2, y, 14, n.color || "#e8eef5", "center");
      this.ctx.globalAlpha = 1;
      y -= 22;
    }
  }

  private drawTipCard() {
    const g = this.game;
    if (!g.tipCard) return;
    const ctx = this.ctx;
    const w = 560;
    const h = 96;
    const x = (C.STAGE_W - w) / 2;
    const y = C.STAGE_H - h - 30;
    const a = Math.min(1, g.tipCard.t / 1.5);
    ctx.globalAlpha = a;
    ctx.fillStyle = "rgba(20,26,32,0.94)";
    this.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = g.tipCard.kind === "gas" ? "#9ad24a" : "#ff5220";
    ctx.lineWidth = 2;
    ctx.stroke();
    const title = g.tipCard.kind === "gas" ? "GAS POCKET!" : "LAVA BURN!";
    this.text(title, x + 20, y + 14, 15, g.tipCard.kind === "gas" ? "#9ad24a" : "#ff8a3a", "left");
    const body =
      g.tipCard.kind === "gas"
        ? ["Gas hides in the rock — watch for the faint green seep.", "Buy HULL to survive the blast. Click or [Space] to dismiss."]
        : ["Lava burns on contact and worse if you drill through it.", "Route around it; a RADIATOR softens the burn. [Space] dismiss."];
    this.text(body[0], x + 20, y + 40, 12, "#c9d3dd", "left");
    this.text(body[1], x + 20, y + 60, 12, "#93a2b2", "left");
    ctx.globalAlpha = 1;
    this.hitRegions.push({ x, y, w, h, action: () => g.dismissTip() });
  }

  // ---------- text/util ----------
  text(s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = "left", weight = "") {
    const ctx = this.ctx;
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = "top";
    ctx.fillText(s, x, y);
  }
  roundRect(x: number, y: number, w: number, h: number, r: number) {
    const ctx = this.ctx;
    ctx.beginPath();
    this.roundRectPath(x, y, w, h, r);
  }

  hitTest(x: number, y: number): boolean {
    for (let i = this.hitRegions.length - 1; i >= 0; i--) {
      const h = this.hitRegions[i];
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) {
        h.action();
        return true;
      }
    }
    return false;
  }
}
