#ifndef GBACAR_SPRITE_H
#define GBACAR_SPRITE_H
#include "gba.h"

void sprite_init(void);
void sprite_hide_all(void);
void sprite_set_affine(int a, s16 pa, s16 pb, s16 pc, s16 pd);
void sprite_set_obj(int slot, u16 attr0, u16 attr1, u16 attr2);
void sprite_upload(void);   // DMA shadow -> OAM (call in VBlank)

#endif
