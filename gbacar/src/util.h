#ifndef GBACAR_UTIL_H
#define GBACAR_UTIL_H
#include "gba.h"

// 16.16 fixed point helpers
INLINE fix32 fx_mul(fix32 a, fix32 b) { return (fix32)(((s64)a * b) >> FIX_SHIFT); }
INLINE fix32 fx_div(fix32 a, fix32 b) { return b ? (fix32)(((s64)a << FIX_SHIFT) / b) : 0; }

// 1/s in 8.8 for a small integer s (used for perspective 1/(y-H))
extern const u16 inv_8_8[256]; // inv_8_8[s] = round(256/s), s>=1

// simple xorshift for procedural textures
u32 rnd_next(void);

// write a 4bpp / 8bpp pixel into a tile buffer
void put4(u8 *tile, int x, int y, int w, u8 c);
void put8(u8 *tile, int x, int y, int w, u8 c);

#endif
