/* GBA linker script for a self-contained (no devkitPro) build.
 * ROM at 0x08000000, EWRAM 0x02000000, IWRAM 0x03000000.
 */
ENTRY(_start)

MEMORY
{
	rom   (rx)  : ORIGIN = 0x08000000, LENGTH = 32M
	ewram (rw)  : ORIGIN = 0x02000000, LENGTH = 256K
	iwram (rw)  : ORIGIN = 0x03000000, LENGTH = 32K
}

SECTIONS
{
	. = 0x08000000;

	/* ---- ROM (read-only) ---- */
	.text :
	{
		*(.text.start)
		*(.text*)
		*(.glue_7) *(.glue_7t)
		. = ALIGN(4);
		*(.rodata*)
		. = ALIGN(4);
	} > rom

	/* .data lives in ROM here, copied to EWRAM at boot. */
	.data :
	{
		. = ALIGN(4);
		_data = .;
		*(.data*)
		. = ALIGN(4);
		_edata = .;
	} > ewram AT> rom
	_data_lma = LOADADDR(.data);

	/* ---- EWRAM (.bss) ---- */
	.bss :
	{
		. = ALIGN(4);
		_bss = .;
		*(.bss*)
		*(COMMON)
		. = ALIGN(4);
		_ebss = .;
	} > ewram

	/* ---- IWRAM ---- */
	.iwram (NOLOAD) :
	{
		. = ALIGN(4);
		*(.iwram)
	} > iwram

	. = 0x03007F00;
	__sp_top = .;

	/DISCARD/ : { *(.ARM.exidx*) *(.comment) *(.note*) }
}
