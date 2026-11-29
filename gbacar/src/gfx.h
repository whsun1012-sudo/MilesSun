#ifndef GBACAR_GFX_H
#define GBACAR_GFX_H
#include "gba.h"
#define ROAD_NTILES 8
#define FONT_NGLYPHS 64
extern const u16 gfx_pal_bg[256];
extern const u8  gfx_road_tiles[8*64];
extern const u8  gfx_road_map[4096];
extern const u16 gfx_pal_obj[64];
extern const u8  gfx_car_tile[512];
extern const u8  gfx_font_tiles[64*32];
#endif
