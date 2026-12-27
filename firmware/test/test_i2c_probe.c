// Runs the bit-banged probe against a simulated LSM6DS3 on simulated open-drain lines.
#include <assert.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#define IP_TEST
typedef unsigned uint;
enum { GPIO_IN, GPIO_OUT };
enum { D = 14, C = 15, ADDR = 0x6A, WHO = 0x69 };
static bool host_low[30], dev_low, powered = true;
static int bits = -1, phase; static uint8_t sh, reg;      // bits: position in the byte, -1 idle. phase: 0 address, 1 register, 2 sending
static bool line(uint p) { return powered && !host_low[p] && !(p == D && dev_low); }
static void busy_wait_us_32(uint32_t t) { (void)t; }
static void gpio_init(uint p) { host_low[p] = false; }
static void gpio_put(uint p, bool v) { (void)p; (void)v; }
static void gpio_pull_up(uint p) { (void)p; }
static bool gpio_get(uint p) { return line(p); }
static void gpio_set_dir(uint p, int dir) {
    bool d0 = line(D), c0 = line(C);
    host_low[p] = dir == GPIO_OUT;
    bool d1 = line(D), c1 = line(C);
    if (c0 && c1 && d0 && !d1) { bits = 0; phase = 0; sh = 0; return; }   // start
    if (c0 && c1 && !d0 && d1) { bits = -1; dev_low = false; return; }    // stop
    if (bits < 0) return;
    if (!c0 && c1) { if (bits < 8 && phase < 2) sh = (uint8_t)(sh << 1 | d1); bits++; }
    if (c0 && !c1) {
        if (bits == 8) {
            if (phase == 2) dev_low = false;                               // host acknowledges here
            else if (phase == 0 && sh >> 1 != ADDR) bits = -1;
            else dev_low = true;
        } else if (bits == 9) {
            dev_low = false; bits = 0;
            if (phase == 0) phase = (sh & 1) ? 2 : 1; else if (phase == 1) reg = sh; else bits = -1;
            sh = 0;
        }
        if (phase == 2 && bits >= 0 && bits < 8) dev_low = !((reg == 0x0F ? WHO : 0) >> (7 - bits) & 1);
    }
}
#include "i2c_probe.h"
int main(void) {
    ip_begin(D, C);
    assert(ip_who(D, C, ADDR) == WHO);
    assert(ip_who(D, C, 0x6B) == -1);
    assert(ip_who(D, C, ADDR) == WHO);      // still fine after a miss
    ip_begin(C, D);
    assert(ip_who(C, D, ADDR) == -1);       // wrong way round finds nothing
    puts("i2c probe ok");
}
