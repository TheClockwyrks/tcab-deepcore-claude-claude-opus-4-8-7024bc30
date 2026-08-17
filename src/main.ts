import { Game } from "./engine/game";
import * as C from "./engine/constants";
import { assets } from "./render/assets";
import { audio } from "./render/audio";
import { Renderer } from "./render/renderer";
import "./render/renderer_ui";
import { installDebugApi } from "./debug/api";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;

const game = new Game();
const renderer = new Renderer(ctx, game);
installDebugApi(game);

let scale = 1;
let dpr = 1;
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  const winW = window.innerWidth;
  const winH = window.innerHeight;
  scale = Math.min(winW / C.STAGE_W, winH / C.STAGE_H);
  const cssW = Math.floor(C.STAGE_W * scale);
  const cssH = Math.floor(C.STAGE_H * scale);
  canvas.style.width = cssW + "px";
  canvas.style.height = cssH + "px";
  canvas.width = Math.floor(cssW * dpr);
  canvas.height = Math.floor(cssH * dpr);
}
window.addEventListener("resize", resize);
resize();

// input
const GAME_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Space",
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
]);
let gestured = false;
function firstGesture() {
  if (gestured) return;
  gestured = true;
  audio.ensureStarted().then(() => {
    audio.setMuted(game.muted);
    audio.startMusic();
  });
}

window.addEventListener("keydown", (e) => {
  firstGesture();
  if (e.code === "Backquote") {
    renderer.overlayOn = !renderer.overlayOn;
    e.preventDefault();
    return;
  }
  if (GAME_KEYS.has(e.code)) e.preventDefault();
  if (e.repeat) {
    // still register held state (already held); ignore one-shots on repeat
    return;
  }
  game.keyDown(e.code);
});
window.addEventListener("keyup", (e) => {
  game.keyUp(e.code);
});

function toLogical(e: MouseEvent): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  const x = ((e.clientX - rect.left) / rect.width) * C.STAGE_W;
  const y = ((e.clientY - rect.top) / rect.height) * C.STAGE_H;
  return { x, y };
}
canvas.addEventListener("mousedown", (e) => {
  firstGesture();
  const { x, y } = toLogical(e);
  if (renderer.hitTest(x, y)) return;
  // world/building click when in mine with no panel
  if (game.screen === "in-mine" && !game.panel && game.atSurface) {
    const worldX = x + game.camX;
    for (const b of game.buildings) {
      if (worldX >= b.x && worldX <= b.x + b.w && y > C.VIEW_Y) {
        if (b.panel === "save-pad") game.save();
        else {
          game.panel = b.panel as any;
          game.menuIndex = 0;
        }
        return;
      }
    }
  }
});

// music start when entering mine
let wasInMine = false;

let last = performance.now();
function frame(now: number) {
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.1) dt = 0.1;

  game.advanceRealtime(dt);
  if (game.screen === "in-mine" && !wasInMine) {
    wasInMine = true;
    if (gestured) audio.startMusic();
  }
  audio.setMuted(game.muted);

  // apply scale transform then draw
  ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
  renderer.consumeEvents(dt);
  renderer.draw(dt);

  requestAnimationFrame(frame);
}

assets.load().then(() => {
  requestAnimationFrame(frame);
});
