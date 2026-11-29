#ifndef GBACAR_TRACK_H
#define GBACAR_TRACK_H
#include "gba.h"

#define TRACK_SEG_LEN   256   // v-texture units per segment (power of two)
#define TRACK_NSEG      128   // number of segments in the loop
#define TRACK_LEN       (TRACK_SEG_LEN * TRACK_NSEG)

#define ROAD_HALF_W     64    // road half-width in v-units (texture px)
#define ROAD_SHOULDER   80    // shoulder/rumble outer half-width

void track_init(void);

// lateral offset of road center at (pos + dist), relative to pos.
// pos/dist are 16.16 fixed v-units.
s32 track_curve_rel(fix32 pos, fix32 dist);

// hill height offset (signed, v-units) at (pos + dist) relative to pos.
s32 track_hill_rel(fix32 pos, fix32 dist);

// current segment index (integer v-units)
static inline int track_seg_of(fix32 pos)
{
	return ((int)(pos >> 16) / TRACK_SEG_LEN) % TRACK_NSEG;
}

#endif
