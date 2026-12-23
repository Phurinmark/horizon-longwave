// Keeps one small struct in the last 4 KB sector of flash, with a magic word and CRC.
#pragma once
#include <string.h>
#include "pico/stdlib.h"
#include "hardware/flash.h"
#include "hardware/sync.h"
#include "protocol.h"

#define STORE_OFFSET (PICO_FLASH_SIZE_BYTES - FLASH_SECTOR_SIZE)

static inline bool store_load(void *obj, size_t n, uint32_t magic) {
    const uint8_t *f = (const uint8_t *)(XIP_BASE + STORE_OFFSET);
    uint32_t m; memcpy(&m, f, 4);
    if (m != magic || n + 5 > FLASH_PAGE_SIZE * 4) return false;
    if (hlw_crc8(f + 4, n) != f[4 + n]) return false;
    memcpy(obj, f + 4, n);
    return true;
}

// Blocks for ~50 ms with interrupts off. Callers only do this while the car is disarmed.
static inline void store_save(const void *obj, size_t n, uint32_t magic) {
    static uint8_t buf[FLASH_PAGE_SIZE * 4];
    if (n + 5 > sizeof buf) return;
    memset(buf, 0xFF, sizeof buf);
    memcpy(buf, &magic, 4); memcpy(buf + 4, obj, n); buf[4 + n] = hlw_crc8(buf + 4, n);
    uint32_t irq = save_and_disable_interrupts();
    flash_range_erase(STORE_OFFSET, FLASH_SECTOR_SIZE);
    flash_range_program(STORE_OFFSET, buf, sizeof buf);
    restore_interrupts(irq);
}
