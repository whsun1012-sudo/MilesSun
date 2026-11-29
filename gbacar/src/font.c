#include "font.h"

static u16 bg0_map[32 * 32];   // shadow of BG0 text map (32x32, 4bpp)

void font_clear(void) { wset(bg0_map, 0, sizeof(bg0_map)); }

void font_puts(int x, int y, const char *s, int pal)
{
	if (y < 0 || y >= 32) return;
	u16 *row = &bg0_map[y * 32];
	u16 p = (u16)((pal & 15) << 12);
	while (*s) {
		u8 c = (u8)*s++;
		if (c < 32 || c > 95) c = '?';
		int idx = c - 32;
		if (x >= 0 && x < 32) row[x] = (u16)idx | p;
		x++;
		if (x >= 32) break;
	}
}

void font_puti(int x, int y, int v, int pal)
{
	char buf[8];
	int n = 0, neg = 0;
	unsigned u;
	if (v < 0) { neg = 1; u = (unsigned)(-v); } else u = (unsigned)v;
	if (u == 0) buf[n++] = '0';
	while (u) { buf[n++] = (char)('0' + u % 10); u /= 10; }
	if (neg) buf[n++] = '-';
	char out[8];
	for (int i = 0; i < n; i++) out[i] = buf[n - 1 - i];
	out[n] = 0;
	font_puts(x, y, out, pal);
}

void font_upload(void) { dma_copy32(se_mem[24], bg0_map, sizeof(bg0_map) / 4); }
