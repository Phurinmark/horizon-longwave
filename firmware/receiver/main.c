// Horizon Long Wave receiver: Waveshare RP2040-Tiny + Ra-02 (SX1278) + LSM6DS3.
// Drives steering (CH1), throttle (CH2) and a spare channel (CH3), with an IMU steering assist
// and rumble cues sent back in the telemetry.
#include <math.h>
#include <string.h>
#include "pico/stdlib.h"
#include "pico/unique_id.h"
#include "hardware/pwm.h"
#include "hardware/i2c.h"
#include "i2c_probe.h"
#include "hardware/clocks.h"
#include "protocol.h"
#include "sx1278.h"
#include "store.h"

// Pins as on the 4x6 cm receiver board
static const sx_pins_t PINS = {spi1, .sck = 26, .mosi = 27, .miso = 28, .nss = 2, .rst = 29, .dio0 = 3};
#define PIN_SDA 14
#define PIN_SCL 15
#define PIN_CH1 8    // steering
#define PIN_CH2 9    // throttle (shares a PWM slice with CH1, both 50 Hz)
#define PIN_CH3 10   // spare

static inline uint32_t now_ms(void) { return to_ms_since_boot(get_absolute_time()); }
static float clampf(float v, float lo, float hi) { return v < lo ? lo : v > hi ? hi : v; }

// ---------- settings in flash ----------
#define STORE_MAGIC 0x484C5258u   // "HLRX"
typedef struct { int16_t v[S_COUNT]; hlw_radio_t radio; uint16_t lid; } rx_store_t;
static rx_store_t st;
static bool dirty; static uint32_t dirty_ms;

static void defaults(void) {
    for (int i = 1; i < S_COUNT; i++) st.v[i] = hlw_ranges[i].def;
    st.radio = (hlw_radio_t){HLW_DEF_SF, HLW_DEF_BW, HLW_DEF_POWER};
    st.lid = 0;
}
static void mark_dirty(void) { dirty = true; dirty_ms = now_ms(); }

// ---------- servos ----------
static void servo_init(uint pin) {
    gpio_set_function(pin, GPIO_FUNC_PWM);
    uint s = pwm_gpio_to_slice_num(pin);
    pwm_config c = pwm_get_default_config();
    pwm_config_set_clkdiv(&c, (float)clock_get_hz(clk_sys) / 1000000.0f);   // 1 us per count
    pwm_config_set_wrap(&c, 19999);                                          // 50 Hz
    pwm_init(s, &c, true);
    pwm_set_gpio_level(pin, 1500);
}
static void servo_us(uint pin, int us) { pwm_set_gpio_level(pin, (uint16_t)(us < 800 ? 800 : us > 2200 ? 2200 : us)); }

// cmd -1..1 -> pulse, with trim, separate end points per side, and reverse
static int to_us(float cmd, int trim, int ep_neg, int ep_pos, bool rev) {
    if (rev) cmd = -cmd;
    float ep = cmd < 0 ? ep_neg : ep_pos;
    return 1500 + trim + (int)lroundf(cmd * 5.0f * ep);   // 100 % = 500 us
}

// ---------- IMU (LSM6DS3 / LSM6DS3TR-C / LSM6DSO, same registers) ----------
static uint8_t imu_addr, imu_why;   // imu_why goes to the app
static bool imu_ok;
static bool imu_w(uint8_t r, uint8_t v) { uint8_t b[2] = {r, v}; return i2c_write_timeout_us(i2c1, imu_addr, b, 2, false, 2000) == 2; }
static bool imu_init(void) {
    imu_addr = 0;
    ip_begin(PIN_SDA, PIN_SCL);
    bool sda = gpio_get(PIN_SDA), scl = gpio_get(PIN_SCL);
    imu_why = !sda ? IMU_WHY_SDA_LOW : !scl ? IMU_WHY_SCL_LOW : IMU_WHY_NO_ANSWER;
    if (!sda || !scl) return false;
    i2c_init(i2c1, 400000);
    gpio_set_function(PIN_SDA, GPIO_FUNC_I2C); gpio_set_function(PIN_SCL, GPIO_FUNC_I2C);
    gpio_pull_up(PIN_SDA); gpio_pull_up(PIN_SCL);
    for (uint8_t a = 0x6A; a <= 0x6B; a++) {
        uint8_t r = 0x0F, who = 0;
        if (i2c_write_timeout_us(i2c1, a, &r, 1, true, 2000) != 1) continue;
        if (i2c_read_timeout_us(i2c1, a, &who, 1, false, 2000) != 1) continue;
        if (who == 0x69 || who == 0x6A || who == 0x6C) { imu_addr = a; break; }
        imu_why = IMU_WHY_CHIP;
    }
    if (!imu_addr) {
        if (imu_why == IMU_WHY_NO_ANSWER) {
            ip_begin(PIN_SCL, PIN_SDA);
            if (ip_who(PIN_SCL, PIN_SDA, 0x6A) > 0 || ip_who(PIN_SCL, PIN_SDA, 0x6B) > 0) imu_why = IMU_WHY_SWAPPED;
        }
        return false;
    }
    imu_why = IMU_WHY_SETUP;
    bool ok = imu_w(0x12, 0x44)       // CTRL3_C: block data update, auto-increment
        && imu_w(0x10, 0x6C)       // CTRL1_XL: 416 Hz, +-8 g
        && imu_w(0x11, 0x64);      // CTRL2_G: 416 Hz, 500 dps
    if (ok) imu_why = IMU_WHY_NONE;
    return ok;
}
// gyro in deg/s, accel in g
static bool imu_read(float g[3], float a[3]) {
    uint8_t r = 0x22, b[12];
    if (i2c_write_timeout_us(i2c1, imu_addr, &r, 1, true, 2000) != 1) return false;
    if (i2c_read_timeout_us(i2c1, imu_addr, b, 12, false, 3000) != 12) return false;
    for (int i = 0; i < 3; i++) {
        g[i] = (int16_t)(b[2 * i] | b[2 * i + 1] << 8) * 0.0175f;
        a[i] = (int16_t)(b[6 + 2 * i] | b[7 + 2 * i] << 8) * 0.000244f;
    }
    return true;
}

// ---------- state ----------
static hlw_radio_t cur, prev;
static bool trial; static uint32_t trial_start;
static uint32_t last_pkt_ms, last_hunt_ms; static bool hunting_default;
static bool armed, need_rearm = true, failsafe = true;
static float cmd_steer, cmd_thr, cmd_aux;          // -1..1 from the transmitter
static int rssi, snr4;
static uint16_t rx_count; static uint8_t lq; static uint32_t lq_ms;

static float bias_z; static int calib_n; static float calib_sum; static bool calibrating;
static float yaw_dps, v_est, assist_corr;
static float az_lp = 1.0f, axy_lp[2], rough_acc; static int rough_n;
static uint8_t rough, bump, impact;               // peak-held until the next telemetry

static void start_calibration(void) { calibrating = true; calib_n = 0; calib_sum = 0; }

static void imu_step(float dt) {
    float g[3], a[3];
    static int misses;
    if (!imu_ok || !imu_read(g, a)) {
        yaw_dps = 0;
        if (imu_ok && ++misses >= 100) { imu_ok = false; misses = 0; }   // gone for half a second: report it and look again
        return;
    }
    misses = 0;
    float gz = g[2];
    if (calibrating) {
        calib_sum += gz;
        if (++calib_n >= 400) { bias_z = calib_sum / calib_n; calibrating = false; }
    }
    float r = (gz - bias_z) * (st.v[S_GYRO_REV] ? -1.0f : 1.0f);
    yaw_dps = r;

    // rumble cues: vertical high-pass for road feel, horizontal spikes for hits
    az_lp += (a[2] - az_lp) * 0.02f;
    float az = a[2] - az_lp;
    rough_acc += az * az; rough_n++;
    if (rough_n >= 20) {   // 100 ms window
        float rms = sqrtf(rough_acc / rough_n);
        uint8_t v = (uint8_t)clampf(rms / 0.5f * 255.0f, 0, 255);
        if (v > rough) rough = v;
        rough_acc = 0; rough_n = 0;
    }
    if (fabsf(az) > 0.6f) { uint8_t v = (uint8_t)clampf((fabsf(az) - 0.6f) / 2.0f * 255.0f + 60, 0, 255); if (v > bump) bump = v; }
    for (int i = 0; i < 2; i++) axy_lp[i] += (a[i] - axy_lp[i]) * 0.02f;
    float hx = a[0] - axy_lp[0], hy = a[1] - axy_lp[1], hit = sqrtf(hx * hx + hy * hy);
    if (hit > 2.5f) { uint8_t v = (uint8_t)clampf((hit - 2.5f) / 5.5f * 255.0f + 80, 0, 255); if (v > impact) impact = v; }

    // slowly re-zero the gyro whenever the car sits still
    if (!calibrating && fabsf(cmd_thr) < 0.05f && fabsf(gz - bias_z) < 3.0f && fabsf(az) < 0.03f && hit < 0.05f)
        bias_z += (gz - bias_z) * 0.002f;

    // rough speed estimate from throttle (no GPS in 1.0)
    float vtop = st.v[S_TOP_SPEED] / 36.0f;                 // km/h x10 -> m/s
    float target = armed && cmd_thr > 0 ? cmd_thr * vtop : 0;
    float tau = cmd_thr < -0.05f ? 0.4f : target > v_est ? 1.0f : 1.5f;
    v_est += (target - v_est) * clampf(dt / tau, 0, 1);
}

// Yaw-rate steering assist: compares how fast the car is rotating with how fast it should for
// the steering input, and counter-steers when it rotates too much (oversteer / spin).
static float assist(float s) {
    assist_corr = 0;
    if (!imu_ok || calibrating || st.v[S_ASSIST] == 0) return s;
    float L = st.v[S_WHEELBASE] / 1000.0f, dmax = st.v[S_MAX_STEER] * (float)M_PI / 180.0f;
    float v = v_est, r = yaw_dps * (float)M_PI / 180.0f;
    float r_kin = v * tanf(s * dmax) / L;
    float r_grip = 0.9f * 9.81f / (v > 0.5f ? v : 0.5f);
    float r_cmd = clampf(r_kin, -r_grip, r_grip);
    bool over = (fabsf(r) > fabsf(r_cmd) && r * r_cmd >= 0) || r * r_cmd < 0;
    if (!over) return s;
    float layout = st.v[S_DRIVE] == 0 ? 1.2f : st.v[S_DRIVE] == 2 ? 0.8f : 1.0f;   // RWD, AWD, FWD
    float fade = clampf((v - 0.5f) / 1.0f, 0, 1);
    float k = st.v[S_ASSIST_GAIN] / 100.0f * 0.35f * layout;
    float c = -k * (r - r_cmd) * st.v[S_ASSIST] / 100.0f * fade;
    float lim = st.v[S_ASSIST_LIMIT] / 100.0f;
    assist_corr = clampf(c, -lim, lim);
    return clampf(s + assist_corr, -1, 1);
}

static void outputs(void) {
    float s = assist(cmd_steer);
    float t = armed ? cmd_thr * st.v[S_THR_LIMIT] / 100.0f : 0;
    servo_us(PIN_CH1, to_us(s, st.v[S_STEER_TRIM], st.v[S_STEER_EP_L], st.v[S_STEER_EP_R], st.v[S_STEER_REV]));
    servo_us(PIN_CH2, to_us(t, st.v[S_THR_TRIM], st.v[S_THR_EP_REV], st.v[S_THR_EP_FWD], st.v[S_THR_REV]));
    servo_us(PIN_CH3, 1500 + (int)lroundf(cmd_aux * 500));
}

// ---------- radio ----------
static void apply_radio(hlw_radio_t r) { cur = r; sx_config(cur); sx_rx_continuous(); }

static void reply(uint8_t *b, int n) {
    b[n - 1] = hlw_crc8(b, (size_t)(n - 1));
    sx_send(b, n);
    uint32_t t0 = now_ms(), lim = hlw_airtime_us(cur, n) / 1000 + 50;
    while (!sx_tx_done() && now_ms() - t0 < lim) tight_loop_contents();
    sx_rx_continuous();
}

static void send_telem(uint8_t seq) {
    uint8_t b[LEN_TELEM];
    b[0] = PKT_TELEM; b[1] = (uint8_t)st.lid; b[2] = (uint8_t)(st.lid >> 8); b[3] = seq;
    b[4] = (uint8_t)(int8_t)(rssi < -128 ? -128 : rssi); b[5] = (uint8_t)(int8_t)snr4; b[6] = lq;
    b[7] = (uint8_t)((armed ? ST_ARMED : 0) | (failsafe ? ST_FAILSAFE : 0) | (imu_ok ? ST_IMU_OK : 0) |
                     (calibrating ? ST_CALIB : 0) | (need_rearm ? ST_NEED_REARM : 0) | (imu_ok ? 0 : imu_why << ST_IMU_WHY_SHIFT));
    b[8] = (uint8_t)(int8_t)lroundf(clampf(assist_corr * 100, -100, 100));
    b[9] = rough; b[10] = bump; b[11] = impact;
    b[12] = (uint8_t)(int8_t)lroundf(clampf(yaw_dps / 4, -127, 127));
    rough = bump = impact = 0;
    reply(b, LEN_TELEM);
}

static void on_packet(uint8_t *b, int n) {
    uint16_t lid = (uint16_t)(b[1] | b[2] << 8);
    uint32_t t = now_ms();
    if (b[0] == PKT_BIND && n == LEN_BIND) {
        if (t > HLW_BIND_WINDOW_MS && st.lid != 0) return;     // only just after power-up, or when unbound
        st.lid = lid; mark_dirty();
        pico_unique_board_id_t id; pico_get_unique_board_id(&id);
        uint8_t a[LEN_BIND_ACK] = {PKT_BIND_ACK, b[1], b[2], id.id[4], id.id[5], id.id[6], id.id[7], HLW_FW_VERSION, 0, 0};
        reply(a, LEN_BIND_ACK);
        return;
    }
    if (st.lid != 0 && lid != st.lid) return;                  // someone else's transmitter
    last_pkt_ms = t;
    if (b[0] == PKT_CTRL && n == LEN_CTRL) {
        rx_count++;
        if (trial) { trial = false; st.radio = cur; mark_dirty(); }   // new settings confirmed
        else if (memcmp(&st.radio, &cur, sizeof cur) != 0) { st.radio = cur; mark_dirty(); }   // found again on the defaults
        cmd_steer = clampf(get16(b + 5) / 1000.0f, -1, 1);
        cmd_thr = clampf(get16(b + 7) / 1000.0f, -1, 1);
        cmd_aux = clampf((int8_t)b[9] / 100.0f, -1, 1);
        bool want = b[4] & CTRL_ARMED;
        if (!want) need_rearm = false;                       // the switch must go off before arming again
        armed = want && !need_rearm;
        failsafe = false;
        if (b[4] & CTRL_REPLY) send_telem(b[3]);
    } else if (b[0] == PKT_CFG && n == LEN_CFG) {
        uint8_t id = b[4] & 0x7F; bool read = b[4] & CFG_READ;
        int16_t val = get16(b + 5); uint8_t status = 0;
        if (id == S_CMD_CALIBRATE) { if (!read && val == 1) start_calibration(); val = calibrating; }
        else if (id >= 1 && id < S_COUNT) {
            if (!read) {
                int16_t c = (int16_t)clampf(val, hlw_ranges[id].min, hlw_ranges[id].max);
                status = c != val; st.v[id] = c; mark_dirty();
            }
            val = st.v[id];
        } else status = 2;
        uint8_t a[LEN_CFG_ACK] = {PKT_CFG_ACK, b[1], b[2], id, 0, 0, status, 0};
        put16(a + 4, val);
        reply(a, LEN_CFG_ACK);
    } else if (b[0] == PKT_RADIO && n == LEN_RADIO) {
        hlw_radio_t r = {b[3], b[4], b[5]};
        if (!hlw_radio_valid(r)) return;
        uint8_t a[LEN_RADIO_ACK] = {PKT_RADIO_ACK, b[1], b[2], r.sf, r.bw, r.power, 0};
        reply(a, LEN_RADIO_ACK);
        prev = cur; apply_radio(r); trial = true; trial_start = t;
    }
}

static void radio_poll(void) {
    uint8_t b[32];
    int n = sx_read(b, sizeof b, &rssi, &snr4);
    if (n > 3 && hlw_crc8(b, (size_t)(n - 1)) == b[n - 1]) on_packet(b, n);
}

int main(void) {
    servo_init(PIN_CH1); servo_init(PIN_CH2); servo_init(PIN_CH3);    // neutral before anything else
    defaults();
    rx_store_t saved;
    if (store_load(&saved, sizeof saved, STORE_MAGIC) && hlw_radio_valid(saved.radio)) st = saved;
    while (!sx_init(&PINS)) sleep_ms(100);
    apply_radio(st.radio);
    const hlw_radio_t DEF = {HLW_DEF_SF, HLW_DEF_BW, HLW_DEF_POWER};

    uint32_t next_imu = now_ms(), imu_try_ms = now_ms();
    last_pkt_ms = now_ms(); lq_ms = now_ms();
    while (true) {
        radio_poll();
        uint32_t t = now_ms();
        if (trial && t - trial_start > HLW_TRIAL_MS) { trial = false; apply_radio(prev); }
        if (!failsafe && t - last_pkt_ms > hlw_failsafe_ms(cur)) {
            failsafe = true; armed = false; need_rearm = true; cmd_steer = cmd_thr = cmd_aux = 0;
        }
        // Lost for a while: alternate between saved settings and the defaults (only while stopped)
        if (failsafe && !trial && t - last_pkt_ms > 3000 && t - last_hunt_ms > 3000 && memcmp(&st.radio, &DEF, sizeof DEF) != 0) {
            last_hunt_ms = t; hunting_default = !hunting_default; apply_radio(hunting_default ? DEF : st.radio);
        }
        if (t - lq_ms >= 1000) {
            uint32_t expect = 1000 / hlw_period_ms(cur);
            lq = (uint8_t)(expect ? (rx_count * 100 / expect > 100 ? 100 : rx_count * 100 / expect) : 0);
            rx_count = 0; lq_ms = t;
        }
        if ((int32_t)(t - next_imu) >= 0) {
            next_imu += 5;                                    // 200 Hz
            if ((int32_t)(t - next_imu) > 50) next_imu = t + 5;
            // The chip needs up to 35 ms after power-up, so keep looking. Only while disarmed: a stuck bus would delay the radio.
            if (!imu_ok && !armed && t - imu_try_ms > 500) {
                imu_try_ms = t; imu_ok = imu_init();
                if (imu_ok) start_calibration();
            }
            imu_step(0.005f);
            outputs();
        }
        // flash writes stall the chip briefly, so only while disarmed and a second after the last change
        if (dirty && !armed && t - dirty_ms > 1000) { store_save(&st, sizeof st, STORE_MAGIC); dirty = false; sx_rx_continuous(); }
    }
}
