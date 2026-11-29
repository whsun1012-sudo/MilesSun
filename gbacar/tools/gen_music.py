#!/usr/bin/env python3
"""Original chiptune loop -> src/music.h (MIDI note numbers, 0 = rest).
64 rows x (lead, bass, drum). drum: 0 none,1 hat,2 kick,3 snare.
"""
import os
OUT = os.path.join(os.path.dirname(__file__), "..", "src")

# A minor progression bars (Am F C G), 8 rows each
bar = 8
bass_bar = [
 [45,45,52,45, 45,45,43,45],   # Am
 [41,41,48,41, 41,41,45,41],   # F
 [48,48,43,48, 48,48,40,48],   # C
 [43,43,50,43, 43,43,47,43],   # G
]
lead_bar = [
 [69,0,72,0, 76,0,72,0],
 [69,0,76,0, 81,0,76,0],
 [65,0,69,0, 72,0,69,0],
 [65,0,72,0, 77,0,72,0],
 [72,0,76,0, 79,0,76,0],
 [72,0,79,0, 84,0,79,0],
 [71,0,74,0, 79,0,74,0],
 [67,0,71,0, 74,0,71,0],
]
bass = []
for i in range(8):
    bass += bass_bar[i % 4]
lead = []
for b in lead_bar:
    lead += b
lead += lead[:len(bass)-len(lead)] if len(lead)<len(bass) else []
# ensure 64
bass = (bass*2)[:64]
lead = (lead*2)[:64]
drum=[]
for r in range(64):
    if r%8==0: drum.append(2)
    elif r%8==4: drum.append(3)
    elif r%2==1: drum.append(1)
    else: drum.append(0)

def emit(name, arr, per=16):
    out=f"const u8 {name}[{len(arr)}] = {{\n"
    for o in range(0,len(arr),per):
        out+="\t"+", ".join(f"{v:2d}" for v in arr[o:o+per])+",\n"
    out+="};\n"
    return out
h=f"#ifndef GBACAR_MUSIC_H\n#define GBACAR_MUSIC_H\n#include \"gba.h\"\n#define MUSIC_ROWS 64\n{emit('music_lead',lead)}{emit('music_bass',bass)}{emit('music_drum',drum)}#endif\n"
open(os.path.join(OUT,"music.h"),"w").write(h)
print("music.h written; lead nonzero",sum(1 for x in lead if x),"bass nonzero",sum(1 for x in bass if x))
