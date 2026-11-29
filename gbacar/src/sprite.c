#include "sprite.h"

// 128 OBJ_ATTR (8 bytes each) == 1024 bytes == 512 u16.
// Affine index `a` overlaps the fill fields of slots 4a..4a+3:
//   pa at u16 index 16a+3, pb +7, pc +11, pd +15.
static u16 oam_shadow[512] __attribute__((aligned(4)));

void sprite_hide_all(void)
{
	for (int i = 0; i < 128; i++)
		oam_shadow[i * 4] = ATTR0_HIDE;   // 0x0200
}

void sprite_set_affine(int a, s16 pa, s16 pb, s16 pc, s16 pd)
{
	int b = a * 16;
	oam_shadow[b + 3]  = (u16)pa;
	oam_shadow[b + 7]  = (u16)pb;
	oam_shadow[b + 11] = (u16)pc;
	oam_shadow[b + 15] = (u16)pd;
}

void sprite_set_obj(int slot, u16 attr0, u16 attr1, u16 attr2)
{
	oam_shadow[slot * 4]     = attr0;
	oam_shadow[slot * 4 + 1] = attr1;
	oam_shadow[slot * 4 + 2] = attr2;
}

void sprite_upload(void)
{
	dma_copy32((void *)MEM_OAM, oam_shadow, sizeof(oam_shadow) / 4);
}

void sprite_init(void)
{
	sprite_hide_all();
	sprite_upload();
}
