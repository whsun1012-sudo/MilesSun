#include "util.h"

static u32 rng_state = 0x12345678;

u32 rnd_next(void)
{
	// xorshift32
	u32 x = rng_state;
	x ^= x << 13;
	x ^= x >> 17;
	x ^= x << 5;
	rng_state = x;
	return x;
}

// 4bpp tile: 2 pixels per byte, low nibble first, rows sequential.
void put4(u8 *tile, int x, int y, int w, u8 c)
{
	int stride = (w + 1) >> 1;
	u8 *p = &tile[y * stride + (x >> 1)];
	if (x & 1) *p = (*p & 0x0F) | (c << 4);
	else       *p = (*p & 0xF0) | (c & 0x0F);
}

// 8bpp tile: 1 byte per pixel, rows sequential.
void put8(u8 *tile, int x, int y, int w, u8 c)
{
	tile[y * w + x] = c;
}
