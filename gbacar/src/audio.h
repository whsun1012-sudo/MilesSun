#ifndef GBACAR_AUDIO_H
#define GBACAR_AUDIO_H
#include "gba.h"

// Self-contained GBA PSG engine (channels 1-4), no Maxmod.
//   CH1 square  : music lead (and SFX blips when music is idle)
//   CH2 square  : engine drone (frequency glides with speed)
//   CH3 wave    : music bass
//   CH4 noise   : drums + collision / hit SFX

void audio_init(void);

// Advance one frame of audio: engine drone from speed, music sequencer,
// and one-shot arpeggio SFX. Call once per frame while racing.
void audio_frame(fix32 speed, int on_road);

// One-shot SFX (called from game logic).
void audio_sfx_collision(void);   // noise burst (debounced internally)
void audio_sfx_beep(int midi);    // short square blip (countdown ticks)
void audio_sfx_lap(void);         // rising arpeggio
void audio_sfx_finish(void);      // longer celebratory arpeggio

void audio_music_on(int on);      // toggle music sequencer
void audio_race_start(void);      // reset sequencer + start engine drone

#endif
