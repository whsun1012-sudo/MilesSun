// GBACAR — central GBA header. Aggregates trimmed libtonc headers and adds
// project-local helpers. Self-contained: no devkitPro / libgba required.
#ifndef GBACAR_GBA_H
#define GBACAR_GBA_H

#include "tonc/tonc_types.h"
#include "tonc/tonc_memmap.h"
#include "tonc/tonc_memdef.h"

// ---- memory-section helpers ----
#ifndef IWRAM_CODE
#define IWRAM_CODE __attribute__((section(".iwram"), target("arm")))
#endif
#ifndef EWRAM_BSS
#define EWRAM_BSS  __attribute__((section(".sbss")))
#endif

// ---- small utilities ----
#define CLAMP(v, lo, hi) ((v) < (lo) ? (lo) : (v) > (hi) ? (hi) : (v))
#define MIN(a, b) ((a) < (b) ? (a) : (b))
#define MAX(a, b) ((a) > (b) ? (a) : (b))
#define ARRLEN(a) (int)(sizeof(a) / sizeof((a)[0]))

// ---- color (15-bit BGR) ----
#define RGB15(r, g, b) ((u16)(((r) & 31) | (((g) & 31) << 5) | (((b) & 31) << 10)))

// ---- wait for next VBlank (polling) ----
INLINE void vid_vsync(void)
{
	while (REG_VCOUNT >= 160) {}
	while (REG_VCOUNT <  160) {}
}

INLINE u16 key_poll(void) { return ~REG_KEYINPUT & KEY_MASK; }

// 32-bit aligned word copy (src/dst 4-aligned, n in bytes, multiple of 4)
INLINE void wcpy(void *dst, const void *src, u32 n)
{
	u32 *d = (u32 *)dst;
	const u32 *s = (const u32 *)src;
	n >>= 2;
	while (n--) *d++ = *s++;
}

INLINE void wset(void *dst, u32 val, u32 n)
{
	u32 *d = (u32 *)dst;
	n >>= 2;
	while (n--) *d++ = val;
}

// DMA3 immediate word copy (only safe outside VBlank-sensitive paths)
INLINE void dma_copy32(void *dst, const void *src, u32 words)
{
	REG_DMA3SAD = (u32)src;
	REG_DMA3DAD = (u32)dst;
	REG_DMA3CNT = 0;
	REG_DMA3CNT = DMA_ENABLE | DMA_32 | words;
}

// ---- 16.16 fixed point ----
typedef s32 fix32;
#define FIX_SHIFT 16
#define FIX(x)    ((fix32)((x) * (1 << FIX_SHIFT)))
#define FIXINT(x) ((s32)((x) >> FIX_SHIFT))
#define I2F(x)    ((fix32)(x) << FIX_SHIFT)
#define F2I(x)    ((s32)((x) >> FIX_SHIFT))

#endif // GBACAR_GBA_H
