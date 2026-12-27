// I2C scanner for the receiver board: shows over USB serial, every 3 seconds, whether the IMU answers and on which pins.
// Flash it to the RP2040-Tiny in place of the receiver, read the result, then flash the receiver again. Never drives the radio or servo pins.
#include <stdio.h>
#include "i2c_probe.h"

#define SDA 14
#define SCL 15
static const uint FREE_PINS[] = {0, 1, 4, 5, 6, 7, 11, 12, 13, 14, 15};   // not wired to the radio or servos
#define N (sizeof FREE_PINS / sizeof *FREE_PINS)

static const char *chip(int who) {
    return who == 0x69 ? "LSM6DS3, supported" : who == 0x6A ? "LSM6DS3TR-C, supported" : who == 0x6C ? "LSM6DSO, supported" : "not a chip the receiver knows";
}

int main(void) {
    stdio_init_all();
    while (true) {
        sleep_ms(3000);
        printf("\n--- Horizon Long Wave I2C scan ---\n");
        ip_begin(SDA, SCL);
        bool sda = gpio_get(SDA), scl = gpio_get(SCL);
        printf("GP14 (SDA) idles %s, GP15 (SCL) idles %s\n", sda ? "high, good" : "LOW, bad", scl ? "high, good" : "LOW, bad");
        if (!sda || !scl) printf("A low line usually means the IMU has no power, or that wire touches GND.\n");
        int found = 0;
        if (sda && scl) for (uint8_t a = 0x08; a < 0x78; a++) {
            ip_start(SDA, SCL); bool ack = ip_byte(SDA, SCL, (uint8_t)(a << 1)); ip_stop(SDA, SCL);
            if (!ack) continue;
            int who = ip_who(SDA, SCL, a);
            printf("Device at 0x%02X, chip ID 0x%02X: %s\n", a, who & 0xFF, chip(who));
            found++;
        }
        if (!found) {   // wrong pins? try every free pair, both ways round
            printf("Nothing on GP14/GP15. Trying the other free pins...\n");
            for (uint i = 0; i < N; i++) for (uint j = 0; j < N; j++) {
                if (i == j) continue;
                uint d = FREE_PINS[i], c = FREE_PINS[j];
                ip_begin(d, c);
                if (gpio_get(d) && gpio_get(c)) for (uint8_t a = 0x6A; a <= 0x6B; a++) {
                    int who = ip_who(d, c, a);
                    if (who > 0 && who < 0xFF) { printf("FOUND with SDA on GP%u and SCL on GP%u: 0x%02X, chip ID 0x%02X: %s\n", d, c, a, who, chip(who)); found++; }
                }
                gpio_deinit(d); gpio_deinit(c);
            }
            if (!found) printf("No IMU on any free pin: check its power, GND and solder joints.\n");
        }
    }
}
