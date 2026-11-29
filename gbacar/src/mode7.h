#ifndef GBACAR_MODE7_H
#define GBACAR_MODE7_H
#include "gba.h"

#define SCR_W       240
#define SCR_H       160
#define HORIZON     92

#define CAMH        45          // camera height (world units) for texture scale
#define PERSPECTIVE 9000        // f * CAMH : screen_y = H + PERSPECTIVE / depth
#define FOCAL       (PERSPECTIVE / CAMH)   // = 200
#define HILL_GAIN   2

// min/max sprite scale (8.8 fixed, 256 == 1.0x)
#define SPR_SCALE_MIN  24
#define SPR_SCALE_MAX  512

typedef struct { fix32 pos; fix32 camx; } Camera;

void mode7_init(void);

// Build the per-scanline affine register table for this camera (call in VBlank).
void mode7_build_table(const Camera *cam);

// Reset HBlank DMA to read the freshly built table (call in VBlank, after build).
void mode7_hdma_start(void);

// Project a car at relative depth d (world px, >0) and lateral dx (world px).
// Returns 0 if off-screen. Fills sx, sy (screen px), scale8 (8.8 affine scale).
int mode7_project(s32 d, s32 dx, int *sx, int *sy, int *scale8);

#endif
