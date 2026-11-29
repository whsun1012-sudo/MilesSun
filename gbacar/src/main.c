#include "gba.h"
#include "art.h"
#include "mode7.h"
#include "track.h"
#include "car.h"
#include "sprite.h"
#include "font.h"
#include "audio.h"

// camera sits LOOKAHEAD world-px behind the player
#define LOOKAHEAD 180

typedef enum { GS_TITLE, GS_COUNTDOWN, GS_RACING, GS_PAUSED, GS_FINISHED } GameState;

static Camera cam;
static GameState state;
static u16 keys, prev_keys;
static int cd_timer;          // countdown frame counter
static int last_lap_count;    // detect player lap change for SFX

// ---------------------------------------------------------------------------
// sprite placement
// ---------------------------------------------------------------------------
static void place_car(int slot, int aff, int sx, int sy, int scale8, int color)
{
	// double-size affine mode: matrix m = scale8*2  ->  256/512/1024 = 0.5x/1x/2x
	s16 m = (s16)(scale8 << 1);
	sprite_set_affine(aff, m, 0, 0, m);
	int x = sx - 32;       // centre in the 64x64 double box
	int y = sy - 32;
	u16 a0 = ATTR0_AFF_DBL | ATTR0_4BPP | ATTR0_SQUARE | (u16)(y & 255);
	u16 a1 = ATTR1_SIZE_32 | ATTR1_AFF_ID(aff) | (u16)(x & 511);
	u16 a2 = ATTR2_ID(0) | ATTR2_PRIO(1) | ATTR2_PALBANK(color & 15);
	sprite_set_obj(slot, a0, a1, a2);
}

static void build_oam(void)
{
	sprite_hide_all();
	if (state == GS_TITLE) return;

	// AI cars (indices 1..3), sorted far->near so nearer draws on top.
	typedef struct { int idx; s32 d; } AISort;
	AISort ai[N_CARS - 1];
	int n = 0;
	for (int i = 1; i < N_CARS; i++) {
		s32 dp = (s32)(cars[i].pos >> 16) - (s32)(cam.pos >> 16);
		if (dp >  TRACK_LEN / 2) dp -= TRACK_LEN;
		if (dp < -TRACK_LEN / 2) dp += TRACK_LEN;
		if (dp <= 0) continue;          // behind camera
		ai[n].idx = i; ai[n].d = dp; n++;
	}
	// insertion sort by d desc
	for (int i = 1; i < n; i++) {
		AISort v = ai[i]; int j = i - 1;
		while (j >= 0 && ai[j].d < v.d) { ai[j + 1] = ai[j]; j--; }
		ai[j + 1] = v;
	}
	int slot = 0;
	for (int k = 0; k < n; k++) {
		Car *c = &cars[ai[k].idx];
		s32 dx = (s32)(c->camx >> 16) - (s32)(cam.camx >> 16);
		int sx, sy, scl;
		if (mode7_project(ai[k].d, dx, &sx, &sy, &scl))
			place_car(slot, slot, sx, sy, scl, c->color);
		slot++;
	}

	// player car: project from its depth behind the camera, consistent with AI
	int psx, psy, pscl;
	s32 pdx = (s32)(cars[0].camx >> 16) - (s32)(cam.camx >> 16);
	if (mode7_project(LOOKAHEAD, pdx, &psx, &psy, &pscl))
		place_car(3, 3, psx, psy, pscl, cars[0].color);
}

// (called when no cars should be shown — keeps OAM blank)
static void no_cars(void)
{
	sprite_hide_all();
}

// ---------------------------------------------------------------------------
// camera + HUD
// ---------------------------------------------------------------------------
static void camera_update(void)
{
	fix32 tgt = cars[0].pos - I2F(LOOKAHEAD);
	if (tgt < 0) tgt += I2F(TRACK_LEN);
	cam.pos = tgt;
	cam.camx += (cars[0].camx - cam.camx) >> 2;
}

static void fmt_time(char *buf, u32 frames)
{
	u32 mm = frames / 3600;
	u32 ss = (frames / 60) % 60;
	u32 cc = (frames % 60) * 100 / 60;
	buf[0] = (char)('0' + mm);
	buf[1] = ':';
	buf[2] = (char)('0' + ss / 10);
	buf[3] = (char)('0' + ss % 10);
	buf[4] = '.';
	buf[5] = (char)('0' + cc / 10);
	buf[6] = (char)('0' + cc % 10);
	buf[7] = 0;
}

static const char *rank_sfx(int r)
{
	switch (r) { case 1: return "ST"; case 2: return "ND"; case 3: return "RD"; default: return "TH"; }
}

static void hud_draw_racing(void)
{
	font_clear();
	// top bar
	font_puts(1, 0, "LAP", TP_WHITE);
	font_puti(4, 0, cars[0].lap + 1, TP_YELLOW);
	font_puts(5, 0, "/", TP_WHITE);
	font_puti(6, 0, TOTAL_LAPS, TP_WHITE);

	char tbuf[8];
	fmt_time(tbuf, frame_counter);
	font_puts(22, 0, "TIME", TP_WHITE);
	font_puts(27, 0, tbuf, TP_YELLOW);

	// bottom bar
	int kmh = (int)((cars[0].speed >> 16) * 29);
	if (kmh < 0) kmh = 0;
	font_puti(1, 18, kmh, TP_WHITE);
	font_puts(4, 18, "KM/H", TP_WHITE);

	font_puts(20, 18, "POS", TP_WHITE);
	font_puti(24, 18, cars[0].rank, TP_YELLOW);
	font_puts(25, 18, rank_sfx(cars[0].rank), TP_YELLOW);

	if (cars[0].best_lap > 0) {
		fmt_time(tbuf, (u32)cars[0].best_lap);
		font_puts(13, 0, "BEST", TP_WHITE);
		font_puts(18, 0, tbuf, TP_WHITE);
	}
}

static void hud_draw_title(void)
{
	font_clear();
	font_puts(7, 7,  "GBA RACER 3D", TP_YELLOW);
	font_puts(5, 9,  "PRESS A TO START", TP_WHITE);
	font_puts(3, 14, "A ACCEL  B BRAKE", TP_WHITE);
	font_puts(2, 15, "D-PAD STEER  START PAUSE", TP_WHITE);
}

static void hud_draw_countdown(int n)
{
	hud_draw_racing();           // keep HUD live behind the number
	const char *s = (n > 0) ? "0" : "GO!";
	// centre the big indicator
	if (n > 0) {
		font_puti(14, 9, n, TP_RED);
	} else {
		font_puts(12, 9, "GO!", TP_YELLOW);
	}
	(void)s;
}

static void hud_draw_paused(void)
{
	hud_draw_racing();
	font_puts(11, 9, "PAUSED", TP_YELLOW);
	font_puts(8, 11, "START TO RESUME", TP_WHITE);
}

static void hud_draw_finished(void)
{
	font_clear();
	font_puts(9, 5, "FINISH!", TP_YELLOW);
	font_puts(8, 8, "YOU FINISHED", TP_WHITE);
	font_puts(12, 9, rank_sfx(cars[0].rank), TP_RED);
	font_puti(11, 9, cars[0].rank, TP_RED);

	char tbuf[8];
	fmt_time(tbuf, frame_counter);
	font_puts(7, 12, "TOTAL", TP_WHITE);
	font_puts(13, 12, tbuf, TP_YELLOW);
	if (cars[0].best_lap > 0) {
		fmt_time(tbuf, (u32)cars[0].best_lap);
		font_puts(7, 13, "BEST ", TP_WHITE);
		font_puts(13, 13, tbuf, TP_YELLOW);
	}
	font_puts(6, 17, "PRESS A FOR TITLE", TP_WHITE);
}

// ---------------------------------------------------------------------------
// resets / transitions
// ---------------------------------------------------------------------------
static void reset_race(void)
{
	cars_init();
	frame_counter = 0;
	cam.pos = 0; cam.camx = 0;
	last_lap_count = 0;
}

static void start_countdown(void)
{
	reset_race();
	state = GS_COUNTDOWN;
	cd_timer = 0;
	audio_race_start();
	audio_music_on(0);        // music kicks in at GO
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------
int main(void)
{
	art_init();
	// coloured text banks: bank1 = yellow, bank2 = red (ink idx 12, shadow 13)
	pal_bg_mem[28] = 0x1b9f; pal_bg_mem[29] = 0x0c40;
	pal_bg_mem[44] = 0x211e; pal_bg_mem[45] = 0x1080;

	track_init();
	sprite_init();
	font_clear();
	font_upload();
	mode7_init();
	audio_init();

	cam.pos = 0; cam.camx = 0;
	prev_keys = 0;
	state = GS_TITLE;

	mode7_build_table(&cam);
	no_cars();
	hud_draw_title();

	for (;;) {
		// ---- VBlank: upload this frame's buffers ----
		vid_vsync();
		mode7_hdma_start();
		sprite_upload();
		font_upload();

		// ---- active frame: input + logic ----
		prev_keys = keys;
		keys = key_poll();
		u16 press = keys & ~prev_keys;
		frame_counter++;

		// global reset (L+R+Select+Start)
		if ((keys & KEY_RESET) == KEY_RESET) {
			reset_race();
			state = GS_TITLE;
			hud_draw_title();
			cam.pos = 0; cam.camx = 0;
			mode7_build_table(&cam);
			no_cars();
			continue;
		}

		switch (state) {
		case GS_TITLE:
			if (press & KEY_A) start_countdown();
			hud_draw_title();
			no_cars();
			break;

		case GS_COUNTDOWN: {
			camera_update();
			if (cd_timer == 0)   audio_sfx_beep(60);
			if (cd_timer == 60)  audio_sfx_beep(64);
			if (cd_timer == 120) audio_sfx_beep(67);
			if (cd_timer == 180) {
				audio_sfx_beep(72);
				audio_music_on(1);
				frame_counter = 0;          // race clock starts at GO
			}
			int shown = (cd_timer < 60) ? 3 :
			            (cd_timer < 120) ? 2 :
			            (cd_timer < 180) ? 1 : 0;
			hud_draw_countdown(shown);
			build_oam();
			cd_timer++;
			if (cd_timer >= 210) state = GS_RACING;
			break;
		}

		case GS_RACING: {
			if (press & KEY_START) { state = GS_PAUSED; hud_draw_paused(); break; }
			player_update(keys);
			ai_update();
			collisions_update();
			laps_update();
			rank_update();
			camera_update();
			// lap SFX
			if (cars[0].lap > last_lap_count && cars[0].lap < TOTAL_LAPS)
				audio_sfx_lap();
			last_lap_count = cars[0].lap;
			audio_frame(cars[0].speed, on_road(&cars[0]));
			hud_draw_racing();
			build_oam();
			if (cars[0].finished) {
				state = GS_FINISHED;
				audio_sfx_finish();
				audio_music_on(0);
				hud_draw_finished();
			}
			break;
		}

		case GS_PAUSED:
			if (press & KEY_START) { state = GS_RACING; }
			else hud_draw_paused();
			// no physics / audio
			break;

		case GS_FINISHED:
			if (press & KEY_A) {
				state = GS_TITLE;
				cam.pos = 0; cam.camx = 0;
				hud_draw_title();
				no_cars();
			}
			break;
		}

		// build render data for the NEXT frame's VBlank upload
		mode7_build_table(&cam);
	}
}
