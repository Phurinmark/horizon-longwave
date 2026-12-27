// Slow bit-banged I2C read of the IMU's WHO_AM_I register, on any two pins. For finding wiring faults only.
#pragma once
#ifndef IP_TEST
#include "pico/stdlib.h"
#endif

static inline void ip_line(uint pin, bool high) { gpio_set_dir(pin, high ? GPIO_IN : GPIO_OUT); busy_wait_us_32(5); }   // open drain
static inline void ip_begin(uint sda, uint scl) {
    uint p[2] = {sda, scl};
    for (int i = 0; i < 2; i++) { gpio_init(p[i]); gpio_put(p[i], 0); gpio_pull_up(p[i]); }
    busy_wait_us_32(50);
}
static inline bool ip_byte(uint sda, uint scl, uint8_t b) {   // true = acknowledged
    for (int i = 7; i >= 0; i--) { ip_line(sda, b >> i & 1); ip_line(scl, 1); ip_line(scl, 0); }
    ip_line(sda, 1); ip_line(scl, 1);
    bool ack = !gpio_get(sda);
    ip_line(scl, 0);
    return ack;
}
static inline void ip_start(uint sda, uint scl) { ip_line(sda, 1); ip_line(scl, 1); ip_line(sda, 0); ip_line(scl, 0); }
static inline void ip_stop(uint sda, uint scl) { ip_line(sda, 0); ip_line(scl, 1); ip_line(sda, 1); }

// Returns WHO_AM_I, or -1 if nothing answers at addr. Lines must both be high first.
static inline int ip_who(uint sda, uint scl, uint8_t addr) {
    int who = -1;
    ip_start(sda, scl);
    if (ip_byte(sda, scl, (uint8_t)(addr << 1)) && ip_byte(sda, scl, 0x0F)) {
        ip_start(sda, scl);
        if (ip_byte(sda, scl, (uint8_t)(addr << 1 | 1))) {
            who = 0;
            for (int i = 0; i < 8; i++) { ip_line(scl, 1); who = who << 1 | gpio_get(sda); ip_line(scl, 0); }
            ip_line(sda, 1); ip_line(scl, 1); ip_line(scl, 0);   // no acknowledge: last byte
        }
    }
    ip_stop(sda, scl);
    return who;
}
