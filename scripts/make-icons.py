"""Generates the PWA / home-screen icons (public/*.png) with no dependencies.
The icon is a "C" ring whose echo lags behind it, like the shadow in the game."""
import math, struct, zlib, sys

def render(size):
    S = size
    cx = cy = S / 2
    def smooth(d, w=1.2):  # 1 inside, 0 outside, soft edge in pixels
        return max(0.0, min(1.0, 0.5 - d / w))
    def c_shape(x, y, ox, r0, r1):
        dx, dy = x - cx - ox, y - cy
        r = math.hypot(dx, dy)
        ang = abs(math.atan2(dy, dx))  # 0 = pointing right
        ring = smooth(max(r0 - r, r - r1), 1.5 * S / 512)
        gap = smooth(-(ang - 0.62) * r, 1.5 * S / 512)  # opening on the right
        return ring * (1 - gap)
    rows = []
    for j in range(S):
        row = bytearray([0])
        for i in range(S):
            x, y = i + 0.5, j + 0.5
            u = (x - cx) / S; v = (y - cy) / S
            vign = max(0.0, 1 - (u * u + v * v) * 2.2)
            r, g, b = 5 + 10 * vign, 7 + 22 * vign, 13 + 24 * vign
            # faint grid rings
            rr = math.hypot(x - cx, y - cy) / S
            for k in (0.34, 0.45):
                a = smooth(abs(rr - k) * S, 2.0 * S / 512) * 0.35
                r += (25 - r) * a; g += (227 - g) * a; b += (201 - b) * a
            sc = S / 512
            echo = c_shape(x, y, 40 * sc, 118 * sc, 168 * sc) * 0.55
            r += (77 - r) * echo; g += (243 - g) * echo; b += (255 - b) * echo
            main = c_shape(x, y, -14 * sc, 118 * sc, 168 * sc)
            r += (233 - r) * main; g += (255 - g) * main; b += (251 - b) * main
            row += bytes((int(min(255, r)), int(min(255, g)), int(min(255, b))))
        rows.append(bytes(row))
    raw = b''.join(rows)
    def chunk(t, d):
        c = struct.pack('>I', len(d)) + t + d
        return c + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', S, S, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')

for name, size in (('icon-512.png', 512), ('icon-192.png', 192), ('apple-touch-icon.png', 180)):
    open(f'public/{name}', 'wb').write(render(size))
    print('wrote', name)
