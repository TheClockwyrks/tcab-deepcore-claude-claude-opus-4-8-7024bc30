import { Game } from "../engine/game";
import * as C from "../engine/constants";
import { audio } from "../render/audio";

export function installDebugApi(game: Game) {
  const api = {
    version: 1,
    reset(options?: { seed?: number }) {
      game.reset(options);
    },
    step(ticks: number) {
      game.step(ticks);
    },
    setAutoStep(enabled: boolean) {
      game.setAutoStep(enabled);
    },
    snapshot() {
      return game.snapshot();
    },
    tileAt(col: number, row: number) {
      return game.tileAt(col, row);
    },
    findTile(kind: string) {
      return game.findTile(kind);
    },
    buildings() {
      return game.buildings.map((b) => ({ id: b.id, x: b.x, y: b.y, w: b.w, h: b.h }));
    },
    startExpedition(mode: "standard" | "hardcore", size: C.WorldSize) {
      game.startExpedition(mode, size);
    },
    teleport(col: number, row: number) {
      game.teleport(col, row);
    },
    setFuel(v: number) {
      game.setFuel(v);
    },
    setHull(v: number) {
      game.setHull(v);
    },
    grantCredits(amount: number) {
      game.grantCredits(amount);
    },
    grantGear(tiers: number | Partial<Record<C.Track, number>>) {
      game.grantGear(tiers);
    },
    addCargo(ore: string, count: number) {
      game.addCargo(ore, count);
    },
    giveMaterial(kind: "resonite" | "cryenite") {
      game.giveMaterial(kind);
    },
    dropOre(ore: string) {
      game.dropOre(ore);
    },
    spawnCoreSample() {
      game.spawnCoreSample();
    },
    setTile(col: number, row: number, spec: { kind: string; ore?: string; material?: string }) {
      game.setTile(col, row, spec);
    },
    sell() {
      game.sell();
    },
    buyUpgrade(track: C.Track) {
      game.buyUpgrade(track);
    },
    buyFuel(units: number) {
      game.buyFuel(units);
    },
    buyRepair(points: number) {
      game.buyRepair(points);
    },
    buyItem(id: string) {
      game.buyItem(id);
    },
    useItem(id: string) {
      game.useItem(id);
    },
    fabricate() {
      game.fabricate();
    },
    launch() {
      game.launch();
    },
    openPanel(panel: string) {
      game.openPanel(panel);
    },
    openInventory() {
      game.openInventory();
    },
    closePanel() {
      game.closePanel();
    },
    save() {
      game.save();
    },
    setMuted(muted: boolean) {
      game.setMuted(muted);
      audio.setMuted(muted);
    },
    jettison() {
      game.jettison();
    },
    keyDown(code: string) {
      game.keyDown(code);
    },
    keyUp(code: string) {
      game.keyUp(code);
    },
    press(code: string) {
      game.press(code);
    },
  };
  (window as any).__deepcore = api;
  return api;
}
