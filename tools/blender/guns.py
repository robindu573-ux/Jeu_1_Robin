"""Armes et mains de la vue à la première personne.

Même repère que build_assets.py : +Y = vers la cible, +Z = haut. La poignée est vers y = -.12, l'œil est
derrière et au-dessus : ce que le joueur voit surtout, c'est l'arrière, le dessus et le flanc gauche (x < 0).
"""
import math

import bpy  # noqa: F401  (doit précéder mathutils)
from mathutils import Matrix, Vector

from kit import Part, export, fillet

sin, cos, pi = math.sin, math.cos, math.pi


def glove(p, side=1):
    """Main gantée serrant un cylindre vertical à l'origine ; avant-bras vers l'arrière."""
    for i, z in enumerate((.034, .011, -.012, -.034)):
        R = .034 - i * .0012
        arc = [(cos(a) * R * side, sin(a) * R + .004, z) for a in [math.radians(-35 + k * 27) for k in range(9)]]
        p.tube(arc, .0122, "glove", 10, r_end=.0095)
        p.ball(arc[-1], .0095, "glove", 10)
        p.ball(arc[2], .014, "glove", 10)
        p.ball(arc[5], .0118, "glove", 10)
    p.ball((.03 * side, -.03, 0), (.021, .034, .05), "glove", 16, rot=(8, 0, -25 * side))
    p.tube([(.02 * side, -.048, .02), (-.006 * side, -.045, .042), (-.028 * side, -.022, .052), (-.034 * side, .008, .05)], .0155, "glove", 10, r_end=.0105)
    p.ball((-.034 * side, .008, .05), .0105, "glove", 10)
    d = Vector((.42 * side, -1, -.42)).normalized()
    a = Vector((.036 * side, -.055, -.012))
    p.tube([a, a + d * .05, a + d * .1, a + d * .24, a + d * .45], .027, "glove", 16, r_end=.052)
    return a, d


def hands():
    for nm, side in (("hand_r", 1), ("hand_l", -1)):
        p = Part(nm)
        a, d = glove(p, side)
        p.build(remesh=.003, decimate=.13, angle=70, ao=.05)
        p = Part(nm + "_cuff", uv=2)
        # coques de protection sur les phalanges et le dos de la main
        for i, z in enumerate((.034, .011, -.012, -.034)):
            t = math.radians(19)
            p.box((cos(t) * (.047 - i * .001) * side, sin(t) * .046 + .004, z), (.006, .022, .017), "gun_poly", bevel=.0025, rot=(0, 0, math.degrees(t) * side))
        p.box((.05 * side, -.028, .002), (.008, .036, .058), "gun_poly", bevel=.0035, rot=(8, 0, -24 * side))
        p.box((.0545 * side, -.03, .002), (.003, .02, .034), "gun_orange", bevel=.001, rot=(8, 0, -24 * side))
        c = a + d * .085
        p.ring(c, d, .034, .008, "gun_poly", 24, 8)
        p.ring(a + d * .155, d, .041, .007, "gun_orange", 28, 8).ring(a + d * .175, d, .043, .0055, "gun_poly", 28, 8)
        for k in range(5):
            p.ring(a + d * (.215 + k * .022), d, .046 + k * .0012, .0048, "glove", 24, 6)
        w = c + Vector((0, 0, .04))
        r = (22, 0, -22 * side)
        p.box(w, (.047, .052, .014), "gun_dark", bevel=.004, rot=r).box(w + Vector((0, 0, .0075)), (.036, .038, .003), "em_cyan", bevel=0, rot=r)
        p.build(ao=.05)


# ------------------------------------------------------------------ pièces communes
def grip(p, y=-.12, trim="gun_orange"):
    """Poignée anatomique, pontet et détente."""
    p.prof(fillet([(y + .027, .034), (y - .026, .036), (y - .02, .012), (y - .047, -.092), (y - .002, -.103), (y + .012, -.05), (y + .009, -.02)], .009), .031, "gun_poly", bevel=.005)
    for i in range(7):  # quadrillage des plaquettes
        z = -.018 - i * .0095
        for s in (-1, 1):
            p.box((s * .0156, y - .014 + z * .2, z), (.0022, .026, .0045), "gun_poly", bevel=.0008, rot=(-10, 0, 0))
    p.box((0, y - .025, -.0985), (.034, .046, .007), trim, bevel=.002, rot=(-10, 0, 0))
    p.tube([(0, y + .02, -.022), (0, y + .05, -.026), (0, y + .074, -.02), (0, y + .084, .002), (0, y + .084, .032)], .0036, "gun_dark", 8)
    p.tube([(0, y + .046, .03), (0, y + .05, .012), (0, y + .046, -.002), (0, y + .052, -.013)], .0034, trim, 8, r_end=.0026)


def rail(p, y0, y1, z, w=.021):
    p.box((0, (y0 + y1) / 2, z), (w * .72, y1 - y0, .006), "gun_dark", bevel=.001)
    n = int((y1 - y0) / .0105)
    for i in range(n):
        p.box((0, y0 + .005 + i * .0105, z + .0045), (w, .0056, .005), "gun_poly", bevel=.0009)


def reflex(p, y, z, m="gun_dark", h=.034):
    """Viseur à point rouge : cadre fin, vitre teintée. Renvoie la hauteur du point."""
    c = z + .012 + h / 2
    p.prof(fillet([(y - .026, z), (y + .024, z), (y + .02, z + .012), (y - .022, z + .012)], .003), .034, m, bevel=.0015)
    for s in (-1, 1):
        p.prof(fillet([(y - .004, z + .01), (y + .016, z + .01), (y + .013, z + .014 + h), (y + .001, z + .014 + h)], .002), .003, m, x=s * .0185, bevel=.0008)
        p.cyl((s * .017, y - .014, z + .006), (s * .0205, y - .014, z + .006), .0045, "gun_edge", seg=14, bevel=.0008)
    p.box((0, y + .007, z + .0145 + h), (.04, .013, .0035), m, bevel=.0012)
    p.box((0, y + .006, c), (.034, .0012, h), "gun_glass", bevel=0)
    p.cyl((0, y + .0045, c), (0, y + .0052, c), .0013, "em_red", seg=12)
    return c


def screws(p, pts, x, r=.0032):
    for y, z in pts:
        for s in (-1, 1):
            p.cyl((s * x, y, z), (s * (x + .0016), y, z), r, "gun_edge", seg=10, bevel=.0005).cyl((s * (x + .0012), y, z), (s * (x + .0019), y, z), r * .5, "gun_poly", seg=6)


def hazard(p, x, y0, y1, z, h, n):
    """Bande de sécurité jaune et noire sur un flanc."""
    p.box((x, (y0 + y1) / 2, z), (.0014, y1 - y0, h), "gun_yellow", bevel=0)
    d = (y1 - y0) / n
    for i in range(n):
        y = y0 + (i + .5) * d
        s = .4 * d
        pts = [(y - s, z - h / 2), (y, z - h / 2), (y + s, z + h / 2), (y, z + h / 2)]
        p.prof(pts, .0018, "gun_poly", x=x, bevel=0)


# ------------------------------------------------------------------ fusil-harpon pneumatique
def harpoon():
    p = Part("harpoon_gun", uv=2.5)
    zb = .075
    # carcasse : flancs découpés, crosse squelette
    p.prof(fillet([(-.245, .034), (-.05, .03), (.012, .042), (.03, .062), (.03, .092), (-.03, .102), (-.21, .102), (-.245, .088)], .008), .04, "gun_dark", bevel=.0035)
    for s in (-1, 1):
        p.prof(fillet([(-.215, .046), (-.07, .042), (-.02, .054), (-.01, .078), (-.05, .09), (-.2, .09)], .006), .005, "gun_orange", x=s * .0215, bevel=.0016)
        p.prof(fillet([(-.19, .056), (-.085, .054), (-.055, .062), (-.07, .08), (-.18, .08)], .004), .003, "gun_dark", x=s * .0245, bevel=.0008)
    screws(p, [(-.205, .068), (-.03, .068)], .0238)
    grip(p, -.17)
    p.prof(fillet([(-.24, .09), (-.37, .072), (-.435, .074), (-.44, -.03), (-.415, -.04), (-.395, .005), (-.3, .03), (-.24, .036)], .01), .026, "gun_poly", bevel=.005)
    p.prof(fillet([(-.29, .066), (-.375, .054), (-.38, .03), (-.3, .044)], .006), .0275, "gun_dark", bevel=.001)
    p.prof(fillet([(-.436, .08), (-.452, .076), (-.456, -.034), (-.44, -.044)], .005), .034, "glove", bevel=.004)
    # tube lanceur ouvert : berceau, deux rails et anneaux
    p.cyl((0, -.03, zb), (0, .1, zb), .0205, "gun_dark", seg=28, bevel=.002)
    for x, z in ((-.0165, zb - .008), (.0165, zb - .008), (0, zb - .0195)):
        p.cyl((x, .08, z), (x, .5, z), .0052, "gun_edge", seg=12, bevel=.001)
    for y in (.14, .24, .34, .44):
        p.ring((0, y, zb), (0, 1, 0), .0205, .0042, "gun_dark", 28, 8)
    p.cyl((0, .485, zb), (0, .515, zb), .026, "gun_orange", r2=.023, seg=28, bevel=.002).ring((0, .516, zb), (0, 1, 0), .019, .004, "gun_dark", 28, 8)
    # bouteille d'air : flasque jaune, colliers, valve
    zt = .026
    p.cyl((0, .05, zt), (0, .3, zt), .0245, "gun_yellow", seg=32, bevel=.009)
    p.ball((0, .3, zt), (.0215, .024, .0215), "gun_yellow", 24)
    for y in (.085, .265):
        p.ring((0, y, zt), (0, 1, 0), .0245, .0032, "gun_dark", 32, 8)
        p.box((0, y, zt + .03), (.012, .012, .014), "gun_dark", bevel=.002)
    p.cyl((0, .316, zt), (0, .335, zt), .0075, "gun_edge", seg=12, bevel=.001).cyl((-.013, .343, zt), (.013, .343, zt), .006, "gun_dark", seg=12, bevel=.001)
    p.tube([(.012, .343, zt), (.027, .335, .036), (.03, .28, .052), (.028, .16, .056), (.0215, .03, .06)], .0036, "glove", 8)
    # moulinet de câble, côté joueur
    p.cyl((-.024, .055, .05), (-.0275, .055, .05), .031, "gun_dark", seg=32, bevel=.0012).cyl((-.042, .055, .05), (-.046, .055, .05), .031, "gun_dark", seg=32, bevel=.0012)
    for i in range(4):
        p.ring((-.03 - i * .0033, .055, .05), (1, 0, 0), .0225, .0022, "gun_orange", 28, 6)
    p.cyl((-.024, .055, .05), (-.05, .055, .05), .007, "gun_edge", seg=16, bevel=.001)
    for i in range(5):
        a = i / 5 * 2 * pi
        p.cyl((-.0463, .055 + cos(a) * .019, .05 + sin(a) * .019), (-.0457, .055 + cos(a) * .019, .05 + sin(a) * .019), .0052, "gun_poly", seg=12)
    p.tube([(-.034, .08, .064), (-.03, .2, .07), (-.024, .36, .072), (-.017, .49, .068)], .0011, "gun_orange", 6)
    # manomètre tourné vers le joueur
    gx, gy, gz = -.027, -.035, .098
    p.cyl((gx, gy, gz), (gx, gy + .016, gz + .002), .0135, "gun_dark", seg=28, bevel=.0012).cyl((gx, gy - .001, gz), (gx, gy + .001, gz), .0112, "gun_white", seg=28)
    p.box((gx - .002, gy - .0015, gz + .003), (.0013, .001, .0095), "gun_orange", bevel=0, rot=(0, -40, 0))
    for i in range(7):
        a = pi * i / 6
        p.box((gx + cos(a) * .0092, gy - .0013, gz + sin(a) * .0092), (.0008, .0008, .0028), "gun_poly", bevel=0, rot=(0, 90 - math.degrees(a), 0))
    p.cyl((gx, gy + .012, gz - .01), (gx + .01, gy + .012, gz - .018), .004, "gun_edge", seg=10)
    # dessus : culasse mobile striée et filet orange
    p.box((0, -.135, .1035), (.02, .085, .006), "gun_edge", bevel=.0015)
    for i in range(6):
        p.box((0, -.166 + i * .0085, .1068), (.0205, .004, .003), "gun_poly", bevel=.0006)
    for s in (-1, 1):
        p.box((s * .0145, -.115, .1025), (.0022, .15, .0018), "gun_orange", bevel=0)
    # visée : hausse en U et guidon fluorescent
    p.box((0, -.05, .1045), (.022, .03, .007), "gun_dark", bevel=.0015)
    for s in (-1, 1):
        p.box((s * .0072, -.052, .1165), (.0044, .008, .019), "gun_dark", bevel=.0009).cyl((s * .0072, -.0567, .12), (s * .0072, -.0558, .12), .0014, "em_green", seg=10)
    p.prof(fillet([(.478, .098), (.505, .098), (.5, .122), (.493, .122)], .002), .0035, "gun_dark", bevel=.0006).cyl((0, .4915, .1195), (0, .494, .1195), .0021, "em_red", seg=12)
    p.build(ao=.07)
    p = Part("harpoon_bolt", uv=3)
    p.cyl((0, -.3, 0), (0, .3, 0), .0075, "gun_edge", seg=12).cyl((0, .285, 0), (0, .32, 0), .0115, "gun_dark", seg=12, bevel=.002)
    p.cyl((0, .318, 0), (0, .41, 0), .0125, "blade", r2=.0006, seg=4)
    for i in range(3):
        p.xf = Matrix.Rotation(i / 3 * 2 * pi, 4, "Y")
        p.prof([(.3, .01), (.25, .032), (.256, .034), (.32, .012)], .0022, "blade", bevel=0)
        p.prof([(-.3, .006), (-.3, .026), (-.27, .026), (-.225, .006)], .0016, "gun_orange", bevel=0)
    p.xf = Matrix.Identity(4)
    for y in (-.2, .1, .22):
        p.ring((0, y, 0), (0, 1, 0), .0078, .0014, "gun_orange", 14, 6)
    p.build(ao=.03)


# ------------------------------------------------------------------ fusil à impulsion
def plasma():
    p = Part("plasma_gun", uv=2.5)
    zb = .072
    p.prof(fillet([(-.2, .05), (-.15, .034), (.0, .034), (.11, .044), (.13, .06), (.13, .092), (.08, .1), (-.17, .1), (-.2, .09)], .007), .044, "gun_dark", bevel=.004)
    for s in (-1, 1):  # coques blanches en deux morceaux, liseré lumineux entre les deux
        p.prof(fillet([(-.165, .058), (-.05, .05), (-.02, .06), (-.034, .092), (-.15, .096), (-.17, .084)], .005), .006, "gun_white", x=s * .0235, bevel=.002)
        p.prof(fillet([(-.008, .056), (.09, .054), (.112, .066), (.108, .088), (.07, .094), (-.022, .094)], .005), .006, "gun_white", x=s * .0235, bevel=.002)
        p.prof([(-.0405, .056), (-.0165, .056), (-.0295, .09), (-.0365, .09)], .003, "gun_dark", x=s * .0238, bevel=0)
        p.prof([(-.027, .058), (-.0225, .058), (-.034, .09), (-.0385, .09)], .0036, "em_cyan", x=s * .0238, bevel=0)
        p.box((s * .0268, .045, .066), (.0014, .05, .006), "gun_orange", bevel=0)
        for i in range(4):
            p.box((s * .0266, -.135 + i * .011, .076), (.0014, .005, .016), "gun_poly", bevel=0, rot=(-20, 0, 0))
    screws(p, [(-.15, .09), (.098, .072)], .0265, .0026)
    grip(p, -.12)
    # puits de chargeur (la cellule s'enfonce par-dessous)
    p.prof(fillet([(.03, .04), (.12, .046), (.114, .012), (.04, .008)], .005), .05, "gun_dark", bevel=.003)
    # garde-main ajouré, bobines lumineuses visibles par les ouïes
    p.prof(fillet([(.12, .046), (.3, .05), (.315, .06), (.31, .09), (.29, .098), (.12, .098)], .006), .03, "gun_poly", bevel=.003)
    for s in (-1, 1):
        p.prof(fillet([(.125, .044), (.305, .048), (.318, .058), (.3, .062), (.13, .058)], .004), .007, "gun_white", x=s * .0195, bevel=.002)
        p.prof(fillet([(.125, .09), (.13, .1), (.29, .1), (.312, .09), (.3, .086)], .003), .007, "gun_dark", x=s * .0195, bevel=.002)
        for i in range(6):
            y = .146 + i * .027
            p.prof([(y, .06), (y + .009, .06), (y + .003, .088), (y - .006, .088)], .007, "gun_dark", x=s * .0185, bevel=.0008)
            p.box((s * .0152, y + .0145, .074), (.002, .013, .022), "em_cyan", bevel=0)
    p.prof(fillet([(.14, .05), (.28, .05), (.27, .034), (.16, .032)], .006), .03, "gun_poly", bevel=.004)
    for i in range(8):
        p.box((0, .165 + i * .0135, .0325), (.026, .005, .004), "glove", bevel=.0012)
    # canon, frein de bouche à trois fenêtres
    p.cyl((0, .3, zb), (0, .42, zb), .0098, "gun_edge", seg=20)
    for i in range(4):
        p.ring((0, .332 + i * .013, zb), (0, 1, 0), .0112, .0036, "gun_dark", 24, 8)
    p.cyl((0, .39, zb), (0, .455, zb), .0165, "gun_dark", seg=24, bevel=.0025).cyl((0, .4545, zb), (0, .456, zb), .009, "em_cyan", seg=20)
    for i in range(6):
        a = i / 6 * 2 * pi
        p.box((cos(a) * .0163, .42, zb + sin(a) * .0163), (.002, .03, .0052), "gun_poly", bevel=0, rot=(0, -math.degrees(a), 0))
    # dessus : rail, viseur, écran de munitions orienté vers l'œil
    rail(p, -.13, .28, .102)
    reflex(p, -.02, .11)
    p.prof(fillet([(-.052, .104), (-.03, .104), (-.03, .124), (-.0475, .1235)], .002), .034, "gun_dark", bevel=.0012)
    # crosse télescopique
    for s in (-1, 1):
        p.cyl((s * .012, -.33, .078), (s * .012, -.19, .078), .0055, "gun_edge", seg=14)
    p.prof(fillet([(-.25, .064), (-.335, .058), (-.35, .09), (-.27, .092), (-.245, .084)], .006), .034, "gun_white", bevel=.003)
    p.prof(fillet([(-.33, .094), (-.356, .092), (-.366, -.02), (-.344, -.028), (-.332, .02)], .007), .036, "gun_poly", bevel=.004)
    p.prof(fillet([(-.355, .09), (-.366, .087), (-.376, -.02), (-.365, -.026)], .004), .034, "glove", bevel=.003)
    p.tube([(-.024, -.16, .058), (-.036, -.1, .046), (-.034, .0, .042), (-.026, .05, .046)], .0036, "gun_orange", 8)
    p.build(ao=.07)
    p = Part("plasma_cell", uv=2.5)
    p.prof(fillet([(-.032, .04), (.03, .04), (.022, -.06), (-.038, -.064)], .006), .03, "gun_dark", bevel=.003)
    for s in (-1, 1):
        p.prof(fillet([(-.02, .022), (.018, .022), (.012, -.04), (-.026, -.042)], .004), .0015, "em_cyan", x=s * .0153, bevel=0)
        for i in range(3):
            p.box((s * .016, -.003 - i * .0015, .008 - i * .018), (.002, .046, .003), "gun_dark", bevel=0)
    p.prof(fillet([(-.044, -.056), (.028, -.052), (.026, -.066), (-.046, -.07)], .003), .035, "gun_white", bevel=.002)
    p.build(ao=.03)


# ------------------------------------------------------------------ canon à dispersion (à pompe)
def scatter():
    p = Part("scatter_gun", uv=2.5)
    zb, zm = .086, .053
    p.prof(fillet([(-.21, .045), (-.17, .032), (.02, .032), (.05, .042), (.05, .102), (-.13, .106), (-.19, .096), (-.21, .08)], .008), .04, "gun_dark", bevel=.004)
    p.prof(fillet([(-.06, .074), (.025, .074), (.025, .094), (-.06, .094)], .003), .002, "gun_edge", x=.0202, bevel=.0005)
    grip(p, -.12)
    # canon sous bouclier thermique ajouré, tube-magasin dessous
    p.cyl((0, .04, zb), (0, .45, zb), .0125, "gun_dark", seg=24, bevel=.002).cyl((0, .4495, zb), (0, .4512, zb), .0095, "gun_poly", seg=20)
    p.cyl((0, .04, zm), (0, .37, zm), .0118, "gun_dark", seg=22, bevel=.002).cyl((0, .365, zm), (0, .392, zm), .0145, "gun_orange", seg=22, bevel=.003)
    for i in range(12):  # lames du bouclier
        y = .062 + i * .0215
        p.ring((0, y, zb), (0, 1, 0), .0182, .0023, "gun_dark", 20, 5)
    for a in (35, 90, 145):
        t = math.radians(a)
        p.box((cos(t) * .0185, .18, zb + sin(t) * .0185), (.0075, .25, .0022), "gun_dark", bevel=.0007, rot=(0, 90 - a, 0))
    p.box((0, .335, .07), (.031, .02, .05), "gun_dark", bevel=.003)
    for i in range(3):  # frein de bouche denté
        p.ring((0, .418 + i * .012, zb), (0, 1, 0), .0125, .0032, "gun_dark", 24, 8)
    for i in range(6):
        a = i / 6 * 2 * pi
        p.xf = Matrix.Translation((0, 0, zb)) @ Matrix.Rotation(a, 4, "Y")
        p.prof([(.445, .009), (.445, .015), (.462, .0135), (.462, .011)], .006, "gun_edge", bevel=.0006)
    p.xf = Matrix.Identity(4)
    # cartouchière de flanc, côté joueur
    p.box((-.0225, -.05, .068), (.005, .15, .034), "gun_poly", bevel=.0015)
    for i in range(6):
        y = -.112 + i * .0245
        p.cyl((-.0325, y, .054), (-.0325, y, .096), .0092, "gun_orange", seg=18, bevel=.001).cyl((-.0325, y, .044), (-.0325, y, .055), .0098, "gold", seg=18, bevel=.0012)
        p.ring((-.0325, y, .072), (0, 0, 1), .0098, .0018, "gun_poly", 18, 6)
    # crosse pleine à évidement
    p.prof(fillet([(-.2, .09), (-.28, .078), (-.4, .076), (-.408, -.035), (-.385, -.04), (-.29, .012), (-.2, .036)], .012), .032, "gun_poly", bevel=.007)
    p.prof(fillet([(-.27, .062), (-.36, .058), (-.366, .012), (-.3, .036)], .008), .0335, "gun_orange", bevel=.001)
    p.prof(fillet([(-.398, .08), (-.418, .077), (-.424, -.038), (-.404, -.044)], .006), .036, "glove", bevel=.005)
    # visée : œilleton et guidon à fibre
    rail(p, -.12, .035, .106)
    p.box((0, -.09, .117), (.022, .016, .008), "gun_dark", bevel=.0015).ring((0, -.09, .1325), (0, 1, 0), .0098, .0021, "gun_dark", 26, 8)
    p.prof(fillet([(.385, .1), (.42, .1), (.412, .131), (.403, .131)], .003), .004, "gun_dark", bevel=.0008).cyl((0, .4, .1325), (0, .411, .1325), .002, "em_amber", seg=12)
    p.build(ao=.07)
    p = Part("scatter_pump", uv=2.5)
    p.prof(fillet([(-.07, .024), (-.06, -.016), (.055, -.018), (.07, -.004), (.07, .022)], .008), .046, "gun_poly", bevel=.008)
    for i in range(7):
        p.box((0, -.05 + i * .0165, -.003), (.0495, .0075, .03), "gun_poly", bevel=.0025)
    for s in (-1, 1):
        p.box((s * .0165, -.1, .008), (.0032, .08, .009), "gun_edge", bevel=.0008)
    p.build(ao=.04)
    p = Part("shell", uv=3)
    p.cyl((0, 0, -.03), (0, 0, .032), .0165, "gun_orange", seg=22, bevel=.0025).cyl((0, 0, -.045), (0, 0, -.026), .0178, "gold", seg=22, bevel=.0018).cyl((0, 0, -.0462), (0, 0, -.0445), .006, "gun_edge", seg=14)
    for i in range(6):
        a = i / 6 * 2 * pi
        p.box((cos(a) * .008, sin(a) * .008, .0322), (.012, .0014, .0012), "gun_poly", bevel=0, rot=(0, 0, math.degrees(a)))
    p.build(ao=.03)


# ------------------------------------------------------------------ lance-torpilles
def torpedo():
    p = Part("torpedo_gun", uv=2)
    zb, R = .07, .046
    # tube ouvert à l'avant : la torpille chargée se voit
    seg = 32
    def pipe(y0, y1, r0, r1, m, r2=None):
        ro = r0 if r2 is None else r2
        rows = [[(cos(a) * r, y, zb + sin(a) * r) for a in [k / seg * 2 * pi for k in range(seg)]] for y, r in ((y0, r1), (y0, r0), (y1, ro), (y1, r1), (y0, r1))]
        p.loft(rows, m, close=True)
    pipe(-.27, .4, R, R - .006, "gun_navy")
    pipe(.36, .415, R + .008, R - .004, "gun_dark", R + .004)
    pipe(.408, .418, R + .0045, R - .003, "gun_orange")
    pipe(-.33, -.25, R + .012, R - .004, "gun_dark", R + .002)
    for i in range(3):
        p.box((0, -.318, zb - .03 + i * .03), (.09, .004, .006), "gun_dark", bevel=.001)
    p.cyl((0, -.312, zb), (0, -.306, zb), R - .004, "gun_poly", seg=24)
    # berceaux et ceintures
    for y in (-.2, -.03, .14, .3):
        p.ring((0, y, zb), (0, 1, 0), R + .001, .0042, "gun_dark", 32, 8)
    for s in (-1, 1):  # blindages latéraux
        p.prof(fillet([(-.18, .05), (.1, .05), (.13, .07), (.1, .092), (-.16, .092), (-.185, .076)], .007), .008, "gun_white", x=s * (R + .003), bevel=.0028)
        hazard(p, s * (R + .0078), -.06, .06, .071, .02, 8)
        for i in range(5):
            p.box((s * (R + .0072), -.155 + i * .014, .071), (.0014, .007, .022), "gun_poly", bevel=0, rot=(-18, 0, 0))
        screws(p, [], .05)
        p.box((s * (R - .002), .24, zb), (.012, .1, .014), "gun_dark", bevel=.003).box((s * (R + .0045), .24, zb), (.0016, .08, .004), "em_amber", bevel=0)
    # poignées
    p.prof(fillet([(-.19, .03), (.0, .03), (-.01, .008), (-.17, .006)], .006), .034, "gun_dark", bevel=.003)
    grip(p, -.12)
    p.prof(fillet([(.12, .03), (.22, .03), (.2, .004), (.14, .004)], .006), .032, "gun_dark", bevel=.003)
    p.prof(fillet([(.15, .012), (.19, .012), (.184, -.075), (.15, -.075)], .009), .03, "gun_poly", bevel=.006)
    # viseur surélevé et batterie de lancement
    p.prof(fillet([(-.1, zb + R - .006), (.06, zb + R - .006), (.045, zb + R + .012), (-.085, zb + R + .012)], .004), .03, "gun_dark", bevel=.002)
    reflex(p, -.03, zb + R + .012, h=.036)
    p.cyl((-.034, -.14, zb + .046), (-.034, -.02, zb + .046), .0125, "gun_dark", seg=20, bevel=.003)
    for i in range(4):
        p.ring((-.034, -.12 + i * .027, zb + .046), (0, 1, 0), .0126, .0022, "em_amber" if i == 3 else "gun_orange", 20, 6)
    p.tube([(-.034, -.02, zb + .046), (-.04, .03, zb + .046), (-.045, .08, zb + .03), (-.046, .12, zb + .016)], .004, "glove", 8)
    p.build(ao=.08)
    p = Part("torp", uv=2.5)
    p.cyl((0, -.13, 0), (0, .075, 0), .034, "gun_orange", seg=28, bevel=.003).cyl((0, .075, 0), (0, .092, 0), .0345, "gun_dark", seg=28, bevel=.002)
    p.ball((0, .09, 0), (.0335, .058, .0335), "gun_dark", 24).cyl((0, .14, 0), (0, .151, 0), .008, "em_red", r2=.005, seg=14)
    for y in (-.08, .02):
        p.ring((0, y, 0), (0, 1, 0), .034, .0024, "gun_white", 28, 6)
    p.cyl((0, -.175, 0), (0, -.13, 0), .015, "gun_dark", r2=.034, seg=24).cyl((0, -.183, 0), (0, -.17, 0), .011, "gun_edge", seg=16)
    for i in range(4):
        p.xf = Matrix.Rotation(i / 4 * 2 * pi + pi / 4, 4, "Y")
        p.prof([(-.185, .012), (-.185, .04), (-.16, .041), (-.115, .03), (-.115, .02)], .003, "gun_dark", bevel=.0006)
    p.xf = Matrix.Identity(4)
    p.build(ao=.05)


# ------------------------------------------------------------------ projecteur d'arcs
def arc():
    p = Part("arc_gun", uv=2.5)
    zb = .074
    p.prof(fillet([(-.21, .05), (-.16, .032), (.0, .032), (.06, .046), (.06, .1), (-.02, .112), (-.16, .108), (-.21, .088)], .009), .05, "gun_dark", bevel=.005)
    for s in (-1, 1):
        p.prof(fillet([(-.18, .056), (-.02, .05), (.035, .062), (.03, .092), (-.03, .1), (-.165, .098)], .007), .006, "gun_yellow", x=s * .0265, bevel=.002)
        p.prof(fillet([(-.12, .062), (-.03, .058), (.0, .068), (-.03, .088), (-.115, .088)], .004), .003, "gun_dark", x=s * .0296, bevel=.0008)
        p.prof([(-.052, .083), (-.036, .083), (-.044, .075), (-.034, .075), (-.056, .061), (-.05, .072), (-.06, .072)], .0016, "em_amber", x=s * .0314, bevel=0)  # éclair
    screws(p, [(-.155, .09), (.02, .07)], .0292)
    grip(p, -.12, "gun_yellow")
    # noyau isolant et bobinage de cuivre
    p.cyl((0, .05, zb), (0, .34, zb), .0135, "gun_poly", seg=20)
    for y in (.066, .196, .3):
        p.cyl((0, y, zb), (0, y + .009, zb), .031, "gun_dark", seg=32, bevel=.002)
    for i in range(14):
        p.ring((0, .083 + i * .0082, zb), (0, 1, 0), .0222, .0043, "gold", 20, 6)
    for i in range(9):
        p.ring((0, .213 + i * .0095, zb), (0, 1, 0), .0195 - i * .0005, .0036, "gold", 20, 6)
    for a in (45, 135, 225, 315):
        t = math.radians(a)
        p.cyl((cos(t) * .028, .06, zb + sin(t) * .028), (cos(t) * .028, .305, zb + sin(t) * .028), .0022, "gun_edge", seg=8)
    # couronne : isolateurs et trois griffes autour de la bille
    p.ring((0, .33, zb), (0, 1, 0), .0265, .0072, "blade", 32, 10).ball((0, .345, zb), .0125, "em_cyan", 18)
    for i in range(3):
        a = pi / 2 + i / 3 * 2 * pi
        c, s = cos(a), sin(a)
        p.tube([(c * r, y, zb + s * r) for r, y in ((.0265, .325), (.036, .352), (.038, .385), (.028, .42), (.013, .44))], .0046, "gun_dark", 10, r_end=.0016)
        p.cyl((c * .0265, .318, zb + s * .0265), (c * .031, .336, zb + s * .031), .0074, "gun_white", seg=14, bevel=.0015)
    # condensateurs du flanc gauche, tubes lumineux dans une cage
    for z in (.052, .08):
        p.cyl((-.0365, -.085, z), (-.0365, .02, z), .0082, "em_core", seg=16)
        for y in (-.092, .014):
            p.cyl((-.0365, y, z), (-.0365, y + .014, z), .0105, "gun_edge", seg=18, bevel=.0015)
        for i in range(4):
            p.ring((-.0365, -.062 + i * .021, z), (0, 1, 0), .0088, .0016, "gun_dark", 18, 6)
    p.tube([(-.0365, .028, .052), (-.038, .05, .05), (-.03, .07, .052), (-.022, .085, .058)], .0034, "gun_orange", 8)
    p.tube([(-.0365, .028, .08), (-.04, .055, .082), (-.032, .078, .088), (-.02, .09, .09)], .0034, "gun_orange", 8)
    # radiateur, poignée avant, crosse
    for i in range(9):
        y = -.15 + i * .0135
        p.prof(fillet([(y, .104), (y + .005, .104), (y + .003, .125), (y - .002, .125)], .0008), .034, "gun_dark", bevel=.0008)
    p.prof(fillet([(.1, .05), (.21, .05), (.2, .03), (.12, .024)], .005), .03, "gun_dark", bevel=.003)
    p.prof(fillet([(.14, .034), (.18, .034), (.175, -.06), (.142, -.06)], .009), .029, "gun_poly", bevel=.006)
    p.prof(fillet([(-.2, .092), (-.32, .082), (-.33, -.02), (-.3, -.026), (-.285, .03), (-.2, .048)], .01), .032, "gun_poly", bevel=.006)
    p.prof(fillet([(-.318, .086), (-.336, .083), (-.344, -.022), (-.324, -.028)], .005), .036, "glove", bevel=.004)
    p.build(ao=.07)


# ------------------------------------------------------------------ outil de découpe
def knife():
    p = Part("knife", uv=3)
    # lame : tranchant vers l'avant (+Z), dos dentelé, gorge ; sections le long de Y
    rows = []
    for y, lo, hi in ((.062, -.012, .02), (.085, -.0125, .0215), (.13, -.0125, .0225), (.17, -.0115, .022), (.2, -.008, .0185), (.222, -.003, .013), (.238, .0035, .0065)):
        t = .0021 * min(1, (hi - lo) / .02)
        m = lo + (hi - lo) * .55
        rows.append([(0, y, hi), (t, y, m), (t, y, lo + .002), (t * .6, y, lo), (-t * .6, y, lo), (-t, y, lo + .002), (-t, y, m)])
    p.loft(rows, "blade", close=True, caps=True)
    for i in range(7):  # dents de scie au dos
        y = .078 + i * .0125
        p.prof([(y, -.011), (y + .0105, -.011), (y + .002, -.0165)], .003, "blade", bevel=0)
    for s in (-1, 1):
        p.prof(fillet([(.074, -.0045), (.165, -.0045), (.172, .0), (.074, .001)], .002), .0008, "gun_dark", x=s * .0021, bevel=0)
    p.prof(fillet([(.05, -.03), (.062, -.027), (.064, .03), (.052, .034)], .003), .018, "gun_dark", bevel=.0022)
    # manche surmoulé
    p.prof(fillet([(.054, -.0125), (.054, .016), (.02, .0195), (-.025, .016), (-.066, .02), (-.07, -.012), (-.02, -.0155), (.02, -.0125)], .006), .0235, "gun_poly", bevel=.006)
    for i in range(7):
        p.box((0, -.048 + i * .0145, .003), (.0252, .005, .024), "glove", bevel=.0018)
    p.prof(fillet([(-.064, -.0135), (-.064, .021), (-.084, .017), (-.084, -.0095)], .004), .026, "gun_orange", bevel=.003)
    p.ring((0, -.0835, .004), (1, 0, 0), .0075, .002, "gun_edge", 18, 6)
    p.build(ao=.03)


def weapons():
    hands()
    harpoon()
    plasma()
    scatter()
    torpedo()
    arc()
    knife()
    export("weapons")
