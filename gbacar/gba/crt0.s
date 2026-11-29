/* Minimal GBA startup, self-contained (no libgba / devkitARM).
 * Builds the 192-byte cartridge header; gbafix.py patches the logo &
 * complement checksum after linking.
 */
	.section .text.start
	.global _start
	.code 32
_start:
	b	_romstart

	.org	_start + 0xA0
	.ascii	"GBACARRACER0"	@ 12-byte game title
	.ascii	"GBCR"		@ 4-byte game code
	.ascii	"01"		@ 2-byte maker code
	.byte	0x96		@ fixed value
	.byte	0x00		@ unit code
	.byte	0x00		@ device type
	.fill	7, 1, 0		@ reserved
	.byte	0x00		@ game version
	.byte	0x00		@ complement check (patched)
	.short	0x0000		@ checksum (unused)
_romstart:
	@ Good bus waitstates + prefetch buffer (REG_WAITCNT = 0x04000204)
	ldr	r0, =0x04000204
	ldr	r1, =0x46DA
	strh	r1, [r0]

	@ Stack at top of IWRAM
	ldr	sp, =0x03007F00

	@ Copy .data from ROM (LMA) to EWRAM (VMA)
	ldr	r0, =_data_lma
	ldr	r1, =_data
	ldr	r2, =_edata
1:	cmp	r1, r2
	ldrlt	r3, [r0], #4
	strlt	r3, [r1], #4
	blt	1b

	@ Zero .bss
	ldr	r0, =_bss
	ldr	r1, =_ebss
	mov	r2, #0
2:	cmp	r0, r1
	strlt	r2, [r0], #4
	blt	2b

	bl	main
3:	b	3b
