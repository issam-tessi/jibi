"""Generates the Ghost mark geometry: a faceted hexagonal shell around a glowing eye.

Prints JSON with the six plate polygons (in a 1024 box) so the SVG files and the in-app <Logo /> share one source.
Run: python3 scripts/icon/ghost-mark.py
"""
import json, math

C = 512
RX, RY = 352, 404          # outer shell: a slightly tall hexagon
IRX, IRY = 196, 214         # inner opening the plates stop at
GAP = 13                    # half the gap between plates

def hexagon(rx, ry):
    return [(C + rx * math.cos(math.radians(a)), C + ry * math.sin(math.radians(a))) for a in range(-90, 270, 60)]

def inset(poly, d):
    """Offset a convex polygon's edges inward by d."""
    n = len(poly)
    # signed area tells winding
    area = sum(poly[i][0] * poly[(i + 1) % n][1] - poly[(i + 1) % n][0] * poly[i][1] for i in range(n))
    s = 1 if area > 0 else -1
    lines = []
    for i in range(n):
        (x1, y1), (x2, y2) = poly[i], poly[(i + 1) % n]
        dx, dy = x2 - x1, y2 - y1
        L = math.hypot(dx, dy)
        nx, ny = -dy / L * s, dx / L * s  # inward normal
        lines.append(((x1 + nx * d, y1 + ny * d), (dx, dy)))
    out = []
    for i in range(n):
        (p, r), (q, t) = lines[i - 1], lines[i]
        cross = r[0] * t[1] - r[1] * t[0]
        u = ((q[0] - p[0]) * t[1] - (q[1] - p[1]) * t[0]) / cross
        out.append((p[0] + r[0] * u, p[1] + r[1] * u))
    return out

outer, inner = hexagon(RX, RY), hexagon(IRX, IRY)
plates = [inset([outer[i], outer[(i + 1) % 6], inner[(i + 1) % 6], inner[i]], GAP) for i in range(6)]
print(json.dumps([[[round(x, 1), round(y, 1)] for x, y in p] for p in plates]))
