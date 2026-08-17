# Deepcore asset manifest (the contract)

All assets are produced with the on-PATH tools (`draw`, `draw-sheet`, `particle-2d`,
`sfx-synth`, `music`) and committed under `assets/`. Frame counts and paths here are
fixed; the engine loads exactly these paths.

Palette (from specs/overview.md):
- void #05070a, dusk sky #1b2536, surface ground #2c2620
- topsoil #3a2c1f, rockbed #3a3d44, deepstone #20242c, coreshell #3a1512, core glow #ff6a2a
- bedrock #0c0f14, unbreakable stone #4c5360, tunnel #0a0d12, tunnel lip #171b22
- Ferron #b8794a, Cuprite #4fb0a0, Argenite #cdd6e0, Voltite #5a8cff, Pyronium #ff8a3a, Adamite #8affda
- Resonite #4ad0ff, Cryenite #b98cff, Core Sample #ff4a2a, gas #9ad24a, lava #ff5220
- fuel #ffcf4a, hull #46d6e6, cargo #c48a52, credits #ffd23a
- miner suit/lamp #ffcf9a, jetpack flame #ffa63a, alert #ff5a52
- panels #141a20, text primary #e8eef5, secondary #93a2b2, tertiary #5d6b7a

## Sprite tools workflow
- `draw`: config `{ "width":W, "height":H, "background":"transparent", "actions":"actions.json", "preview":"OUT.png" }` then `draw init`, drawing ops, final `preview` IS the PNG.
- `draw-sheet`: config `{ "width":W, "height":H, "background":"transparent", "frames":[0,1,...], "actions":"actions.json", "preview":"OUT.png" }`. Preview is a HORIZONTAL STRIP of all frames (W*nframes × H). Each op needs `--frame N`.

## Miner sheets — assets/miner/  (draw-sheet, 80x80 per frame, faces EAST/+x)
- idle.png        4 frames
- walk.png        6 frames
- drill-down.png  4 frames
- drill-side.png  4 frames
- jetpack.png     4 frames
- fall.png        3 frames
- hurt.png        3 frames
- fuel-out.png    3 frames

## Tiles — assets/tiles/  (draw, 80x80, opaque fill for rock)
- topsoil-1.png topsoil-2.png topsoil-3.png
- rockbed-1.png rockbed-2.png rockbed-3.png
- deepstone-1.png deepstone-2.png deepstone-3.png
- coreshell-1.png coreshell-2.png coreshell-3.png
- bedrock.png
- stone-1.png stone-2.png    (unbreakable boulder)
- tunnel.png                 (dark interior fill, 80x80)
- cracks.png                 (draw-sheet, 4 frames, TRANSPARENT overlay: hairline→shattered)
- lava.png                   (draw-sheet, 4 frames, molten 80x80 interior, loops)

## Ore overlays — assets/ore/  (draw, 80x80, TRANSPARENT, mineral smear reaching edges)
ferron marlite cuprite argenite cobaltine voltite halcite pyronium cindrite adamite
## Gems — assets/ore/  (draw, 80x80, TRANSPARENT, faceted cut jewel)
verdite roselite aurite

## Materials — assets/materials/  (draw, 80x80)
- resonite.png cryenite.png   (raw crystal cluster embedded in rock, opaque tile)
- core.png                    (glowing molten core tile)
- core-sample.png             (48x48, the unstable sample icon/ground item)

## Surface buildings — assets/surface/  (draw, TRANSPARENT, base rests at bottom of sprite)
- fuel-depot.png    160x160
- ore-market.png    160x160
- save-pad.png      160x160
- upgrade-shop.png  160x160
- supply-depot.png  160x160
- launch-pad.png    220x120   (the pad platform only; rocket drawn on top)
- cave-mouth.png    160x120

## Rocket — assets/rocket/  (draw-sheet, 6 frames, 120x220, TRANSPARENT)
- stages.png : frame0 bare scaffold, f1 +hull frame, f2 +fuel cells, f3 +guidance,
  f4 +thruster, f5 +ignition (lit, launch-ready). Drawn centered on the launch pad.

## HUD icons — assets/icons/  (draw, 24x24, TRANSPARENT)
- fuel.png hull.png cargo.png credits.png depth.png resonite.png cryenite.png core.png

## Particle FX — assets/fx/  (particle-2d, system.json). Config keys are snake_case:
  { "width":W, "height":H, "duration_ms":D, "fps":30, "log":"log.json", "preview":"p.gif", "system":"OUT.json" }
  NOTE: field +y is UP; the canvas player flips y→down. So dir-y +1 = screen UP, gravity (negative) pulls screen-down.
- gas-seep.json         subtle pale-green wisp rising, low rate, faint but readable (field ~80x120)
- drill-debris.json     rock chips + dust spray off the bit, short burst
- jetpack-exhaust.json  downward hot plume + sparks (screen-down)
- ore-sparkle.json      brief bright glint burst
- material-shimmer.json richer prize shimmer burst
- gas-explosion.json    big green-white burst > tile: flash, shockwave ring, debris
- lava-embers.json      sizzle embers + smoke at contact
- impact-dust.json      dust puff on hard landing
- core-extraction.json  ominous energy pulse
- core-detonation.json  huge violent explosion (bigger than gas)
- launch-exhaust.json   roaring exhaust column + smoke
- death-burst.json       suit-venting debris burst

## Audio — assets/audio/  (sfx-synth; music via `music`). config channels:"mono".
- drill-loop.wav        grinding dig loop (short, loopable)
- thrust-loop.wav       jetpack burner loop (loopable)
- ore-pickup.wav        bright pickup blip
- material-chime.wav    richer chime for a material find
- gas-explosion.wav     concussive boom
- lava-sizzle.wav       hiss/sizzle
- impact-thud.wav       hard landing thud
- confirm.wav           purchase/fabricate confirm
- launch-roar.wav       rocket launch roar (long)
- death.wav             death cue
- low-fuel-alarm.wav    warning beep
- core-beep.wav         core-timer countdown beep
- music.wav (+music.mid) lonely industrial descent bed, loopable (~24s)
