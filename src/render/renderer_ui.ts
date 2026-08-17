import { Renderer } from "./renderer";
import { Game, trackLabel } from "../engine/game";
import * as C from "../engine/constants";
import { MINERAL_LIST } from "../engine/world";
import { assets } from "./assets";
import { audio } from "./audio";

declare module "./renderer" {
  interface Renderer {
    drawTitle(): void;
    drawChoiceMenu(): void;
    drawHowTo(): void;
    drawPanel(): void;
    drawPause(): void;
    drawVictory(): void;
    drawGameOver(): void;
    drawDebugOverlay(): void;
    button(label: string, x: number, y: number, w: number, h: number, action: () => void, opts?: ButtonOpts): void;
    panelFrame(w: number, h: number, title: string): { x: number; y: number };
    menuBackdrop(): void;
  }
}
interface ButtonOpts {
  selected?: boolean;
  disabled?: boolean;
  accent?: string;
  small?: boolean;
  align?: "center" | "left";
}

const PANEL_BG = "#141a20";
const TEXT = "#e8eef5";
const TEXT2 = "#93a2b2";
const TEXT3 = "#5d6b7a";
const ACCENT = "#ffd23a";

Renderer.prototype.button = function (this: Renderer, label, x, y, w, h, action, opts = {}) {
  const ctx = this.ctx;
  ctx.fillStyle = opts.disabled ? "#10151b" : "#1b2530";
  this.roundRect(x, y, w, h, 5);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = opts.selected ? opts.accent || ACCENT : "#2c3742";
  ctx.stroke();
  const col = opts.disabled ? "#495663" : opts.selected ? "#ffffff" : TEXT;
  this.text(label, opts.align === "left" ? x + 14 : x + w / 2, y + h / 2 - (opts.small ? 6 : 8), opts.small ? 12 : 15, col, opts.align === "left" ? "left" : "center");
  if (!opts.disabled) this.hitRegions.push({ x, y, w, h, action });
};

Renderer.prototype.menuBackdrop = function (this: Renderer) {
  const ctx = this.ctx;
  const grad = ctx.createLinearGradient(0, 0, 0, C.STAGE_H);
  grad.addColorStop(0, "#141d2b");
  grad.addColorStop(0.7, "#161c26");
  grad.addColorStop(1, "#2a1512");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, C.STAGE_W, C.STAGE_H);
  // subtle stars
  ctx.fillStyle = "#232f42";
  for (let i = 0; i < 80; i++) {
    const x = (i * 149.3) % C.STAGE_W;
    const y = (i * 87.7) % (C.STAGE_H * 0.75);
    ctx.fillRect(x, y, i % 7 === 0 ? 2 : 1, 1);
  }
};

Renderer.prototype.drawTitle = function (this: Renderer) {
  const g = this.game;
  this.menuBackdrop();
  // Title
  this.ctx.textAlign = "center";
  this.text("DEEPCORE", C.STAGE_W / 2, 120, 86, ACCENT, "center", "bold");
  this.text("Dig down. Build the rocket. Fly home.", C.STAGE_W / 2, 228, 20, TEXT2, "center");

  const opts = g.menuOptions();
  const bw = 320;
  const bh = 56;
  let y = 336;
  opts.forEach((o, i) => {
    this.button(o.label, C.STAGE_W / 2 - bw / 2, y, bw, bh, () => g.menuSelect(o.action), {
      selected: i === g.menuIndex,
    });
    y += bh + 10;
  });
  this.text("Stranded on Vhera Deep — the only way off the rock is the escape rocket.", C.STAGE_W / 2, C.STAGE_H - 90, 13, TEXT3, "center");
};

Renderer.prototype.drawChoiceMenu = function (this: Renderer) {
  const g = this.game;
  this.menuBackdrop();
  const title = g.screen === "mode-select" ? "SELECT MODE" : "SELECT WORLD SIZE";
  this.text(title, C.STAGE_W / 2, 110, 44, TEXT, "center", "bold");
  const opts = g.menuOptions();
  const bw = 620;
  const bh = 74;
  let y = 220;
  opts.forEach((o, i) => {
    const isBack = o.action === "back";
    const x = C.STAGE_W / 2 - bw / 2;
    this.ctx.fillStyle = i === g.menuIndex ? "#1e2a36" : "#161d26";
    this.roundRect(x, y, bw, bh, 6);
    this.ctx.fill();
    this.ctx.lineWidth = 2;
    this.ctx.strokeStyle = i === g.menuIndex ? ACCENT : "#2c3742";
    this.ctx.stroke();
    this.text(o.label, x + 24, y + (o.sub ? 16 : bh / 2 - 10) , 22, i === g.menuIndex ? "#ffffff" : TEXT, "left");
    if (o.sub) this.text(o.sub, x + 24, y + 44, 13, TEXT2, "left");
    this.hitRegions.push({ x, y, w: bw, h: bh, action: () => g.menuSelect(o.action) });
    y += bh + (isBack ? 16 : 12);
  });
};

Renderer.prototype.drawHowTo = function (this: Renderer) {
  const g = this.game;
  this.menuBackdrop();
  this.text("HOW TO PLAY", C.STAGE_W / 2, 44, 40, TEXT, "center", "bold");
  const lines: [string, string][] = [
    ["GOAL", "Build the 5-part escape rocket at the Launch Pad and launch."],
    ["DIG", "A/D or ←/→ move & drill sideways; S/↓ drills down. You drill down, left, right — never up."],
    ["CLIMB", "W/↑/Space fires the jetpack (burns fuel). Falling is free; climbing costs fuel."],
    ["FUEL", "Buy fuel & hull repair at the Fuel Depot. Run dry underground and you're stranded (a death)."],
    ["CARGO", "Ore fills slots and adds weight. A heavy haul climbs slowly; too heavy and you can't lift — drop ore ([I])."],
    ["HAZARDS", "Gas hides in rock (watch the seep) — hull survives it. Lava burns on contact — a radiator softens it."],
    ["MATERIALS", "Buy a Scanner to find the buried Resonite (rockbed) & Cryenite (deepstone) the rocket needs."],
    ["CORE RUN", "Drill to the bottom, take the Core Sample — you have 90s to install the Ignition Core before it detonates."],
    ["LOOP", "Descend, fill cargo, climb home, sell (Ore Market), refuel, upgrade (Upgrade Shop), go deeper."],
    ["SAVE", "Save at the Save Pad. Standard: a death can restore your save. Hardcore: a death is permanent."],
    ["ITEMS", "Field supplies (Supply Depot) used with keys 1–6: explosives, teleporters, nanobots, emergency fuel."],
  ];
  let y = 118;
  for (const [k, v] of lines) {
    this.text(k, 150, y, 14, ACCENT, "left");
    this.text(v, 300, y, 14, TEXT, "left");
    y += 30;
  }
  const bw = 240,
    bh = 46;
  this.button("BACK", C.STAGE_W / 2 - bw / 2, C.STAGE_H - 70, bw, bh, () => g.menuSelect("back"), { selected: true });
};

// ---------------- surface panels ----------------
Renderer.prototype.panelFrame = function (this: Renderer, w, h, title) {
  const ctx = this.ctx;
  ctx.fillStyle = "rgba(4,7,10,0.55)";
  ctx.fillRect(0, C.VIEW_Y, C.STAGE_W, C.VIEW_H);
  const x = (C.STAGE_W - w) / 2;
  const y = (C.STAGE_H - h) / 2 + 10;
  ctx.fillStyle = PANEL_BG;
  this.roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#2c3742";
  ctx.stroke();
  this.text(title, x + 28, y + 22, 26, TEXT, "left", "bold");
  return { x, y };
};

Renderer.prototype.drawPanel = function (this: Renderer) {
  const g = this.game;
  switch (g.panel) {
    case "fuel-depot":
      drawFuelDepot(this, g);
      break;
    case "ore-market":
      drawOreMarket(this, g);
      break;
    case "upgrade-shop":
      drawUpgradeShop(this, g);
      break;
    case "supply-depot":
      drawSupplyDepot(this, g);
      break;
    case "launch-pad":
      drawLaunchPad(this, g);
      break;
    case "inventory":
      drawInventory(this, g);
      break;
  }
};

function closeBtn(r: Renderer, g: Game, px: number, py: number, pw: number, ph: number) {
  r.button("CLOSE", px + pw - 140, py + ph - 56, 116, 40, () => (g.panel = null), {});
}

function drawFuelDepot(r: Renderer, g: Game) {
  const w = 720,
    h = 460;
  const { x, y } = r.panelFrame(w, h, "FUEL DEPOT");
  r.text("Fuel and hull repair cost 1 Credit each. You pay only for what you refill.", x + 28, y + 60, 13, TEXT2, "left");
  // fuel
  r.text("FUEL", x + 28, y + 100, 16, "#ffcf4a", "left");
  bar(r, x + 130, y + 100, 300, 16, g.fuel / g.maxFuel, "#ffcf4a");
  r.text(Math.round(g.fuel) + " / " + g.maxFuel, x + 450, y + 100, 15, TEXT, "left");
  r.button("+25 (25 Cr)", x + 28, y + 130, 150, 40, () => g.buyFuel(C.FUEL_BUY_INCREMENT), { small: true, disabled: g.credits < 1 || g.fuel >= g.maxFuel });
  const fillCost = Math.min(g.maxFuel - g.fuel, g.credits);
  r.button("FILL (" + Math.ceil(g.maxFuel - g.fuel) + " Cr)", x + 190, y + 130, 170, 40, () => g.fillFuel(), { small: true, disabled: g.fuel >= g.maxFuel || g.credits < 1 });
  // hull
  r.text("HULL", x + 28, y + 210, 16, "#46d6e6", "left");
  bar(r, x + 130, y + 210, 300, 16, g.hull / g.maxHull, "#46d6e6");
  r.text(Math.round(g.hull) + " / " + g.maxHull, x + 450, y + 210, 15, TEXT, "left");
  r.button("+25 (25 Cr)", x + 28, y + 240, 150, 40, () => g.buyRepair(C.REPAIR_BUY_INCREMENT), { small: true, disabled: g.credits < 1 || g.hull >= g.maxHull });
  r.button("REPAIR (" + Math.ceil(g.maxHull - g.hull) + " Cr)", x + 190, y + 240, 190, 40, () => g.fullRepair(), { small: true, disabled: g.hull >= g.maxHull || g.credits < 1 });
  r.text("Credits: " + Math.floor(g.credits), x + 28, y + 330, 16, ACCENT, "left");
  closeBtn(r, g, x, y, w, h);
}

function bar(r: Renderer, x: number, y: number, w: number, h: number, frac: number, color: string) {
  const ctx = r.ctx;
  ctx.fillStyle = "#20262e";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, Math.max(0, Math.min(1, frac)) * w, h);
  ctx.strokeStyle = "#3a444f";
  ctx.strokeRect(x + 0.5, y + 0.5, w, h);
}

function drawOreMarket(r: Renderer, g: Game) {
  const w = 720,
    h = 500;
  const { x, y } = r.panelFrame(w, h, "ORE MARKET");
  let yy = y + 66;
  r.text("ORE", x + 28, yy, 12, TEXT3, "left");
  r.text("QTY", x + 320, yy, 12, TEXT3, "left");
  r.text("UNIT", x + 400, yy, 12, TEXT3, "left");
  r.text("TOTAL", x + 520, yy, 12, TEXT3, "left");
  yy += 22;
  let total = 0;
  const entries = Object.keys(g.cargo).filter((k) => g.cargo[k] > 0);
  if (entries.length === 0) r.text("Cargo bay is empty.", x + 28, yy, 15, TEXT2, "left");
  for (const id of entries) {
    const def = MINERAL_LIST.find((m) => m.id === id)!;
    const sub = def.value * g.cargo[id];
    total += sub;
    r.ctx.fillStyle = def.color;
    r.ctx.fillRect(x + 28, yy + 2, 12, 12);
    r.text(def.name, x + 48, yy, 14, TEXT, "left");
    r.text("x" + g.cargo[id], x + 320, yy, 14, TEXT, "left");
    r.text(String(def.value), x + 400, yy, 14, TEXT2, "left");
    r.text(String(sub), x + 520, yy, 14, ACCENT, "left");
    yy += 24;
    if (yy > y + h - 120) break;
  }
  r.text("TOTAL: " + total + " Cr", x + 28, y + h - 100, 18, ACCENT, "left");
  r.text("Credits: " + Math.floor(g.credits), x + 320, y + h - 100, 15, TEXT2, "left");
  r.button("SELL ALL", x + 28, y + h - 60, 180, 44, () => g.sell(), { disabled: total <= 0, accent: "#ffd23a", selected: total > 0 });
  closeBtn(r, g, x, y, w, h);
}

function nextTierDesc(g: Game, track: C.Track): string {
  const cur = g.tiers[track];
  const ni = cur; // index of next tier value
  switch (track) {
    case "fuel":
      return cur >= 5 ? "MAX" : "Max fuel " + C.FUEL_MAX[ni];
    case "drill":
      return cur >= 5 ? "MAX" : "Power " + (ni + 1);
    case "cargo":
      return cur >= 5 ? "MAX" : C.CARGO_SLOTS[ni] + " slots";
    case "hull":
      return cur >= 5 ? "MAX" : "Max hull " + C.HULL_MAX[ni];
    case "jetpack":
      return cur >= 5 ? "MAX" : "Lift " + C.JET_MAX_CARGO[ni] + "kg";
    case "radiator":
      return cur >= 5 ? "MAX" : "Lava -" + Math.round(C.RADIATOR_EFF[ni] * 100) + "%";
    case "scanner":
      return cur >= 3 ? "MAX" : "Range " + C.SCANNER_RANGE[ni] + " tiles";
  }
}

function drawUpgradeShop(r: Renderer, g: Game) {
  const w = 860,
    h = 560;
  const { x, y } = r.panelFrame(w, h, "UPGRADE SHOP");
  r.text("Credits: " + Math.floor(g.credits), x + w - 220, y + 24, 16, ACCENT, "left");
  let yy = y + 66;
  for (const track of C.TRACKS) {
    const cur = g.tiers[track];
    const price = g.upgradePrice(track);
    const maxed = price === null;
    r.text(trackLabel(track).toUpperCase(), x + 28, yy + 8, 15, TEXT, "left");
    const maxTier = track === "scanner" ? 3 : 5;
    // tier pips
    for (let i = 0; i < maxTier; i++) {
      r.ctx.fillStyle = i < cur ? "#46d6e6" : "#2b333c";
      r.ctx.fillRect(x + 210 + i * 16, yy + 10, 12, 12);
    }
    r.text(maxed ? "—" : nextTierDesc(g, track), x + 320, yy + 8, 13, TEXT2, "left");
    r.text(maxed ? "MAXED" : price + " Cr", x + 560, yy + 8, 14, maxed ? TEXT3 : ACCENT, "left");
    r.button(maxed ? "MAX" : "BUY", x + w - 150, yy, 116, 34, () => g.buyUpgrade(track), {
      small: true,
      disabled: maxed || g.credits < (price || 0),
    });
    yy += 46;
  }
  closeBtn(r, g, x, y, w, h);
}

function drawSupplyDepot(r: Renderer, g: Game) {
  const w = 820,
    h = 520;
  const { x, y } = r.panelFrame(w, h, "SUPPLY DEPOT");
  r.text("Credits: " + Math.floor(g.credits), x + w - 220, y + 24, 16, ACCENT, "left");
  let yy = y + 66;
  for (const item of C.ITEMS) {
    // icon glyph drawn in code
    drawItemIcon(r, item.id, x + 30, yy + 4, 24);
    r.text(item.name, x + 66, yy, 15, TEXT, "left");
    r.text(item.desc, x + 66, yy + 20, 12, TEXT2, "left");
    r.text("Held: " + (g.items[item.id] || 0), x + 500, yy + 6, 13, "#46d6e6", "left");
    r.text(item.price + " Cr", x + 600, yy + 6, 14, ACCENT, "left");
    r.button("BUY", x + w - 150, yy, 116, 34, () => g.buyItem(item.id), { small: true, disabled: g.credits < item.price });
    yy += 62;
  }
  closeBtn(r, g, x, y, w, h);
}

export function drawItemIcon(r: Renderer, id: string, x: number, y: number, s: number) {
  const ctx = r.ctx;
  ctx.save();
  ctx.translate(x, y);
  switch (id) {
    case "dynamite":
      ctx.fillStyle = "#c0392b";
      ctx.fillRect(4, 6, 6, 16);
      ctx.fillStyle = "#e74c3c";
      ctx.fillRect(12, 6, 6, 16);
      ctx.fillStyle = "#ffcf4a";
      ctx.fillRect(6, 2, 2, 5);
      break;
    case "plastic-explosives":
      ctx.fillStyle = "#e6c07b";
      ctx.fillRect(3, 8, 18, 12);
      ctx.fillStyle = "#ff5a52";
      ctx.fillRect(9, 11, 6, 6);
      break;
    case "quantum-teleporter":
      ctx.strokeStyle = "#4ad0ff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(12, 12, 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#b8f0ff";
      ctx.fillRect(11, 11, 3, 3);
      break;
    case "matter-transmitter":
      ctx.strokeStyle = "#8affda";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(12, 12, 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#8affda";
      ctx.fillRect(6, 11, 12, 2);
      ctx.fillRect(11, 6, 2, 12);
      break;
    case "nanobots":
      ctx.fillStyle = "#46d6e6";
      ctx.beginPath();
      ctx.arc(12, 12, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#0c1116";
      ctx.fillRect(11, 6, 2, 12);
      ctx.fillRect(6, 11, 12, 2);
      break;
    case "emergency-fuel":
      ctx.fillStyle = "#ffcf4a";
      ctx.fillRect(6, 4, 12, 16);
      ctx.fillStyle = "#0c1116";
      ctx.fillRect(9, 8, 6, 8);
      break;
  }
  ctx.restore();
}

function drawLaunchPad(r: Renderer, g: Game) {
  const w = 760,
    h = 500;
  const { x, y } = r.panelFrame(w, h, "LAUNCH PAD");
  let yy = y + 66;
  C.ROCKET_COMPONENTS.forEach((comp, i) => {
    const installed = i < g.rocket.length;
    const isNext = i === g.rocket.length;
    const locked = i > g.rocket.length;
    // status dot
    r.ctx.beginPath();
    r.ctx.arc(x + 40, yy + 10, 9, 0, Math.PI * 2);
    r.ctx.fillStyle = installed ? "#ffd23a" : isNext ? "#46d6e6" : "#2b333c";
    r.ctx.fill();
    if (installed) {
      r.ctx.strokeStyle = "#0c1116";
      r.ctx.lineWidth = 2;
      r.ctx.beginPath();
      r.ctx.moveTo(x + 36, yy + 10);
      r.ctx.lineTo(x + 39, yy + 14);
      r.ctx.lineTo(x + 45, yy + 6);
      r.ctx.stroke();
    }
    const col = installed ? TEXT : isNext ? "#ffffff" : TEXT3;
    r.text(i + 1 + ". " + comp.name, x + 62, yy + 2, 16, col, "left", isNext ? "bold" : "");
    let right = "";
    if (installed) right = "INSTALLED";
    else {
      right = comp.credits + " Cr";
      if (comp.material === "resonite") right += " + 1 resonite";
      if (comp.material === "cryenite") right += " + 1 cryenite";
      if (comp.material === "core-sample") right += " + 1 Core Sample";
    }
    r.text(right, x + w - 34, yy + 2, 14, installed ? ACCENT : locked ? TEXT3 : TEXT2, "right");
    yy += 46;
  });
  const comp = g.nextComponent();
  if (g.canLaunch()) {
    r.button("LAUNCH", x + 28, y + h - 66, 260, 48, () => g.launch(), { selected: true, accent: "#ff8a3a" });
    r.text("All systems go. Escape Vhera Deep.", x + 320, y + h - 52, 14, "#8affda", "left");
  } else if (comp) {
    r.text("Next: " + comp.name, x + 28, y + h - 96, 14, TEXT2, "left");
    r.button("FABRICATE", x + 28, y + h - 66, 220, 48, () => g.fabricate(), { disabled: !g.canFabricate(), selected: g.canFabricate() });
    if (!g.canFabricate()) {
      let why = "Need ";
      const need: string[] = [];
      if (g.credits < comp.credits) need.push(comp.credits + " Cr");
      if (comp.material === "resonite" && g.resonite < 1) need.push("Resonite");
      if (comp.material === "cryenite" && g.cryenite < 1) need.push("Cryenite");
      if (comp.material === "core-sample" && !g.coreSample) need.push("a Core Sample");
      r.text(why + need.join(", "), x + 270, y + h - 52, 13, "#ff8a3a", "left");
    }
  }
  r.text("Credits: " + Math.floor(g.credits), x + w - 220, y + 24, 15, ACCENT, "left");
  closeBtn(r, g, x, y, w, h);
}

function drawInventory(r: Renderer, g: Game) {
  const w = 860,
    h = 560;
  const { x, y } = r.panelFrame(w, h, "CARGO HOLD");
  r.text(
    "Slots " + g.slotsUsed + "/" + g.cargoCap + "   Load " + Math.round(g.loadKg) + "kg / lift " + g.liftLimit + "kg",
    x + 28,
    y + 60,
    14,
    g.overloaded ? "#ff5a52" : TEXT2,
    "left"
  );
  if (g.overloaded) r.text("OVERLOAD — drop ore to lift off", x + 430, y + 60, 14, "#ff5a52", "left");
  // ore list (left column)
  let yy = y + 96;
  r.text("ORE", x + 28, yy, 12, TEXT3, "left");
  yy += 20;
  const entries = Object.keys(g.cargo).filter((k) => g.cargo[k] > 0);
  if (entries.length === 0) r.text("(empty)", x + 28, yy, 13, TEXT2, "left");
  for (const id of entries) {
    const def = MINERAL_LIST.find((m) => m.id === id)!;
    r.ctx.fillStyle = def.color;
    r.ctx.fillRect(x + 28, yy + 2, 12, 12);
    r.text(def.name + " x" + g.cargo[id], x + 46, yy, 13, TEXT, "left");
    r.text(def.weight * g.cargo[id] + "kg", x + 250, yy, 12, TEXT2, "left");
    r.button("DROP", x + 330, yy - 4, 74, 24, () => g.dropOre(id), { small: true });
    yy += 30;
    if (yy > y + h - 60) break;
  }
  // satchel + supplies (right column)
  let ry = y + 96;
  const rx = x + 470;
  r.text("SATCHEL", rx, ry, 12, TEXT3, "left");
  ry += 20;
  r.text("Resonite: " + g.resonite + "   Cryenite: " + g.cryenite + (g.coreSample ? "   Core Sample!" : ""), rx, ry, 13, "#4ad0ff", "left");
  ry += 30;
  if (g.coreSample) {
    r.button("JETTISON CORE", rx, ry, 200, 30, () => g.jettison(), { small: true, accent: "#ff4a2a", selected: true });
    ry += 42;
  }
  r.text("FIELD SUPPLIES", rx, ry, 12, TEXT3, "left");
  ry += 20;
  for (const item of C.ITEMS) {
    const cnt = g.items[item.id] || 0;
    r.text(item.name + " x" + cnt, rx, ry, 12, cnt > 0 ? TEXT : TEXT3, "left");
    if (cnt > 0) r.button("USE", rx + 260, ry - 4, 60, 24, () => g.useItem(item.id), { small: true });
    ry += 30;
  }
  closeBtn(r, g, x, y, w, h);
}

// ---------------- pause / end screens ----------------
Renderer.prototype.drawPause = function (this: Renderer) {
  const g = this.game;
  const ctx = this.ctx;
  ctx.fillStyle = "rgba(4,7,10,0.72)";
  ctx.fillRect(0, 0, C.STAGE_W, C.STAGE_H);
  this.text("PAUSED", C.STAGE_W / 2, 190, 52, TEXT, "center", "bold");
  const opts = [
    { label: "RESUME", a: "resume" },
    { label: "RESTART", a: "restart" },
    { label: "QUIT TO MENU", a: "quit" },
  ];
  const bw = 320,
    bh = 54;
  let y = 300;
  opts.forEach((o, i) => {
    this.button(o.label, C.STAGE_W / 2 - bw / 2, y, bw, bh, () => g.pauseSelect(o.a), { selected: i === g.menuIndex });
    y += bh + 12;
  });
};

function drawSummary(r: Renderer, g: Game, topY: number) {
  const s = g.summary;
  if (!s) return;
  const rows: [string, string][] = [
    ["Deepest depth", s.deepestDepthMeters + " m"],
    ["Credits earned", String(s.creditsEarned)],
    ["Elapsed time", fmtTime(s.elapsedSeconds)],
    ["Mode", s.mode === "standard" ? "Standard" : "Hardcore"],
    ["Rocket components", s.componentsInstalled + "/5"],
  ];
  if (s.deathCause) rows.push(["Cause", causeText(s.deathCause)]);
  let y = topY;
  const cx = C.STAGE_W / 2;
  for (const [k, v] of rows) {
    r.text(k, cx - 200, y, 16, TEXT2, "left");
    r.text(v, cx + 200, y, 16, TEXT, "right");
    y += 32;
  }
}
function fmtTime(s: number): string {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return m + ":" + String(sec).padStart(2, "0");
}
function causeText(c: string): string {
  return c === "fuel-out" ? "Out of fuel" : c === "hull-destroyed" ? "Hull destroyed" : "Core detonation";
}

Renderer.prototype.drawVictory = function (this: Renderer) {
  const g = this.game;
  this.launchAnim += 1 / 60;
  const ctx = this.ctx;
  ctx.fillStyle = "rgba(4,7,10,0.5)";
  ctx.fillRect(0, 0, C.STAGE_W, C.STAGE_H);
  this.text("ESCAPE", C.STAGE_W / 2, 90, 76, "#8affda", "center", "bold");
  this.text("You lifted off Vhera Deep. You made it home.", C.STAGE_W / 2, 186, 18, TEXT, "center");
  drawSummary(this, g, 250);
  const opts = g.menuOptions();
  const bw = 320,
    bh = 52;
  let y = 470;
  opts.forEach((o, i) => {
    this.button(o.label, C.STAGE_W / 2 - bw / 2, y, bw, bh, () => g.menuSelect(o.action), { selected: i === g.menuIndex });
    y += bh + 12;
  });
};

Renderer.prototype.drawGameOver = function (this: Renderer) {
  const g = this.game;
  const ctx = this.ctx;
  ctx.fillStyle = "rgba(4,7,10,0.7)";
  ctx.fillRect(0, 0, C.STAGE_W, C.STAGE_H);
  this.text("GAME OVER", C.STAGE_W / 2, 80, 76, "#ff5a52", "center", "bold");
  this.text("The expedition ends here.", C.STAGE_W / 2, 176, 18, TEXT2, "center");
  drawSummary(this, g, 240);
  const opts = g.menuOptions();
  const bw = 360,
    bh = 52;
  let y = 460;
  opts.forEach((o, i) => {
    this.button(o.label, C.STAGE_W / 2 - bw / 2, y, bw, bh, () => g.menuSelect(o.action), { selected: i === g.menuIndex });
    y += bh + 12;
  });
};

Renderer.prototype.drawDebugOverlay = function (this: Renderer) {
  const g = this.game;
  const snap = g.snapshot();
  const ctx = this.ctx;
  const lines: string[] = [];
  lines.push(`screen=${snap.screen} panel=${snap.panel} mode=${snap.mode} size=${snap.worldSize} autoStep=${snap.autoStep}`);
  lines.push(`simTime=${snap.simTime.toFixed(2)} muted=${snap.muted} hasSave=${snap.hasSave}`);
  lines.push(`miner x=${g.mx.toFixed(1)} y=${g.my.toFixed(1)} vx=${g.vx.toFixed(0)} vy=${g.vy.toFixed(0)} col=${snap.miner.col} row=${snap.miner.row}`);
  lines.push(`state=${snap.miner.state} facing=${snap.miner.facing} grounded=${snap.miner.grounded}`);
  lines.push(`fuel=${g.fuel.toFixed(1)}/${g.maxFuel} hull=${g.hull.toFixed(1)}/${g.maxHull} overloaded=${snap.miner.overloaded}`);
  lines.push(`credits=${g.credits} depth=${snap.depthMeters}m deepest=${snap.deepestDepthMeters}m`);
  lines.push(`cargo=${snap.cargo.slotsUsed}/${snap.cargo.slotCap} load=${snap.cargo.loadKg}kg lift=${snap.cargo.liftLimitKg}kg`);
  lines.push(`satchel res=${g.resonite} cry=${g.cryenite} core=${snap.satchel.coreSample} coreTimer=${snap.coreTimer !== null ? snap.coreTimer.toFixed(1) : "-"}`);
  lines.push(`tiers ${C.TRACKS.map((t) => t[0] + g.tiers[t]).join(" ")}`);
  lines.push(`scanner locked=${snap.scanner.locked} target=${snap.scanner.target} dist=${snap.scanner.distanceTiles}`);
  if (snap.miner.drilling) lines.push(`drilling ${snap.miner.drilling.dir} @${snap.miner.drilling.col},${snap.miner.drilling.row} p=${snap.miner.drilling.progress.toFixed(2)}`);
  const x = 8;
  let y = C.STATUS_H + 8;
  ctx.fillStyle = "rgba(0,0,0,0.72)";
  ctx.fillRect(x - 4, y - 4, 560, lines.length * 16 + 10);
  ctx.strokeStyle = "#2fd66e";
  ctx.strokeRect(x - 4, y - 4, 560, lines.length * 16 + 10);
  for (const l of lines) {
    this.text(l, x, y, 12, "#7dffb0", "left");
    y += 16;
  }
};
