#!/usr/bin/env python3
"""Generate GBA graphics data as C arrays: bg palette, road tiles+map,
object palettes, car sprite (4bpp 32x32), font tiles (4bpp 8x8).
Output: src/gfx.h, src/gfx.c
"""
from PIL import Image, ImageDraw, ImageFont
import os

OUT = os.path.join(os.path.dirname(__file__), "..", "src")

# ---------- BG palette (256 x 16-bit, indices 0..15 used by road, 12..15 text)
pal = [0]*256
def rgb16(r,g,b): return (r&31)|((g&31)<<5)|((b&31)<<10)
PAL = {
 0: rgb16( 7, 13, 26),  # sky / backdrop / transparent
 1: rgb16(10, 26,  9),  # grass dark
 2: rgb16(16, 31, 12),  # grass light
 3: rgb16(22, 22, 27),  # road
 4: rgb16(28, 28, 33),  # road light
 5: rgb16(28,  6,  6),  # rumble red
 6: rgb16(30, 30, 30),  # rumble white
 7: rgb16(24, 21, 11),  # sand
 8: rgb16( 6, 17,  6),  # tree dark
 9: rgb16(12, 23,  9),  # tree light
 10: rgb16(20, 20, 24), # kerb
 11: rgb16(28, 30, 14), # flower
 12: rgb16(31, 31, 31), # text white
 13: rgb16(20, 20, 10), # text shadow
 14: rgb16(31, 28,  6), # text yellow
 15: rgb16(30,  8,  8), # text red
}
for i in range(16):
    pal[i] = PAL[i]

# ---------- road tiles (8x8, 8bpp)
import random
random.seed(1)
def tile_grass(base, speckle):
    t = [[base]*8 for _ in range(8)]
    for _ in range(12):
        t[random.randint(0,7)][random.randint(0,7)] = speckle
    return t
def tile_road():
    t = [[3]*8 for _ in range(8)]
    for _ in range(6):
        t[random.randint(0,7)][random.randint(0,7)] = 4
    return t
def tile_lane():
    t = [[3]*8 for _ in range(8)]
    for y in range(8):
        t[y][3] = 6; t[y][4] = 6
    return t
def tile_rumble(a,b):
    t = []
    for y in range(8):
        t.append([a if (y<4) else b for _ in range(8)])
    return t
def tile_sand():
    t = [[7]*8 for _ in range(8)]
    for _ in range(10):
        t[random.randint(0,7)][random.randint(0,7)] = 1
    return t
def tile_tree():
    t = [[1]*8 for _ in range(8)]
    for y in range(1,7):
        for x in range(1,7):
            if (x-4)**2+(y-4)**2 <= 8:
                t[y][x] = 9 if (x+y)%2 else 8
    return t

tiles = [
    tile_grass(1,2),   # 0
    tile_grass(2,1),   # 1
    tile_road(),       # 2
    tile_lane(),       # 3
    tile_rumble(5,6),  # 4
    tile_rumble(6,5),  # 5
    tile_sand(),       # 6
    tile_tree(),       # 7
]
NTILES = len(tiles)

# flatten tiles to bytes (row-major, 1 byte/pixel)
tile_bytes = bytearray()
for t in tiles:
    for y in range(8):
        for x in range(8):
            tile_bytes.append(t[y][x])

# ---------- road map 64x64 (u8)
road_map = bytearray(64*64)
CENTER = 256
def setcell(cx, cy, idx):
    road_map[cy*64 + cx] = idx
for cy in range(64):
    v = cy*8
    vmod256 = v & 255
    for cx in range(64):
        u = cx*8
        du = abs(u - CENTER)
        if du < 60:
            # road
            if 252 <= u <= 259 and (vmod256 < 128):
                setcell(cx, cy, 3)
            else:
                setcell(cx, cy, 2)
        elif du < 70:
            # rumble strip, alternates per segment (256)
            setcell(cx, cy, 4 if (vmod256 < 128) else 5)
        elif du < 84:
            setcell(cx, cy, 6)  # sand shoulder
        else:
            # grass; scatter trees & flowers deterministically
            h = (cx*7 + cy*13) & 31
            if h == 0:
                setcell(cx, cy, 7)
            else:
                setcell(cx, cy, (cx+cy) & 1)

# ---------- object palettes (4 cars x 16 colors)
def obj_pal(body):
    p = [0]*16
    p[0] = 0  # transparent
    p[1] = body
    p[2] = rgb16(6,6,8)       # outline
    p[3] = rgb16(22,24,30)    # windshield
    p[4] = rgb16(10,10,12)    # wheel
    p[5] = rgb16(28,28,30)    # light highlight
    return p
obj_pals = [
    obj_pal(rgb16(28, 6,  6)),   # red (player)
    obj_pal(rgb16( 6, 12,28)),   # blue
    obj_pal(rgb16( 8, 24, 8)),   # green
    obj_pal(rgb16(28, 22, 6)),   # yellow
]

# ---------- car sprite 32x32 4bpp
img = Image.new("P", (32,32), 0)
# draw via RGBA then map colors by exact value
car = Image.new("RGBA", (32,32), (0,0,0,0))
d = ImageDraw.Draw(car)
# body (top-down): narrow at front/back, wide middle
d.rounded_rectangle((8,4,23,27), radius=5, fill=(255,0,0,255), outline=(0,0,0,255))
# windshield
d.rounded_rectangle((11,9,20,16), radius=2, fill=(200,200,255,255))
# rear window
d.rounded_rectangle((12,19,19,23), radius=1, fill=(170,170,210,255))
# wheels
for (wx,wy) in [(7,8),(24,8),(7,20),(24,20)]:
    d.rectangle((wx,wy,wx+3,wy+6), fill=(40,40,40,255))
# highlight stripe
d.rectangle((15,5,16,26), fill=(255,255,255,255))

colmap = {(255,0,0,255):1,(0,0,0,255):2,(200,200,255,255):3,(40,40,40,255):4,
          (255,255,255,255):5,(170,170,210,255):3}
car_bytes = bytearray(32*16)  # 4bpp: 2 px/byte
for y in range(32):
    for x in range(0,32,2):
        lo = colmap.get(car.getpixel((x,y)), 0)
        hi = colmap.get(car.getpixel((x+1,y)), 0)
        car_bytes[y*16 + (x>>1)] = lo | (hi<<4)

# ---------- font tiles: ASCII 32..95 (64 glyphs) 4bpp 8x8
font_path = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
font = ImageFont.truetype(font_path, 11)
font_bytes = bytearray(64*32)
for i,ch in enumerate(range(32,96)):
    g = Image.new("L", (10,12), 0)
    dd = ImageDraw.Draw(g)
    try:
        dd.text((0,0), chr(ch), font=font, fill=255)
    except Exception:
        pass
    # crop to bounding box of ink
    bbox = g.getbbox()
    if bbox:
        g = g.crop(bbox)
    # fit into 8x8 (scale down if needed), center
    W,H = g.size
    if W>7 or H>7:
        scale = min(7/W, 7/H)
        g = g.resize((max(1,int(W*scale)), max(1,int(H*scale))), Image.LANCZOS)
    canvas = Image.new("L", (8,8), 0)
    W,H = g.size
    ox = (8-W)//2; oy = (8-H)//2
    canvas.paste(g, (ox, oy))
    px = canvas.load()
    # 4bpp: shadow(13) at +1 then white(12)
    tile = bytearray(32)
    for y in range(8):
        for x in range(0,8,2):
            def idx(x0):
                v = px[x0,y]
                if v<40: return 0
                return 12 if v>150 else 13
            lo = idx(x); hi = idx(x+1)
            tile[y*4 + (x>>1)] = lo | (hi<<4)
    font_bytes[i*32:(i+1)*32] = tile

# ---------- emit C
def emit_u8(name, data, per=16):
    lines=[]; lines.append(f"const u8 {name}[{len(data)}] = {{")
    for off in range(0,len(data),per):
        lines.append("\t"+", ".join(f"0x{b:02x}" for b in data[off:off+per])+",")
    lines.append("};")
    return "\n".join(lines)
def emit_u16(name, data, per=8):
    lines=[]; lines.append(f"const u16 {name}[{len(data)}] = {{")
    for off in range(0,len(data),per):
        lines.append("\t"+", ".join(f"0x{v:04x}" for v in data[off:off+per])+",")
    lines.append("};")
    return "\n".join(lines)

obj_flat = []
for p in obj_pals: obj_flat += p

h = f"""#ifndef GBACAR_GFX_H
#define GBACAR_GFX_H
#include "gba.h"
#define ROAD_NTILES {NTILES}
#define FONT_NGLYPHS 64
extern const u16 gfx_pal_bg[256];
extern const u8  gfx_road_tiles[{NTILES}*64];
extern const u8  gfx_road_map[4096];
extern const u16 gfx_pal_obj[{4*16}];
extern const u8  gfx_car_tile[512];
extern const u8  gfx_font_tiles[64*32];
#endif
"""
c = f"""#include "gfx.h"
{emit_u16("gfx_pal_bg", pal)}
{emit_u8("gfx_road_tiles", tile_bytes)}
{emit_u8("gfx_road_map", road_map)}
{emit_u16("gfx_pal_obj", obj_flat)}
{emit_u8("gfx_car_tile", car_bytes)}
{emit_u8("gfx_font_tiles", font_bytes)}
"""
os.makedirs(OUT, exist_ok=True)
with open(os.path.join(OUT,"gfx.h"),"w") as f: f.write(h)
with open(os.path.join(OUT,"gfx.c"),"w") as f: f.write(c)
print("gfx generated:", len(tile_bytes), "tile bytes;", len(road_map), "map bytes; car", len(car_bytes), "; font", len(font_bytes))
