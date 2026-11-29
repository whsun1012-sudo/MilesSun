#include "car.h"
#include "util.h"

Car cars[N_CARS];
u32 frame_counter = 0;

static const fix32 ai_factor[N_CARS] = { 0, FIX(0.95), FIX(0.99), FIX(0.93) };

static void advance_pos(Car *c)
{
	c->pos += c->speed;
	s32 p = (s32)(c->pos >> 16);
	if (p >= TRACK_LEN) {
		c->pos -= I2F(TRACK_LEN);
		if (c->speed > 0) { c->lap++; c->just_lapped = 1; }
	} else if (p < 0) {
		c->pos += I2F(TRACK_LEN);
		if (c->speed < 0) { c->lap--; if (c->lap < 0) c->lap = 0; }
	}
}

static void clamp_camx(Car *c)
{
	if (c->camx >  I2F(CAMX_LIMIT)) c->camx =  I2F(CAMX_LIMIT);
	if (c->camx < -I2F(CAMX_LIMIT)) c->camx = -I2F(CAMX_LIMIT);
}

void cars_init(void)
{
	for (int i = 0; i < N_CARS; i++) {
		cars[i].pos   = -I2F(i * 90);          // stagger behind start
		if (cars[i].pos < 0) cars[i].pos += I2F(TRACK_LEN);
		cars[i].camx  = I2F((i - 1) * 46);      // grid: 0,-46,+46
		cars[i].speed = 0;
		cars[i].lap = 0;
		cars[i].color = i;
		cars[i].just_lapped = 0;
		cars[i].lap_start = 0;
		cars[i].best_lap = -1;
		cars[i].finished = 0;
		cars[i].rank = i + 1;
	}
}

void player_update(u16 keys)
{
	Car *c = &cars[0];
	int road = on_road(c);
	fix32 vmax = road ? MAX_SPEED : OFFROAD_MAX;

	if (keys & KEY_A) {
		c->speed += ACCEL;
		if (c->speed > vmax) c->speed = vmax;
	} else if (keys & KEY_B) {
		if (c->speed > 0) c->speed -= BRAKE;
		else { c->speed -= ACCEL; if (c->speed < -REVERSE_MAX) c->speed = -REVERSE_MAX; }
	} else {
		// engine braking / friction
		fix32 f = FRICTION;
		if (!road) f += FRICTION;
		if (c->speed > f) c->speed -= f;
		else if (c->speed < -f) c->speed += f;
		else c->speed = 0;
	}

	// steering, effectiveness scales with speed
	fix32 sfx = fx_div(c->speed < 0 ? -c->speed : c->speed, MAX_SPEED);
	if (sfx < FIX(0.25)) sfx = FIX(0.25);
	if (!road) sfx = fx_mul(sfx, FIX(0.6));
	fix32 step = fx_mul(STEER_BASE, sfx);
	if (keys & KEY_LEFT)  c->camx -= step;
	if (keys & KEY_RIGHT) c->camx += step;
	clamp_camx(c);

	advance_pos(c);
}

void ai_update(void)
{
	for (int i = 1; i < N_CARS; i++) {
		Car *c = &cars[i];
		if (c->finished) { advance_pos(c); continue; }

		s32 curve = track_curve_rel(c->pos, FIX(360));
		fix32 target = fx_mul(MAX_SPEED, ai_factor[i]);
		s32 ac = curve < 0 ? -curve : curve;
		if (ac > 140)      target = fx_mul(target, FIX(0.65));
		else if (ac > 80)  target = fx_mul(target, FIX(0.85));

		if (c->speed < target) c->speed += ACCEL;
		else c->speed -= FRICTION;
		if (!on_road(c)) { c->speed -= FRICTION * 2; target = OFFROAD_MAX; }
		if (c->speed > MAX_SPEED) c->speed = MAX_SPEED;
		if (c->speed < 0) c->speed = 0;

		// steer to follow road centre, anticipating the curve
		fix32 tgt = fx_mul(-curve, FIX(0.42));
		fix32 sfx = fx_div(c->speed, MAX_SPEED);
		if (sfx < FIX(0.3)) sfx = FIX(0.3);
		fix32 step = fx_mul(STEER_BASE, sfx);
		if (c->camx < tgt - FIX(8))      c->camx += step;
		else if (c->camx > tgt + FIX(8)) c->camx -= step;
		clamp_camx(c);

		advance_pos(c);
	}
}

void collisions_update(void)
{
	for (int i = 0; i < N_CARS; i++) {
		for (int j = i + 1; j < N_CARS; j++) {
			Car *a = &cars[i], *b = &cars[j];
			s32 dp = (s32)(a->pos >> 16) - (s32)(b->pos >> 16);
			if (dp >  TRACK_LEN / 2) dp -= TRACK_LEN;
			if (dp < -TRACK_LEN / 2) dp += TRACK_LEN;
			s32 dx = (s32)(a->camx >> 16) - (s32)(b->camx >> 16);
			if (dp < 0) dp = -dp;
			if (dp < 80 && dx > -44 && dx < 44) {
				if (dx == 0) dx = (i < j) ? 1 : -1;
				s32 push = (44 - (dx < 0 ? -dx : dx)) / 2 + 2;
				if (dx > 0) { a->camx += I2F(push); b->camx -= I2F(push); }
				else        { a->camx -= I2F(push); b->camx += I2F(push); }
				a->speed = fx_mul(a->speed, FIX(0.82));
				b->speed = fx_mul(b->speed, FIX(0.82));
				extern void audio_sfx_collision(void);
				audio_sfx_collision();
			}
		}
	}
}

void laps_update(void)
{
	for (int i = 0; i < N_CARS; i++) {
		Car *c = &cars[i];
		if (c->just_lapped) {
			c->just_lapped = 0;
			if (!c->finished) {
				s32 t = (s32)frame_counter - (s32)c->lap_start;
				if (c->lap > 0 && (c->best_lap < 0 || t < c->best_lap))
					c->best_lap = t;
				c->lap_start = frame_counter;
				if (c->lap >= TOTAL_LAPS) c->finished = 1;
			}
		}
	}
}

void rank_update(void)
{
	// simple insertion sort by progress desc
	int order[N_CARS];
	for (int i = 0; i < N_CARS; i++) order[i] = i;
	for (int i = 1; i < N_CARS; i++) {
		int k = order[i];
		int j = i - 1;
		while (j >= 0 && car_progress(&cars[order[j]]) < car_progress(&cars[k])) {
			order[j + 1] = order[j]; j--;
		}
		order[j + 1] = k;
	}
	for (int r = 0; r < N_CARS; r++) cars[order[r]].rank = r + 1;
}
