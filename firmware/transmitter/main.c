// Horizon Long Wave transmitter: Raspberry Pi Pico + Ra-02 (SX1278).
// The app talks to it over USB MIDI (SysEx); it talks to the car over LoRa.
#include <string.h>
#include "pico/stdlib.h"
#include "pico/rand.h"
#include "tusb.h"
#include "protocol.h"
#include "sx1278.h"
#include "store.h"

// Radio wiring (5x7 cm transmitter board)
static const sx_pins_t PINS = {spi0, .sck = 6, .mosi = 3, .miso = 4, .nss = 2, .rst = 10, .dio0 = 11};

#define STORE_MAGIC 0x484C5458u   // "HLTX"
typedef struct { hlw_radio_t radio; uint16_t lid; } tx_store_t;
static tx_store_t st = {{HLW_DEF_SF, HLW_DEF_BW, HLW_DEF_POWER}, 0};

static const hlw_radio_t DEF_RADIO = {HLW_DEF_SF, HLW_DEF_BW, HLW_DEF_POWER};
static hlw_radio_t cur, prev;
static bool trial; static uint32_t trial_start;

// latest stick values from the app
static uint8_t app_flags; static int16_t app_steer, app_thr; static int8_t app_aux;
static uint32_t last_app_ms;

// one pending request to the car at a time
typedef enum { OP_NONE, OP_CFG, OP_RADIO, OP_BIND } op_t;
static struct { op_t type; uint8_t id; int16_t val; hlw_radio_t radio; uint16_t lid; int tries; } op;

static uint8_t seq;
static uint32_t replies_mask; static int replies_n;    // last 20 reply requests
static uint32_t last_telem_ms; static bool link_up;
static uint32_t last_hunt_ms; static bool hunting_default;
static int tx_rssi, tx_snr4;

static inline uint32_t now_ms(void) { return to_ms_since_boot(get_absolute_time()); }

// ---------- USB MIDI ----------
static void sx_out(uint8_t cmd, const uint8_t *p, size_t n) {
    uint8_t b[96]; size_t k = hlw_sx_encode(cmd, p, n, b, sizeof b);
    if (k && tud_midi_mounted()) tud_midi_stream_write(0, b, (uint32_t)k);
}

static void send_link(void) { uint8_t b = link_up; sx_out(SX_LINK, &b, 1); }

static void handle_app(uint8_t cmd, const uint8_t *p, int n) {
    switch (cmd) {
    case SX_CONTROL:
        if (n >= 6) { app_flags = p[0] & CTRL_ARMED; app_steer = get16(p + 1); app_thr = get16(p + 3); app_aux = (int8_t)p[5]; last_app_ms = now_ms(); }
        break;
    case SX_CFG_SET: case SX_CFG_GET: {
        bool get = cmd == SX_CFG_GET;
        if (n < (get ? 1 : 3)) break;
        if (op.type != OP_NONE) { uint8_t r[4] = {p[0], 0, 0, 0xFE}; sx_out(SX_CFG_ACK, r, 4); break; }   // busy: app retries
        op.type = OP_CFG; op.id = (uint8_t)(p[0] | (get ? CFG_READ : 0)); op.val = get ? 0 : get16(p + 1); op.tries = 0;
        break;
    }
    case SX_RADIO:
        if (n >= 3) {
            hlw_radio_t r = {p[0], p[1], p[2]};
            if (!hlw_radio_valid(r) || op.type != OP_NONE || trial) { uint8_t b[4] = {0, cur.sf, cur.bw, cur.power}; sx_out(SX_RADIO_RESULT, b, 4); break; }
            op.type = OP_RADIO; op.radio = r; op.tries = 0;
        }
        break;
    case SX_BIND:
        if (op.type == OP_NONE) { op.type = OP_BIND; op.lid = (uint16_t)(get_rand_32() | 1); op.tries = 0; }
        break;
    case SX_HELLO: {
        uint8_t b[7] = {HLW_FW_VERSION, cur.sf, cur.bw, cur.power, link_up, (uint8_t)st.lid, (uint8_t)(st.lid >> 8)};
        sx_out(SX_HELLO_REPLY, b, 7);
        break;
    }
    }
}

static void midi_poll(void) {
    static uint8_t msg[128]; static size_t len; static bool in;
    uint8_t buf[64];
    while (tud_midi_available()) {
        uint32_t n = tud_midi_stream_read(buf, sizeof buf);
        if (!n) break;
        for (uint32_t i = 0; i < n; i++) {
            uint8_t b = buf[i];
            if (b == 0xF0) { in = true; len = 0; }
            if (!in) continue;
            if (len < sizeof msg) msg[len++] = b; else { in = false; continue; }
            if (b == 0xF7) {
                in = false;
                uint8_t cmd, p[60];
                int k = hlw_sx_decode(msg, len, &cmd, p, sizeof p);
                if (k >= 0) handle_app(cmd, p, k);
            }
        }
    }
}

static void service(void) { tud_task(); midi_poll(); }

// ---------- radio ----------
static void put_lid(uint8_t *b, uint16_t lid) { b[1] = (uint8_t)lid; b[2] = (uint8_t)(lid >> 8); }

static void transmit(uint8_t *b, int n) {
    b[n - 1] = hlw_crc8(b, (size_t)(n - 1));
    sx_send(b, n);
    uint32_t t0 = now_ms(), lim = hlw_airtime_us(cur, n) / 1000 + 50;
    while (!sx_tx_done() && now_ms() - t0 < lim) service();
}

// Listen for one reply; returns its length (0 = nothing).
static int listen(uint8_t *b, int cap) {
    sx_rx_single();
    uint32_t t0 = now_ms(), win = hlw_reply_window_ms(cur);
    while (now_ms() - t0 < win) {
        service();
        int n = sx_read(b, cap, &tx_rssi, &tx_snr4);
        if (n > 3 && hlw_crc8(b, (size_t)(n - 1)) == b[n - 1]) { sx_standby(); return n; }
    }
    sx_standby();
    return 0;
}

static void apply_radio(hlw_radio_t r) { cur = r; sx_config(cur); }

static void count_reply(bool got) {
    replies_mask = (replies_mask << 1) | got;
    if (replies_n < 20) replies_n++;
}
static uint8_t tx_lq(void) {
    if (!replies_n) return 0;
    uint32_t m = replies_mask & ((1u << replies_n) - 1);
    return (uint8_t)(__builtin_popcount(m) * 100 / replies_n);
}

static void on_telem(const uint8_t *b) {
    last_telem_ms = now_ms();
    if (!link_up) { link_up = true; send_link(); }
    if (trial) {   // the new radio settings work: keep them
        trial = false; st.radio = cur; store_save(&st, sizeof st, STORE_MAGIC);
        uint8_t r[4] = {1, cur.sf, cur.bw, cur.power}; sx_out(SX_RADIO_RESULT, r, 4);
    } else if (memcmp(&st.radio, &cur, sizeof cur) != 0) {   // found the car while hunting on defaults
        st.radio = cur; store_save(&st, sizeof st, STORE_MAGIC);
    }
    uint32_t per = hlw_period_ms(cur);
    uint8_t p[17] = {b[4], b[5], b[6], b[7], b[8], b[9], b[10], b[11], b[12],
                     (uint8_t)(int8_t)tx_rssi, (uint8_t)(int8_t)tx_snr4, tx_lq(), cur.sf, cur.bw, cur.power,
                     (uint8_t)per, (uint8_t)(per >> 8)};
    sx_out(SX_TELEM, p, sizeof p);
}

static void do_op(void) {
    uint8_t b[16], r[16];
    int n;
    switch (op.type) {
    case OP_CFG:
        b[0] = PKT_CFG; put_lid(b, st.lid); b[3] = seq++; b[4] = op.id; put16(b + 5, op.val);
        transmit(b, LEN_CFG);
        n = listen(r, sizeof r);
        if (n == LEN_CFG_ACK && r[0] == PKT_CFG_ACK && r[3] == (op.id & 0x7F)) {
            uint8_t a[4] = {r[3], r[4], r[5], r[6]}; sx_out(SX_CFG_ACK, a, 4); op.type = OP_NONE;
        } else if (++op.tries >= 5) {
            uint8_t a[4] = {(uint8_t)(op.id & 0x7F), 0, 0, 0xFF}; sx_out(SX_CFG_ACK, a, 4); op.type = OP_NONE;
        }
        break;
    case OP_RADIO:
        b[0] = PKT_RADIO; put_lid(b, st.lid); b[3] = op.radio.sf; b[4] = op.radio.bw; b[5] = op.radio.power;
        transmit(b, LEN_RADIO);
        n = listen(r, sizeof r);
        if (n == LEN_RADIO_ACK && r[0] == PKT_RADIO_ACK && r[3] == op.radio.sf && r[4] == op.radio.bw && r[5] == op.radio.power) {
            prev = cur; apply_radio(op.radio); trial = true; trial_start = now_ms(); op.type = OP_NONE;
        } else if (++op.tries >= 5) {
            uint8_t a[4] = {0, cur.sf, cur.bw, cur.power}; sx_out(SX_RADIO_RESULT, a, 4); op.type = OP_NONE;
        }
        break;
    case OP_BIND:
        b[0] = PKT_BIND; put_lid(b, op.lid);
        transmit(b, LEN_BIND);
        n = listen(r, sizeof r);
        if (n == LEN_BIND_ACK && r[0] == PKT_BIND_ACK && get16(r + 1) == (int16_t)op.lid) {
            st.lid = op.lid; store_save(&st, sizeof st, STORE_MAGIC);
            uint8_t a[8] = {1, r[1], r[2], r[3], r[4], r[5], r[6], r[7]}; sx_out(SX_BIND_RESULT, a, 8); op.type = OP_NONE;
        } else if (++op.tries >= 25) {   // about half a second of trying
            uint8_t a[8] = {0}; sx_out(SX_BIND_RESULT, a, 8); op.type = OP_NONE;
        }
        break;
    default: break;
    }
}

static void send_ctrl(void) {
    uint8_t b[LEN_CTRL];
    bool fresh = now_ms() - last_app_ms < 300;         // app gone quiet: disarm, centre
    bool want = trial || (seq % HLW_TELEM_EVERY) == 0;
    b[0] = PKT_CTRL; put_lid(b, st.lid); b[3] = seq++;
    b[4] = (uint8_t)((fresh ? app_flags : 0) | (want ? CTRL_REPLY : 0));
    put16(b + 5, fresh ? app_steer : 0); put16(b + 7, fresh ? app_thr : 0); b[9] = (uint8_t)(fresh ? app_aux : 0);
    transmit(b, LEN_CTRL);
    if (!want) return;
    uint8_t r[16];
    int n = listen(r, sizeof r);
    bool ok = n == LEN_TELEM && r[0] == PKT_TELEM && get16(r + 1) == (int16_t)st.lid;
    count_reply(ok);
    if (ok) on_telem(r);
}

int main(void) {
    tusb_init();
#ifdef PICO_DEFAULT_LED_PIN
    gpio_init(PICO_DEFAULT_LED_PIN); gpio_set_dir(PICO_DEFAULT_LED_PIN, GPIO_OUT);
#endif
    store_load(&st, sizeof st, STORE_MAGIC);
    if (!hlw_radio_valid(st.radio)) st.radio = DEF_RADIO;
    while (!sx_init(&PINS)) { service(); sleep_ms(50); }   // keep USB alive while the radio is missing
    apply_radio(st.radio);

    uint32_t next = now_ms();
    while (true) {
        service();
        uint32_t t = now_ms();
        if (trial && t - trial_start > HLW_TRIAL_MS) {    // no link on the new settings: go back
            trial = false; apply_radio(prev);
            uint8_t a[4] = {0, cur.sf, cur.bw, cur.power}; sx_out(SX_RADIO_RESULT, a, 4);
        }
        if (link_up && t - last_telem_ms > 1000) { link_up = false; send_link(); }
        // Lost the car for a while: alternate between our saved settings and the defaults
        // so a car that fell back to defaults can be found again.
        if (!link_up && !trial && t - last_telem_ms > 7000 && t - last_hunt_ms > 7000 &&
            memcmp(&st.radio, &DEF_RADIO, sizeof DEF_RADIO) != 0) {
            last_hunt_ms = t; hunting_default = !hunting_default; apply_radio(hunting_default ? DEF_RADIO : st.radio);
        }
        if ((int32_t)(t - next) >= 0) {
            next = t + hlw_period_ms(cur);
            if (op.type != OP_NONE) do_op(); else send_ctrl();
        }
#ifdef PICO_DEFAULT_LED_PIN
        gpio_put(PICO_DEFAULT_LED_PIN, link_up || ((t / 250) & 1));
#endif
    }
}
