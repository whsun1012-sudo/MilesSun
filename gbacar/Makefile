# GBACAR — self-contained GBA build (no devkitPro).
# Requires: arm-none-eabi-gcc (apt: gcc-arm-none-eabi), arm-none-eabi-objcopy, python3.

TARGET   := gbacar
CC       := arm-none-eabi-gcc
OBJCOPY  := arm-none-eabi-objcopy

CFLAGS   := -Igba -Isrc -march=armv4t -mtune=arm7tdmi -marm -O2 \
            -ffreestanding -nostdlib -Wall -Wextra -fomit-frame-pointer
LDFLAGS  := -march=armv4t -marm -ffreestanding -nostdlib -nostartfiles \
            -T gba/gba.ld -Wl,-Map,$(TARGET).map
LIBS     := -lgcc

BUILD    := build
SRCS_C   := $(wildcard src/*.c)
OBJS     := $(BUILD)/crt0.o $(patsubst src/%.c,$(BUILD)/%.o,$(SRCS_C))

.PHONY: all clean
all: $(TARGET).gba

$(BUILD):
	mkdir -p $(BUILD)

$(BUILD)/crt0.o: gba/crt0.s | $(BUILD)
	$(CC) $(CFLAGS) -c $< -o $@

$(BUILD)/%.o: src/%.c | $(BUILD)
	$(CC) $(CFLAGS) -c $< -o $@

$(TARGET).elf: $(OBJS) gba/gba.ld
	$(CC) $(LDFLAGS) -o $@ $(OBJS) $(LIBS)

$(TARGET).gba: $(TARGET).elf
	$(OBJCOPY) -O binary $< $@
	python3 tools/gbafix.py $@ GBACAR

clean:
	rm -rf $(BUILD) $(TARGET).elf $(TARGET).gba $(TARGET).map
