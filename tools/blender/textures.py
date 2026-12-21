"""Textures PBR tileables de Deep Drift.

Chaque matériau est décrit par un champ de hauteur + un masque ; on en dérive
albedo, normal map (OpenGL) et ORM (R = AO, G = roughness, B = metallic).
Sortie : public/assets/tex/<nom>_{albedo,normal,orm}.webp
"""
import os
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

N = 1024
OUT = os.path.join(os.path.dirname(__file__), "..", "..", "public", "assets", "tex")


# ---------- bruits périodiques ----------
def fbm(seed, beta=2.0, lo=1, hi=512, stretch=(1, 1)):
    """Bruit fractal périodique (filtrage spectral), normalisé 0..1."""
    rng = np.random.default_rng(seed)
    f = np.fft.rfft2(rng.standard_normal((N, N)))
    ky = np.fft.fftfreq(N)[:, None] * N * stretch[0]
    kx = np.fft.rfftfreq(N)[None, :] * N * stretch[1]
    k = np.hypot(kx, ky)
    amp = np.where((k >= lo) & (k <= hi), np.maximum(k, 1e-6) ** (-beta / 2 - 0.5), 0)
    h = np.fft.irfft2(f * amp, s=(N, N))
    a, b = np.percentile(h, [1, 99])
    return np.clip((h - a) / (b - a), 0, 1)


def worley(seed, n, k=2):
    rng = np.random.default_rng(seed)
    pts = rng.random((n, 2)) * N
    y, x = np.mgrid[0:N, 0:N]
    d, i = cKDTree(pts, boxsize=N).query(np.stack([y.ravel(), x.ravel()], 1), k=k)
    s = np.sqrt(N * N / n)
    return d.reshape(N, N, k) / s, i[:, 0].reshape(N, N)


def warp(img, seed, amt):
    dy = ((fbm(seed, 2.4, 2, 64) - .5) * amt).astype(int)
    dx = ((fbm(seed + 1, 2.4, 2, 64) - .5) * amt).astype(int)
    y, x = np.mgrid[0:N, 0:N]
    return img[(y + dy) % N, (x + dx) % N]


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def cracks(seed, n, width):
    d, _ = worley(seed, n)
    return warp(1 - ss(0, width, d[..., 1] - d[..., 0]), seed + 7, 60)


def scratches(seed, count, length=200):
    rng = np.random.default_rng(seed)
    m = np.zeros((N, N))
    for _ in range(count):
        x, y = rng.random(2) * N
        a = rng.normal(0.4, 0.5)
        n = int(rng.random() * length + 20)
        t = np.arange(n)
        m[(y + np.sin(a) * t).astype(int) % N, (x + np.cos(a) * t).astype(int) % N] += rng.random() * np.sin(np.pi * t / n)
    return np.clip(gaussian_filter(m, 0.7, mode="wrap") * 1.6, 0, 1)


def col(*c):
    return np.array(c, float) / 255


def mix(a, b, t):
    if np.ndim(t) == 2:
        t = t[..., None]
    return a * (1 - t) + b * t


def flat(c):
    return np.ones((N, N, 3)) * c


# ---------- export ----------
def save(name, albedo, height, rough, metal=0.0, strength=6.0, ao_amt=0.7):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength * 4
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength * 4
    n = np.stack([-dx, dy, np.ones_like(dx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    blur = sum(gaussian_filter(height, s, mode="wrap") for s in (4, 12, 30)) / 3
    ao = np.clip(1 - np.maximum(blur - height, 0) * 3 * ao_amt, 0.25, 1)
    orm = np.stack([ao, np.clip(np.broadcast_to(rough, (N, N)), .04, 1), np.clip(np.broadcast_to(metal, (N, N)), 0, 1)], -1)
    os.makedirs(OUT, exist_ok=True)
    for suffix, img, size, q in (("albedo", albedo, N, 84), ("normal", n * .5 + .5, N, 86), ("orm", orm, N // 2, 82)):
        im = Image.fromarray((np.clip(img, 0, 1) * 255 + .5).astype(np.uint8))
        if size != N:
            im = im.resize((size, size), Image.BOX)
        im.save(os.path.join(OUT, f"{name}_{suffix}.webp"), quality=q, method=5)
    return name


# ---------- matériaux ----------
def rust():
    a, b, g = fbm(1, 1.9, 2), fbm(2, 1.2, 12), fbm(3, .6, 60)
    d, _ = worley(4, 900)
    pits = 1 - ss(.0, .5, d[..., 0] + b * .3)
    r = ss(.3, .62, a * .75 + b * .35)
    metal_c = mix(flat(col(70, 72, 74)), flat(col(104, 104, 102)), b)
    rust_c = mix(mix(flat(col(62, 36, 25)), flat(col(116, 68, 42)), b), flat(col(142, 92, 60)), ss(.6, 1, g * .6 + a * .4) * .6)
    alb = mix(metal_c, rust_c, r) * (1 - pits * .35)[..., None]
    return save("rust", alb, r * (.35 + g * .3) - pits * .35 + b * .1, .42 + r * .5 - (1 - r) * g * .1, 1 - r * .95, 4)


def paint():
    a, b, g = fbm(11, 1.8, 2), fbm(12, 1.2, 14), fbm(13, .5, 80)
    s = scratches(14, 260)
    chip = ss(.66, .72, a * .7 + b * .42)
    edge = ss(.6, .68, a * .7 + b * .42) * (1 - chip)
    streak = fbm(15, 1.6, 2, 200, stretch=(1, .12))
    base = mix(flat(col(214, 216, 212)), flat(col(182, 184, 178)), b) * (1 - ss(.55, 1, streak) * .28)[..., None]
    rusty = mix(flat(col(78, 46, 32)), flat(col(120, 74, 48)), g)
    alb = mix(mix(base, flat(col(150, 112, 80)), edge * .8), rusty, chip)
    alb = mix(alb, flat(col(120, 120, 118)), s * .4)
    return save("paint", alb, (1 - chip) * .5 + b * .05 - s * .15 + chip * g * .25, .34 + b * .16 + chip * .45, chip * .25, 3)


def gunmetal():
    a, g = fbm(21, 1.4, 4), fbm(22, .3, 100)
    s = scratches(23, 420, 120)
    alb = mix(flat(col(44, 47, 52)), flat(col(66, 69, 74)), a) + (s * .28)[..., None]
    return save("gunmetal", alb, g * .12 - s * .2, .36 + a * .16 + g * .08 - s * .1, .9, 1.6, .3)


def tread():
    """Tôle larmée : losanges alternés usés."""
    y, x = np.mgrid[0:N, 0:N]
    p = 128
    h = np.zeros((N, N))
    for ox, oy, sgn in ((0, 0, 1), (p // 2, p // 2, -1)):
        u, v = (x + ox) % p - p / 2, (y + oy) % p - p / 2
        r, t = (u + sgn * v) / 1.414, (u - sgn * v) / 1.414
        h = np.maximum(h, 1 - ss(.75, 1.05, np.hypot(r / 34, t / 10)))
    a, b, g = fbm(31, 1.8, 2), fbm(32, 1.2, 12), fbm(33, .5, 80)
    r = ss(.45, .75, a * .7 + b * .4 - h * .22)
    alb = mix(mix(flat(col(84, 88, 90)), flat(col(118, 120, 120)), h * .7 + b * .3), mix(flat(col(70, 44, 32)), flat(col(108, 70, 46)), g), r * .85)
    return save("tread", alb, h * .6 + g * .06 + b * .05, .4 + r * .45 - h * .08 + b * .1, .85 - r * .75, 3)


def wood():
    """Planches humides (4 par tuile), veines le long de U."""
    y, x = np.mgrid[0:N, 0:N]
    pl = y // 256
    grain = fbm(41, 1.3, 3, 400, stretch=(.6, 9))
    fine = fbm(42, .6, 30, 500, stretch=(.5, 8))
    grain = np.stack([np.roll(grain, i * 311 + 90, 1) for i in range(4)])[pl, y, x]
    gap = 1 - ss(3, 9, np.minimum(y % 256, 256 - y % 256))
    seam = np.zeros((N, N))
    for i in range(4):
        dd = np.abs(x - (i * 397 + 120) % N)
        seam = np.maximum(seam, (1 - ss(2, 7, dd)) * (pl == i))
    gap = np.maximum(gap, seam)
    wet = ss(.45, .7, fbm(43, 2.0, 2))
    tone = np.array([.92, 1.08, .84, 1.0])[pl]
    alb = mix(flat(col(74, 54, 38)), flat(col(146, 114, 82)), ss(.1, .9, grain * .8 + fine * .3)) * tone[..., None]
    alb = alb * (1 - wet * .42)[..., None] * (1 - gap * .85)[..., None]
    return save("wood", alb, grain * .3 + fine * .15 - gap * .9, .82 - wet * .5 + fine * .1, 0, 4)


def concrete():
    a, b, g = fbm(51, 1.8, 2), fbm(52, 1.1, 14), fbm(53, .3, 90)
    c = np.maximum(cracks(54, 14, .035), cracks(55, 60, .03) * ss(.55, .75, a))
    d, _ = worley(56, 1500)
    holes = (1 - ss(.08, .2, d[..., 0])) * ss(.45, .7, b)
    stain = ss(.45, .9, fbm(57, 1.7, 2, 200, stretch=(1, .15)))
    alb = mix(flat(col(116, 116, 110)), flat(col(158, 156, 148)), a * .6 + b * .3 + g * .1)
    alb = mix(alb, flat(col(70, 74, 62)), stain * .5) * (1 - c * .7 - holes * .4).clip(0, 1)[..., None]
    return save("concrete", alb, a * .25 + b * .15 + g * .06 - c * .6 - holes * .4, .82 + g * .12 - stain * .28, 0, 4.5)


def rock():
    """Basalte volcanique."""
    a, b, g = fbm(61, 2.0, 2), fbm(62, 1.4, 8), fbm(63, .6, 50)
    d, _ = worley(64, 70)
    f = warp(ss(0, .5, d[..., 1] - d[..., 0]), 65, 110)
    d2, _ = worley(66, 1600)
    ves = 1 - ss(.1, .34, d2[..., 0] + g * .1)
    h = a * .5 + f * .35 + b * .25 - ves * .22
    alb = mix(flat(col(38, 38, 42)), flat(col(98, 94, 90)), np.clip(h * .8 + g * .15, 0, 1))
    alb = mix(alb, flat(col(66, 82, 58)), ss(.6, .85, fbm(67, 1.8, 3)) * .4)
    return save("rock", alb, h, .78 + g * .18 - b * .1, 0, 6)


def sand():
    y, _ = np.mgrid[0:N, 0:N]
    a, b, g = fbm(71, 2.0, 2), fbm(72, 1.2, 20), fbm(73, .0, 120)
    rip = np.sin(y / N * 2 * np.pi * 14 + (a - .5) * 14) * .5 + .5
    d, _ = worley(74, 500)
    peb = (1 - ss(.1, .2, d[..., 0])) * ss(.6, .8, b)
    alb = mix(flat(col(150, 132, 100)), flat(col(206, 188, 150)), rip * .4 + a * .3 + g * .3)
    alb = mix(alb, flat(col(112, 104, 94)), peb)
    return save("sand", alb, rip ** 1.5 * .45 + g * .07 + b * .08 + peb * .25, .9 + g * .08, 0, 3)


def temple():
    """Blocs de pierre gravés d'un motif concentrique."""
    y, x = np.mgrid[0:N, 0:N]
    row = y // 256
    xs = (x + (row % 2) * 256) % N
    jx, jy = np.minimum(xs % 512, 512 - xs % 512), np.minimum(y % 256, 256 - y % 256)
    j = 1 - ss(4, 14, np.minimum(jx, jy))
    u, v = np.abs(xs % 512 - 256), np.abs(y % 256 - 128)
    rect = np.maximum(u - 128, v)
    carve = ((np.abs(rect - 88) < 5) | (np.abs(rect - 60) < 5) | ((np.abs(rect - 30) < 6) & (u > 40))).astype(float)
    ids = row * 2 + xs // 512
    carve = gaussian_filter(carve * np.array([1, 0, 1, 1, 0, 1, 1, 0.])[ids], 1.6, mode="wrap")
    a, b, g = fbm(81, 1.9, 2), fbm(82, 1.2, 12), fbm(83, .5, 60)
    c = cracks(84, 26, .03) * ss(.4, .7, a)
    moss = ss(.55, .85, fbm(85, 1.6, 4) + j * .25)
    alb = mix(flat(col(74, 84, 84)), flat(col(134, 138, 128)), a * .5 + b * .4 + g * .1)
    alb = alb * np.linspace(.82, 1.12, 8)[(ids * 5) % 8][..., None]
    alb = mix(alb, flat(col(48, 72, 50)), moss * .6) * (1 - np.clip(j * .6 + carve * .5 + c * .6, 0, .9))[..., None]
    return save("temple", alb, a * .2 + b * .2 + g * .06 - j * .8 - carve * .55 - c * .4, .74 + g * .15 - moss * .1, 0, 5)


def rubber():
    y, x = np.mgrid[0:N, 0:N]
    w = (np.sin(x / N * 2 * np.pi * 64) * np.sin(y / N * 2 * np.pi * 64)) * .5 + .5
    a, g = fbm(91, 1.5, 3), fbm(92, .3, 100)
    alb = mix(flat(col(30, 32, 34)), flat(col(56, 58, 60)), a * .5 + w * .3 + g * .2)
    return save("rubber", alb, w * .25 + a * .3, .72 + g * .15 - a * .15, 0, 2)


def skin():
    """Peau de créature abyssale : écailles, veines, reflets humides."""
    d, _ = worley(101, 1800)
    sc = ss(0, .35, d[..., 1] - d[..., 0])
    a, b = fbm(102, 2, 2), fbm(103, 1.3, 12)
    v = cracks(104, 40, .05)
    alb = mix(flat(col(24, 32, 40)), flat(col(84, 92, 96)), a * .6 + b * .4) * (.55 + sc * .45)[..., None]
    alb = mix(alb, flat(col(96, 44, 54)), v * .5)
    return save("skin", alb, sc * .4 + a * .3 + v * .2, .3 + b * .25 + (1 - sc) * .2, 0, 3.5)


def coral():
    d, _ = worley(111, 1300)
    p = 1 - ss(.12, .4, d[..., 0])
    a, b = fbm(112, 1.8, 2), fbm(113, 1, 20)
    alb = mix(flat(col(150, 146, 140)), flat(col(236, 228, 214)), a * .5 + b * .5) * (1 - p * .5)[..., None]
    return save("coral", alb, b * .3 - p * .5, .8 + b * .1, 0, 4)


def water():
    """Normal map de clapot + textures utilitaires (écume, bruit)."""
    h = fbm(121, 2.4, 3, 90) * .7 + (1 - np.abs(fbm(122, 2.2, 3, 60) * 2 - 1)) * .3
    save("water", flat(col(255, 255, 255)), h, .1, 0, 5)
    for s in ("albedo", "orm"):
        os.remove(os.path.join(OUT, f"water_{s}.webp"))
    d, _ = worley(123, 220)
    e = warp(d[..., 1] - d[..., 0], 124, 90)
    d2, _ = worley(125, 1400)
    foam = np.clip((1 - ss(.0, .22, e)) * .8 + (1 - ss(0, .3, warp(d2[..., 1] - d2[..., 0], 126, 40))) * .5, 0, 1)
    # R = écume, G = caustiques, B = bruit de nuages
    d3, _ = worley(127, 60)
    d4, _ = worley(128, 110)
    ca = (1 - ss(0, .3, warp(d3[..., 1] - d3[..., 0], 129, 120))) ** 2 * .6 + (1 - ss(0, .3, warp(d4[..., 1] - d4[..., 0], 131, 90))) ** 2 * .5
    im = np.stack([foam, np.clip(ca, 0, 1), fbm(130, 1.9, 2, 300)], -1)
    Image.fromarray((im * 255).astype(np.uint8)).save(os.path.join(OUT, "util.webp"), quality=90, method=5)
    return "water"


ALL = [rust, paint, gunmetal, tread, wood, concrete, rock, sand, temple, rubber, skin, coral, water]


def _run(i):
    return ALL[i]()


if __name__ == "__main__":
    only = sys.argv[1:]
    idx = [i for i, f in enumerate(ALL) if not only or f.__name__ in only]
    with ProcessPoolExecutor(4) as ex:
        for n in ex.map(_run, idx):
            print("ok", n)
