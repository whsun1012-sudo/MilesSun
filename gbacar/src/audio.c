#include "audio.h"
#include "notes.h"
#include "music.h"
#include "util.h"

// ---- noise (CH4) bit layout (not provided by tonc memdef) ----
#define S4N_R(n)   ((n)&7)          // bits 0-2: shift clock
#define S4N_W7     0x0008            // bit 3: 7-bit LFSR (hissy)
#define S4N_S(n)   (((n)&7)<<4)      // bits 4-6: prescaler ratio

#define MUSIC_TICKS 6      // frames per row at 60fps -> 10 rows/s
#define ENG_MAX_SPEED FIX(9.6)   // matches car MAX_SPEED (16.16)

static int music_on = 1;
static int music_tick = 0;
static int music_row  = 0;

// engine drone smoothing
static int eng_cur = 600;

// one-shot arpeggio state (used by lap / finish SFX on CH1)
static const u8 arp_lap[4]    = { 72, 76, 79, 84 };
static const u8 arp_finish[8] = { 72, 76, 79, 84, 88, 84, 88, 91 };
static struct {
	int active;
	int timer;
	int idx;
	const u8 *seq;
	int len;
} arp;

// collision debounce
static int col_cd = 0;

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
static void wave_fill(void)
{
	// 32-sample triangle wave, low nibble = even sample.
	static const u8 tri[32] = {
		0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,
		15,14,13,12,11,10,9,8,7,6,5,4,3,2,1
	};
	u32 w[4] = { 0, 0, 0, 0 };
	for (int i = 0; i < 16; i++)
		((u8 *)w)[i] = (u8)(tri[i * 2] | (tri[i * 2 + 1] << 4));
	REG_WAVE_RAM0 = w[0];
	REG_WAVE_RAM1 = w[1];
	REG_WAVE_RAM2 = w[2];
	REG_WAVE_RAM3 = w[3];
}

static void sqr1_note(int midi, int ivol, int step, int len, int reset)
{
	int rate = (midi >= 36 && midi <= 95) ? N(midi) : 0;
	REG_SND1CNT  = SSQR_BUILD(ivol, SSQR_DEC, step, 2, len); // 50% duty, decay
	REG_SND1FREQ = SFREQ_BUILD(rate, SFREQ_HOLD, reset);
}

static void wave_note(int midi, int on)
{
	// output level bits 5-6: 01 = 100% (0x20), 00 = mute
	REG_SND3CNT  = on ? 0x20 : 0x00;
	if (on) {
		int rate = (midi >= 36 && midi <= 95) ? N(midi) : 0;
		REG_SND3FREQ = SFREQ_BUILD(rate, SFREQ_HOLD, SFREQ_RESET);
	}
}

static void noise_hit(int r, int width, int s, int ivol, int step, int len)
{
	REG_SND4CNT  = SSQR_BUILD(ivol, SSQR_DEC, step, 0, len);
	REG_SND4FREQ = (u16)(S4N_R(r) | width | S4N_S(s) | SFREQ_TIMED | SFREQ_RESET);
}

// ---------------------------------------------------------------------------
// init
// ---------------------------------------------------------------------------
void audio_init(void)
{
	// MUST enable before any other sound write.
	REG_SNDSTAT |= SSTAT_ENABLE;

	// DMG routing: all four channels to L+R, master vol 7/7.
	REG_SNDDMGCNT = SDMG_BUILD_LR(SDMG_SQR1 | SDMG_SQR2 | SDMG_WAVE | SDMG_NOISE, 7);
	// Tone generators at 100%.
	REG_SNDDSCNT  = SDS_DMG100;

	// CH1: no sweep.
	REG_SND1SWEEP = 0;

	// CH3 wave RAM + select bank 0, 32-step.
	wave_fill();
	REG_SND3SEL = 0;       // bank 0, dim 0 (32-step), force vol off
	REG_SND3CNT = 0x20;    // 100% output level

	// CH2 engine: armed but muted (ivol 0) until a race starts; audio_frame
	// unmutes and glides the pitch with speed.
	REG_SND2CNT  = SSQR_BUILD(0, SSQR_INC, 0, 1, 0);
	REG_SND2FREQ = SFREQ_BUILD(eng_cur, SFREQ_HOLD, SFREQ_RESET);

	music_on = 1;
	music_tick = 0;
	music_row = 0;
	arp.active = 0;
	col_cd = 0;
}

// ---------------------------------------------------------------------------
// per-frame
// ---------------------------------------------------------------------------
void audio_frame(fix32 speed, int on_road)
{
	// ---- engine drone (CH2): glide frequency, no reset ----
	if (speed < 0) speed = 0;
	fix32 frac = fx_div(speed, ENG_MAX_SPEED);
	int target = 620 + (int)((frac * 1180) >> 16);   // 620..1800
	if (!on_road) target = target * 4 / 5;          // offroad: lower + gritty
	eng_cur += (target - eng_cur) / 4;              // smooth
	if (eng_cur > 2040) eng_cur = 2040;
	REG_SND2CNT  = SSQR_BUILD(on_road ? 7 : 5, SSQR_INC, 0, 1, 0);
	REG_SND2FREQ = SFREQ_BUILD(eng_cur, SFREQ_HOLD, 0); // glide (no reset)

	// ---- arpeggio SFX (CH1) ----
	if (arp.active) {
		arp.timer++;
		if (arp.timer >= 5) {
			arp.timer = 0;
			if (arp.idx < arp.len) {
				sqr1_note(arp.seq[arp.idx], 13, 3, 0, SFREQ_RESET);
				arp.idx++;
			} else {
				arp.active = 0;
			}
		}
	}

	// ---- music sequencer ----
	if (col_cd > 0) col_cd--;

	if (!music_on) return;
	music_tick++;
	if (music_tick < MUSIC_TICKS) return;
	music_tick = 0;

	int lead = music_lead[music_row];
	int bass = music_bass[music_row];
	int drum = music_drum[music_row];

	// lead: only when arp isn't using CH1
	if (!arp.active) {
		if (lead) sqr1_note(lead, 12, 3, 0, SFREQ_RESET);
	}
	// bass
	wave_note(bass, bass != 0);
	// drums
	switch (drum) {
		case 1: noise_hit(3, S4N_W7, 2, 8,  1, 52); break; // hat
		case 2: noise_hit(0, 0,      6, 12, 1, 40); break; // kick
		case 3: noise_hit(2, 0,      4, 10, 1, 40); break; // snare
	}

	music_row = (music_row + 1) % MUSIC_ROWS;
}

// ---------------------------------------------------------------------------
// SFX
// ---------------------------------------------------------------------------
void audio_sfx_collision(void)
{
	if (col_cd) return;
	col_cd = 12;
	noise_hit(1, 0, 5, 13, 2, 44);   // loud mid noise crash
}

void audio_sfx_beep(int midi)
{
	sqr1_note(midi, 13, 2, 0, SFREQ_RESET);
}

static void arp_start(const u8 *seq, int len)
{
	arp.active = 1;
	arp.timer  = 4;     // fire first note next frame
	arp.idx    = 0;
	arp.seq    = seq;
	arp.len    = len;
}

void audio_sfx_lap(void)    { arp_start(arp_lap,    4); }
void audio_sfx_finish(void) { arp_start(arp_finish, 8); }

void audio_music_on(int on) { music_on = on; }

void audio_race_start(void)
{
	music_on = 1;
	music_tick = 0;
	music_row  = 0;
	arp.active = 0;
	eng_cur = 620;
	// unmute + restart engine drone at idle
	REG_SND2CNT  = SSQR_BUILD(7, SSQR_INC, 0, 1, 0);
	REG_SND2FREQ = SFREQ_BUILD(eng_cur, SFREQ_HOLD, SFREQ_RESET);
}
