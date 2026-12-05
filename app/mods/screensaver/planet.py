#!/usr/bin/env python3
"""Pixelated planet bottom right, dust and noise, written as a PNG (stdlib only).
Port of the background of comcy.github.io (site/static/bg.js).
usage: planet.py OUT.png WIDTH HEIGHT BG LIT RIM DUST SPARK1,SPARK2,...   (colors #rrggbb; no-op if OUT exists)
SPARK colors dust the rim and sparkle on the surface (neon accents)."""
import math, os, random, struct, sys, zlib

S = 3  # logical pixel size of one planet "pixel"


def rgb(h):
    h = h.lstrip("#")
    return [int(h[i:i + 2], 16) for i in (0, 2, 4)]


def mix(a, z, t):
    return [v + (z[i] - v) * t for i, v in enumerate(a)]


def png(path, w, h, rows):
    def chunk(t, d):
        c = struct.pack(">I", len(d)) + t + d
        return c + struct.pack(">I", zlib.crc32(t + d))
    raw = b"".join(b"\0" + r for r in rows)
    data = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) \
        + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b"")
    tmp = path + ".tmp"
    with open(tmp, "wb") as f:
        f.write(data)
    os.replace(tmp, path)


def main(out, W, H, bg, lit, rim, dust, sparks):
    if os.path.exists(out):
        return
    bg, lit, rim, dust = map(rgb, (bg, lit, rim, dust))
    sparks = [rgb(c) for c in sparks.split(",") if c]
    dim = mix(bg, lit, .3)
    w, h = -(-W // S), -(-H // S)
    cx, cy = w * 1.25, h * 2
    R = math.hypot(w * .6 - cx, h - cy)
    L = h * .09
    rnd = random.Random(7)
    rows = []
    for y in range(h):
        f = min(1, (h - y) / (h * .12))
        px = []
        for x in range(w):
            e = R - math.hypot(x - cx, y - cy)
            n, m, o = rnd.random(), rnd.random(), rnd.random()
            if e >= 0:
                if e < 1.6:
                    q = rim
                else:
                    k = min(1, e / (R * .22))
                    q = mix(lit, dim, k * .6) if n < .85 - .55 * k else dim  # dither: darker inwards
                    if sparks and n < .03 * (1 - k):                          # neon sparkle near the rim
                        q = sparks[int(o * len(sparks))]
                    q = mix(bg, q, f)                                         # fade out at the bottom
            elif m < math.exp(e / L) * .25 + .0008:
                c = dust if not sparks or o < .6 else sparks[int(o * 10) % len(sparks)]
                q = mix(bg, c, .35 + .65 * n)                                 # dust at the rim
            else:
                q = mix(bg, dust, .03 * n)                                    # base noise
            px.append(bytes(int(c) for c in q) * S)
        row = b"".join(px)[:W * 3]
        rows.extend([row] * S)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    for old in os.listdir(os.path.dirname(out)):  # keep only the newest size/colors
        if old.startswith("planet-") and old.endswith(".png"):
            os.remove(os.path.join(os.path.dirname(out), old))
    png(out, W, H, rows[:H])


if __name__ == "__main__":
    a = sys.argv[1:]
    main(a[0], int(a[1]), int(a[2]), *a[3:8])
