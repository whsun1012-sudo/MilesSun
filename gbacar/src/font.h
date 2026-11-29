#ifndef GBACAR_FONT_H
#define GBACAR_FONT_H
#include "gba.h"

// Text palettes (4bpp banks; glyph ink is index 12 within the bank)
#define TP_WHITE   0
#define TP_YELLOW  1
#define TP_RED     2

void font_clear(void);
void font_puts(int x, int y, const char *s, int pal);
void font_puti(int x, int y, int v, int pal);     // signed decimal
void font_upload(void);   // DMA shadow -> BG0 map (call in VBlank)

#endif
