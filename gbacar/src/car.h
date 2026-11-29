#ifndef GBACAR_CAR_H
#define GBACAR_CAR_H
#include "gba.h"
#include "track.h"

#define N_CARS      4
#define TOTAL_LAPS  3

#define MAX_SPEED    FIX(9.6)
#define ACCEL        FIX(0.22)
#define BRAKE        FIX(0.50)
#define REVERSE_MAX  FIX(3.2)
#define FRICTION     FIX(0.05)
#define OFFROAD_MAX  FIX(4.4)
#define STEER_BASE   FIX(1.0)
#define CAMX_LIMIT   200

typedef struct {
	fix32 pos;       // distance along track (16.16 v-units)
	fix32 camx;      // lateral offset from road centre
	fix32 speed;     // v-units / frame
	int   lap;       // laps completed (display = lap + 1)
	int   color;     // OBJ palette bank
	int   just_lapped;
	u32   lap_start; // frame counter at start of this lap
	s32   best_lap;  // best lap in frames (-1 none)
	int   finished;
	int   rank;
} Car;

extern Car cars[N_CARS];
extern u32 frame_counter;

void cars_init(void);
void player_update(u16 keys);
void ai_update(void);
void collisions_update(void);
void laps_update(void);     // handle just_lapped -> timing/finish
void rank_update(void);

static inline int on_road(const Car *c) {
	return ((c->camx >> 16) >= -ROAD_HALF_W && (c->camx >> 16) <= ROAD_HALF_W);
}
static inline s32 car_progress(const Car *c) {
	return c->lap * TRACK_LEN + (s32)(c->pos >> 16);
}

#endif
