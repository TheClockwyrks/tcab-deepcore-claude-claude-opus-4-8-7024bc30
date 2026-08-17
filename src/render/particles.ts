import { ParticleCanvasPlayer } from "@test-cabinet/particle-runtime/canvas";
import { assets } from "./assets";

interface Effect {
  name: string;
  player: ParticleCanvasPlayer;
  canvas: HTMLCanvasElement;
  fw: number;
  fh: number;
  x: number;
  y: number;
  loop: boolean;
  age: number;
  dead: boolean;
  composite: GlobalCompositeOperation;
}

// per-effect tuning
const PIXEL_RADIUS: Record<string, number> = {
  "gas-seep": 2.4,
  "drill-debris": 2.0,
  "jetpack-exhaust": 2.6,
  "ore-sparkle": 2.2,
  "material-shimmer": 2.6,
  "gas-explosion": 2.6,
  "lava-embers": 2.2,
  "impact-dust": 2.6,
  "core-extraction": 3.0,
  "core-detonation": 3.2,
  "launch-exhaust": 3.2,
  "death-burst": 2.4,
};
const SMOKE_EFFECTS = new Set(["impact-dust", "drill-debris", "death-burst"]);

export class ParticleManager {
  effects: Effect[] = [];
  emitters: Record<string, Effect | null> = {};

  private make(name: string, x: number, y: number): Effect | null {
    const sys = assets.system("fx/" + name);
    if (!sys) return null;
    const fw = Math.max(8, Math.round(sys.field?.width || 80));
    const fh = Math.max(8, Math.round(sys.field?.height || 80));
    const canvas = document.createElement("canvas");
    canvas.width = fw;
    canvas.height = fh;
    const ctx = canvas.getContext("2d")!;
    const composite: GlobalCompositeOperation = SMOKE_EFFECTS.has(name) ? "source-over" : "lighter";
    const player = new ParticleCanvasPlayer(sys, ctx, {
      pixelRadius: PIXEL_RADIUS[name] ?? 2.5,
      composite,
      clear: true,
    });
    return { name, player, canvas, fw, fh, x, y, loop: !!sys.loop, age: 0, dead: false, composite };
  }

  // Fire a one-shot burst at a world position.
  spawn(name: string, x: number, y: number) {
    const e = this.make(name, x, y);
    if (!e) return;
    this.effects.push(e);
  }

  // Keep a looping emitter alive at a moving position while `on`.
  emitter(name: string, x: number, y: number, on: boolean) {
    let e = this.emitters[name];
    if (on) {
      if (!e) {
        e = this.make(name, x, y) || null;
        this.emitters[name] = e;
        if (e) this.effects.push(e);
      }
      if (e) {
        e.x = x;
        e.y = y;
        e.age = 0; // keep alive
      }
    } else {
      if (e) {
        e.loop = false; // let it decay
        e.age = 0.001;
        this.emitters[name] = null;
      }
    }
  }

  update(dt: number) {
    for (const e of this.effects) {
      e.player.update(dt * 1000);
      e.age += dt;
      if (!e.loop) {
        // one-shot: dead once particles are gone (after a min age)
        if (e.age > 0.15 && e.player.simulator.liveCount === 0) e.dead = true;
        if (e.age > 6) e.dead = true;
      }
    }
    this.effects = this.effects.filter((e) => !e.dead);
  }

  // Composite active effects. worldToScreen maps world (wx,wy)->screen.
  render(ctx: CanvasRenderingContext2D, offX: number, offY: number) {
    for (const e of this.effects) {
      const sx = Math.round(e.x + offX - e.fw / 2);
      const sy = Math.round(e.y + offY - e.fh / 2);
      ctx.drawImage(e.canvas, sx, sy);
    }
  }

  clear() {
    this.effects = [];
    this.emitters = {};
  }
}
