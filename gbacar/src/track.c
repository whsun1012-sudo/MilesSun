#include "track.h"

// Lateral displacement per segment (v-units) and hill height per segment.
// Both arrays sum to zero -> seamless lap wrap.
static const s16 track_curve[128] =
{
	  15,   24,   32,   36,   38,   36,   33,   27,
	  21,   15,   10,    7,    6,    8,   11,   15,
	  19,   23,   26,   27,   27,   26,   24,   23,
	  22,   23,   24,   26,   28,   29,   28,   25,
	  20,   12,    2,   -9,  -21,  -31,  -40,  -45,
	 -48,  -48,  -45,  -40,  -35,  -29,  -24,  -21,
	 -19,  -18,  -19,  -19,  -19,  -18,  -17,  -14,
	 -10,   -7,   -4,   -2,   -2,   -4,   -7,  -11,
	 -15,  -18,  -20,  -19,  -15,   -8,    1,   11,
	  22,   32,   40,   46,   49,   49,   48,   44,
	  41,   37,   33,   31,   29,   27,   26,   24,
	  20,   15,    9,    3,   -5,  -11,  -16,  -19,
	 -20,  -18,  -14,   -8,   -2,    3,    6,    7,
	   6,    1,   -5,  -13,  -21,  -28,  -34,  -39,
	 -41,  -41,  -40,  -38,  -36,  -34,  -33,  -33,
	 -32,  -31,  -30,  -26,  -21,  -14,   -5,    1,
};
static const s16 track_hill[128] =
{
	   0,    4,    8,   11,   14,   15,   16,   16,
	  15,   14,   12,   10,    9,    7,    6,    6,
	   6,    6,    6,    6,    6,    6,    4,    3,
	   0,   -3,   -6,   -9,  -13,  -16,  -18,  -19,
	 -20,  -19,  -18,  -16,  -13,   -9,   -6,   -3,
	   0,    3,    4,    6,    6,    6,    6,    6,
	   6,    6,    6,    7,    9,   10,   12,   14,
	  15,   16,   16,   15,   14,   11,    8,    4,
	   0,   -4,   -8,  -11,  -14,  -15,  -16,  -16,
	 -15,  -14,  -12,  -10,   -9,   -7,   -6,   -6,
	  -6,   -6,   -6,   -6,   -6,   -6,   -4,   -3,
	   0,    3,    6,    9,   13,   16,   18,   19,
	  20,   19,   18,   16,   13,    9,    6,    3,
	   0,   -3,   -4,   -6,   -6,   -6,   -6,   -6,
	  -6,   -6,   -6,   -7,   -9,  -10,  -12,  -14,
	 -15,  -16,  -16,  -15,  -14,  -11,   -8,   -4,
};

// cumulative displacement up to (but not including) segment i
static s32 cumx[TRACK_NSEG];
static s32 cumy[TRACK_NSEG];

void track_init(void)
{
	s32 sx = 0, sy = 0;
	for (int i = 0; i < TRACK_NSEG; i++) {
		cumx[i] = sx;
		cumy[i] = sy;
		sx += track_curve[i];
		sy += track_hill[i];
	}
}

// sample cumulative lateral displacement at integer v-pixel coordinate z
static inline s32 sample_x(s32 z)
{
	int seg = (int)((u32)z >> 8) & (TRACK_NSEG - 1);
	int f   = (int)((u32)z & 0xFF);            // 0..255 within segment
	return cumx[seg] + ((s32)track_curve[seg] * f >> 8);
}

static inline s32 sample_y(s32 z)
{
	int seg = (int)((u32)z >> 8) & (TRACK_NSEG - 1);
	int f   = (int)((u32)z & 0xFF);
	return cumy[seg] + ((s32)track_hill[seg] * f >> 8);
}

s32 track_curve_rel(fix32 pos, fix32 dist)
{
	s32 p = (s32)(pos >> 16);
	s32 d = (s32)(dist >> 16);
	return sample_x(p + d) - sample_x(p);
}

s32 track_hill_rel(fix32 pos, fix32 dist)
{
	s32 p = (s32)(pos >> 16);
	s32 d = (s32)(dist >> 16);
	return sample_y(p + d) - sample_y(p);
}
