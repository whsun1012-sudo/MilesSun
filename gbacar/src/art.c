#include "art.h"
#include "gfx.h"

void art_init(void)
{
	// force display off while we upload
	REG_DISPCNT = 0;

	// palettes
	dma_copy32(pal_bg_mem,  gfx_pal_bg,  256);
	dma_copy32(pal_obj_mem, gfx_pal_obj, 64);

	// BG2 road tiles (charblock 0)
	dma_copy32(&tile_mem[0][0], gfx_road_tiles, ROAD_NTILES * 16);
	// BG2 road map (screenblock 8) - 4096 bytes = 1024 words
	dma_copy32(se_mem[8], gfx_road_map, 4096 / 4);

	// BG0 font tiles (charblock 2) - 2048 bytes = 512 words
	dma_copy32(&tile_mem[2][0], gfx_font_tiles, 2048 / 4);
	// clear BG0 text map (screenblock 24) to transparent (tile 0)
	wset(se_mem[24], 0, 32 * 32 * 2);

	// OBJ car sprite (4bpp 32x32 -> tile 0) - 512 bytes = 128 words
	dma_copy32(tile_mem_obj, gfx_car_tile, 512 / 4);
}
