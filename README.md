# Deepcore

A subterranean dig-and-build game that runs entirely in the browser. You are a lone
prospector stranded on Vhera Deep, a dead mining world. Dig ore out of the ground, sell
it for Credits at the surface camp, gear up, delve through four depth bands to the
planet's molten heart, and fabricate the five-part escape rocket that flies you home.

The loop that drives the whole game is a fuel-budgeted descent: **dig down, fill your
cargo, jetpack back to the surface, sell, upgrade, and dig deeper.** Digging down is
cheap — you drill and fall through the tunnel you carve. Climbing back up burns jetpack
fuel, and a heavy haul climbs slowly and burns far more, so every trip is a gamble on
depth.

Everything in this build — the animated miner, the tiles of each depth band, the ore and
gems, the buildings, the assembling rocket, the particle effects, and all of the sound
and music — was **produced during the build** with the on-`PATH` asset tools (`draw`,
`draw-sheet`, `particle-2d`, `sfx-synth`, `music`) and committed under `assets/`. The
build itself only bundles those committed files.

## Playing

- **Move / drill left–right:** `A` `D` or `←` `→` — in open space you move; against a
  minable tile (while grounded) you drill it.
- **Drill down:** `S` or `↓` — sinks a clean shaft, tile by tile. You can drill down,
  left, and right — never up.
- **Jetpack (up):** `W`, `↑`, or `Space` — climbs, burning fuel. Falling is free.
- **Inventory / cargo hold:** `I` or the **BAG** button — review the haul, **drop** ore
  to shed weight when overloaded, and **use** field supplies.
- **Field supplies:** number keys `1`–`6` (explosives, teleporters, nanobots, emergency
  fuel), bought at the Supply Depot.
- **Jettison the Core Sample:** `J` — drop it as a ground item to flee its blast.
- **Activate a building:** stand at it and press `E` / `Enter`, or click it.
- **Pause:** `Esc`. **Mute:** `M` (or the button). **Debug overlay:** `` ` ``.

At the surface camp the six buildings are the **Fuel Depot** (buy fuel & hull repair),
**Ore Market** (sell cargo), **Save Pad** (save), **Upgrade Shop** (seven upgrade
tracks), **Supply Depot** (single-use field supplies), and **Launch Pad** (fabricate the
rocket & launch). Gas hides in the rock (watch for the faint green seep — hull survives
it); lava burns on contact (a radiator softens it). Buy a **Scanner** to find the buried
Resonite (rockbed) and Cryenite (deepstone) the rocket needs, then make the **core run**:
extract the unstable Core Sample from the bottom and install the Ignition Core before its
90-second timer runs out.

Choose **Standard** (a death restores from your last save) or **Hardcore** (a death is
permanent), and a world size — **Quick** / **Standard** / **Marathon** — which scales only
how deep the mine goes.

## Running it

Requires Node.js and npm; no other toolchain, no backend, no credentials.

```sh
npm ci          # install dependencies (uses the committed package-lock.json)
npm run dev     # start the Vite dev server, then open the printed URL
```

### Production build

```sh
npm run build   # type-checks and bundles the static site into ./dist
npm run preview # serve the built ./dist locally to check it
```

`npm run build` produces a fully static site in `dist/` with `index.html` at its root.
It uses a relative base (`base: './'`), so the output runs correctly served from any
sub-path, not just the origin root. The build only bundles the committed assets under
`assets/`; it never invokes the generation tools.

## Debug & automation API

The game exposes `window.__deepcore` (a deterministic, fixed-timestep, seedable core) for
driving and inspecting it from code, plus a read-only debug overlay toggled with `` ` ``.
Key operations: `reset({seed})`, `startExpedition(mode, size)`, `step(ticks)`,
`setAutoStep(on)`, `snapshot()`, `tileAt(col,row)`, `findTile(kind)`, `buildings()`,
`teleport`, `setTile`, `grantGear`, `grantCredits`, `addCargo`, `giveMaterial`,
`spawnCoreSample`, `keyDown/keyUp/press`, and the shop/rocket actions
(`sell`, `buyUpgrade`, `fabricate`, `launch`, …). See `specs/instrumentation.md`.

## How the assets were produced

`tools/gen-miner.py` renders the eight animated miner cycles with `draw`. The tile, ore,
gem, material, building, rocket, icon, particle, and audio assets were produced with the
same tool family and committed under `assets/`; `tools/ASSET_MANIFEST.md` documents the
layout and the palette. The generation tools are **not** required to build or run the
game — only the committed files under `assets/` are.

## Project layout

```
src/engine/    deterministic simulation (world gen, physics, drilling, economy, hazards)
src/render/    Canvas 2D renderer, HUD & panels, audio, particle playback, asset loading
src/debug/     the window.__deepcore automation API
assets/        produced art, animation, particle systems, sound & music
tools/         asset generators and the Playwright capture scripts
proof/         proof-of-implementation screenshots and clips
specs/         the authoritative specification
```
