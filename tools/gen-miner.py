#!/usr/bin/env python3
# Generates the animated prospector sprite sheets (one horizontal strip PNG per state)
# using the `draw` CLI. Faces EAST (+x); the game mirrors for west.
import json, os, subprocess, math, tempfile

OUT = "/work/assets/miner"
os.makedirs(OUT, exist_ok=True)

# palette
SUIT = "#d99a5a"; SUIT_HI = "#ffcf9a"; SUIT_SH = "#a86a38"
HELM = "#cdd6e0"; HELM_SH = "#93a2b2"; VISOR = "#10161f"; VISOR_GL = "#4ad0ff"
LAMP = "#ffe9a0"; LAMP_GL = "#ffcf9a"
JET = "#4c5360"; JET_HI = "#5c6470"; JET_SH = "#363b44"; NOZ = "#23272e"
FL_OUT = "#ff6a2a"; FL_MID = "#ffa63a"; FL_CORE = "#ffe9a0"
DRILL = "#3a404a"; MOTOR = "#5c6470"; BIT = "#cdd6e0"; BIT_TIP = "#ffffff"; CHUCK = "#93a2b2"
BOOT = "#33383f"; GLOVE = "#3a404a"; OUTLINE = "#3a2412"

def render(name, nframes, poses):
    ops = []
    for f in range(nframes):
        ox = f * 80
        poses(ops, ox, f)
    tmp = tempfile.mkdtemp()
    apath = os.path.join(tmp, "a.json")
    with open(apath, "w") as fh:
        json.dump(ops, fh)
    out = os.path.join(OUT, name + ".png")
    subprocess.run(["draw", "render", "--actions", apath, "--out", out,
                    "--width", str(80 * nframes), "--height", "80",
                    "--background", "transparent"], check=True)
    print("wrote", out, "(%d frames)" % nframes)

def R(ops, ox, x, y, w, h, c):
    ops.append({"op": "fill_rect", "x": x + ox, "y": y, "width": w, "height": h, "color": c})
def C_(ops, ox, cx, cy, r, c):
    ops.append({"op": "fill_circle", "cx": cx + ox, "cy": cy, "r": r, "color": c})
def L(ops, ox, x0, y0, x1, y1, c):
    ops.append({"op": "line", "x0": x0 + ox, "y0": y0, "x1": x1 + ox, "y1": y1, "color": c})
def P(ops, ox, x, y, c):
    ops.append({"op": "set_pixel", "x": x + ox, "y": y, "color": c})

def thick_line(ops, ox, x0, y0, x1, y1, w, c):
    # draw a line of width w by stamping small squares along it
    dist = max(1, int(math.hypot(x1 - x0, y1 - y0)))
    for i in range(dist + 1):
        t = i / dist
        x = round(x0 + (x1 - x0) * t)
        y = round(y0 + (y1 - y0) * t)
        R(ops, ox, x - w // 2, y - w // 2, w, w, c)

def jetpack(ops, ox, dy=0, flame=0):
    # back-mounted pack on the west side
    R(ops, ox, 22, 36 + dy, 11, 21, JET)
    R(ops, ox, 22, 37 + dy, 3, 19, JET_HI)
    R(ops, ox, 30, 36 + dy, 3, 21, JET_SH)
    R(ops, ox, 24, 39 + dy, 6, 2, JET_SH)
    R(ops, ox, 24, 47 + dy, 6, 2, JET_SH)
    # nozzles
    R(ops, ox, 24, 56 + dy, 3, 4, NOZ)
    R(ops, ox, 29, 56 + dy, 3, 4, NOZ)
    if flame > 0:
        fl = flame
        for (nx) in (25, 30):
            C_(ops, ox, nx, 61 + dy + fl, 2 + fl, FL_OUT)
            C_(ops, ox, nx, 61 + dy + fl - 1, 1 + fl, FL_MID)
            C_(ops, ox, nx, 61 + dy, 1, FL_CORE)

def legs(ops, ox, dy=0, stride=0, dangle=0):
    # stride: -1 back .. 1 forward (near leg east). dangle: legs hang (jetpack/fall)
    if dangle:
        # legs hang loosely
        thick_line(ops, ox, 38, 57 + dy, 36 + dangle, 72 + dy, 6, SUIT)
        thick_line(ops, ox, 45, 57 + dy, 47 + dangle, 72 + dy, 6, SUIT)
        R(ops, ox, 33 + dangle, 71 + dy, 8, 4, BOOT)
        R(ops, ox, 44 + dangle, 71 + dy, 8, 4, BOOT)
        return
    # far leg (west)
    fx = 36 - int(stride * 3)
    thick_line(ops, ox, 39, 56 + dy, fx, 73 + dy, 6, SUIT_SH)
    R(ops, ox, fx - 4, 73 + dy, 9, 4, BOOT)
    # near leg (east)
    nx = 45 + int(stride * 3)
    thick_line(ops, ox, 44, 56 + dy, nx, 73 + dy, 6, SUIT)
    R(ops, ox, nx - 4, 73 + dy, 9, 4, BOOT)

def torso(ops, ox, dy=0, lean=0):
    # lean shifts the top of the torso east(+)/west(-)
    R(ops, ox, 33 + lean, 36 + dy, 18, 21, SUIT)
    C_(ops, ox, 34 + lean, 38 + dy, 3, SUIT)      # west shoulder round
    C_(ops, ox, 50 + lean, 38 + dy, 4, SUIT)      # east shoulder round
    R(ops, ox, 35 + lean, 38 + dy, 5, 11, SUIT_HI)  # chest highlight
    R(ops, ox, 47 + lean, 37 + dy, 3, 18, SUIT_SH)  # east shade
    R(ops, ox, 33 + lean, 50 + dy, 18, 3, "#8a5730")  # belt
    C_(ops, ox, 42 + lean, 51 + dy, 2, "#ffd23a")     # belt buckle

def head(ops, ox, dy=0, lean=0, lamp=1, tilt=0):
    hx = 43 + lean
    C_(ops, ox, hx, 27 + dy + tilt, 10, HELM)
    C_(ops, ox, hx - 3, 24 + dy + tilt, 4, "#e8eef5")  # helm highlight
    C_(ops, ox, hx + 4, 30 + dy + tilt, 8, HELM_SH)    # lower shade
    # visor facing east
    R(ops, ox, hx + 2, 23 + dy + tilt, 8, 9, VISOR)
    C_(ops, ox, hx + 9, 27 + dy + tilt, 4, VISOR)
    P(ops, ox, hx + 6, 25 + dy + tilt, VISOR_GL)
    P(ops, ox, hx + 7, 26 + dy + tilt, VISOR_GL)
    # neck
    R(ops, ox, hx - 2, 35 + dy, 6, 3, SUIT_SH)
    if lamp:
        C_(ops, ox, hx + 11, 25 + dy + tilt, 2, LAMP_GL)
        P(ops, ox, hx + 12, 25 + dy + tilt, LAMP)
        if lamp == 2:
            C_(ops, ox, hx + 13, 25 + dy + tilt, 3, "#ffe9a066")

def drill(ops, ox, direction, dy=0, vib=0, lean=0):
    # direction: 'down','side','rest'. vib: bit vibration offset.
    sx = 50 + lean  # shoulder anchor
    sy = 42 + dy
    if direction == "down":
        # arm reaches down-forward, drill vertical below the miner
        bx = 48 + lean
        thick_line(ops, ox, sx, sy, bx, 58 + dy, 5, GLOVE)  # arm
        R(ops, ox, bx - 4, 56 + dy, 9, 8, MOTOR)            # motor
        R(ops, ox, bx - 3, 57 + dy, 3, 6, JET_HI)
        R(ops, ox, bx - 3, 64 + dy, 7, 3, CHUCK)            # chuck
        # conical bit downward
        by = 67 + dy + vib
        R(ops, ox, bx - 3, by, 7, 2, BIT)
        R(ops, ox, bx - 2, by + 2, 5, 2, BIT)
        R(ops, ox, bx - 1, by + 4, 3, 3, BIT_TIP)
        P(ops, ox, bx, by + 7, BIT_TIP)
    elif direction == "side":
        by = 47 + dy
        thick_line(ops, ox, sx, sy, 56 + lean, by, 5, GLOVE)
        R(ops, ox, 55 + lean, by - 4, 8, 9, MOTOR)          # motor
        R(ops, ox, 55 + lean, by - 3, 8, 3, JET_HI)
        R(ops, ox, 63 + lean, by - 2, 3, 6, CHUCK)          # chuck
        bx = 66 + lean + vib
        R(ops, ox, bx, by - 2, 2, 6, BIT)
        R(ops, ox, bx + 2, by - 1, 2, 4, BIT)
        R(ops, ox, bx + 4, by, 3, 2, BIT_TIP)
        P(ops, ox, bx + 7, by + 1, BIT_TIP)
    else:  # rest / hold at side pointing down-forward
        thick_line(ops, ox, sx, sy, 54 + lean, 54 + dy, 5, GLOVE)
        R(ops, ox, 52 + lean, 52 + dy, 8, 7, MOTOR)
        R(ops, ox, 53 + lean, 53 + dy, 3, 5, JET_HI)
        R(ops, ox, 54 + lean, 59 + dy, 6, 3, CHUCK)
        R(ops, ox, 55 + lean, 62 + dy, 4, 2, BIT)
        R(ops, ox, 56 + lean, 64 + dy, 2, 3, BIT_TIP)

# ---------------- states ----------------
def idle(ops, ox, f):
    bob = [0, -1, 0, 1][f % 4]
    lamp = 2 if f % 4 == 1 else 1
    jetpack(ops, ox, dy=bob)
    legs(ops, ox, dy=bob, stride=0)
    torso(ops, ox, dy=bob)
    head(ops, ox, dy=bob, lamp=lamp)
    drill(ops, ox, "rest", dy=bob)

def walk(ops, ox, f):
    phase = math.sin(f / 6 * 2 * math.pi)
    bob = -1 if f in (1, 4) else 0
    jetpack(ops, ox, dy=bob)
    legs(ops, ox, dy=bob, stride=phase)
    torso(ops, ox, dy=bob, lean=1)
    head(ops, ox, dy=bob, lean=1, lamp=1)
    drill(ops, ox, "rest", dy=bob + (1 if phase > 0 else 0), lean=1)

def drill_down(ops, ox, f):
    vib = [0, 1, 0, 2][f % 4]
    sh = [0, 1, -1, 0][f % 4]  # body shake
    jetpack(ops, ox)
    legs(ops, ox, stride=-0.3)
    torso(ops, ox, lean=sh, dy=1)
    head(ops, ox, lean=sh, dy=1, lamp=2 if f % 2 else 1, tilt=1)
    drill(ops, ox, "down", vib=vib, lean=sh)

def drill_side(ops, ox, f):
    vib = [0, 1, 2, 1][f % 4]
    sh = [0, -1, 0, 1][f % 4]
    jetpack(ops, ox)
    legs(ops, ox, stride=0.4)
    torso(ops, ox, lean=1 + sh)
    head(ops, ox, lean=2, lamp=2 if f % 2 else 1)
    drill(ops, ox, "side", vib=vib, lean=sh)

def jetpack_state(ops, ox, f):
    flame = [3, 5, 4, 6][f % 4]
    dy = [-1, 0, -1, 1][f % 4]
    jetpack(ops, ox, dy=dy, flame=flame)
    legs(ops, ox, dy=dy, dangle=2)
    torso(ops, ox, dy=dy)
    head(ops, ox, dy=dy, lamp=2, tilt=-1)
    # arms up
    thick_line(ops, ox, 50, 42 + dy, 56, 36 + dy, 5, GLOVE)
    drill(ops, ox, "rest", dy=dy + 2)

def fall(ops, ox, f):
    tilt = [0, 1, -1][f % 3]
    jetpack(ops, ox, dy=1)
    # legs trailing up
    thick_line(ops, ox, 40, 57, 34 - tilt, 66, 6, SUIT)
    thick_line(ops, ox, 45, 57, 50 + tilt, 66, 6, SUIT)
    R(ops, ox, 31 - tilt, 65, 8, 4, BOOT)
    R(ops, ox, 47 + tilt, 65, 8, 4, BOOT)
    torso(ops, ox, dy=1, lean=tilt)
    head(ops, ox, dy=1, lean=tilt, lamp=1, tilt=-1)
    # arms flailing up
    thick_line(ops, ox, 50, 43, 58, 34 - tilt, 5, GLOVE)
    thick_line(ops, ox, 33, 43, 26, 34 + tilt, 5, GLOVE)

def hurt(ops, ox, f):
    lean = [-2, -3, -1][f % 3]
    tilt = [-1, -2, -1][f % 3]
    jetpack(ops, ox, dy=1)
    legs(ops, ox, dy=1, stride=-0.5)
    torso(ops, ox, dy=1, lean=lean)
    head(ops, ox, dy=1, lean=lean, lamp=1, tilt=tilt)
    # arms thrown back
    thick_line(ops, ox, 50, 43, 44, 34, 5, GLOVE)
    thick_line(ops, ox, 34, 43, 28, 36, 5, GLOVE)
    # impact flash
    C_(ops, ox, 44 + lean, 30, 3, "#ff5a52")
    P(ops, ox, 48 + lean, 28, "#ffffff")
    P(ops, ox, 40 + lean, 32, "#ffffff")

def fuel_out(ops, ox, f):
    sway = [0, 1, 0][f % 3]
    dy = 4  # slumped lower
    jetpack(ops, ox, dy=dy)
    legs(ops, ox, dy=dy, stride=-0.2)
    torso(ops, ox, dy=dy, lean=2 + sway)
    # head slumped forward/down
    head(ops, ox, dy=dy + 3, lean=3 + sway, lamp=0, tilt=3)
    # arms hang limp
    thick_line(ops, ox, 50, 46 + dy, 52, 60 + dy, 5, GLOVE)
    thick_line(ops, ox, 34, 46 + dy, 32, 60 + dy, 5, GLOVE)

render("idle", 4, idle)
render("walk", 6, walk)
render("drill-down", 4, drill_down)
render("drill-side", 4, drill_side)
render("jetpack", 4, jetpack_state)
render("fall", 3, fall)
render("hurt", 3, hurt)
render("fuel-out", 3, fuel_out)
print("done")
