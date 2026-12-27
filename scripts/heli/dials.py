"""
The EC130's instruments' faces, drawn (docs/PLAN-NAVETTE-HELICOPTERES.md, H8 — scripts/build-ec130-cockpit.py): crisp where the source's are 256
pixels wide. Each a square picture seen from before it, its needle's angles the tables below — degrees from the top, clockwise —, which the rig's
needles follow. The limits: EASA's type certificate data sheet R.008, section 9 (155 kt never exceeded, 125 without the engine; 375 to 405
turns with the engine, 320 to 430 without).
"""
import math

import numpy as np
from PIL import Image, ImageDraw, ImageFont

BOLD = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
WHITE, BLACK, GREEN, RED, YELLOW = (236, 238, 238), (13, 14, 15), (36, 190, 70), (222, 32, 24), (240, 208, 30)

# kt, feet a minute: the source's needles' own tables; turns a minute: ours
ASI = [(0, -3), (20, 12.84), (25, 24), (30, 35), (35, 50), (40, 65.87), (50, 96.64), (60, 127.5), (70, 157.5), (80, 182), (90, 201), (100, 216), (110, 232), (120, 247), (130, 263.5), (140, 279.3), (150, 295.56), (160, 311), (170, 327)]
VSI = [(-2000, -172), (-1500, -130), (-1000, -79), (-500, -33), (0, 0), (500, 33), (1000, 79), (1500, 130), (2000, 172)]
NR = [(0, -150), (300, -90), (450, 90), (500, 105)]
# (feet over the ground: open where it counts)
RA = [(0, 0), (100, 70), (500, 180), (1000, 235), (2500, 310), (2600, 335)]
at = lambda tab, v: float(np.interp(v, [a for a, _ in tab], [b for _, b in tab]))


class Face:
    """A face of `n` pixels, drawn four times finer: what is on it given by its angle and its radius (1: its edge)."""

    def __init__(self, n=1024, ground=BLACK):
        self.n, self.N = n, n * 4
        self.im = Image.new("RGB", (self.N, self.N), ground)
        self.d = ImageDraw.Draw(self.im)

    def p(self, deg, r):
        a = math.radians(deg - 90)
        return self.N / 2 * (1 + r * math.cos(a)), self.N / 2 * (1 + r * math.sin(a))

    def tick(self, deg, r0, r1, w, colour=WHITE):
        """a mark `w` wide (the radius's share)"""
        a = math.radians(deg - 90)
        u, v = np.array([math.cos(a), math.sin(a)]), np.array([-math.sin(a), math.cos(a)]) * w / 2
        self.d.polygon([tuple(self.N / 2 * (1 + q)) for q in (u * r0 - v, u * r1 - v, u * r1 + v, u * r0 + v)], fill=colour)

    def arc(self, a0, a1, r, w, colour):
        k = [a0 + (a1 - a0) * i / 90 for i in range(91)]
        self.d.polygon([self.p(a, r) for a in k] + [self.p(a, r - w) for a in reversed(k)], fill=colour)

    def text(self, s, x, y, size, colour=WHITE, turn=0.0):
        """centred at x, y (−1 … 1, y down), its capitals `size` tall"""
        f = ImageFont.truetype(BOLD, int(size * self.N / 2 / 0.716))
        b = f.getbbox(s)
        t = Image.new("L", (b[2] - b[0] + 8, b[3] - b[1] + 8), 0)
        ImageDraw.Draw(t).text((4 - b[0], 4 - b[1]), s, font=f, fill=255)
        if turn:
            t = t.rotate(-turn, Image.BICUBIC, expand=True)
        self.im.paste(colour, (int(self.N / 2 * (1 + x) - t.width / 2), int(self.N / 2 * (1 + y) - t.height / 2)), t)

    def label(self, s, deg, r, size, colour=WHITE, turned=False):
        x, y = self.p(deg, r)
        self.text(s, 2 * x / self.N - 1, 2 * y / self.N - 1, size, colour, deg if turned else 0.0)

    def done(self):
        return self.im.resize((self.n, self.n), Image.LANCZOS)


def airspeed():
    F = Face()
    F.arc(at(ASI, 40), at(ASI, 155), 0.93, 0.045, GREEN)
    for v in range(20, 171, 5):
        big = v % 10 == 0
        F.tick(at(ASI, v), 0.885, 0.74 if big else 0.8, 0.028 if big else 0.016)
    for v in (20, 40, 60, 80, 100, 120, 140, 160):
        F.label(str(v), at(ASI, v), 0.585, 0.105)
    F.tick(at(ASI, 155), 0.94, 0.7, 0.035, RED)
    for k in range(5):
        r = 0.94 - 0.05 * k
        F.tick(at(ASI, 125), r, r - 0.05, 0.035, RED if k % 2 == 0 else WHITE)
    F.text("AIRSPEED", 0, -0.22, 0.05)
    F.text("KNOTS", 0, 0.24, 0.05)
    return F.done()


def altimeter():
    F = Face()
    for k in range(50):
        F.tick(7.2 * k, 0.93, 0.79 if k % 5 == 0 else 0.86, 0.03 if k % 5 == 0 else 0.014)
    for k in range(10):
        # (the 2 and the 3 a little up and down: the setting's window between them)
        F.label(str(k), 36 * k, 0.655, 0.13)
    F.text("100 FT", 0, -0.42, 0.045)
    F.text("ALT", 0, 0.36, 0.055)
    return F.done()


def climb():
    """zero on the left"""
    F = Face()
    for v in range(-2000, 2001, 100):
        big = v % 500 == 0
        F.tick(at(VSI, v) - 90, 0.94, 0.77 if big else 0.85, 0.03 if big else 0.014)
    for v in (5, 10, 15):
        for s in (-1, 1):
            F.label(str(v), at(VSI, 100 * s * v) - 90, 0.62, 0.115)
    F.text("0", -0.62, 0, 0.13)
    F.text("20", 0.6, 0, 0.13)
    F.text("UP", -0.42, -0.2, 0.05)
    F.text("DN", -0.42, 0.2, 0.05)
    F.text("VERTICAL SPEED", 0.08, -0.24, 0.045)
    F.text("100 FT/MIN", 0.08, 0.24, 0.045)
    return F.done()


def rose():
    """the compass card"""
    F = Face()
    for k in range(72):
        big = k % 2 == 0
        F.tick(5 * k, 0.99, 0.83 if big else 0.9, 0.022 if big else 0.014)
    for k in range(12):
        s = {0: "N", 3: "E", 6: "S", 9: "W"}.get(k, str(3 * k))
        F.label(s, 30 * k, 0.69, 0.14 if s.isalpha() else 0.115, turned=True)
    return F.done()


def clock():
    F = Face(512)
    for k in range(60):
        F.tick(6 * k, 0.92, 0.76 if k % 5 == 0 else 0.86, 0.035 if k % 5 == 0 else 0.014)
    for k in range(1, 13):
        F.label(str(k), 30 * k, 0.6, 0.13)
    F.text("UTC", 0, 0.27, 0.075)
    return F.done()


def rotor():
    F = Face()
    F.arc(at(NR, 320), at(NR, 375), 0.95, 0.055, YELLOW)
    F.arc(at(NR, 375), at(NR, 405), 0.95, 0.055, GREEN)
    F.arc(at(NR, 405), at(NR, 430), 0.95, 0.055, YELLOW)
    for v in range(300, 451, 10):
        big = v % 50 == 0
        F.tick(at(NR, v), 0.88, 0.72 if big else 0.79, 0.03 if big else 0.016)
    for v in (100, 200):
        F.tick(at(NR, v), 0.88, 0.76, 0.02)
        F.label(str(v), at(NR, v), 0.63, 0.075)
    for v in (300, 350, 400, 450):
        F.label(str(v), at(NR, v), 0.55, 0.105)
    for v in (320, 430):
        F.tick(at(NR, v), 0.96, 0.7, 0.035, RED)
    F.text("NR", -0.2, 0.62, 0.085)
    F.text("RPM", 0.52, 0.62, 0.06)
    return F.done()


def ground():
    """the radio altimeter"""
    F = Face(512)
    for v in [*range(0, 101, 10), *range(150, 501, 50), *range(600, 1001, 100), 1500, 2000, 2500]:
        big = v in (0, 50, 100, 200, 300, 400, 500, 1000, 1500, 2000, 2500)
        F.tick(at(RA, v), 0.94, 0.76 if big else 0.84, 0.03 if big else 0.016)
    for v, s in ((0, "0"), (50, "50"), (100, "1"), (200, "2"), (300, "3"), (500, "5"), (1000, "10"), (2000, "20"), (2500, "25")):
        F.label(s, at(RA, v), 0.6, 0.1)
    F.text("RADIO ALT", 0.02, -0.18, 0.055)
    F.text("100 FT", 0.02, 0.2, 0.055)
    return F.done()


def attitude(per_deg, w=0.42):
    """The horizon's picture: `per_deg` of its height a degree. (Seen through the window: the source's reach.)"""
    n = 1024
    N = 4 * n
    im = Image.new("RGB", (N, N), (58, 142, 214))
    d = ImageDraw.Draw(im)
    d.rectangle((0, N // 2, N, N), fill=(98, 60, 32))
    d.rectangle((0, N // 2 - 14, N, N // 2 + 14), fill=WHITE)
    f = ImageFont.truetype(BOLD, 190)
    for v in range(-45, 46, 5):
        if not v:
            continue
        y = N / 2 - v * per_deg * N
        l = (w if v % 10 == 0 else w * 0.45) * N / 2
        d.rectangle((N / 2 - l, y - 11, N / 2 + l, y + 11), fill=WHITE)
        if v % 10 == 0:
            for s in (-1, 1):
                d.text((N / 2 + s * (l + 150), y), str(abs(v)), font=f, fill=WHITE, anchor="mm")
    return im.resize((n, n), Image.LANCZOS)


def bank():
    """the bank's ring: its marks over the horizon's picture"""
    F = Face(1024, (24, 25, 27))
    for a, l in ((0, 0.24), (10, 0.1), (20, 0.1), (30, 0.2), (45, 0.1), (60, 0.2)):
        for s in (-1, 1):
            F.tick(s * a, 0.99, 0.99 - l, 0.04 if l > 0.1 else 0.025)
    return F.done()


def plate(cells, size, lamps):
    """The warning panel's legends: each lamp in its cell — [(x, y, w, h), words, colour]."""
    im = Image.new("RGB", (size[0] * 4, size[1] * 4), (4, 4, 4))
    d = ImageDraw.Draw(im)
    for (x, y, w, h), words, colour in zip(cells, *zip(*lamps)):
        lines = words.split("\n")
        k = 0.4 if len(lines) == 1 else 0.36
        f = ImageFont.truetype(BOLD, int(4 * h * k))
        while max(d.textlength(s, font=f) for s in lines) > 4 * w * 0.92:
            f = ImageFont.truetype(BOLD, f.size - 4)
        for i, s in enumerate(lines):
            d.text((4 * (x + w / 2), 4 * (y + h * (0.5 + 0.42 * (i - (len(lines) - 1) / 2)))), s, font=f, fill=colour, anchor="mm")
    return im.resize(size, Image.LANCZOS)
