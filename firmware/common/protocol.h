// Horizon Long Wave: shared radio + USB protocol. Used by both firmwares and the unit test.
// The C# app mirrors the SysEx side in app/HorizonLongWave/Link/Protocol.cs. Keep them in step.
#pragma once
#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>

#define HLW_FW_VERSION 10          // 1.0

// ---------- radio defaults ----------
#define HLW_FREQ_HZ      433000000u
#define HLW_SYNC_WORD    0x12
#define HLW_PREAMBLE     8
#define HLW_DEF_SF       7
#define HLW_DEF_BW       2         // index into hlw_bw_hz: 0=125k 1=250k 2=500k
#define HLW_DEF_POWER    8         // dBm on PA_BOOST, 2..17
#define HLW_TELEM_EVERY  5         // car replies on every 5th control packet
#define HLW_TRIAL_MS     2000      // new radio settings must show a link within this
#define HLW_BIND_WINDOW_MS 15000   // car accepts a bind only this long after power-up

static const uint32_t hlw_bw_hz[3] = {125000, 250000, 500000};

typedef struct { uint8_t sf, bw, power; } hlw_radio_t;

static inline bool hlw_radio_valid(hlw_radio_t r) {
    return r.sf >= 7 && r.sf <= 10 && r.bw <= 2 && r.power >= 2 && r.power <= 17;
}

// ---------- radio packets ----------
enum {
    PKT_CTRL = 0x01, PKT_TELEM = 0x02, PKT_CFG = 0x03, PKT_CFG_ACK = 0x04,
    PKT_RADIO = 0x05, PKT_RADIO_ACK = 0x06, PKT_BIND = 0x07, PKT_BIND_ACK = 0x08,
};
#define CTRL_ARMED     0x01
#define CTRL_REPLY     0x02

#define LEN_CTRL      11   // type lid2 seq flags steer2 thr2 aux crc
#define LEN_TELEM     14   // type lid2 seq rssi snr lq status assist rough bump impact yaw crc
#define LEN_CFG        8   // type lid2 seq id val2 crc
#define LEN_CFG_ACK    8   // type lid2 id val2 status pad crc
#define LEN_RADIO      7   // type lid2 sf bw power crc
#define LEN_RADIO_ACK  7
#define LEN_BIND       4   // type lid2 crc
#define LEN_BIND_ACK  10   // type lid2 uid4 fw pad crc

// car status flags in telemetry
#define ST_ARMED      0x01
#define ST_FAILSAFE   0x02
#define ST_IMU_OK     0x04
#define ST_CALIB      0x08
#define ST_NEED_REARM 0x10
#define ST_IMU_WHY_SHIFT 5         // top 3 bits: why the IMU is missing
enum { IMU_WHY_NONE, IMU_WHY_NO_ANSWER, IMU_WHY_SDA_LOW, IMU_WHY_SCL_LOW, IMU_WHY_SWAPPED, IMU_WHY_CHIP, IMU_WHY_SETUP };

// ---------- car settings (ids are shared with the app) ----------
enum {
    S_STEER_TRIM = 1, S_STEER_EP_L, S_STEER_EP_R, S_STEER_REV,
    S_THR_TRIM, S_THR_EP_FWD, S_THR_EP_REV, S_THR_REV, S_THR_LIMIT,
    S_ASSIST, S_ASSIST_GAIN, S_ASSIST_LIMIT, S_GYRO_REV,
    S_WHEELBASE, S_TRACK, S_MAX_STEER, S_DRIVE, S_WEIGHT, S_TOP_SPEED,
    S_COUNT,
    S_CMD_CALIBRATE = 30,          // write 1: zero the gyro (car must be still)
};
#define CFG_READ 0x80              // id | CFG_READ = read back without changing

typedef struct { int16_t min, max, def; } hlw_range_t;
// Units: trims in microseconds, end points and limits in percent,
// gain x100, lengths in mm, angle in degrees, weight in g, speed in km/h x10.
static const hlw_range_t hlw_ranges[S_COUNT] = {
    [S_STEER_TRIM] = {-200, 200, 0}, [S_STEER_EP_L] = {20, 120, 100}, [S_STEER_EP_R] = {20, 120, 100},
    [S_STEER_REV] = {0, 1, 0}, [S_THR_TRIM] = {-200, 200, 0}, [S_THR_EP_FWD] = {20, 120, 100},
    [S_THR_EP_REV] = {20, 120, 100}, [S_THR_REV] = {0, 1, 0}, [S_THR_LIMIT] = {10, 100, 50},
    [S_ASSIST] = {0, 100, 40}, [S_ASSIST_GAIN] = {10, 300, 100}, [S_ASSIST_LIMIT] = {5, 100, 40},
    [S_GYRO_REV] = {0, 1, 0}, [S_WHEELBASE] = {40, 600, 98}, [S_TRACK] = {30, 500, 80},
    [S_MAX_STEER] = {10, 45, 30}, [S_DRIVE] = {0, 2, 1}, [S_WEIGHT] = {0, 20000, 0},
    [S_TOP_SPEED] = {50, 1500, 250},
};

// ---------- helpers ----------
static inline uint8_t hlw_crc8(const uint8_t *d, size_t n) {   // poly 0x07
    uint8_t c = 0;
    while (n--) { c ^= *d++; for (int i = 0; i < 8; i++) c = (c & 0x80) ? (uint8_t)((c << 1) ^ 0x07) : (uint8_t)(c << 1); }
    return c;
}
static inline void put16(uint8_t *p, int16_t v) { p[0] = (uint8_t)v; p[1] = (uint8_t)((uint16_t)v >> 8); }
static inline int16_t get16(const uint8_t *p) { return (int16_t)(p[0] | (p[1] << 8)); }

// LoRa time on air in microseconds (Semtech AN1200.13), CR 4/5, explicit header, CRC on.
static inline uint32_t hlw_airtime_us(hlw_radio_t r, int len) {
    uint32_t tsym_us = (uint32_t)((1000000ull << r.sf) / hlw_bw_hz[r.bw]);
    int de = (tsym_us > 16000) ? 1 : 0;
    int num = 8 * len - 4 * r.sf + 28 + 16;
    int den = 4 * (r.sf - 2 * de);
    int nsym = 8 + (num > 0 ? ((num + den - 1) / den) * 5 : 0);
    return (uint32_t)((HLW_PREAMBLE * 4 + 17) * tsym_us / 4 + nsym * tsym_us);
}
// Control period: fast as the air allows, never faster than 50 Hz.
static inline uint32_t hlw_period_ms(hlw_radio_t r) {
    uint32_t p = hlw_airtime_us(r, LEN_CTRL) / 1000 + 5;
    return p < 20 ? 20 : p;
}
// How long the transmitter listens for a reply.
static inline uint32_t hlw_reply_window_ms(hlw_radio_t r) {
    return hlw_airtime_us(r, LEN_TELEM) / 1000 + 12;
}
// Car failsafe: half a second, or longer when slow settings make packets rarer.
static inline uint32_t hlw_failsafe_ms(hlw_radio_t r) {
    uint32_t f = 4 * hlw_period_ms(r) + hlw_reply_window_ms(r);
    return f < 500 ? 500 : f;
}

// ---------- USB MIDI SysEx framing (transmitter <-> app) ----------
// F0 7D 48 4C cmd <payload bytes sent as high/low nibbles> F7
#define SX_HDR0 0x7D
#define SX_HDR1 0x48
#define SX_HDR2 0x4C
enum {  // app -> transmitter
    SX_CONTROL = 0x01, SX_CFG_SET = 0x02, SX_CFG_GET = 0x03, SX_RADIO = 0x04, SX_BIND = 0x05, SX_HELLO = 0x06,
};
enum {  // transmitter -> app
    SX_TELEM = 0x11, SX_CFG_ACK = 0x12, SX_RADIO_RESULT = 0x13, SX_BIND_RESULT = 0x14, SX_HELLO_REPLY = 0x15, SX_LINK = 0x16,
};

// Returns the encoded length, or 0 if out does not fit.
static inline size_t hlw_sx_encode(uint8_t cmd, const uint8_t *p, size_t n, uint8_t *out, size_t cap) {
    size_t need = 6 + 2 * n;
    if (need > cap) return 0;
    size_t k = 0;
    out[k++] = 0xF0; out[k++] = SX_HDR0; out[k++] = SX_HDR1; out[k++] = SX_HDR2; out[k++] = cmd & 0x7F;
    for (size_t i = 0; i < n; i++) { out[k++] = p[i] >> 4; out[k++] = p[i] & 0x0F; }
    out[k++] = 0xF7;
    return k;
}
// in = whole message F0..F7. Returns payload length or -1 if it is not ours / malformed.
static inline int hlw_sx_decode(const uint8_t *in, size_t len, uint8_t *cmd, uint8_t *p, size_t cap) {
    if (len < 6 || in[0] != 0xF0 || in[len - 1] != 0xF7 || in[1] != SX_HDR0 || in[2] != SX_HDR1 || in[3] != SX_HDR2) return -1;
    size_t body = len - 6;
    if (body & 1 || body / 2 > cap) return -1;
    *cmd = in[4];
    for (size_t i = 0; i < body / 2; i++) {
        uint8_t h = in[5 + 2 * i], l = in[6 + 2 * i];
        if (h > 15 || l > 15) return -1;
        p[i] = (uint8_t)(h << 4 | l);
    }
    return (int)(body / 2);
}
