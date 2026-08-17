import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const URL = "http://localhost:5178/runs/testrun/build/";
const PROOF = path.join(process.cwd(), "proof");
fs.mkdirSync(PROOF, { recursive: true });

const browser = await chromium.launch({ args: ["--no-sandbox"] });

async function newPage(record) {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    ...(record ? { recordVideo: { dir: "/tmp/proofvid", size: { width: 1280, height: 720 } } } : {}),
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForTimeout(300);
  return { ctx, page };
}

// ============ SCREENSHOTS ============
{
  const { ctx, page } = await newPage(false);

  // --- title ---
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(PROOF, "title.png") });
  console.log("proof/title.png");

  // --- mine: drilling near a material, band transition, ore, scanner, VFX ---
  await page.evaluate(() => {
    const d = window.__deepcore;
    d.reset({ seed: 91 });
    d.startExpedition("standard", "standard");
    d.grantGear({ drill: 3, scanner: 2, jetpack: 2, fuel: 3, cargo: 2 });
    d.grantCredits(1200);
    // work at the topsoil/rockbed boundary (row 125/126) for a visible band transition
    const col = 9,
      row = 126;
    for (let r = 118; r <= 126; r++) d.setTile(col, r, { kind: "tunnel" });
    d.setTile(col, 127, { kind: "rock" });
    // ore veins around
    d.setTile(col + 1, 126, { kind: "ore", ore: "argenite" });
    d.setTile(col + 1, 127, { kind: "ore", ore: "argenite" });
    d.setTile(col - 1, 124, { kind: "ore", ore: "cuprite" });
    d.setTile(col + 2, 128, { kind: "ore", ore: "ferron" });
    // a resonite node to the right, in range of the scanner
    d.setTile(col + 4, 126, { kind: "material", material: "resonite" });
    d.teleport(col, row);
    d.setAutoStep(true);
  });
  await page.waitForTimeout(250);
  await page.evaluate(() => window.__deepcore.keyDown("KeyD"));
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(PROOF, "mine.png") });
  await page.evaluate(() => window.__deepcore.keyUp("KeyD"));
  console.log("proof/mine.png");

  // --- surface: six buildings, miner, rocket partway, launch-pad panel open ---
  await page.evaluate(() => {
    const d = window.__deepcore;
    d.reset({ seed: 5 });
    d.startExpedition("standard", "standard");
    d.grantCredits(16000);
    d.openPanel("launch-pad");
    d.fabricate(); // hull frame
    d.fabricate(); // fuel cells
    d.closePanel();
    d.teleport(2, 0);
    d.setAutoStep(true);
  });
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__deepcore.openPanel("launch-pad"));
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(PROOF, "surface.png") });
  console.log("proof/surface.png");

  // --- game over (hardcore) with a real summary ---
  await page.evaluate(() => {
    const d = window.__deepcore;
    d.reset({ seed: 33 });
    d.startExpedition("hardcore", "standard");
    d.setAutoStep(false);
    d.addCargo("ferron", 10);
    d.addCargo("argenite", 4);
    d.openPanel("ore-market");
    d.sell();
    d.closePanel();
    d.teleport(15, 330);
    d.step(60); // register depth
    d.setHull(0);
    d.step(2); // die
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(PROOF, "game-over.png") });
  console.log("proof/game-over.png");

  await ctx.close();
}

// ============ LOOP CLIP ============
{
  const { ctx, page } = await newPage(true);
  await page.evaluate(() => {
    const d = window.__deepcore;
    d.reset({ seed: 12 });
    d.startExpedition("standard", "standard");
    d.grantGear({ drill: 2, jetpack: 2, fuel: 3 });
    d.grantCredits(600);
    const col = 7;
    // seed ore in the descent path
    d.setTile(col, 4, { kind: "ore", ore: "ferron" });
    d.setTile(col, 6, { kind: "ore", ore: "marlite" });
    d.setTile(col, 8, { kind: "ore", ore: "cuprite" });
    d.setTile(col + 1, 9, { kind: "ore", ore: "cuprite" });
    d.setTile(col + 2, 9, { kind: "ore", ore: "ferron" });
    d.teleport(col, 1);
    d.setTile(col, 1, { kind: "tunnel" });
    d.setAutoStep(true);
  });
  // drill down through ore
  await page.evaluate(() => window.__deepcore.keyDown("KeyS"));
  await page.waitForTimeout(2600);
  await page.evaluate(() => window.__deepcore.keyUp("KeyS"));
  // drill sideways
  await page.evaluate(() => window.__deepcore.keyDown("KeyD"));
  await page.waitForTimeout(1600);
  await page.evaluate(() => window.__deepcore.keyUp("KeyD"));
  // jetpack back to the surface
  await page.evaluate(() => window.__deepcore.keyDown("KeyW"));
  for (let i = 0; i < 40; i++) {
    const d = await page.evaluate(() => window.__deepcore.snapshot().depthMeters);
    if (d <= 0) break;
    await page.waitForTimeout(100);
  }
  await page.evaluate(() => window.__deepcore.keyUp("KeyW"));
  await page.waitForTimeout(500);
  // sell + upgrade
  await page.evaluate(() => window.__deepcore.openPanel("ore-market"));
  await page.waitForTimeout(900);
  await page.evaluate(() => window.__deepcore.sell());
  await page.waitForTimeout(900);
  await page.evaluate(() => window.__deepcore.closePanel());
  await page.evaluate(() => window.__deepcore.openPanel("upgrade-shop"));
  await page.waitForTimeout(700);
  await page.evaluate(() => window.__deepcore.buyUpgrade("cargo"));
  await page.waitForTimeout(1000);
  await page.evaluate(() => window.__deepcore.closePanel());
  await page.waitForTimeout(400);
  const vidPath = await page.video().path();
  await ctx.close();
  fs.copyFileSync(vidPath, path.join(PROOF, "loop.webm"));
  console.log("proof/loop.webm");
}

// ============ CORE-RUN CLIP ============
{
  const { ctx, page } = await newPage(true);
  await page.evaluate(() => {
    const d = window.__deepcore;
    d.reset({ seed: 77 });
    d.startExpedition("standard", "standard");
    d.grantGear(5);
    d.grantCredits(40000);
    d.giveMaterial("resonite");
    d.giveMaterial("cryenite");
    d.openPanel("launch-pad");
    d.fabricate(); // hull
    d.fabricate(); // fuel
    d.fabricate(); // guidance
    d.fabricate(); // thruster
    d.closePanel();
    // set up a shaft with lava near the coreshell
    const col = 15;
    for (let r = 380; r <= 402; r++) d.setTile(col, r, { kind: "tunnel" });
    d.setTile(col, 403, { kind: "rock" });
    d.setTile(col - 1, 395, { kind: "lava" });
    d.setTile(col + 1, 392, { kind: "lava" });
    d.setTile(col - 1, 388, { kind: "lava" });
    d.teleport(col, 401);
    d.setAutoStep(true);
    d.spawnCoreSample(); // extraction VFX + 90s timer
  });
  await page.waitForTimeout(900); // show extraction + countdown
  // ascend past lava
  await page.evaluate(() => window.__deepcore.keyDown("KeyW"));
  await page.waitForTimeout(2000);
  await page.evaluate(() => window.__deepcore.keyUp("KeyW"));
  await page.waitForTimeout(400);
  // fabricate the ignition core and launch
  await page.evaluate(() => window.__deepcore.openPanel("launch-pad"));
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__deepcore.fabricate()); // ignition
  await page.waitForTimeout(700);
  await page.evaluate(() => window.__deepcore.launch());
  await page.waitForTimeout(3000); // rocket rises + victory
  const vidPath = await page.video().path();
  await ctx.close();
  fs.copyFileSync(vidPath, path.join(PROOF, "core-run.webm"));
  console.log("proof/core-run.webm");
}

await browser.close();
console.log("proof complete");
