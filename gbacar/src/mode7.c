#include "mode7.h"
#include "track.h"

// Per-scanline affine register buffer, 8 u16 per line = {PA,PB,PC,PD,Xlo,Xhi,Ylo,Yhi}
// Matches IO layout at 0x04000020 (BG2PA..BG2Y).
static u16 mode7_table[160 * 8] __attribute__((aligned(4)));

void mode7_build_table(const Camera *cam)
{
	s32 pos_px  = (s32)(cam->pos  >> 16);
	s32 camx_px = (s32)(cam->camx >> 16);
	u16 *row = mode7_table;

	for (int y = 0; y < SCR_H; y++, row += 8) {
		if (y < HORIZON) {
			// Above horizon BG2 is windowed out; write a benign 1:1 mapping.
			row[0] = 256; row[1] = 0; row[2] = 0; row[3] = 256;
			row[4] = 0; row[5] = 0; row[6] = 0; row[7] = 0;
			continue;
		}
		s32 dy = y - HORIZON;            // 1..(159-H)
		s32 d  = PERSPECTIVE / dy;       // depth ahead (world px)
		s32 pa = (CAMH << 8) / dy;       // 8.8 texture scale
		if (pa > 32767) pa = 32767;

		fix32 dist = (fix32)d << 16;
		s32 curve = track_curve_rel(cam->pos, dist);
		s32 hill  = track_hill_rel(cam->pos, dist);

		s32 u = 256 + camx_px + curve;
		s32 v = pos_px + d - hill * HILL_GAIN;

		s32 X = (u << 8) - pa * 120;
		s32 Y = (v << 8) - pa * y  - (hill << 8) * HILL_GAIN;

		row[0] = (u16)pa;
		row[1] = 0;
		row[2] = 0;
		row[3] = (u16)pa;
		row[4] = (u16)(X & 0xFFFF);
		row[5] = (u16)((X >> 16) & 0xFFFF);
		row[6] = (u16)(Y & 0xFFFF);
		row[7] = (u16)((Y >> 16) & 0xFFFF);
	}
}

void mode7_hdma_start(void)
{
	// Write the full 32-bit control register in one shot: count (low half)
	// + flags (high half). Writing flags to the 16-bit _H alias would
	// truncate the high-half bits to zero and never enable the DMA.
	REG_DMA1CNT = 0;
	REG_DMA1SAD  = (u32)mode7_table;
	REG_DMA1DAD  = 0x04000020;
	REG_DMA1CNT  = DMA_ENABLE | DMA_REPEAT | DMA_AT_HBLANK | DMA_DST_RELOAD | DMA_16 | 8;
}

void mode7_init(void)
{
	REG_DISPCNT = DCNT_MODE1 | DCNT_WIN0 | DCNT_BG0 | DCNT_BG2 | DCNT_OBJ | DCNT_OBJ_1D;

	REG_BG2CNT = BG_CBB(0) | BG_SBB(8) | BG_8BPP | BG_AFF_64x64 | BG_WRAP | BG_PRIO(2);
	REG_BG0CNT = BG_CBB(2) | BG_SBB(24) | BG_4BPP | BG_PRIO(0);
	REG_BG0HOFS = 0;
	REG_BG0VOFS = 0;

	// Window 0 restricts BG2 to the road area (below horizon); outside only
	// BG0 + OBJ are visible, so palette[0] (sky) shows above the horizon.
	REG_WIN0H = WIN_BUILD(0, SCR_W);
	REG_WIN0V = WIN_BUILD(HORIZON, SCR_H);
	REG_WININ  = WIN_BUILD(WIN_BG0 | WIN_BG2 | WIN_OBJ, WIN_BG0 | WIN_BG2 | WIN_OBJ);
	REG_WINOUT = WIN_BUILD(WIN_BG0 | WIN_OBJ, 0);

	// initial affine state (overwritten by HDMA)
	REG_BG2PA = 256; REG_BG2PB = 0; REG_BG2PC = 0; REG_BG2PD = 256;
	REG_BG2X = 0; REG_BG2Y = 0;

	mode7_hdma_start();
}

int mode7_project(s32 d, s32 dx, int *sx, int *sy, int *scale8)
{
	if (d < 8) return 0;
	int y = HORIZON + PERSPECTIVE / d;
	if (y > SCR_H + 48) y = SCR_H + 48;   // clamp very-near cars
	int x = 120 + (int)((s64)dx * FOCAL / d);
	int s = 51200 / d;
	if (s < SPR_SCALE_MIN) s = SPR_SCALE_MIN;
	if (s > SPR_SCALE_MAX) s = SPR_SCALE_MAX;
	*sx = x; *sy = y; *scale8 = s;
	return (y > HORIZON - 16 && y < SCR_H + 64 && x > -64 && x < SCR_W + 64);
}
