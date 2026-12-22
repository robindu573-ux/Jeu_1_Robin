"""Génère tous les modèles 3D de Deep Drift (Blender headless via bpy).

Convention : +Y Blender = avant = -Z three.js ; Z Blender = haut.
Usage : python build_assets.py [boat weapons base dungeon creatures props sites gear energy]
"""
import math
import os
import random
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402,F401  (doit précéder mathutils)
from mathutils import Matrix, Vector  # noqa: E402

from kit import Part, export, reset  # noqa: E402

sin, cos, pi = math.sin, math.cos, math.pi


# ============================================================ BATEAU
def hull_section(t, L, W, H, n=9):
    """Section de coque à l'abscisse t (0 = poupe, 1 = proue), demi-section bâbord -> tribord."""
    y = (t - .45) * L
    w = W / 2 * (1 - max(0, (t - .5) / .5) ** 2.4) * (.88 + .12 * min(1, t * 5))
    top = H * (1 + .55 * max(0, t - .45) ** 1.6 * 2)
    keel = -H * .62 * (1 - max(0, (t - .72) / .28) ** 2 * 1.35)
    pts = []
    for i in range(n):
        a = -1 + 2 * i / (n - 1)
        s = abs(a)
        x = w * math.copysign(min(1, s * 1.25) ** (.62 + .5 * t), a)
        z = keel + (top - keel) * (max(0, s - .12) / .88) ** 1.9
        pts.append((x, y, z))
    return pts


def boat():
    L, W, H = 9.0, 3.2, 1.0
    p = Part("boat", uv_swap=("wood",))
    T = [i / 18 for i in range(19)]
    secs = [hull_section(t, L, W, H, 17) for t in T]
    p.loft(secs, "paint_navy", double=.06)
    # tableau arrière : panneau épais, sinon ses faces sont invisibles d'un côté
    p.loft([secs[0], [(x * .995, y, max(z, H * .92)) for x, y, z in secs[0]]], "paint_navy", double=.07)
    # ligne de flottaison et liston
    for side in (0, -1):
        p.tube([Vector(s[side]) + Vector((0, 0, .03)) for s in secs], .06, "wood", 8)
        p.tube([Vector(s[side]) * 1 + Vector((.02 if side else -.02, 0, -.3)) for s in secs[:-1]], .035, "rubber", 6)
    # pont
    def inner(sec, z):  # demi-largeur de la coque à la hauteur z
        half = sec[len(sec) // 2:]
        for (x0, _, z0), (x1, _, z1) in zip(half, half[1:]):
            if z0 <= z <= z1:
                return x0 + (x1 - x0) * (z - z0) / max(1e-6, z1 - z0)
        return half[-1][0] if z > half[-1][2] else 0
    deck = []
    for s in secs:
        w = max(inner(s, .40) - .02, .004)
        deck.append([(-w, s[0][1], .42), (0, s[0][1], .43), (w, s[0][1], .42)])
    p.loft(deck, "wood", double=.05)
    # cabine : montants + parois basses, vitres sur le haut
    cx, y0, y1, z0, z1 = 1.05, -.2, 1.9, .42, 2.62
    for x in (-cx, cx):
        p.box((x, (y0 + y1) / 2, .92), (.08, y1 - y0, 1.0), "paint_white")
        for y in (y0 + .05, (y0 + y1) / 2, y1 - .05):
            p.box((x, y, 1.95), (.09, .1, 1.2), "paint_white")
        p.box((x, (y0 + y1) / 2, 2.52), (.09, y1 - y0, .12), "paint_white")
        for ya in (y0 + .58, y1 - .58):
            p.box((x, ya, 1.94), (.02, .9, 1.04), "glass", bevel=0)
    p.box((0, y1, .95), (2.18, .08, 1.06), "paint_white")
    for x in (-.36, .36):
        p.box((x, y1, 1.96), (.07, .08, 1.0), "paint_white")
    p.box((0, y1, 2.52), (2.18, .09, .12), "paint_white")
    for x in (-.71, 0, .71):
        p.box((x, y1, 1.96), (.62, .02, .96), "glass", bevel=0)
    for x in (-.8, .8):  # fond ouvert (entrée)
        p.box((x, y0, 1.52), (.55, .08, 2.2), "paint_white")
    p.box((0, y0, 2.45), (1.1, .08, .3), "paint_white")
    p.box((0, .85, 2.66), (2.5, 2.6, .1), "paint_orange", bevel=.04)
    # console
    p.box((0, 1.6, .95), (1.9, .5, 1.02), "gunmetal", bevel=.03)
    p.box((0, 1.52, 1.5), (1.9, .5, .07), "rubber", bevel=.02, rot=(16, 0, 0))
    p.box((.62, 1.6, 1.66), (.44, .08, .3), "gunmetal", bevel=.02, rot=(-14, 0, 0))
    p.box((.62, 1.555, 1.66), (.38, .01, .24), "em_screen", bevel=0, rot=(-14, 0, 0))
    for i in range(4):
        p.cyl((-.78 + i * .13, 1.42, 1.51), (-.78 + i * .13, 1.41, 1.56), .014, "em_amber" if i % 2 else "em_red", seg=8)
    p.box((-.55, 1.48, 1.62), (.04, .04, .22), "gunmetal", rot=(-20, 0, 0)).ball((-.55, 1.44, 1.74), .035, "rubber", 10)
    p.cyl((0, 1.45, 1.42), (0, 1.25, 1.48), .03, "gunmetal")
    # mât, projecteurs, antenne, radar
    p.cyl((0, .1, 2.7), (0, .1, 4.3), .05, "paint_white", r2=.03)
    p.box((0, .1, 3.5), (1.1, .05, .05), "paint_white").box((0, .1, 3.9), (.5, .1, .08), "gunmetal")
    p.cyl((-.8, -.2, 2.7), (-.85, -.3, 4.6), .01, "gunmetal", seg=6)
    p.ball((0, .1, 4.36), .06, "em_red", 10)
    for x in (-.7, .7):
        p.cyl((x, 1.95, 2.8), (x, 2.12, 2.8), .11, "gunmetal", r2=.13, bevel=.01).cyl((x, 2.12, 2.8), (x, 2.13, 2.8), .11, "em_white")
    # bastingage avant
    for side in (0, -1):
        rail = [Vector(s[side]) + Vector((.06 if side == 0 else -.06, 0, .62)) for s in secs[11:-1]]
        p.tube(rail, .022, "gunmetal", 6)
        for r in rail[::2]:
            p.cyl(r, r - Vector((0, 0, .6)), .018, "gunmetal", seg=6)
    # portique de treuil (poupe)
    for x in (-1.0, 1.0):
        p.cyl((x, -3.5, .42), (x * .75, -3.95, 2.5), .06, "paint_yellow", seg=12)
        p.cyl((x, -2.7, .42), (x * .8, -3.8, 2.0), .035, "paint_yellow", seg=8)
    p.cyl((-.8, -3.95, 2.5), (.8, -3.95, 2.5), .06, "paint_yellow", seg=12)
    p.cyl((0, -3.95, 2.45), (0, -3.95, 2.2), .03, "gunmetal").ring((0, -3.95, 2.14), (1, 0, 0), .09, .03, "gunmetal", 16)
    for x in (-.42, .42):
        p.box((x, -2.6, .72), (.06, .5, .62), "gunmetal")
    p.box((0, -2.6, .45), (1.0, .7, .06), "tread")
    p.box((.62, -2.6, .75), (.3, .34, .34), "paint_orange", bevel=.04)
    # accastillage : moteur, bouées, caisses, cordages
    p.box((0, -4.0, .42), (.5, .4, .6), "gunmetal", bevel=.06)
    for x, y in ((-1.62, -1.6), (1.62, -1.6), (-1.6, 1.0), (1.6, 1.0)):
        p.ring((x, y, .42), (1, 0, 0), .24, .1, "rubber", 20, 10)
    p.box((-1.05, -1.7, .68), (.6, .9, .5), "wood", bevel=.02).box((-1.05, -1.7, .95), (.66, .96, .05), "wood")
    for i in range(4):
        p.ring((1.05, -1.5, .47 + i * .045), (0, 0, 1), .26 - i * .015, .026, "coral", 20, 6)
    p.ring((-1.12, .8, 1.5), (1, 0, 0), .26, .06, "paint_orange", 20, 8)
    p.build(ao=.7)

    p = Part("boat_wheel", uv=2)
    p.ring((0, 0, 0), (0, 1, 0), .23, .02, "wood", 28).cyl((0, .02, 0), (0, -.03, 0), .05, "gunmetal")
    for i in range(6):
        a = i / 6 * 2 * pi
        p.cyl((0, 0, 0), (cos(a) * .3, 0, sin(a) * .3), .012, "wood", seg=8).ball((cos(a) * .3, 0, sin(a) * .3), .02, "wood", 8)
    p.build(ao=.1)
    p = Part("winch_drum", uv=2)
    p.cyl((-.36, 0, 0), (.36, 0, 0), .11, "coral", seg=20)
    for i in range(11):
        p.ring((-.3 + i * .06, 0, 0), (1, 0, 0), .12, .03, "coral", 18, 6)
    for x in (-.36, .36):
        p.cyl((x - .02, 0, 0), (x + .02, 0, 0), .24, "gunmetal", seg=24)
    p.build(ao=.2)
    p = Part("boat_prop", uv=2)
    p.cyl((0, .1, 0), (0, -.1, 0), .06, "gunmetal", r2=.03)
    for i in range(3):
        a = i / 3 * 360
        p.xf = Matrix.Rotation(math.radians(a), 4, "Y")
        p.box((0, 0, .17), (.13, .02, .24), "gunmetal", rot=(0, 0, 32))
    p.build(ao=.1)
    export("boat")


# ============================================================ ARMES
def glove(p, side=1):
    """Main gantée serrant un cylindre vertical à l'origine ; avant-bras vers l'arrière."""
    for i, z in enumerate((.034, .011, -.012, -.034)):
        R = .034 - i * .0012
        arc = [(cos(a) * R * side, sin(a) * R + .004, z) for a in [math.radians(-35 + k * 27) for k in range(9)]]
        p.tube(arc, .0125, "rubber", 10, r_end=.0095)
        p.ball(arc[-1], .0095, "rubber", 10)
        p.ball(arc[2], .0145, "rubber", 10)
    p.ball((.03 * side, -.03, 0), (.021, .034, .05), "rubber", 16, rot=(8, 0, -25 * side))
    p.tube([(.02 * side, -.048, .02), (-.006 * side, -.045, .042), (-.028 * side, -.022, .052), (-.034 * side, .008, .05)], .0155, "rubber", 10, r_end=.0105)
    p.ball((-.034 * side, .008, .05), .0105, "rubber", 10)
    d = Vector((.42 * side, -1, -.42)).normalized()
    a = Vector((.036 * side, -.055, -.012))
    p.tube([a, a + d * .05, a + d * .1, a + d * .24, a + d * .45], .027, "rubber", 16, r_end=.052)
    return a, d


def weapons():
    for nm, side in (("hand_r", 1), ("hand_l", -1)):
        p = Part(nm)
        a, d = glove(p, side)
        p.build(remesh=.0032, decimate=.16, angle=70, ao=.05)
        p = Part(nm + "_cuff")
        c = a + d * .085
        p.ring(c, d, .036, .009, "gunmetal", 24, 8)
        p.ring(a + d * .16, d, .043, .006, "paint_orange", 24, 8)
        w = c + Vector((0, 0, .04))
        p.box(w, (.045, .05, .014), "gunmetal", bevel=.004, rot=(22, 0, -22 * side)).box(w + Vector((0, 0, .008)), (.034, .036, .003), "em_cyan", bevel=0, rot=(22, 0, -22 * side))
        p.build(ao=.05)

    # --- fusil-harpon pneumatique ---
    p = Part("harpoon_gun", uv=2.5)
    p.cyl((0, -.16, .075), (0, .5, .075), .021, "gunmetal", seg=24, bevel=.003)
    p.cyl((0, .46, .075), (0, .53, .075), .029, "gunmetal", seg=24, bevel=.005)
    for y in (.08, .22, .36):
        p.ring((0, y, .075), (0, 1, 0), .023, .0055, "paint_orange", 24)
    p.cyl((0, -.1, .022), (0, .3, .022), .027, "paint_yellow", seg=24, bevel=.012)   # réservoir d'air
    p.ball((0, .3, .022), (.026, .03, .026), "gunmetal", 16)
    p.cyl((0, .32, .022), (0, .36, .03), .009, "gunmetal")
    p.tube([(0, .35, .03), (.02, .385, .045), (.022, .36, .07), (.012, .33, .08)], .0055, "rubber", 8)
    p.box((0, -.14, .062), (.056, .16, .085), "gunmetal", bevel=.012)
    p.box((0, -.13, .11), (.034, .13, .02), "gunmetal", bevel=.006)
    p.box((0, -.17, -.035), (.034, .048, .13), "rubber", bevel=.012, rot=(-12, 0, 0))
    p.box((0, -.115, -.005), (.01, .07, .008), "gunmetal", bevel=.002).box((0, -.08, .01), (.01, .008, .035), "gunmetal", bevel=.002)
    p.box((0, -.125, .012), (.007, .01, .03), "paint_orange", bevel=.002, rot=(15, 0, 0))
    p.box((0, -.3, .05), (.03, .2, .03), "gunmetal", bevel=.008).box((0, -.41, .025), (.04, .03, .12), "rubber", bevel=.012)
    p.cyl((.03, -.13, .075), (.044, -.13, .075), .022, "paint_white", seg=24, bevel=.003).cyl((.044, -.13, .075), (.0455, -.13, .075), .018, "em_amber", seg=24)
    p.cyl((-.03, .0, .045), (-.055, .0, .045), .034, "gunmetal", seg=24, bevel=.004)   # moulinet
    p.cyl((-.034, .0, .045), (-.052, .0, .045), .036, "paint_yellow", seg=24)
    for s in (-1, 1):
        p.box((s * .012, .02, .124), (.004, .012, .024), "gunmetal", bevel=.001)
    p.box((0, .47, .112), (.004, .01, .022), "gunmetal", bevel=.001).ball((0, .47, .125), .004, "em_red", 8)
    p.rivets((.0285, -.2, .09), (.0285, -.08, .09), 4, "gunmetal", r=.005, axis=(1, 0, 0))
    p.build(ao=.08)
    p = Part("harpoon_bolt", uv=3)
    p.cyl((0, -.3, 0), (0, .3, 0), .0095, "gunmetal", seg=10).cyl((0, .29, 0), (0, .4, 0), .019, "blade", r2=.0008, seg=8)
    for i in range(3):
        p.xf = Matrix.Rotation(i / 3 * 2 * pi, 4, "Y")
        p.box((0, .27, .017), (.003, .07, .012), "gunmetal", bevel=.001, rot=(24, 0, 0)).box((0, -.27, .014), (.002, .06, .02), "paint_orange", bevel=0)
    p.build(ao=.03)

    # --- fusil à impulsion ---
    p = Part("plasma_gun", uv=2.5)
    p.box((0, -.02, .07), (.062, .32, .078), "gunmetal", bevel=.014)
    p.box((0, -.02, .118), (.04, .28, .022), "paint_white", bevel=.007)
    p.box((0, .16, .062), (.05, .16, .055), "paint_white", bevel=.012)
    p.box((0, .21, .024), (.03, .12, .03), "rubber", bevel=.009)
    p.cyl((0, .2, .076), (0, .4, .076), .016, "gunmetal", seg=20)
    for i in range(5):
        p.ring((0, .26 + i * .03, .076), (0, 1, 0), .023, .0065, "gunmetal", 24)
    for i in range(4):
        p.ring((0, .275 + i * .03, .076), (0, 1, 0), .0175, .005, "em_cyan", 20)
    p.cyl((0, .4, .076), (0, .45, .076), .024, "gunmetal", r2=.029, seg=20, bevel=.004).cyl((0, .449, .076), (0, .452, .076), .02, "em_cyan", seg=20)
    for a in range(3):
        t = a / 3 * 2 * pi + pi / 2
        p.box((cos(t) * .03, .37, .076 + sin(t) * .03), (.009, .16, .009), "gunmetal", bevel=.002)
    for s in (-1, 1):
        p.box((s * .0325, -.02, .075), (.004, .16, .022), "em_cyan", bevel=.001)
        for i in range(5):
            p.box((s * .033, -.08 + i * .03, .075), (.008, .006, .03), "gunmetal", bevel=.001)
    p.box((0, -.12, -.035), (.034, .046, .13), "rubber", bevel=.012, rot=(-12, 0, 0))
    p.box((0, -.065, -.005), (.01, .07, .008), "gunmetal", bevel=.002).box((0, -.03, .01), (.01, .008, .04), "gunmetal", bevel=.002)
    p.box((0, -.075, .012), (.007, .01, .03), "paint_orange", bevel=.002, rot=(15, 0, 0))
    p.box((0, -.26, .062), (.042, .18, .06), "paint_white", bevel=.014).box((0, -.355, .05), (.046, .026, .1), "rubber", bevel=.012)
    p.box((0, -.02, .137), (.022, .13, .014), "gunmetal", bevel=.003).ring((0, -.05, .165), (0, 1, 0), .02, .0035, "gunmetal", 24)
    p.box((.026, -.1, .134), (.022, .04, .02), "gunmetal", bevel=.003, rot=(-20, 0, 0)).box((.026, -.1215, .137), (.017, .002, .014), "em_green", bevel=0, rot=(-20, 0, 0))
    p.tube([(-.03, -.12, .08), (-.05, -.03, .06), (-.044, .08, .05), (-.026, .14, .058)], .006, "rubber", 8)
    p.build(ao=.08)
    p = Part("plasma_cell", uv=2.5)
    p.cyl((0, 0, -.06), (0, 0, .035), .021, "gunmetal", seg=20, bevel=.004).cyl((0, 0, -.045), (0, 0, .015), .0225, "em_cyan", seg=20)
    for i in range(4):
        t = i / 4 * 2 * pi
        p.box((cos(t) * .022, sin(t) * .022, -.014), (.007, .007, .07), "gunmetal", bevel=.001)
    p.build(ao=.03)

    # --- couteau ---
    p = Part("knife", uv=3)
    prof = [(-.005, .06), (.02, .06), (.021, .17), (.012, .215), (-.004, .235), (-.009, .2), (-.011, .12)]
    p.loft([[(-.0022, y, z) for z, y in prof], [(.0022, y, z) for z, y in prof]], "blade", close=True, caps=True)
    for i in range(6):
        p.box((0, .085 + i * .013, .0215), (.005, .008, .006), "blade", bevel=0, rot=(45, 0, 0))
    p.cyl((0, -.06, .005), (0, .055, .005), .0145, "rubber", seg=14, bevel=.004)
    for i in range(6):
        p.ring((0, -.045 + i * .016, .005), (0, 1, 0), .0145, .0025, "rubber", 14, 6)
    p.box((0, .056, .005), (.014, .012, .062), "gunmetal", bevel=.004).cyl((0, -.075, .005), (0, -.058, .005), .016, "paint_orange", seg=14, bevel=.004)
    p.build(ao=.04)
    export("weapons")


# ============================================================ BASE & MACHINES (cellule 2 m, origine au sol)
def base():
    p = Part("base_tile", uv_swap=("wood",))
    p.box((0, 0, -.04), (1.98, 1.98, .07), "tread", bevel=.01)
    for x in (-.9, .9):
        p.box((x, 0, -.19), (.12, 2, .22), "rust", bevel=.02).box((0, x, -.19), (2, .1, .2), "rust", bevel=.02)
    for x in (-.88, .88):
        for y in (-.88, .88):
            p.cyl((x, y, -.01), (x, y, .008), .03, "gunmetal", seg=6)
    p.build(ao=.4)
    p = Part("base_wood", uv_swap=())
    for i in range(8):
        p.box((0, -.875 + i * .25, -.04), (1.99, .238, .07), "wood", bevel=.01)
    for x in (-.8, .8):
        p.box((x, 0, -.18), (.16, 2, .2), "wood", bevel=.02)
    p.build(ao=.3)
    p = Part("base_float")
    p.cyl((0, -.95, -.86), (0, .95, -.86), .6, "paint_teal", seg=24, bevel=.05)
    for y in (-.5, 0, .5):
        p.ring((0, y, -.86), (0, 1, 0), .605, .025, "rust", 24, 6)
    p.build(ao=.6, dummies=[((0, 0, 0), (2, 2, .1))])
    p = Part("base_rail")
    for x in (-.95, .95):
        p.cyl((x, 0, 0), (x, 0, 1.05), .03, "paint_yellow", seg=10)
    for z in (.55, 1.05):
        p.cyl((-1, 0, z), (1, 0, z), .025, "paint_yellow", seg=10)
    p.box((0, 0, .06), (2, .02, .12), "paint_yellow", bevel=0)
    p.build(ao=.2)

    # abri 6 x 4 m
    p = Part("base_cabin")
    X, Y, Z = 3, 2, 2.7
    def corrug(a, b, z0, z1):
        a, b = Vector((*a, 0)), Vector((*b, 0))
        d = b - a
        n = Vector((d.y, -d.x, 0)).normalized()
        k = max(2, int(d.length / .07))
        row = [a + d * i / k + n * .025 * sin(i * pi / 2 + .7) for i in range(k + 1)]
        p.loft([[(*v.xy, z0 + (z1 - z0) * j / 4) for v in row] for j in range(5)], "paint_teal", double=.02)
    corrug((-X, Y), (X, Y), 0, Z)
    corrug((-X, -Y), (-X, Y), 0, Z)
    corrug((X, Y), (X, -Y), 0, Z)
    corrug((-X, -Y), (-.7, -Y), 0, Z)
    corrug((.7, -Y), (1.2, -Y), 0, Z)
    corrug((2.5, -Y), (X, -Y), 0, Z)
    corrug((1.2, -Y), (2.5, -Y), 0, 1.0)
    corrug((1.2, -Y), (2.5, -Y), 1.9, Z)
    corrug((-.7, -Y), (.7, -Y), 2.2, Z)
    p.box((1.85, -Y, 1.45), (1.3, .02, .9), "glass", bevel=0)
    for x0, x1, z0, z1 in ((1.2, 2.5, 1.0, 1.9), (-.7, .7, 0, 2.2)):
        for x in (x0, x1):
            p.box((x, -Y, (z0 + z1) / 2), (.09, .12, z1 - z0 + .09), "gunmetal")
        for z in ([z0, z1] if z0 else [z1]):
            p.box(((x0 + x1) / 2, -Y, z), (x1 - x0, .12, .09), "gunmetal")
    for x in (-X, X):
        for y in (-Y, Y):
            p.box((x, y, Z / 2), (.14, .14, Z), "rust", bevel=.02)
    p.box((0, -.15, Z + .06), (6.5, 4.9, .1), "rust", bevel=.02)
    for i in range(6):
        p.box((-2.75 + i * 1.1, -.15, Z + .14), (.08, 4.9, .07), "rust")
    # panneaux solaires, antenne, lampe, mobilier
    for x in (-1.6, .2):
        p.box((x, 0, Z + .45), (1.6, 1.0, .04), "solar", rot=(-24, 0, 0)).box((x, .02, Z + .42), (1.68, 1.08, .03), "gunmetal", rot=(-24, 0, 0))
        p.box((x, .35, Z + .3), (.05, .05, .5), "gunmetal")
    p.cyl((2.4, 1.2, Z), (2.4, 1.2, Z + 2.4), .03, "gunmetal").ball((2.4, 1.2, Z + 2.42), .06, "em_red", 10)
    p.box((0, -Y - .18, 2.42), (.3, .2, .1), "gunmetal").box((0, -Y - .18, 2.36), (.22, .14, .03), "em_amber", bevel=0)
    p.box((0, 0, Z - .04), (1.2, .12, .06), "gunmetal").box((0, 0, Z - .08), (1.1, .07, .03), "em_white", bevel=0)
    p.box((-2.3, 1.0, .35), (1.0, 1.8, .12), "wood").box((-2.3, 1.0, .5), (.92, 1.7, .18), "rubber", bevel=.06).box((-2.3, 1.65, .64), (.6, .3, .12), "coral", bevel=.05)
    p.box((1.5, 1.6, .9), (2.4, .7, .07), "wood")
    for x in (.45, 2.55):
        p.box((x, 1.6, .45), (.08, .6, .88), "gunmetal")
    p.box((1.0, 1.7, 1.2), (.7, .08, .48), "gunmetal", bevel=.02).box((1.0, 1.655, 1.2), (.62, .01, .4), "em_screen", bevel=0)
    p.box((2.1, 1.6, 1.05), (.4, .3, .22), "paint_orange", bevel=.03)
    p.build(ao=.9, dummies=[((0, 0, -.1), (8, 6, .1))])

    # convoyeur (sens +Y)
    p = Part("m_conveyor")
    for x in (-.52, .52):
        p.box((x, 0, .48), (.08, 2, .16), "paint_yellow", bevel=.012)
        for y in (-.8, .8):
            p.box((x, y, .2), (.07, .07, .4), "gunmetal")
    for i in range(9):
        p.cyl((-.48, -.9 + i * .225, .47), (.48, -.9 + i * .225, .47), .05, "gunmetal", seg=12)
    p.box((0, 0, .52), (.9, 2, .02), "rubber", bevel=0)
    for y in (-.6, 0, .6):
        p.box((-.565, y, .48), (.01, .16, .07), "em_amber", bevel=0)
    p.build(ao=.4, dummies=[((0, 0, -.05), (3, 3, .1))])
    # filet collecteur
    p = Part("m_collector")
    p.box((0, 0, .3), (1.5, 1.7, .5), "paint_teal", bevel=.05)
    for x in (-.65, .65):
        p.cyl((x, -.7, .5), (x, -1.9, 1.9), .05, "paint_yellow", seg=10)
    p.cyl((-.75, -1.9, 1.9), (.75, -1.9, 1.9), .06, "gunmetal")
    for i in range(9):
        t = i / 8
        p.cyl((-.62 + t * 1.24, -1.9, 1.9), (-.55 + t * 1.1, -1.75, .1), .008, "coral", seg=5)
        p.cyl((-.62, -1.9 + .15 * t, 1.9 - 1.8 * t), (.62, -1.9 + .15 * t, 1.9 - 1.8 * t), .008, "coral", seg=5)
    p.box((0, .3, .62), (.9, .9, .16), "gunmetal", bevel=.03).box((0, .72, .6), (.8, .2, .3), "rubber").box((.5, -.3, .58), (.14, .14, .05), "em_green")
    p.build(ao=.5, dummies=[((0, 0, -.05), (2, 2, .1))])
    # trieur
    p = Part("m_sorter")
    p.box((0, 0, .3), (1.5, 1.5, .5), "gunmetal", bevel=.05)
    for x in (-.6, .6):
        p.box((x, 0, 1.0), (.14, .5, 1.0), "paint_orange", bevel=.03)
    p.box((0, 0, 1.5), (1.5, .6, .24), "paint_orange", bevel=.05).box((0, 0, 1.36), (.8, .3, .04), "em_red", bevel=0)
    p.box((0, -.31, 1.5), (.7, .02, .14), "em_cyan", bevel=0)
    for d in ((0, .85), (.85, 0), (-.85, 0), (0, -.85)):
        p.box((d[0], d[1], .5), (.9 if d[1] else .3, .3 if d[1] else .9, .05), "rubber", bevel=.01)
    p.build(ao=.6, dummies=[((0, 0, -.05), (3, 3, .1))])
    # fonderie / recycleur
    p = Part("m_smelter")
    p.box((0, 0, .18), (1.8, 1.8, .34), "gunmetal", bevel=.04)
    p.cyl((0, .1, .34), (0, .1, 1.5), .72, "rust", r2=.6, seg=28, bevel=.04)
    for z in (.55, 1.0, 1.4):
        p.ring((0, .1, z), (0, 0, 1), .72 - (z - .34) * .1, .035, "gunmetal", 28, 6)
    p.cyl((0, .1, 1.5), (0, .1, 1.75), .5, "gunmetal", r2=.3, seg=24).cyl((.1, .2, 1.7), (.1, .2, 2.7), .13, "rust", seg=16)
    p.ring((.1, .2, 2.7), (0, 0, 1), .14, .03, "gunmetal", 16, 6)
    p.box((0, -.62, .85), (.62, .2, .5), "gunmetal", bevel=.03).box((0, -.725, .85), (.44, .02, .32), "em_lava", bevel=0)
    for i in range(4):
        p.box((-.165 + i * .11, -.74, .85), (.025, .02, .36), "gunmetal", bevel=0)
    for y in (-.9, .9):
        p.box((0, y, .5), (.9, .2, .1), "rubber").box((0, y * .92, .72), (1.0, .2, .08), "paint_yellow")
    p.tube([(.7, .1, .5), (.86, .1, .7), (.86, .1, 1.3), (.6, .1, 1.45)], .06, "gunmetal", 10)
    p.build(ao=.7, dummies=[((0, 0, -.05), (3, 3, .1))])
    # stockage
    p = Part("m_storage")
    p.box((0, 0, .75), (1.7, 1.7, 1.3), "paint_teal", bevel=.04)
    for x in (-.85, .85):
        for y in (-.85, .85):
            p.box((x, y, .75), (.14, .14, 1.46), "gunmetal", bevel=.02)
    for i in range(5):
        for s in (-1, 1):
            p.box((-.6 + i * .3, s * .86, .75), (.06, .05, 1.1), "paint_teal", bevel=.01)
    p.box((0, 0, 1.45), (.9, .9, .1), "rubber", bevel=.02).box((0, -.9, 1.1), (.4, .02, .16), "em_green", bevel=0)
    p.build(ao=.6, dummies=[((0, 0, -.05), (3, 3, .1))])
    # générateur houlomoteur + rotor
    p = Part("m_generator")
    p.box((0, 0, .2), (1.8, 1.8, .36), "gunmetal", bevel=.04)
    p.cyl((0, -.7, .95), (0, .7, .95), .6, "paint_orange", seg=28, bevel=.06)
    for y in (-.45, -.15, .15, .45):
        p.ring((0, y, .95), (0, 1, 0), .6, .03, "gunmetal", 28, 6)
    for x in (-.5, .5):
        p.box((x, 0, .45), (.2, 1.3, .3), "rust", bevel=.03)
    p.box((.55, -.6, 1.45), (.36, .36, .4), "gunmetal", bevel=.03).box((.55, -.79, 1.48), (.24, .01, .2), "em_green", bevel=0)
    p.cyl((-.4, .4, 1.4), (-.4, .4, 2.1), .07, "gunmetal", seg=12)
    p.tube([(.5, .5, 1.3), (.7, .7, 1.1), (.8, .8, .5), (.8, .8, .3)], .04, "rubber", 8)
    p.build(ao=.7, dummies=[((0, 0, -.05), (3, 3, .1))])
    p = Part("m_rotor", uv=2)
    p.cyl((0, .06, 0), (0, -.1, 0), .1, "gunmetal", seg=16, bevel=.02)
    for i in range(6):
        p.xf = Matrix.Rotation(i / 6 * 2 * pi, 4, "Y")
        p.box((0, -.02, .29), (.12, .02, .42), "gunmetal", rot=(0, 0, 30))
    p.build(ao=.15)
    # tourelle
    p = Part("m_turret")
    p.cyl((0, 0, 0), (0, 0, .25), .8, "gunmetal", r2=.7, seg=28, bevel=.03).cyl((0, 0, .25), (0, 0, .95), .32, "paint_white", r2=.26, seg=24)
    p.ring((0, 0, .95), (0, 0, 1), .3, .06, "gunmetal", 24)
    for i in range(6):
        a = i / 6 * 2 * pi
        p.cyl((cos(a) * .6, sin(a) * .6, .24), (cos(a) * .6, sin(a) * .6, .29), .05, "gunmetal", seg=6)
    p.build(ao=.5, dummies=[((0, 0, -.05), (3, 3, .1))])
    p = Part("m_turret_head", uv=1.5)
    p.box((0, 0, .2), (.5, .7, .36), "paint_white", bevel=.07).box((0, -.3, .2), (.4, .24, .28), "gunmetal", bevel=.04)
    for x in (-.17, .17):
        p.cyl((x, .3, .2), (x, 1.05, .2), .05, "gunmetal", seg=16, bevel=.006)
        for i in range(4):
            p.ring((x, .5 + i * .12, .2), (0, 1, 0), .055, .015, "em_cyan" if i % 2 else "gunmetal", 16, 6)
    p.box((0, .36, .3), (.16, .04, .1), "em_red", bevel=.01)
    for s in (-1, 1):
        p.box((s * .3, 0, .12), (.1, .3, .36), "gunmetal", bevel=.03)
    p.build(ao=.3)
    export("base")


# ============================================================ DONJONS (panneau 4 x 5 m, face vers -Y)
PW, PH, DW, DH = 4.0, 5.0, 2.4, 3.2
ROOM = [((0, -2, -.05), (6, 4, .1)), ((0, -2, PH + .05), (6, 4, .1))]


def slab(p, m, door):
    if not door:
        p.box((0, .15, PH / 2), (PW, .3, PH), m, div=.5)
    else:
        w = (PW - DW) / 2
        for s in (-1, 1):
            p.box((s * (DW + w) / 2, .15, DH / 2), (w, .3, DH), m, div=.5)
        p.box((0, .15, (PH + DH) / 2), (PW, .3, PH - DH), m, div=.45)


def frame(p, m, d=.12):
    for s in (-1, 1):
        p.box((s * (DW / 2 + .02), .15, DH / 2), (.2, .3 + 2 * d, DH), m, bevel=.03)
    p.box((0, .15, DH + .04), (DW + .24, .3 + 2 * d, .22), m, bevel=.03)
    for s in (-1, 1):
        for y in (-d - .01, .31 + d):
            p.box((s * (DW / 2 + .02), y, 1.9), (.05, .02, .7), "em_door", bevel=0)


def dungeon():
    # épave : tôles rivetées
    for door in (0, 1):
        p = Part("w_door" if door else "w_wall")
        slab(p, "rust", door)
        for x in (-1.9, 1.9) if door else (-1.9, -.65, .65, 1.9):
            p.box((x, -.1, PH / 2), (.07, .2, PH), "rust", bevel=.01).box((x, -.2, PH / 2), (.22, .03, PH), "rust", bevel=.008)
        for z in (3.7, 4.5) if door else (1.2, 3.7):
            p.box((0, -.05, z), (PW, .1, .1), "rust", bevel=.015)
            p.rivets((-1.8, -.0, z + .16), (1.8, 0, z + .16), 16, "rust", r=.03)
        if not door:
            p.box((0, -.02, .5), (PW, .05, 1.0), "paint_teal", bevel=.01)
        p.tube([(-2, -.32, 4.25), (0, -.32, 4.25), (2, -.32, 4.25)], .09, "paint_orange" if door else "rust", 12)
        p.tube([(-2, -.24, 4.02), (2, -.24, 4.02)], .045, "gunmetal", 8)
        if door:
            frame(p, "gunmetal")
        p.build(ao=1.6, dummies=ROOM)
    p = Part("w_floor")
    p.box((0, 0, -.1), (4, 4, .2), "tread", div=.8)
    for x in (-1.98, 1.98):
        p.box((x, 0, .01), (.05, 4, .03), "rust", bevel=.005)
    p.build(ao=0)
    p = Part("w_ceil")
    p.box((0, 0, .1), (4, 4, .2), "rust", div=.8)
    for y in (-1.3, 0, 1.3):
        p.box((0, y, -.15), (4, .06, .3), "rust", bevel=.01).box((0, y, -.3), (4, .2, .03), "rust", bevel=.008)
    p.build(ao=1)

    # bunker : béton + acier
    for door in (0, 1):
        p = Part("b_door" if door else "b_wall")
        slab(p, "concrete", door)
        if door:
            frame(p, "gunmetal", .16)
            for s in (-1, 1):
                p.box((s * 1.72, -.08, PH / 2), (.4, .18, PH), "concrete", bevel=.04)
        else:
            for x in (-1.84, 1.84):
                p.box((x, -.1, PH / 2), (.32, .24, PH), "concrete", bevel=.05)
            p.box((0, -.05, .22), (3.36, .14, .44), "concrete", bevel=.03).box((0, -.04, 2.0), (3.36, .06, .12), "paint_yellow", bevel=.01)
            p.box((0, -.06, 3.25), (2.6, .14, .9), "gunmetal", bevel=.03)
            for i in range(9):
                p.box((0, -.145, 2.9 + i * .088), (2.4, .03, .05), "gunmetal", bevel=0, rot=(35, 0, 0))
        p.box((0, -.2, 4.45), (4, .3, .05), "gunmetal", bevel=.008)
        for i, z in enumerate((4.52, 4.52, 4.53)):
            p.tube([(-2, -.12 - i * .08, z), (-.7, -.12 - i * .08, z + .02 * (i - 1)), (2, -.12 - i * .08, z)], .032, ("rubber", "paint_orange", "rubber")[i], 8)
        p.build(ao=1.6, dummies=ROOM)
    p = Part("b_floor")
    p.box((0, 0, -.1), (4, 4, .2), "concrete", div=.8)
    p.box((0, 0, .004), (.5, 4, .01), "gunmetal", bevel=0)
    for i in range(20):
        p.box((0, -1.9 + i * .2, .014), (.44, .06, .02), "gunmetal", bevel=0)
    p.build(ao=0)
    p = Part("b_ceil")
    p.box((0, 0, .1), (4, 4, .2), "concrete", div=.8)
    for x in (-1.85, 1.85):
        p.box((x, 0, -.18), (.3, 4, .36), "concrete", bevel=.04)
    p.build(ao=1)

    # temple : blocs gravés + veines bioluminescentes
    for door in (0, 1):
        p = Part("t_door" if door else "t_wall")
        slab(p, "temple", door)
        p.box((0, -.12, 4.7), (4, .34, .5), "temple", bevel=.06)
        if door:
            for s in (-1, 1):
                p.box((s * 1.5, .15, DH / 2), (.44, .8, DH), "temple", bevel=.05).box((s * 1.5, -.27, DH / 2), (.08, .03, DH - .5), "em_door", bevel=0)
            p.box((0, .15, DH + .3), (3.7, .9, .6), "temple", bevel=.06)
            for i in range(5):
                p.ring((0, -.31, DH + .3), (0, 1, 0), .06 + i * .045, .008, "em_bio", 20, 4)
        else:
            p.box((0, -.1, .3), (4, .3, .6), "temple", bevel=.06)
            for x in (-1.8, 1.8):
                p.box((x, -.14, 2.5), (.4, .3, 4.2), "temple", bevel=.05)
            rng = random.Random(5)
            for k in range(3):
                x, z, pts = -1.0 + k, .6, []
                while z < 4.4:
                    pts.append((x, -.005, z))
                    x += rng.uniform(-.25, .25)
                    z += rng.uniform(.2, .5)
                p.tube(pts, .022, "em_bio", 5, r_end=.006)
        p.build(ao=1.6, dummies=ROOM)
    p = Part("t_floor")
    p.box((0, 0, -.1), (4, 4, .2), "temple", div=.8)
    p.build(ao=0)
    p = Part("t_ceil")
    p.box((0, 0, .1), (4, 4, .2), "rock", div=.8)
    for i in range(7):
        rng = random.Random(i)
        x, y, l = rng.uniform(-1.7, 1.7), rng.uniform(-1.7, 1.7), rng.uniform(.3, 1.0)
        p.cyl((x, y, .1), (x + .05, y, -l), .16 + l * .1, "rock", r2=.01, seg=9)
    p.build(ao=1)

    # piliers
    p = Part("w_pillar")
    p.box((0, 0, 2.5), (.1, .5, 5), "rust", bevel=.01)
    for y in (-.25, .25):
        p.box((0, y, 2.5), (.5, .06, 5), "rust", bevel=.01)
    for z in (.1, 4.9):
        p.box((0, 0, z), (.8, .8, .2), "gunmetal", bevel=.03)
    p.build(ao=1, dummies=ROOM[:0])
    p = Part("b_pillar")
    p.box((0, 0, 2.5), (.8, .8, 5), "concrete", div=.4)
    for z in (.5, 4.4):
        p.box((0, 0, z), (.88, .88, .16), "gunmetal", bevel=.02)
    p.box((0, 0, 1.7), (.83, .83, .3), "paint_yellow", bevel=.01)
    p.build(ao=1)
    p = Part("t_pillar")
    rows = []
    for i in range(21):
        z = i / 20 * 5
        R = .42 + .16 * (abs(z - 2.5) / 2.5) ** 4
        rows.append([(cos(a / 32 * 2 * pi) * (R + .028 * cos(a / 32 * 2 * pi * 8)), sin(a / 32 * 2 * pi) * (R + .028 * cos(a / 32 * 2 * pi * 8)), z) for a in range(32)])
    p.loft(rows, "temple", close=True, caps=True)
    p.box((0, 0, .15), (1.4, 1.4, .3), "temple", bevel=.05).box((0, 0, 4.85), (1.4, 1.4, .3), "temple", bevel=.05)
    for z in (1.2, 3.8):
        p.ring((0, 0, z), (0, 0, 1), .45, .03, "em_bio", 32, 6)
    p.build(ao=1)

    # porte coulissante
    p = Part("door_leaf")
    p.box((0, 0, DH / 2), (DW, .12, DH), "gunmetal", bevel=.02)
    for s in (-1, 1):
        for z in (.55, 1.6, 2.65):
            p.box((0, s * .07, z), (DW - .3, .05, .78), "paint_grey", bevel=.025)
        for i in range(7):
            p.box((-.96 + i * .32, s * .1, 1.6), (.13, .012, .26), "paint_orange", bevel=0, rot=(0, 28, 0))
        p.box((0, s * .1, 2.3), (.5, .02, .1), "em_door", bevel=0)
    p.build(ao=.4)

    # luminaires
    p = Part("lamp_wall", uv=2)
    p.box((0, -.04, 0), (.34, .08, .5), "gunmetal", bevel=.02).cyl((0, -.08, 0), (0, -.13, 0), .12, "em_lamp", seg=16).ball((0, -.13, 0), (.12, .07, .12), "em_lamp", 14)
    for x in (-.07, .07):
        p.tube([(x, -.07, -.17), (x, -.22, -.1), (x, -.23, .1), (x, -.07, .17)], .009, "gunmetal", 6)
    p.tube([(-.16, -.15, 0), (0, -.23, 0), (.16, -.15, 0)], .009, "gunmetal", 6)
    p.build(ao=.2)
    p = Part("crystal", uv=1)
    rng = random.Random(3)
    p.rock((0, 0, 0), (.5, .5, .2), "rock", 3, sub=3)
    for i in range(9):
        a, l = rng.uniform(0, 6.28), rng.uniform(.35, 1.1)
        d = Vector((cos(a) * rng.uniform(.1, .5), sin(a) * rng.uniform(.1, .5), 1)).normalized()
        b = Vector((cos(a) * .22, sin(a) * .22, 0))
        p.cyl(b, b + d * l, .07 + l * .05, "em_bio", r2=.09, seg=6).cyl(b + d * l, b + d * (l + .16), .09, "em_bio", r2=.005, seg=6)
    p.build(ao=.4, angle=20)

    # coffre
    p = Part("chest")
    p.box((0, 0, .3), (1.2, .7, .56), "gunmetal", bevel=.04)
    for x in (-.45, .45):
        p.box((x, 0, .3), (.1, .75, .6), "paint_orange", bevel=.02)
    p.box((0, 0, .57), (1.08, .58, .02), "em_amber", bevel=0)
    for x in (-.62, .62):
        p.tube([(x, -.15, .35), (x * 1.08, -.12, .4), (x * 1.08, .12, .4), (x, .15, .35)], .018, "gunmetal", 6)
    p.build(ao=.4, dummies=[((0, 0, -.05), (3, 3, .1))])
    p = Part("chest_lid")  # pivot : arête arrière
    p.box((0, -.35, .1), (1.24, .74, .18), "gunmetal", bevel=.05)
    for x in (-.45, .45):
        p.box((x, -.35, .1), (.1, .78, .22), "paint_orange", bevel=.02)
    p.box((0, -.73, .06), (.2, .05, .16), "em_door", bevel=.01)
    p.build(ao=.3)

    # mobilier
    p = Part("crate")
    p.box((0, 0, .5), (.94, .94, .94), "wood", bevel=.01)
    for x in (-.45, .45):
        for y in (-.45, .45):
            p.box((x, y, .5), (.12, .12, 1), "wood", bevel=.012)
        for z in (.06, .94):
            p.box((x, 0, z), (.11, .8, .11), "wood", bevel=.012).box((0, x, z), (.8, .11, .11), "wood", bevel=.012)
    p.build(ao=.4, dummies=[((0, 0, -.05), (3, 3, .1))])
    p = Part("barrel")
    p.cyl((0, 0, 0), (0, 0, 1), .34, "paint_orange", seg=24, bevel=.025)
    for z in (.33, .66):
        p.ring((0, 0, z), (0, 0, 1), .34, .025, "rust", 24, 6)
    p.build(ao=.4, dummies=[((0, 0, -.05), (3, 3, .1))])
    p = Part("console")
    p.box((0, 0, .45), (1.8, .6, .9), "gunmetal", bevel=.04).box((0, -.12, 1.0), (1.8, .5, .08), "rubber", bevel=.02, rot=(18, 0, 0))
    p.box((0, .2, 1.45), (1.7, .1, .7), "gunmetal", bevel=.03)
    for x in (-.42, .42):
        p.box((x, .14, 1.45), (.72, .02, .5), "em_screen", bevel=0)
    for i in range(12):
        p.box((-.75 + i * .136, -.16, 1.045 - .0), (.07, .07, .04), ("em_amber", "gunmetal", "em_red")[i % 3], bevel=.005, rot=(18, 0, 0))
    p.build(ao=.5, dummies=[((0, 0, -.05), (3, 3, .1))])
    p = Part("o2_vent")
    p.cyl((0, 0, 0), (0, 0, .22), .5, "gunmetal", r2=.4, seg=24, bevel=.03).cyl((0, 0, .2), (0, 0, .235), .3, "em_cyan", seg=24)
    for i in range(5):
        p.box((-.24 + i * .12, 0, .25), (.03, .7, .03), "gunmetal", bevel=.005)
    p.build(ao=.3)
    # réacteur final
    p = Part("reactor")
    p.cyl((0, 0, 0), (0, 0, .4), 1.8, "gunmetal", r2=1.6, seg=36, bevel=.05).cyl((0, 0, 4.4), (0, 0, 5), 1.3, "gunmetal", r2=1.7, seg=36, bevel=.05)
    p.cyl((0, 0, .4), (0, 0, 4.4), .55, "em_core", seg=28)
    for z in (.5, 1.3, 2.1, 2.9, 3.7, 4.35):
        p.ring((0, 0, z), (0, 0, 1), .72, .1, "gunmetal", 32, 8)
    for i in range(6):
        a = i / 6 * 2 * pi
        c, s = cos(a), sin(a)
        p.tube([(c * 1.45, s * 1.45, .3), (c * 1.3, s * 1.3, 1.6), (c * 1.0, s * 1.0, 2.5), (c * 1.3, s * 1.3, 3.5), (c * 1.45, s * 1.45, 4.7)], .1, "paint_white", 10)
        p.box((c * 1.5, s * 1.5, .55), (.3, .3, .4), "paint_orange", bevel=.04, rot=(0, 0, math.degrees(a)))
    p.build(ao=.8)
    export("dungeon")


# ============================================================ CRÉATURES
def fin(p, pts, m, th=.02):
    p.loft([[(x - th / 2, y, z) for x, y, z in pts], [(x + th / 2, y, z) for x, y, z in pts]], m, close=True, caps=True)


def creatures():
    # baudroie abyssale : corps (tête en +Y), mâchoire, queue
    p = Part("angler_body")
    for i in range(13):
        t = i / 12
        y = .75 - t * 1.6
        r = .52 * sin(min(1, t * 1.25 + .28) * pi * .62) * (1 - t * .55)
        p.ball((0, y, .05 + .06 * sin(t * 3)), (r * .82, .2, r), "skin", 18)
    for s in (-1, 1):
        p.ball((s * .28, .58, .32), (.13, .17, .13), "skin", 12)
    p.build(remesh=.035, decimate=.6, angle=70, ao=.4, noise_amp=.035, noise_freq=5)
    p = Part("angler_detail")
    rng = random.Random(1)
    for s in (-1, 1):
        p.ball((s * .35, .68, .33), .065, "em_eye", 12)
        fin(p, [(s * .42, .1, -.1), (s * .45, -.25, .1), (s * .8, -.55, -.05), (s * .75, -.35, -.3)], "skin")
        for i in range(7):
            p.cyl((s * (.06 + i * .05), .86 - i * .035, .06), (s * (.06 + i * .05), .9 - i * .03, -.12 - rng.random() * .12), .018, "tooth", r2=.002, seg=6)
    p.tube([(0, .45, .52), (0, .6, .85), (0, .9, 1.0), (0, 1.15, .85)], .022, "skin", 8, r_end=.01)
    p.ball((0, 1.17, .78), .075, "em_bio", 12)
    for i in range(6):
        p.cyl((0, .25 - i * .16, .5 - i * .035), (0, .1 - i * .17, .82 - i * .06), .025, "tooth", r2=.004, seg=6)
    for i in range(8):
        p.ball((.36 - i * .02, .2 - i * .12, -.05 + .05 * sin(i)), .018, "em_bio", 6).ball((-.36 + i * .02, .2 - i * .12, -.05 + .05 * sin(i)), .018, "em_bio", 6)
    p.build(ao=.2)
    p = Part("angler_jaw")  # pivot (0,.35,-.1)
    for i in range(6):
        a = (i / 5 - .5) * 2.4
        p.ball((sin(a) * .3, .12 + cos(a) * .4, -.12), (.13, .13, .1), "skin", 12)
    p.ball((0, .15, -.18), (.3, .38, .1), "skin", 14)
    p.build(remesh=.03, decimate=.6, angle=70, ao=.3)
    p = Part("angler_teeth")
    for i in range(11):
        a = (i / 10 - .5) * 2.2
        p.cyl((sin(a) * .33, .13 + cos(a) * .43, -.07), (sin(a) * .34, .15 + cos(a) * .44, .12 + .1 * (i % 2)), .02, "tooth", r2=.002, seg=6)
    p.build(ao=0)
    p = Part("angler_tail")  # pivot (0,-.8,0)
    p.tube([(0, .12, .03), (0, -.15, .02), (0, -.4, 0), (0, -.6, 0)], .2, "skin", 12, r_end=.05)
    fin(p, [(0, -.45, 0), (0, -.7, .42), (0, -1.05, .5), (0, -.85, 0), (0, -1.0, -.42), (0, -.68, -.32)], "skin", .03)
    p.build(ao=.3)

    # rampant (crabe abyssal) : corps + patte
    p = Part("crawler_body")
    p.ball((0, 0, .0), (.55, .48, .24), "skin", 20).ball((0, .3, -.02), (.3, .3, .16), "skin", 14).ball((0, -.15, .12), (.42, .38, .2), "skin", 16)
    for i in range(7):
        a = i / 7 * 2 * pi
        p.ball((cos(a) * .32, sin(a) * .28, .2), .09, "skin", 8)
    p.build(remesh=.035, decimate=.6, angle=60, ao=.3, noise_amp=.04, noise_freq=6)
    p = Part("crawler_detail")
    for s in (-1, 1):
        for y, z in ((.5, .12), (.46, .2), (.42, .04)):
            p.ball((s * (.09 + z * .4), y + .05, z), .035, "em_eye", 10)
        p.tube([(s * .3, .4, -.05), (s * .5, .72, 0), (s * .34, .98, -.02)], .075, "skin", 10, r_end=.07)
        p.cyl((s * .34, .95, .03), (s * .14, 1.32, .04), .06, "tooth", r2=.008, seg=8).cyl((s * .36, .95, -.05), (s * .2, 1.24, -.1), .045, "tooth", r2=.008, seg=8)
    for i in range(6):
        a = i / 6 * 2 * pi
        p.cyl((cos(a) * .28, sin(a) * .24 - .08, .22), (cos(a) * .38, sin(a) * .34 - .1, .5), .045, "tooth", r2=.004, seg=6)
    p.build(ao=.2)
    p = Part("crawler_leg")  # vers +X
    p.tube([(0, 0, 0), (.25, 0, .25), (.55, 0, .32)], .07, "skin", 10, r_end=.055)
    p.ball((.55, 0, .32), .075, "skin", 10).tube([(.55, 0, .32), (.8, 0, .02), (.95, 0, -.45)], .055, "skin", 10, r_end=.012)
    p.build(ao=.2)

    # drone corrompu
    p = Part("drone_body", uv=1.5)
    p.ball((0, 0, 0), .34, "gunmetal", 28).ball((0, .08, 0), (.29, .3, .29), "paint_white", 24)
    p.cyl((0, .28, 0), (0, .4, 0), .17, "gunmetal", r2=.15, seg=24, bevel=.02).ball((0, .36, 0), (.11, .07, .11), "em_eye", 16)
    p.box((0, -.05, .33), (.2, .36, .1), "gunmetal", bevel=.03).cyl((.05, -.1, .36), (.07, -.2, .75), .008, "gunmetal", seg=5)
    for s in (-1, 1):
        p.box((s * .36, .02, -.08), (.12, .3, .16), "rust", bevel=.03).cyl((s * .36, .1, -.1), (s * .36, .5, -.1), .035, "gunmetal", seg=12).cyl((s * .36, .49, -.1), (s * .36, .505, -.1), .025, "em_eye", seg=10)
    for i in range(3):
        a = i / 3 * 2 * pi
        p.tube([(cos(a) * .15, sin(a) * .15, -.28), (cos(a) * .22, sin(a) * .22, -.45), (cos(a) * .14, sin(a) * .14, -.66)], .025, "rubber", 6, r_end=.006)
    p.build(ao=.3)
    p = Part("drone_ring", uv=1.5)
    p.ring((0, 0, 0), (0, 0, 1), .52, .035, "gunmetal", 40, 8)
    for i in range(6):
        a = i / 6 * 2 * pi
        p.box((cos(a) * .52, sin(a) * .52, 0), (.13, .16, .12), "paint_orange", bevel=.02, rot=(0, 0, math.degrees(a))).box((cos(a) * .59, sin(a) * .59, 0), (.01, .09, .04), "em_eye", bevel=0, rot=(0, 0, math.degrees(a)))
    p.build(ao=.2)

    # boss : sentinelle
    p = Part("sentinel_body")
    p.ball((0, 0, 0), .95, "gunmetal", 36)
    for i in range(8):
        a = i / 8 * 2 * pi
        c, s = cos(a), sin(a)
        p.box((c * .72, .1, s * .72), (.5, 1.1, .16), "paint_white", bevel=.05, rot=(0, -math.degrees(a) + 90, 0))
    p.cyl((0, .7, 0), (0, 1.08, 0), .5, "gunmetal", r2=.42, seg=32, bevel=.04).ball((0, 1.0, 0), (.34, .2, .34), "em_eye", 24)
    p.ring((0, 1.06, 0), (0, 1, 0), .44, .05, "rust", 32)
    for s in (-1, 1):
        p.box((s * 1.15, 0, 0), (.5, .7, .6), "rust", bevel=.06)
        for z in (-.15, .15):
            p.cyl((s * 1.2, .3, z), (s * 1.2, 1.25, z), .09, "gunmetal", seg=16, bevel=.01).cyl((s * 1.2, 1.24, z), (s * 1.2, 1.26, z), .065, "em_eye", seg=14)
    for i in range(5):
        a = i / 5 * 2 * pi
        p.tube([(cos(a) * .4, sin(a) * .4 - .2, -.8), (cos(a) * .7, sin(a) * .7 - .2, -1.3), (cos(a) * .4, sin(a) * .4 - .2, -1.9)], .07, "rubber", 8, r_end=.015)
    p.build(ao=.8)
    p = Part("sentinel_ring")
    p.ring((0, 0, 0), (0, 0, 1), 1.75, .08, "gunmetal", 56, 8)
    for i in range(10):
        a = i / 10 * 2 * pi
        p.box((cos(a) * 1.75, sin(a) * 1.75, 0), (.3, .4, .26), "paint_orange", bevel=.04, rot=(0, 0, math.degrees(a))).box((cos(a) * 1.91, sin(a) * 1.91, 0), (.02, .2, .1), "em_eye", bevel=0, rot=(0, 0, math.degrees(a)))
    p.build(ao=.5)

    # poisson (banc)
    p = Part("fish")
    # corps fuselé, ventre plus rond que le dos ; la peau est peinte par src/world/fish.ts (même repère)
    rows = []
    for i in range(19):
        t = i / 18
        r = .118 * max(.02, sin(pi * min(1, t * .9 + .045))) ** .72
        rows.append([(cos(a / 16 * 2 * pi) * r * .46, .3 - t * .6, sin(a / 16 * 2 * pi) * r * (1 if a <= 8 else 1.12)) for a in range(16)])
    p.loft(rows, "fish", close=True, caps=True)
    fin(p, [(0, -.265, .016), (0, -.35, .07), (0, -.47, .15), (0, -.425, .05), (0, -.4, 0), (0, -.425, -.05), (0, -.47, -.15), (0, -.35, -.07), (0, -.265, -.016)], "fish", .008)
    fin(p, [(0, .1, .095), (0, .03, .175), (0, -.03, .165), (0, -.1, .125), (0, -.15, .075)], "fish", .007)
    fin(p, [(0, -.17, .065), (0, -.2, .1), (0, -.235, .04)], "fish", .006)
    fin(p, [(0, -.08, -.115), (0, -.15, -.165), (0, -.2, -.1), (0, -.225, -.045)], "fish", .006)
    fin(p, [(0, .08, -.115), (0, .02, -.17), (0, .01, -.12)], "fish", .006)
    for sx in (-1, 1):  # nageoires pectorales, écartées du corps
        p.loft([[(sx * .047, .13, -.03), (sx * .1, .02, -.075), (sx * .095, 0, -.05), (sx * .047, .1, -.012)], [(sx * .047, .13, -.036), (sx * .1, .02, -.081), (sx * .095, 0, -.056), (sx * .047, .1, -.018)]], "fish", close=True, caps=True)
    p.build(ao=0, angle=70)
    export("creatures")


# ============================================================ DÉCORS & DÉBRIS
def props():
    for i in range(3):
        p = Part(f"rock{i}")
        p.rock((0, 0, 0), ((1, 1.2, .8), (1.1, .8, 1.5), (1.5, 1.1, .6))[i], "rock", i + 1, amp=.55, sub=4)
        p.build(ao=1, angle=50)
    rng = random.Random(8)
    p = Part("coral0")  # branchu
    def branch(a, d, l, r, n):
        b = a + d * l
        p.tube([a, a + d * l * .5 + Vector((rng.uniform(-.03, .03), rng.uniform(-.03, .03), 0)), b], r, "coral", 7, r_end=r * .75)
        if n == 0:
            p.ball(b, r * .85, "coral", 6)
            return
        for _ in range(2 + (n > 2)):
            branch(b, (d + Vector((rng.uniform(-.8, .8), rng.uniform(-.8, .8), rng.uniform(0, .5)))).normalized(), l * .78, r * .74, n - 1)
    branch(Vector((0, 0, -.1)), Vector((0, 0, 1)), .35, .075, 4)
    p.build(ao=.4, angle=60)
    p = Part("coral1")  # table
    p.cyl((0, 0, -.1), (0, 0, .5), .14, "coral", r2=.22, seg=12)
    p.rock((0, 0, .55), (.95, .85, .13), "coral", 4, amp=.5, sub=4, freq=2)
    p.build(ao=.5, angle=60)
    p = Part("coral2")  # tubes
    for i in range(11):
        a, r = rng.uniform(0, 6.28), rng.uniform(0, .32)
        h = rng.uniform(.35, 1.0)
        b = Vector((cos(a) * r, sin(a) * r, -.1))
        t = b + Vector((cos(a) * r * .6, sin(a) * r * .6, h))
        p.cyl(b, t, .06, "coral", r2=.09, seg=10).cyl(t, t + (t - b).normalized() * .004, .065, "em_bio", seg=10)
    p.build(ao=.4, angle=60)
    p = Part("kelp")  # ruban 6 m, animé au vertex shader
    for k in range(4):
        a0 = k * 1.7
        cx, cy = cos(a0) * .25, sin(a0) * .25
        rows = []
        for i in range(17):
            t = i / 16
            w = .13 * sin(pi * min(1, t * .93 + .05)) + .015
            a = a0 + t * 3.2
            q = Vector((cx + sin(t * 5 + k) * .16, cy + cos(t * 4 + k) * .16, t * (6 - k * .8)))
            rows.append([tuple(q + Vector((cos(a) * w, sin(a) * w, 0))), tuple(q + Vector((-sin(a) * .025, cos(a) * .025, 0))), tuple(q - Vector((cos(a) * w, sin(a) * w, 0)))])
        p.loft(rows, "kelp")
    p.build(ao=0, angle=80)

    # débris flottants / objets de butin
    p = Part("d_scrap")
    p.box((0, 0, 0), (.8, .5, .04), "rust", bevel=.005, rot=(8, 4, 10)).box((.1, .1, .1), (.5, .35, .03), "paint_white", bevel=.005, rot=(-14, 20, 50))
    p.tube([(-.4, -.2, .05), (0, 0, .16), (.35, .3, .06)], .035, "rust", 8).ring((-.15, .15, .1), (.3, .2, 1), .14, .03, "gunmetal", 16, 6)
    p.build(ao=.3)
    p = Part("d_plastic")
    p.cyl((0, -.3, 0), (0, .25, 0), .15, "paint_teal", seg=16, bevel=.04).cyl((0, .25, 0), (0, .33, 0), .05, "paint_white", seg=12)
    p.box((.3, 0, 0), (.24, .4, .3), "paint_yellow", bevel=.04).tube([(.3, -.1, .15), (.3, -.05, .24), (.3, .1, .24), (.3, .14, .15)], .025, "paint_yellow", 8)
    p.build(ao=.3)
    p = Part("d_gear")
    p.cyl((0, 0, -.05), (0, 0, .05), .2, "gunmetal", seg=24, bevel=.01).cyl((0, 0, -.09), (0, 0, .09), .07, "rust", seg=14)
    for i in range(12):
        a = i / 12 * 2 * pi
        p.box((cos(a) * .22, sin(a) * .22, 0), (.07, .05, .09), "gunmetal", bevel=.006, rot=(0, 0, math.degrees(a)))
    p.build(ao=.2)
    p = Part("d_ingot")
    p.loft([[(-.2, -.1, 0), (.2, -.1, 0), (.2, .1, 0), (-.2, .1, 0)], [(-.16, -.065, .1), (.16, -.065, .1), (.16, .065, .1), (-.16, .065, .1)]], "blade", close=True, caps=True)
    p.build(ao=.1)
    p = Part("d_relic", uv=2)
    p.loft([[(cos(a / 16 * 2 * pi) * r, sin(a / 16 * 2 * pi) * r, z) for a in range(16)] for r, z in ((.1, 0), (.13, .03), (.06, .08), (.17, .22), (.19, .32), (.12, .43), (.09, .46), (.12, .5))], "gold", close=True, caps=True)
    p.ring((0, 0, .3), (0, 0, 1), .19, .012, "em_bio", 20, 6)
    p.build(ao=.2)
    p = Part("d_core", uv=2)
    p.ball((0, 0, .2), .13, "em_core", 20)
    for i in range(3):
        a = i / 3 * pi
        p.ring((0, 0, .2), (cos(a), sin(a), .3), .19, .016, "gunmetal", 28, 6)
    p.build(ao=0)
    p = Part("d_med", uv=2)
    p.box((0, 0, .12), (.34, .24, .2), "paint_white", bevel=.03).box((0, 0, .225), (.14, .045, .01), "em_red", bevel=0).box((0, 0, .225), (.045, .14, .01), "em_red", bevel=0)
    p.build(ao=.1)
    p = Part("d_circuit", uv=2)
    p.box((0, 0, .03), (.34, .24, .02), "paint_teal", bevel=.003)
    for x, y, s in ((-.08, .04, .08), (.08, -.04, .06), (.1, .06, .04), (-.1, -.07, .04)):
        p.box((x, y, .05), (s, s, .025), "gunmetal", bevel=.003)
    p.box((0, -.09, .045), (.2, .01, .006), "em_green", bevel=0)
    p.build(ao=.05)
    p = Part("hook", uv=2)  # grappin du treuil
    p.cyl((0, 0, .05), (0, 0, .4), .035, "gunmetal", seg=10).ring((0, 0, .45), (1, 0, 0), .05, .015, "gunmetal", 14, 6)
    for i in range(4):
        a = i / 4 * 2 * pi
        p.tube([(cos(a) * r, sin(a) * r, z) for r, z in ((.02, .08), (.12, 0), (.2, .06), (.22, .18))], .02, "gunmetal", 7, r_end=.004)
    p.build(ao=.1)
    p = Part("palm")
    tr = [(.0, 0, -.5), (.1, 0, 1), (.35, 0, 2.6), (.8, 0, 4.2), (1.3, 0, 5.4)]
    p.tube(tr, .19, "wood", 10, r_end=.11)
    for i in range(11):
        a = i / 11 * 2 * pi + .2 * (i % 2)
        dr = 1 if i % 2 else .75
        rows = []
        for k in range(9):
            t = k / 8
            q = Vector((1.3 + cos(a) * t * 2.5, sin(a) * t * 2.5, 5.4 + .7 * sin(t * 2.2) - t * t * 2.2 * dr))
            w = .34 * sin(pi * min(1, t * .85 + .12))
            sd = Vector((-sin(a), cos(a), 0)) * w
            rows.append([tuple(q + sd - Vector((0, 0, w * .5))), tuple(q), tuple(q - sd - Vector((0, 0, w * .5)))])
        p.loft(rows, "leaf")
    p.build(ao=1.2, angle=60)
    export("props")


# ============================================================ SITES EXTÉRIEURS
def sites():
    # épave : cargo brisé, 46 m
    p = Part("site_wreck")
    L, W, H = 46, 9, 5
    T = [i / 30 for i in range(31)]
    for a, b, sh, tilt in ((0, 15, (0, -3, 0), 9), (17, 31, (4.5, 3, -.6), -17)):
        p.xf = Matrix.Translation(sh) @ Matrix.Rotation(math.radians(tilt), 4, "Y")
        secs = [hull_section(t, L, W, H, 21) for t in T[a:b]]
        rng = random.Random(a)
        jag = secs[-1] if a == 0 else secs[0]
        for k, q in enumerate(jag):
            jag[k] = (q[0], q[1] + rng.uniform(-1.2, 1.2), q[2])
        p.loft(secs, "rust", double=.12)
        dk = [[(-abs(s[0][0]) + .1, s[0][1], 3.6), (0, s[0][1], 3.65), (abs(s[0][0]) - .1, s[0][1], 3.6)] for s in secs[:-1] if abs(s[0][0]) > .2]
        p.loft(dk, "wood", double=.12)
        for s in secs[1:-1:2]:
            if abs(s[0][0]) > .4:
                p.tube([Vector(q) * .985 for q in s], .1, "rust", 6)
        for side in (0, -1):
            r = [Vector(s[side]) + Vector((0, 0, .9)) for s in secs[:-1]]
            p.tube(r, .04, "rust", 5)
            for q in r[::2]:
                p.cyl(q, q - Vector((0, 0, .95)), .035, "rust", seg=5)
        if a == 0:
            p.box((0, -14, 5.6), (6, 7, 4), "paint_white", bevel=.1).box((0, -13.4, 8.7), (5, 4.6, 2.4), "paint_white", bevel=.1)
            for i in range(5):
                p.box((-2 + i, -11.08, 9), (.7, .06, .8), "gunmetal", bevel=.05)
            p.cyl((0, -17, 7), (0, -17.8, 11.5), 1.0, "paint_orange", r2=.85, seg=24)
            p.cyl((0, -13, 9.5), (.6, -13, 15), .14, "rust", r2=.06)
        else:
            p.cyl((0, 9, 3.6), (0, 9, 11), .22, "rust", r2=.12).cyl((0, 9, 9.5), (0, 3, 7), .12, "rust")
            p.box((0, 5, 4.1), (4, 4, 1.0), "rust", bevel=.05)
    p.build(ao=4)

    # bunker englouti
    p = Part("site_bunker")
    rows = []
    for i in range(11):
        a = i / 10 * pi / 2
        R, z = 9 * cos(a), 5.2 * sin(a)
        rows.append([(cos(k / 40 * 2 * pi) * max(R, .01), sin(k / 40 * 2 * pi) * max(R, .01), z) for k in range(40)])
    p.loft(rows, "concrete", close=True)
    for i in range(8):
        a = i / 8 * 2 * pi + pi / 8
        p.box((cos(a) * 8.4, sin(a) * 8.4, 1.4), (2.2, 1.2, 4), "concrete", bevel=.12, rot=(0, 0, math.degrees(a)))
    p.box((0, -9, 2), (5.4, 5, 4.6), "concrete", bevel=.15).box((0, -9.5, 4.45), (6, 6, .5), "concrete", bevel=.1)
    for x in (-3.4, 3.4):
        p.box((x, -13, 1.2), (.7, 6, 3.4), "concrete", bevel=.1, rot=(0, 0, 0))
    p.cyl((3, 2, 4), (3, 2, 7.5), .5, "rust", seg=18).cyl((-3.5, 1, 3.6), (-3.5, 1, 9), .12, "rust").ring((3, 2, 7.5), (0, 0, 1), .55, .1, "gunmetal", 20)
    p.ring((0, 0, 5.1), (0, 0, 1), 1.2, .14, "gunmetal", 28)
    for x in (-2.2, 2.2):
        p.box((x, -11.56, 3.7), (.5, .1, .24), "em_red", bevel=.02)
    p.build(ao=2.5)

    # temple abyssal : pyramide à degrés + colonnade
    p = Part("site_temple")
    for i in range(6):
        w = 24 - i * 3.6
        p.box((0, 0, i * 1.8 - .4), (w, w, 2.0), "temple", div=2)
    p.box((0, -9, 2.6), (7, 8, 5.6), "temple", div=1.5).box((0, -9.4, 5.8), (8.4, 9.4, .9), "temple", bevel=.12)
    for i in range(7):
        p.box((0, -14.6 - i * .8, .8 - i * .42), (6, .9, .8), "temple", bevel=.04)
    for i in range(6):
        for s in (-1, 1):
            y = -14 - i * 4
            h = (7, 6.6, 3.1, 7, 4.4, 1.8)[i] if s > 0 else (7, 7, 6.2, 2.4, 5.6, 3.6)[i]
            p.cyl((s * 6, y, -1.5), (s * 6, y, h), .8, "temple", r2=.66, seg=18).box((s * 6, y, -.3), (2.2, 2.2, .8), "temple", bevel=.08)
            for z in (1.2, 2.2):
                if z < h - .3:
                    p.ring((s * 6, y, z), (0, 0, 1), .79 - z * .012, .05, "em_bio", 24, 6)
    p.ball((0, 0, 11.4), .9, "em_bio", 20)
    for i in range(4):
        a = i / 4 * 2 * pi + pi / 4
        p.box((cos(a) * 1.6, sin(a) * 1.6, 11), (.6, .6, 3), "temple", bevel=.06, rot=(sin(a) * 14, -cos(a) * 14, 45))
    for i in range(6):
        p.ring((0, -13.42, 4.9), (0, 1, 0), .1 + i * .085, .015, "em_bio", 28, 5)
    p.build(ao=2.5)

    # sas d'entrée commun (face vers -Y)
    p = Part("hatch")
    p.box((0, .2, 1.6), (3.4, .5, 3.6), "gunmetal", bevel=.08)
    p.cyl((0, -.02, 1.6), (0, -.22, 1.6), 1.25, "rust", seg=36, bevel=.03).ring((0, -.2, 1.6), (0, 1, 0), 1.25, .1, "gunmetal", 36)
    for i in range(8):
        a = i / 8 * 2 * pi
        p.cyl((cos(a) * 1.02, -.2, 1.6 + sin(a) * 1.02), (cos(a) * 1.02, -.32, 1.6 + sin(a) * 1.02), .08, "gunmetal", seg=6)
    p.ring((0, -.42, 1.6), (0, 1, 0), .4, .04, "paint_yellow", 28).cyl((0, -.2, 1.6), (0, -.44, 1.6), .06, "gunmetal")
    for i in range(3):
        a = i / 3 * pi
        p.cyl((cos(a) * .4, -.42, 1.6 + sin(a) * .4), (-cos(a) * .4, -.42, 1.6 - sin(a) * .4), .025, "paint_yellow", seg=8)
    for x in (-1.45, 1.45):
        p.ball((x, -.1, 3.1), .13, "em_door", 12).box((x, -.07, 1.6), (.08, .03, 2.2), "em_door", bevel=0)
    p.build(ao=.8)
    export("sites")


# ============================================================ PALIERS : machines avancées, armes, matériaux, équipements
def spin(p, n, fn, axis="Z", off=0.0):
    for i in range(n):
        p.xf = Matrix.Rotation(off + i / n * 2 * pi, 4, axis)
        fn(i)
    p.xf = Matrix.Identity(4)


def gear():
    floor = [((0, 0, -.05), (3, 3, .1))]
    # --- assembleur : table, deux bras, dôme vitré ---
    p = Part("m_assembler")
    p.box((0, 0, .3), (1.8, 1.8, .56), "gunmetal", bevel=.05).box((0, 0, .62), (1.5, 1.5, .1), "paint_white", bevel=.03)
    p.cyl((0, 0, .66), (0, 0, .74), .42, "rubber", seg=28).ring((0, 0, .74), (0, 0, 1), .44, .025, "em_cyan", 32, 6)
    for s in (-1, 1):
        p.cyl((s * .62, .3, .66), (s * .62, .3, .9), .15, "paint_orange", seg=20, bevel=.02)
        p.tube([(s * .62, .3, .9), (s * .66, .3, 1.3), (s * .5, .2, 1.6)], .07, "paint_orange", 10).ball((s * .5, .2, 1.6), .1, "gunmetal", 14)
        p.tube([(s * .5, .2, 1.6), (s * .25, .06, 1.35), (s * .14, .02, 1.12)], .045, "gunmetal", 10)
        for k in (-1, 1):
            p.box((s * .14 + k * .035, .02, 1.04), (.018, .04, .14), "gunmetal", bevel=.004)
        p.box((s * .91, 0, .4), (.02, 1.0, .08), "paint_yellow", bevel=0)
    p.box((0, .02, .84), (.2, .2, .16), "gunmetal", bevel=.02).box((0, .02, .93), (.1, .1, .03), "em_amber", bevel=0)
    p.box((0, -.86, .95), (.7, .08, .42), "gunmetal", bevel=.02, rot=(-18, 0, 0)).box((0, -.905, .96), (.58, .02, .3), "em_screen", bevel=0, rot=(-18, 0, 0))
    p.build(ao=.6, dummies=floor)
    # --- foreuse : trépied + tige ---
    p = Part("m_drill")
    p.box((0, 0, .12), (1.8, 1.8, .22), "gunmetal", bevel=.04).cyl((0, 0, .2), (0, 0, .42), .42, "rust", seg=24, bevel=.03)
    for i in range(4):
        a = pi / 4 + i * pi / 2
        p.cyl((cos(a) * 1.05, sin(a) * 1.05, .2), (cos(a) * .2, sin(a) * .2, 2.7), .06, "paint_yellow", seg=10)
        b = a + pi / 2
        for t in (.35, .65):
            q = lambda u: Vector((cos(u) * (1.05 - .85 * t), sin(u) * (1.05 - .85 * t), .2 + 2.5 * t))
            p.cyl(q(a), q(b), .03, "paint_yellow", seg=8)
    p.box((0, 0, 2.72), (.56, .56, .2), "gunmetal", bevel=.03).cyl((0, 0, 1.75), (0, 0, 2.2), .24, "paint_orange", seg=20, bevel=.03)
    p.box((.7, -.7, .5), (.34, .3, .6), "gunmetal", bevel=.03).box((.7, -.86, .6), (.22, .02, .18), "em_green", bevel=0)
    p.build(ao=.7, dummies=floor)
    p = Part("m_drill_bit", uv=2)
    p.cyl((0, 0, -.2), (0, 0, 1.8), .07, "gunmetal", seg=14)
    p.tube([(cos(i * .7) * .13, sin(i * .7) * .13, -.2 + i * .06) for i in range(32)], .03, "blade", 6)
    p.build(ao=.2)
    # --- ferme aquacole : bassin vitré ---
    p = Part("m_farm")
    p.box((0, 0, .16), (1.8, 1.8, .3), "gunmetal", bevel=.04)
    for x in (-.82, .82):
        for y in (-.82, .82):
            p.box((x, y, .85), (.1, .1, 1.1), "paint_teal", bevel=.015)
    p.box((0, 0, 1.44), (1.8, 1.8, .1), "paint_teal", bevel=.03).box((0, 0, 1.37), (1.3, .12, .05), "em_white", bevel=0).box((0, 0, .34), (1.5, 1.5, .06), "coral", bevel=.01)
    r = random.Random(3)
    for i in range(16):
        x, y = r.uniform(-.6, .6), r.uniform(-.6, .6)
        p.tube([(x, y, .34), (x + r.uniform(-.1, .1), y, .7), (x + r.uniform(-.15, .15), y + r.uniform(-.1, .1), r.uniform(.9, 1.25))], .035, "leaf", 6, r_end=.008)
    p.cyl((-.6, .6, 1.48), (-.6, .6, 1.8), .14, "gunmetal", seg=16, bevel=.02).tube([(-.6, .6, 1.75), (-.2, .7, 1.9), (.4, .6, 1.7), (.6, .6, 1.45)], .04, "rubber", 8)
    for x, y, sx, sy in ((0, .83, 1.5, .02), (0, -.83, 1.5, .02), (.83, 0, .02, 1.5), (-.83, 0, .02, 1.5)):
        p.box((x, y, .86), (sx, sy, 1.0), "glass", bevel=0)
    p.build(ao=.5, dummies=floor)
    # --- station de réparation ---
    p = Part("m_repair")
    p.cyl((0, 0, 0), (0, 0, .3), .85, "gunmetal", r2=.72, seg=8, bevel=.03).cyl((0, 0, .3), (0, 0, 1.5), .2, "paint_white", r2=.14, seg=20)
    p.ring((0, 0, .6), (0, 0, 1), .3, .03, "em_green", 28, 6).ball((0, 0, 1.68), .22, "em_green", 18).ring((0, 0, 1.68), (0, 0, 1), .32, .035, "paint_white", 28, 8)
    spin(p, 3, lambda i: p.tube([(.2, 0, .9), (.55, 0, 1.15), (.72, 0, .85)], .045, "paint_orange", 9).box((.74, 0, .74), (.07, .14, .16), "gunmetal", bevel=.015))
    p.box((0, -.72, .32), (.3, .1, .3), "gunmetal", bevel=.02).box((0, -.775, .34), (.16, .01, .045), "em_red", bevel=0).box((0, -.775, .34), (.045, .01, .16), "em_red", bevel=0)
    p.build(ao=.6, dummies=floor)
    # --- canon à rail ---
    p = Part("m_railgun")
    p.cyl((0, 0, 0), (0, 0, .4), .92, "gunmetal", r2=.78, seg=8, bevel=.03).cyl((0, 0, .4), (0, 0, 1.0), .46, "paint_navy", r2=.36, seg=24, bevel=.02).ring((0, 0, .72), (0, 0, 1), .45, .03, "em_cyan", 32, 6)
    spin(p, 4, lambda i: p.box((.72, 0, .42), (.3, .18, .24), "paint_navy", bevel=.03), off=pi / 4)
    p.build(ao=.5, dummies=floor)
    p = Part("m_railgun_head", uv=1.5)
    p.box((0, -.15, .28), (.7, .9, .5), "paint_navy", bevel=.09).box((0, -.62, .28), (.5, .2, .36), "gunmetal", bevel=.04)
    for z in (.14, .42):
        p.box((0, .95, z), (.18, 1.5, .08), "gunmetal", bevel=.02)
    for i in range(6):
        p.box((0, .4 + i * .22, .28), (.24, .06, .4), "gunmetal", bevel=.015).box((0, .51 + i * .22, .28), (.07, .1, .16), "em_cyan", bevel=0)
    for s in (-1, 1):
        p.box((s * .4, -.1, .2), (.12, .5, .5), "gunmetal", bevel=.03)
    p.box((0, .31, .58), (.2, .06, .1), "em_red", bevel=.01)
    p.build(ao=.35)
    # --- relais logistique : entonnoir + portique lumineux ---
    p = Part("m_hub")
    p.box((0, 0, .22), (1.8, 1.8, .42), "gunmetal", bevel=.05).box((0, 0, .45), (1.2, 1.2, .06), "rubber", bevel=.01)
    for x in (-.74, .74):
        p.box((x, 0, 1.1), (.18, .5, 1.4), "paint_navy", bevel=.04).box((x * .87, 0, 1.1), (.02, .24, 1.1), "em_cyan", bevel=0)
    p.box((0, 0, 1.84), (1.66, .6, .2), "paint_navy", bevel=.05).cyl((0, 0, 1.94), (0, 0, 2.5), .035, "gunmetal", seg=8).ball((0, 0, 2.52), .07, "em_amber", 12)
    p.ring((0, 0, 2.2), (0, 0, 1), .2, .018, "gunmetal", 20, 6).ring((0, 0, .5), (0, 0, 1), .42, .03, "em_cyan", 32, 6)
    p.build(ao=.6, dummies=floor)
    # --- réacteur à fusion ---
    p = Part("m_fusion")
    p.cyl((0, 0, 0), (0, 0, .34), .94, "gunmetal", seg=10, bevel=.04).ring((0, 0, .95), (0, 0, 1), .58, .24, "paint_white", 36, 14).ball((0, 0, .95), .3, "em_core", 20)
    spin(p, 8, lambda i: p.ring((.58, 0, .95), (0, 1, 0), .27, .035, "gunmetal", 20, 6))
    p.cyl((0, 0, .3), (0, 0, .7), .2, "gunmetal", seg=16).cyl((0, 0, 1.25), (0, 0, 1.7), .16, "gunmetal", r2=.28, seg=16, bevel=.02).cyl((0, 0, 1.7), (0, 0, 1.73), .22, "em_core", seg=18)
    spin(p, 4, lambda i: p.box((.8, 0, .5), (.12, .2, .7), "paint_orange", bevel=.02), off=pi / 4)
    p.build(ao=.6, dummies=floor)

    # --- canon à dispersion ---
    p = Part("scatter_gun", uv=2.5)
    for s in (-1, 1):
        p.cyl((s * .021, -.04, .078), (s * .021, .4, .078), .019, "gunmetal", seg=20, bevel=.003).cyl((s * .021, .4, .078), (s * .021, .401, .078), .014, "rubber", seg=16)
    p.box((0, .37, .078), (.094, .03, .05), "paint_orange", bevel=.008).box((0, -.08, .066), (.07, .2, .085), "gunmetal", bevel=.014)
    p.box((0, .17, .036), (.066, .2, .044), "wood", bevel=.014)
    for i in range(6):
        p.box((0, .1 + i * .028, .013), (.05, .008, .006), "rubber", bevel=.001)
    p.box((0, -.12, -.035), (.034, .046, .13), "rubber", bevel=.012, rot=(-12, 0, 0)).box((0, -.065, -.005), (.01, .07, .008), "gunmetal", bevel=.002)
    p.box((0, -.075, .012), (.007, .01, .03), "paint_orange", bevel=.002, rot=(15, 0, 0)).box((0, -.27, .045), (.04, .22, .07), "wood", bevel=.018, rot=(6, 0, 0)).box((0, -.385, .032), (.044, .02, .1), "rubber", bevel=.008)
    for i in range(4):
        p.cyl((.04, -.14 + i * .034, .05), (.04, -.14 + i * .034, .098), .011, "paint_yellow", seg=12)
    p.box((0, -.02, .114), (.02, .1, .01), "gunmetal", bevel=.002).ball((0, .37, .11), .005, "em_amber", 8)
    p.build(ao=.08)
    p = Part("shell", uv=3)
    p.cyl((0, 0, -.045), (0, 0, .03), .018, "paint_yellow", seg=18, bevel=.002).cyl((0, 0, -.055), (0, 0, -.035), .0195, "gold", seg=18, bevel=.002).cyl((0, 0, .03), (0, 0, .036), .015, "gunmetal", seg=18)
    p.build(ao=.03)
    # --- lance-torpilles ---
    p = Part("torpedo_gun", uv=2)
    p.cyl((0, -.3, .09), (0, .4, .09), .055, "paint_navy", seg=28, bevel=.006).cyl((0, .4, .09), (0, .44, .09), .062, "gunmetal", r2=.066, seg=28, bevel=.005).cyl((0, .438, .09), (0, .441, .09), .05, "rubber", seg=24)
    for y in (-.22, -.02, .2, .32):
        p.ring((0, y, .09), (0, 1, 0), .056, .006, "gunmetal", 28, 6)
    p.ring((0, .26, .09), (0, 1, 0), .057, .005, "em_amber", 28, 6).cyl((0, -.36, .09), (0, -.3, .09), .066, "gunmetal", r2=.055, seg=24)
    p.box((0, -.12, -.035), (.034, .046, .13), "rubber", bevel=.012, rot=(-12, 0, 0)).box((0, -.09, .03), (.04, .16, .03), "gunmetal", bevel=.006).box((0, -.075, .008), (.007, .01, .03), "paint_orange", bevel=.002, rot=(15, 0, 0))
    p.box((0, .17, .02), (.036, .1, .05), "rubber", bevel=.012).box((-.05, -.02, .165), (.02, .1, .03), "gunmetal", bevel=.005).box((0, .0, .156), (.03, .12, .014), "gunmetal", bevel=.003).ring((0, -.02, .178), (0, 1, 0), .018, .003, "gunmetal", 20, 6)
    p.build(ao=.1)
    p = Part("torp", uv=2.5)
    p.cyl((0, -.13, 0), (0, .1, 0), .034, "paint_orange", seg=20, bevel=.004).ball((0, .1, 0), (.034, .06, .034), "gunmetal", 16).ring((0, .07, 0), (0, 1, 0), .034, .004, "em_red", 20, 6).cyl((0, -.17, 0), (0, -.13, 0), .018, "gunmetal", r2=.034, seg=16)
    spin(p, 4, lambda i: p.box((0, -.15, .038), (.004, .06, .04), "gunmetal", bevel=.001), axis="Y")
    p.build(ao=.05)

    # --- matériaux ---
    p = Part("d_titanium", uv=2)
    p.rock((0, 0, .1), (.22, .18, .15), "rock", 5, amp=.6, sub=3)
    for i in range(7):
        a = i * 2.4
        d = Vector((cos(a) * .8, sin(a) * .8, 1)).normalized()
        c = Vector((cos(a) * .1, sin(a) * .09, .1))
        p.cyl(c, c + d * (.16 + .03 * (i % 3)), .04, "blade", r2=.022, seg=6)
    p.build(ao=.15)
    p = Part("d_alloy", uv=2)
    for x, z in ((-.13, 0), (.13, 0), (0, .1)):
        p.loft([[(x - .12, -.16, z), (x + .12, -.16, z), (x + .12, .16, z), (x - .12, .16, z)], [(x - .085, -.13, z + .09), (x + .085, -.13, z + .09), (x + .085, .13, z + .09), (x - .085, .13, z + .09)]], "paint_navy", close=True, caps=True)
        p.box((x, 0, z + .092), (.05, .2, .008), "em_core", bevel=0)
    p.build(ao=.12)
    p = Part("d_polymer", uv=2)
    for x, z in ((-.12, .1), (.12, .1), (0, .29)):
        p.cyl((x, -.2, z), (x, .2, z), .105, "paint_teal", seg=26, bevel=.008).cyl((x, -.203, z), (x, .203, z), .04, "rubber", seg=16).ring((x, -.12, z), (0, 1, 0), .105, .008, "paint_white", 26, 6).ring((x, .12, z), (0, 1, 0), .105, .008, "paint_white", 26, 6)
    p.build(ao=.12)
    p = Part("d_battery", uv=2)
    p.box((0, 0, .15), (.3, .2, .26), "paint_grey", bevel=.02).box((0, -.101, .15), (.2, .006, .16), "gunmetal", bevel=0)
    for i in range(4):
        p.box((-.066 + i * .044, -.106, .15), (.03, .006, .12), "em_green", bevel=0)
    for x in (-.08, .08):
        p.cyl((x, 0, .28), (x, 0, .33), .03, "gold", seg=14)
    p.box((0, 0, .27), (.31, .21, .03), "paint_yellow", bevel=.008)
    p.build(ao=.1)
    p = Part("d_servo", uv=2)
    p.cyl((0, -.14, .14), (0, .12, .14), .12, "paint_orange", seg=24, bevel=.015).cyl((0, .12, .14), (0, .17, .14), .08, "gunmetal", seg=20).cyl((0, .17, .14), (0, .28, .14), .03, "blade", seg=14)
    spin(p, 1, lambda i: None)
    for i in range(6):
        a = i / 6 * 2 * pi
        p.box((cos(a) * .12, -.02, .14 + sin(a) * .12), (.02, .2, .02), "gunmetal", bevel=.004)
    p.box((0, 0, .02), (.26, .2, .04), "gunmetal", bevel=.008).tube([(.08, -.14, .16), (.12, -.24, .12), (.05, -.28, .04)], .012, "em_red", 6)
    p.build(ao=.12)
    p = Part("d_data", uv=2)
    p.box((0, 0, .16), (.26, .05, .3), "gunmetal", bevel=.012).box((0, -.027, .19), (.2, .006, .18), "em_cyan", bevel=0)
    for i in range(3):
        p.box((-.04 + .02 * i, -.032, .14 + i * .05), (.11 - i * .02, .004, .014), "gunmetal", bevel=0)
    for i in range(6):
        p.box((-.09 + i * .036, 0, .0), (.022, .03, .04), "gold", bevel=0)
    p.build(ao=.06)

    # --- équipements ---
    p = Part("e_tank", uv=1.5)
    for s in (-1, 1):
        p.cyl((s * .13, 0, 0), (s * .13, 0, .55), .115, "paint_yellow", seg=24, bevel=.03).ball((s * .13, 0, .55), (.105, .105, .07), "paint_yellow", 20).cyl((s * .13, 0, .6), (s * .13, 0, .68), .03, "gunmetal", seg=12)
        p.ring((s * .13, 0, .72), (0, 1, 0), .04, .012, "rubber", 16, 6)
    for z in (.14, .42):
        p.box((0, 0, z), (.5, .25, .045), "gunmetal", bevel=.01)
    p.cyl((-.13, 0, .66), (.13, 0, .66), .02, "gunmetal", seg=10).tube([(0, 0, .66), (.1, -.14, .74), (.3, -.16, .6), (.32, -.14, .35)], .018, "rubber", 8).ball((.32, -.15, .32), .045, "gunmetal", 12)
    p.build(ao=.2)
    for nm, body, trim, vis in (("e_suit", "paint_navy", "paint_orange", "em_cyan"), ("e_suit2", "gunmetal", "gold", "em_core")):
        p = Part(nm, uv=1.5)
        p.ball((0, 0, .62), (.22, .23, .23), body, 28).ring((0, 0, .42), (0, 0, 1), .2, .035, trim, 32, 8)
        p.ball((0, -.1, .63), (.155, .155, .13), vis, 24).ring((0, -.19, .63), (0, 1, 0), .15, .02, trim, 28, 8)
        p.loft([[(cos(a / 24 * 2 * pi) * rx, sin(a / 24 * 2 * pi) * ry, z) for a in range(24)] for rx, ry, z in ((.3, .2, 0), (.34, .23, .15), (.36, .22, .3), (.2, .19, .42))], body, close=True, caps=True)
        for s in (-1, 1):
            p.ball((s * .36, 0, .27), (.13, .14, .14), trim, 18).cyl((s * .21, -.02, .64), (s * .27, -.02, .64), .06, trim, seg=16, bevel=.01)
        p.box((0, -.215, .2), (.22, .05, .14), "gunmetal", bevel=.015).box((0, -.243, .22), (.14, .006, .04), vis, bevel=0)
        p.build(ao=.2)
    p = Part("e_fins", uv=1.5)
    for s in (-1, 1):
        p.loft([[(s * .16 - w, y, z), (s * .16, y, z + .03), (s * .16 + w, y, z)] for w, y, z in ((.05, -.22, .1), (.07, -.05, .09), (.12, .15, .05), (.15, .35, .02), (.14, .42, .015))], "paint_teal", double=.014)
        p.ball((s * .16, -.2, .1), (.06, .13, .07), "rubber", 16).box((s * .16, .12, .085), (.02, .4, .02), "paint_orange", bevel=.004, rot=(-9, 0, 0))
    p.build(ao=.15)
    p = Part("e_armor", uv=1.5)
    p.loft([[(x * w, -.13 + .16 * abs(x) ** 2, z) for x in (-1, -.6, -.2, .2, .6, 1)] for w, z in ((.2, 0), (.26, .16), (.31, .34), (.3, .46), (.2, .54))], "paint_grey", double=.035)
    p.box((0, -.155, .3), (.2, .04, .16), "paint_orange", bevel=.012).box((0, -.178, .3), (.1, .006, .06), "em_amber", bevel=0)
    for s in (-1, 1):
        p.ball((s * .33, 0, .48), (.12, .13, .1), "paint_grey", 18).box((s * .15, -.12, .1), (.13, .05, .09), "gunmetal", bevel=.012)
    p.build(ao=.2)
    p = Part("e_chip", uv=2)
    p.box((0, 0, .06), (.36, .36, .05), "paint_navy", bevel=.01).box((0, 0, .1), (.2, .2, .05), "gunmetal", bevel=.012).box((0, 0, .128), (.1, .1, .01), "em_amber", bevel=0)
    for i in range(6):
        for s in (-1, 1):
            p.box((-.13 + i * .052, s * .195, .055), (.02, .05, .018), "gold", bevel=0).box((s * .195, -.13 + i * .052, .055), (.05, .02, .018), "gold", bevel=0)
    p.build(ao=.08)
    p = Part("e_engine", uv=1.5)
    p.box((0, 0, .62), (.3, .42, .28), "paint_orange", bevel=.07).box((0, 0, .45), (.26, .34, .08), "gunmetal", bevel=.02).box((0, 0, .27), (.1, .18, .32), "gunmetal", bevel=.03).cyl((0, -.14, .1), (0, .12, .1), .065, "gunmetal", r2=.05, seg=18, bevel=.01)
    for i in range(3):
        p.xf = Matrix.Translation((0, -.17, .1)) @ Matrix.Rotation(i / 3 * 2 * pi, 4, "Y")
        p.ball((0, 0, .1), (.05, .012, .09), "gold", 12, rot=(0, 0, 25))
    p.xf = Matrix.Identity(4)
    p.box((.152, 0, .64), (.006, .22, .05), "em_cyan", bevel=0)
    p.build(ao=.2)
    p = Part("e_line", uv=1.5)
    for s in (-1, 1):
        p.cyl((s * .2, 0, .24), (s * .16, 0, .24), .24, "paint_yellow", seg=28, bevel=.01)
    for i in range(11):
        p.ring((-.14 + i * .028, 0, .24), (1, 0, 0), .16, .016, "gunmetal", 28, 6)
    p.cyl((-.15, 0, .24), (.15, 0, .24), .15, "rubber", seg=24).tube([(.1, -.16, .24), (.12, -.25, .12), (.1, -.36, .03)], .014, "gunmetal", 7).ring((.1, -.4, .03), (0, 0, 1), .045, .013, "gunmetal", 16, 6)
    p.build(ao=.15)
    p = Part("e_tool", uv=2)
    p.cyl((0, -.2, .12), (0, .08, .12), .06, "paint_yellow", seg=20, bevel=.012).box((0, -.14, .02), (.05, .07, .16), "rubber", bevel=.015, rot=(-12, 0, 0)).cyl((0, .08, .12), (0, .13, .12), .045, "gunmetal", seg=18)
    p.cyl((0, .12, .12), (0, .36, .12), .055, "blade", r2=.004, seg=12).tube([(cos(i * .6) * (.058 - i * .0017), .13 + i * .0075, .12 + sin(i * .6) * (.058 - i * .0017)) for i in range(30)], .008, "gunmetal", 5)
    p.build(ao=.1)
    p = Part("e_key", uv=2)  # clé du Nexus
    p.ring((0, 0, .5), (0, 1, 0), .15, .03, "gold", 32, 10).ball((0, 0, .5), .08, "em_core", 18).cyl((0, 0, .36), (0, 0, 0), .028, "gold", seg=14)
    for z, w in ((.03, .14), (.1, .1), (.17, .13)):
        p.box((w / 2, 0, z), (w, .035, .04), "gold", bevel=.006)
    p.build(ao=.1)
    export("gear")


# ============================================================ ÉNERGIE
def bolt_sign(p, c, s=1.0, m="em_amber"):
    """Éclair en relief sur la face avant (-Y)."""
    x, y, z = c
    p.box((x + .025 * s, y, z + .06 * s), (.045 * s, .012, .13 * s), m, bevel=0, rot=(0, 20, 0))
    p.box((x, y, z), (.12 * s, .012, .035 * s), m, bevel=0)
    p.box((x - .025 * s, y, z - .06 * s), (.045 * s, .012, .13 * s), m, bevel=0, rot=(0, 20, 0))


def energy():
    floor = [((0, 0, -.05), (3, 3, .1))]
    # --- panneau solaire ---
    p = Part("m_solar")
    p.box((0, 0, .07), (1.5, 1.5, .14), "gunmetal", bevel=.03).cyl((0, 0, .1), (0, 0, .95), .1, "paint_white", r2=.08, seg=18).ball((0, 0, .98), .13, "gunmetal", 16)
    p.box((0, 0, 1.12), (1.86, 1.86, .06), "gunmetal", bevel=.02, rot=(-24, 0, 0))
    R = Matrix.Translation((0, 0, 1.12)) @ Matrix.Rotation(math.radians(-24), 4, "X")
    p.xf = R
    for i in range(3):
        for j in range(3):
            p.box((-.59 + i * .59, -.59 + j * .59, .045), (.55, .55, .03), "solar", bevel=.006)
            for k in (-1, 0, 1):
                p.box((-.59 + i * .59 + k * .14, -.59 + j * .59, .062), (.006, .52, .003), "blade", bevel=0)
    p.xf = Matrix.Identity(4)
    p.box((.55, -.5, .28), (.3, .3, .3), "paint_yellow", bevel=.03).tube([(.45, -.4, .4), (.2, -.2, .5), (.05, -.05, .8)], .025, "rubber", 8)
    bolt_sign(p, (.55, -.656, .28), .9, "em_green")
    p.build(ao=.6, dummies=floor)
    # --- éolienne ---
    p = Part("m_wind")
    p.cyl((0, 0, 0), (0, 0, .22), .8, "gunmetal", r2=.66, seg=8, bevel=.03).cyl((0, 0, .2), (0, 0, 3.7), .15, "paint_white", r2=.08, seg=24)
    for z in (1.3, 2.4):
        p.ring((0, 0, z), (0, 0, 1), .13, .018, "paint_orange", 24, 6)
    p.box((.4, -.4, .38), (.34, .3, .36), "gunmetal", bevel=.03)
    bolt_sign(p, (.4, -.556, .4), .9, "em_green")
    p.build(ao=.6, dummies=floor)
    p = Part("m_wind_rotor", uv=1.5)
    p.cyl((0, -.34, 0), (0, .3, 0), .12, "paint_white", r2=.09, seg=20, bevel=.02).ball((0, .34, 0), (.1, .14, .1), "paint_orange", 18).box((0, -.42, .1), (.02, .24, .26), "paint_orange", bevel=.006)
    for i in range(3):
        p.xf = Matrix.Rotation(i / 3 * 2 * pi, 4, "Y")
        p.loft([[(-w, .3 + t, z), (0, .3 + t + .03, z), (w * .7, .3, z)] for w, t, z in ((.05, 0, .08), (.13, .05, .35), (.1, .03, .9), (.03, 0, 1.4))], "paint_white", double=.016)
    p.xf = Matrix.Identity(4)
    p.build(ao=.2)
    # --- accumulateur ---
    p = Part("m_accu")
    p.box((0, 0, .1), (1.8, 1.8, .2), "gunmetal", bevel=.04)
    for x in (-.45, .45):
        for y in (-.42, .42):
            p.box((x, y, .8), (.78, .74, 1.2), "paint_navy", bevel=.05).box((x, y, 1.42), (.6, .56, .06), "rubber", bevel=.01)
            for k in (-.16, .16):
                p.cyl((x + k, y, 1.42), (x + k, y, 1.54), .05, "gold", seg=14)
    for x in (-.45, .45):
        for i in range(5):
            p.box((x, -.795, .42 + i * .18), (.44, .012, .1), "em_cyan", bevel=0)
    p.tube([(-.61, -.42, 1.52), (-.3, -.42, 1.66), (.29, -.42, 1.52)], .03, "coral", 8).tube([(-.29, .42, 1.52), (0, .42, 1.66), (.61, .42, 1.52)], .03, "coral", 8)
    p.box((0, 0, .8), (.1, 1.6, 1.3), "paint_yellow", bevel=.02)
    p.build(ao=.5, dummies=floor)
    # --- biogénérateur : cuve, brûleur, cheminée ---
    p = Part("m_bio")
    p.box((0, 0, .12), (1.8, 1.8, .24), "gunmetal", bevel=.04).cyl((-.3, .1, .24), (-.3, .1, 1.35), .5, "paint_teal", seg=28, bevel=.04).ball((-.3, .1, 1.35), (.5, .5, .22), "paint_teal", 24)
    p.cyl((-.3, -.38, .8), (-.3, -.44, .8), .24, "gunmetal", seg=22, bevel=.01).cyl((-.3, -.44, .8), (-.3, -.446, .8), .18, "em_green", seg=22)
    p.box((.5, .1, .62), (.6, .9, .8), "rust", bevel=.04).cyl((.5, .3, 1.0), (.5, .3, 2.1), .11, "gunmetal", seg=18, bevel=.01).ring((.5, .3, 2.1), (0, 0, 1), .12, .025, "gunmetal", 20, 6)
    p.box((.5, -.355, .62), (.36, .02, .3), "em_lava", bevel=0)
    for i in range(4):
        p.box((.5, -.37, .5 + i * .08), (.4, .02, .025), "gunmetal", bevel=0)
    p.tube([(-.3, .1, 1.5), (-.1, .1, 1.75), (.3, .1, 1.6), (.4, .1, 1.0)], .05, "gold", 10)
    p.build(ao=.5, dummies=floor)
    # --- turbine thermique ---
    p = Part("m_thermo")
    p.cyl((0, 0, 0), (0, 0, .3), .92, "gunmetal", seg=12, bevel=.04).cyl((0, 0, .3), (0, 0, 1.0), .62, "rust", r2=.5, seg=26, bevel=.03).cyl((0, 0, 1.0), (0, 0, 1.5), .5, "paint_orange", r2=.68, seg=26, bevel=.03).cyl((0, 0, 1.5), (0, 0, 1.52), .58, "em_lava", seg=26)
    spin(p, 7, lambda i: p.box((.3, 0, 1.53), (.52, .1, .03), "gunmetal", bevel=.005, rot=(28, 0, 0)))
    spin(p, 6, lambda i: p.tube([(.6, 0, .3), (.8, 0, .6), (.66, 0, 1.2)], .06, "gold", 10))
    p.ring((0, 0, .66), (0, 0, 1), .58, .035, "em_lava", 36, 6)
    p.build(ao=.5, dummies=floor)
    # --- paratonnerre ---
    p = Part("m_rod")
    p.box((0, 0, .12), (1.5, 1.5, .24), "gunmetal", bevel=.04).cyl((0, 0, .24), (0, 0, .8), .34, "paint_grey", r2=.22, seg=20, bevel=.02)
    for i in range(6):
        p.ring((0, 0, .9 + i * .13), (0, 0, 1), .2 - i * .008, .045, "coral", 26, 8)
    p.cyl((0, 0, .8), (0, 0, 4.2), .06, "gold", r2=.018, seg=14).ball((0, 0, 4.22), .05, "em_cyan", 12)
    spin(p, 3, lambda i: p.tube([(.05, 0, 3.4), (.3, 0, 3.7), (.36, 0, 4.0)], .016, "gold", 7, r_end=.005))
    spin(p, 4, lambda i: p.box((.6, 0, .32), (.14, .3, .2), "paint_yellow", bevel=.02))
    p.build(ao=.5, dummies=floor)
    # --- tour Tesla ---
    p = Part("m_tesla")
    p.cyl((0, 0, 0), (0, 0, .34), .9, "gunmetal", r2=.76, seg=8, bevel=.03).cyl((0, 0, .34), (0, 0, 1.9), .24, "rubber", r2=.18, seg=20)
    for i in range(16):
        p.ring((0, 0, .5 + i * .085), (0, 0, 1), .29 - i * .004, .036, "gold", 28, 6)
    p.ring((0, 0, 2.05), (0, 0, 1), .42, .15, "blade", 36, 14).ball((0, 0, 2.06), .2, "em_cyan", 18)
    spin(p, 4, lambda i: p.box((.68, 0, .42), (.2, .24, .3), "paint_navy", bevel=.03).tube([(.68, 0, .55), (.6, 0, .9), (.3, 0, 1.0)], .03, "gunmetal", 7), off=pi / 4)
    p.build(ao=.5, dummies=floor)
    # --- borne de recharge ---
    p = Part("m_charger")
    p.box((0, 0, .08), (1.4, 1.4, .16), "tread", bevel=.03).box((0, .2, .95), (.8, .44, 1.6), "paint_white", bevel=.07).box((0, -.03, 1.3), (.56, .02, .5), "em_screen", bevel=0)
    bolt_sign(p, (0, -.05, .8), 1.7, "em_amber")
    p.ring((0, 0, .17), (0, 0, 1), .56, .025, "em_cyan", 40, 6)
    for s in (-1, 1):
        p.tube([(s * .4, .1, 1.2), (s * .62, -.05, .9), (s * .6, -.1, .5), (s * .44, -.02, .7)], .032, "rubber", 8).box((s * .44, -.04, .78), (.08, .12, .2), "paint_orange", bevel=.02)
    p.build(ao=.5, dummies=floor)
    # --- générateur de bouclier ---
    p = Part("m_shield")
    p.cyl((0, 0, 0), (0, 0, .3), .92, "paint_navy", r2=.8, seg=6, bevel=.03).cyl((0, 0, .3), (0, 0, .7), .4, "gunmetal", r2=.3, seg=24, bevel=.02)
    spin(p, 3, lambda i: p.tube([(.66, 0, .3), (.86, 0, 1.0), (.62, 0, 1.7), (.3, 0, 1.95)], .075, "paint_navy", 10, r_end=.03).ball((.3, 0, 1.95), .05, "em_cyan", 10))
    p.ball((0, 0, 1.2), .34, "em_core", 24).ring((0, 0, 1.2), (.3, 0, 1), .46, .025, "gold", 36, 6).ring((0, 0, 1.2), (-.6, .5, 1), .52, .02, "blade", 36, 6)
    p.build(ao=.5, dummies=floor)
    # --- réacteur à singularité ---
    p = Part("m_singularity")
    p.cyl((0, 0, 0), (0, 0, .3), .95, "gunmetal", seg=12, bevel=.04)
    p.ball((0, 0, 1.2), .3, "rubber", 28).ring((0, 0, 1.2), (.25, .1, 1), .5, .04, "em_lava", 48, 8).ring((0, 0, 1.2), (.25, .1, 1), .62, .02, "em_amber", 48, 6)
    spin(p, 3, lambda i: p.tube([(.8, 0, .25), (.98, 0, .9), (.9, 0, 1.6), (.5, 0, 2.05), (.16, 0, 2.15)], .09, "paint_white", 12, r_end=.05).box((.9, 0, 1.2), (.1, .16, .3), "em_core", bevel=.02))
    p.cyl((0, 0, 2.1), (0, 0, 2.25), .2, "gunmetal", seg=18, bevel=.02).cyl((0, 0, .3), (0, 0, .6), .34, "gunmetal", r2=.12, seg=20, bevel=.01).ring((0, 0, .34), (0, 0, 1), .6, .03, "em_core", 40, 6)
    p.build(ao=.5, dummies=floor)
    # --- phare Hadal ---
    p = Part("m_beacon")
    p.cyl((0, 0, 0), (0, 0, .4), .98, "gunmetal", r2=.9, seg=8, bevel=.04).cyl((0, 0, .4), (0, 0, 4.4), .62, "paint_white", r2=.36, seg=28)
    for z, r in ((1.1, .57), (2.3, .49), (3.5, .42)):
        p.cyl((0, 0, z), (0, 0, z + .5), r + .02, "paint_orange", r2=r - .01, seg=28)
        p.ring((0, 0, z - .1), (0, 0, 1), r + .03, .03, "em_cyan", 36, 6)
    p.cyl((0, 0, 4.4), (0, 0, 4.52), .66, "gunmetal", seg=28, bevel=.02).cyl((0, 0, 4.52), (0, 0, 5.3), .34, "glass", seg=24).ball((0, 0, 4.9), .26, "em_core", 22)
    spin(p, 6, lambda i: p.cyl((.56, 0, 4.5), (.56, 0, 5.3), .025, "gunmetal", seg=8))
    p.cyl((0, 0, 5.3), (0, 0, 5.75), .66, "paint_orange", r2=.08, seg=28, bevel=.02).cyl((0, 0, 5.7), (0, 0, 6.3), .02, "gold", seg=8)
    p.box((0, -.66, .95), (.44, .14, 1.0), "gunmetal", bevel=.03)
    bolt_sign(p, (0, -.735, .95), 1.8)
    p.build(ao=.7, dummies=floor)
    # --- projecteur ---
    p = Part("m_lamp")
    p.cyl((0, 0, 0), (0, 0, .12), .42, "gunmetal", seg=16, bevel=.02).cyl((0, 0, .1), (0, 0, 2.5), .06, "paint_yellow", r2=.045, seg=14)
    p.box((0, 0, 2.5), (1.1, .07, .07), "gunmetal", bevel=.01)
    for x in (-.38, .38):
        p.box((x, -.07, 2.62), (.44, .16, .3), "paint_yellow", bevel=.03, rot=(-24, 0, 0)).box((x, -.155, 2.585), (.36, .015, .22), "em_white", bevel=0, rot=(-24, 0, 0))
    p.build(ao=.4, dummies=floor)
    # --- bouée-relais ---
    p = Part("relay")
    p.cyl((0, 0, -.55), (0, 0, .35), 1.15, "paint_orange", seg=32, bevel=.12).cyl((0, 0, -1.3), (0, 0, -.5), .3, "rust", seg=16, bevel=.03).ring((0, 0, -.05), (0, 0, 1), 1.16, .1, "rubber", 40, 10)
    spin(p, 4, lambda i: p.cyl((.75, 0, .3), (.22, 0, 3.0), .045, "paint_yellow", seg=10).cyl((.55, 0, 1.3), (0, .55, 1.3), .025, "paint_yellow", seg=8))
    p.cyl((0, 0, 2.95), (0, 0, 3.1), .34, "gunmetal", seg=20, bevel=.02).box((0, 0, .75), (.7, .5, .8), "gunmetal", bevel=.05)
    bolt_sign(p, (0, -.256, .8), 2.0)
    for i in range(3):
        p.xf = Matrix.Rotation(i / 3 * 2 * pi, 4, "Z")
        p.box((.52, 0, 2.2), (.04, .6, .7), "solar", bevel=.01, rot=(0, -14, 0))
    p.xf = Matrix.Identity(4)
    p.cyl((0, 0, 3.1), (0, 0, 4.2), .03, "gunmetal", seg=8)
    p.build(ao=.6)
    p = Part("relay_light")
    p.cyl((0, 0, 3.1), (0, 0, 3.4), .15, "em_red", seg=18, bevel=.03)
    p.build(ao=0)

    # --- anguille voltaïque ---
    p = Part("eel_head", uv=1.5)
    p.ball((0, .1, 0), (.21, .42, .19), "skin", 24).ball((0, .42, -.05), (.14, .2, .09), "skin", 18)
    for s in (-1, 1):
        p.ball((s * .13, .3, .1), .042, "em_cyan", 12)
        fin(p, [(s * .16, .1, 0), (s * .5, -.12, .05), (s * .42, -.28, .02), (s * .17, -.12, 0)], "skin")
        for i in range(4):
            p.cyl((s * (.11 - i * .02), .42 + i * .045, -.05), (s * (.1 - i * .02), .44 + i * .045, .02), .012, "tooth", r2=.001, seg=6)
    p.build(ao=.2)
    p = Part("eel_seg", uv=1.5)
    p.ball((0, 0, 0), (.17, .3, .17), "skin", 20).ring((0, .02, 0), (0, 1, 0), .162, .018, "em_cyan", 24, 6)
    p.loft([[(0, .2, .14), (0, .1, .3), (0, -.2, .28)], [(0, .2, .1), (0, .1, .1), (0, -.2, .1)]], "skin", double=.02)
    p.build(ao=.15)

    # --- projecteur d'arcs ---
    p = Part("arc_gun", uv=2.5)
    p.box((0, -.08, .06), (.08, .3, .1), "paint_white", bevel=.02).box((0, .1, .05), (.066, .14, .08), "gunmetal", bevel=.014).cyl((0, .1, .078), (0, .34, .078), .017, "rubber", seg=16)
    for i in range(7):
        p.ring((0, .15 + i * .024, .078), (0, 1, 0), .026, .0075, "gold", 22, 6)
    p.ring((0, .35, .078), (0, 1, 0), .036, .009, "blade", 26, 8).ball((0, .352, .078), .017, "em_cyan", 14)
    for i in range(3):
        a = pi / 2 + i / 3 * 2 * pi
        p.tube([(cos(a) * .036, .35, .078 + sin(a) * .036), (cos(a) * .05, .4, .078 + sin(a) * .05), (cos(a) * .024, .45, .078 + sin(a) * .024)], .0055, "blade", 7, r_end=.002)
    p.cyl((-.05, -.13, .07), (-.05, .02, .07), .022, "em_core", seg=16).cyl((-.05, -.15, .07), (-.05, -.12, .07), .025, "gunmetal", seg=16).cyl((-.05, .01, .07), (-.05, .04, .07), .025, "gunmetal", seg=16)
    p.box((0, -.12, -.035), (.034, .046, .13), "rubber", bevel=.012, rot=(-12, 0, 0)).box((0, -.075, .0), (.007, .01, .03), "paint_orange", bevel=.002, rot=(15, 0, 0)).box((0, .16, .02), (.036, .1, .05), "rubber", bevel=.012)
    p.box((0, -.27, .05), (.036, .12, .08), "gunmetal", bevel=.014).box((0, -.06, .116), (.03, .12, .012), "gunmetal", bevel=.003).box((.0415, -.06, .07), (.004, .12, .03), "em_amber", bevel=0)
    p.build(ao=.08)

    # --- composants ---
    p = Part("d_coil", uv=2)
    p.cyl((0, 0, 0), (0, 0, .04), .17, "gunmetal", seg=24, bevel=.008).cyl((0, 0, .28), (0, 0, .32), .17, "gunmetal", seg=24, bevel=.008).cyl((0, 0, .03), (0, 0, .4), .05, "rubber", seg=16)
    for i in range(9):
        p.ring((0, 0, .055 + i * .026), (0, 0, 1), .115, .0165, "gold", 28, 8)
    p.build(ao=.1)
    p = Part("d_supercell", uv=2)
    p.cyl((0, 0, .02), (0, 0, .36), .13, "em_core", seg=24)
    for z in (.02, .19, .36):
        p.cyl((0, 0, z - .025), (0, 0, z + .025), .155, "gunmetal", seg=24, bevel=.008)
    spin(p, 5, lambda i: p.box((.148, 0, .19), (.03, .045, .36), "gold", bevel=.006))
    p.cyl((0, 0, .38), (0, 0, .44), .05, "gold", seg=16)
    p.build(ao=.1)
    p = Part("d_volt", uv=2)
    for i in range(6):
        a = i * 2.4
        d = Vector((cos(a) * .55, sin(a) * .55, 1)).normalized()
        c = Vector((cos(a) * .05, sin(a) * .05, .05))
        L = .34 - .035 * i
        p.cyl(c, c + d * L * .7, .035, "em_amber", r2=.045, seg=5).cyl(c + d * L * .7, c + d * L, .045, "em_amber", r2=.002, seg=5)
    p.rock((0, 0, .03), (.14, .14, .07), "rock", 9, amp=.4, sub=2)
    p.build(ao=.1)
    # --- équipements ---
    p = Part("e_cap", uv=1.5)
    p.box((0, 0, .32), (.42, .16, .56), "paint_grey", bevel=.04)
    for x in (-.11, .11):
        p.cyl((x, -.1, .12), (x, -.1, .52), .075, "em_cyan", seg=20).cyl((x, -.1, .08), (x, -.1, .15), .085, "gunmetal", seg=20, bevel=.008).cyl((x, -.1, .49), (x, -.1, .56), .085, "gunmetal", seg=20, bevel=.008)
    for s in (-1, 1):
        p.tube([(s * .16, .08, .56), (s * .18, .2, .5), (s * .18, .2, .2), (s * .16, .08, .1)], .022, "rubber", 8)
    p.build(ao=.15)
    p = Part("e_dyn", uv=1.5)
    p.cyl((0, -.1, .2), (0, .1, .2), .2, "paint_teal", seg=28, bevel=.02).cyl((0, -.12, .2), (0, -.1, .2), .15, "gold", seg=24).cyl((0, -.16, .2), (0, -.12, .2), .05, "gunmetal", seg=16)
    p.box((0, 0, .02), (.34, .22, .04), "gunmetal", bevel=.01).tube([(0, -.15, .2), (.13, -.17, .28), (.2, -.17, .32)], .016, "blade", 8).cyl((.2, -.16, .32), (.2, -.27, .32), .025, "rubber", seg=12)
    for i in range(6):
        a = i / 6 * 2 * pi
        p.cyl((cos(a) * .11, -.115, .2 + sin(a) * .11), (cos(a) * .11, -.128, .2 + sin(a) * .11), .018, "gunmetal", seg=10)
    p.build(ao=.12)
    p = Part("e_shield", uv=1.5)
    p.loft([[(x * w, -.06 - .08 * (1 - x * x), z) for x in (-1, -.6, -.2, .2, .6, 1)] for w, z in ((.03, 0), (.17, .14), (.24, .32), (.24, .5), (.2, .56))], "paint_navy", double=.03)
    p.ball((0, -.13, .33), .07, "em_core", 18).ring((0, -.145, .33), (0, 1, 0), .1, .014, "gold", 28, 6)
    p.build(ao=.12)
    p = Part("e_dash", uv=1.5)
    p.cyl((0, -.25, .16), (0, .2, .16), .1, "paint_yellow", r2=.12, seg=24, bevel=.02).ball((0, .22, .16), (.1, .1, .1), "gunmetal", 18).ring((0, -.28, .16), (0, 1, 0), .13, .022, "gunmetal", 28, 8)
    for i in range(3):
        p.xf = Matrix.Translation((0, -.28, .16)) @ Matrix.Rotation(i / 3 * 2 * pi, 4, "Y")
        p.ball((0, 0, .06), (.03, .01, .06), "blade", 10, rot=(0, 0, 30))
    p.xf = Matrix.Identity(4)
    for s in (-1, 1):
        p.tube([(s * .09, .02, .18), (s * .24, 0, .2), (s * .25, -.1, .18)], .02, "rubber", 8)
    p.box((0, 0, .285), (.06, .16, .02), "em_cyan", bevel=0)
    p.build(ao=.15)
    p = Part("e_sonar", uv=1.5)
    p.box((0, 0, .2), (.46, .12, .36), "gunmetal", bevel=.03).cyl((0, -.06, .21), (0, -.07, .21), .14, "em_screen", seg=28).ring((0, -.068, .21), (0, 1, 0), .14, .012, "paint_yellow", 32, 6).ring((0, -.074, .21), (0, 1, 0), .075, .004, "em_cyan", 28, 5)
    p.box((.05, -.076, .26), (.02, .004, .02), "em_amber", bevel=0).cyl((.2, 0, .36), (.2, 0, .62), .009, "blade", seg=8)
    for i in range(3):
        p.cyl((.19, -.06, .12 + i * .08), (.19, -.075, .12 + i * .08), .015, "paint_orange", seg=10)
    p.build(ao=.12)
    export("energy")


GROUPS = {"boat": boat, "weapons": weapons, "base": base, "dungeon": dungeon, "creatures": creatures, "props": props, "sites": sites, "gear": gear, "energy": energy}

if __name__ == "__main__":
    want = sys.argv[1:] or list(GROUPS)
    if len(want) == 1:
        reset()
        GROUPS[want[0]]()
        print("ok", want[0], flush=True)
    else:  # un processus Blender par groupe
        procs = [subprocess.Popen([sys.executable, __file__, g]) for g in want]
        sys.exit(max(p.wait() for p in procs))
