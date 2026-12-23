#include "sx1278.h"
#include "pico/stdlib.h"
#include "hardware/gpio.h"

enum {
    REG_FIFO = 0x00, REG_OPMODE = 0x01, REG_FRF_MSB = 0x06, REG_FRF_MID = 0x07, REG_FRF_LSB = 0x08,
    REG_PA_CONFIG = 0x09, REG_OCP = 0x0B, REG_LNA = 0x0C, REG_FIFO_ADDR = 0x0D, REG_FIFO_TX_BASE = 0x0E,
    REG_FIFO_RX_BASE = 0x0F, REG_FIFO_RX_CUR = 0x10, REG_IRQ_FLAGS = 0x12, REG_RX_NB = 0x13,
    REG_PKT_SNR = 0x19, REG_PKT_RSSI = 0x1A, REG_MODEM1 = 0x1D, REG_MODEM2 = 0x1E,
    REG_PREAMBLE_MSB = 0x20, REG_PREAMBLE_LSB = 0x21, REG_PAYLOAD_LEN = 0x22, REG_MODEM3 = 0x26,
    REG_DET_OPT = 0x31, REG_HIGHBW_36 = 0x36, REG_DET_THR = 0x37, REG_SYNC = 0x39, REG_HIGHBW_3A = 0x3A,
    REG_DIO_MAP1 = 0x40, REG_VERSION = 0x42, REG_PA_DAC = 0x4D,
};
enum { MODE_SLEEP = 0, MODE_STDBY = 1, MODE_TX = 3, MODE_RXCONT = 5, MODE_RXSINGLE = 6, LORA = 0x80, LF = 0x08 };
enum { IRQ_RX_DONE = 0x40, IRQ_CRC_ERR = 0x20, IRQ_TX_DONE = 0x08, IRQ_RX_TIMEOUT = 0x80 };

static sx_pins_t P;

static inline void cs(bool on) { asm volatile("nop \n nop \n nop"); gpio_put(P.nss, !on); asm volatile("nop \n nop \n nop"); }
static void wr(uint8_t r, uint8_t v) { uint8_t b[2] = {r | 0x80, v}; cs(1); spi_write_blocking(P.spi, b, 2); cs(0); }
static uint8_t rd(uint8_t r) { uint8_t t[2] = {r & 0x7F, 0}, x[2]; cs(1); spi_write_read_blocking(P.spi, t, x, 2); cs(0); return x[1]; }
static void mode(uint8_t m) { wr(REG_OPMODE, LORA | LF | m); }

bool sx_init(const sx_pins_t *p) {
    P = *p;
    spi_init(P.spi, 8000000);
    gpio_set_function(P.sck, GPIO_FUNC_SPI); gpio_set_function(P.mosi, GPIO_FUNC_SPI); gpio_set_function(P.miso, GPIO_FUNC_SPI);
    gpio_init(P.nss); gpio_set_dir(P.nss, GPIO_OUT); gpio_put(P.nss, 1);
    gpio_init(P.dio0); gpio_set_dir(P.dio0, GPIO_IN);
    gpio_init(P.rst); gpio_set_dir(P.rst, GPIO_OUT);
    gpio_put(P.rst, 0); sleep_ms(2); gpio_put(P.rst, 1); sleep_ms(10);
    if (rd(REG_VERSION) != 0x12) return false;
    wr(REG_OPMODE, MODE_SLEEP); wr(REG_OPMODE, LORA | MODE_SLEEP);   // LoRa bit only changes in sleep
    sleep_ms(2);
    mode(MODE_STDBY);
    wr(REG_FIFO_TX_BASE, 0); wr(REG_FIFO_RX_BASE, 0);
    wr(REG_LNA, 0x23);                     // max gain, LNA boost for LF
    wr(REG_OCP, 0x2B);                     // 100 mA
    wr(REG_SYNC, HLW_SYNC_WORD);
    wr(REG_PREAMBLE_MSB, 0); wr(REG_PREAMBLE_LSB, HLW_PREAMBLE);
    return true;
}

void sx_config(hlw_radio_t r) {
    mode(MODE_STDBY);
    uint64_t frf = ((uint64_t)HLW_FREQ_HZ << 19) / 32000000ull;
    wr(REG_FRF_MSB, (uint8_t)(frf >> 16)); wr(REG_FRF_MID, (uint8_t)(frf >> 8)); wr(REG_FRF_LSB, (uint8_t)frf);
    static const uint8_t bwcode[3] = {7, 8, 9};
    wr(REG_MODEM1, (uint8_t)(bwcode[r.bw] << 4 | 1 << 1));          // CR 4/5, explicit header
    wr(REG_MODEM2, (uint8_t)(r.sf << 4 | 0x04));                     // CRC on
    bool ldro = ((1000000ull << r.sf) / hlw_bw_hz[r.bw]) > 16000;
    wr(REG_MODEM3, (uint8_t)(0x04 | (ldro ? 0x08 : 0)));            // AGC on
    wr(REG_DET_OPT, 0xC3); wr(REG_DET_THR, 0x0A);                    // SF7..12
    // SX1276/7/8 errata 2.1: 500 kHz sensitivity fix in the 410-525 MHz band
    if (r.bw == 2) { wr(REG_HIGHBW_36, 0x02); wr(REG_HIGHBW_3A, 0x7F); } else wr(REG_HIGHBW_36, 0x03);
    int p = r.power < 2 ? 2 : r.power > 17 ? 17 : r.power;
    wr(REG_PA_DAC, 0x84);
    wr(REG_PA_CONFIG, (uint8_t)(0x80 | (p - 2)));                    // PA_BOOST, Pout = 2 + OutputPower
}

void sx_standby(void) { mode(MODE_STDBY); }

void sx_send(const uint8_t *d, int n) {
    mode(MODE_STDBY);
    wr(REG_DIO_MAP1, 0x40);                // DIO0 = TxDone
    wr(REG_FIFO_ADDR, 0);
    cs(1); uint8_t a = REG_FIFO | 0x80; spi_write_blocking(P.spi, &a, 1); spi_write_blocking(P.spi, d, (size_t)n); cs(0);
    wr(REG_PAYLOAD_LEN, (uint8_t)n);
    wr(REG_IRQ_FLAGS, 0xFF);
    mode(MODE_TX);
}

bool sx_tx_done(void) {
    if (!gpio_get(P.dio0)) return false;
    wr(REG_IRQ_FLAGS, 0xFF);
    return true;
}

static void rx(uint8_t m) {
    mode(MODE_STDBY);
    wr(REG_DIO_MAP1, 0x00);                // DIO0 = RxDone
    wr(REG_FIFO_ADDR, 0);
    wr(REG_IRQ_FLAGS, 0xFF);
    mode(m);
}
void sx_rx_continuous(void) { rx(MODE_RXCONT); }
void sx_rx_single(void) { rx(MODE_RXCONT); }   // the window is timed in software, so continuous is fine

int sx_read(uint8_t *buf, int cap, int *rssi, int *snr4) {
    if (!gpio_get(P.dio0)) return 0;
    uint8_t f = rd(REG_IRQ_FLAGS);
    wr(REG_IRQ_FLAGS, 0xFF);
    if (!(f & IRQ_RX_DONE)) return 0;
    if (f & IRQ_CRC_ERR) return -1;
    int n = rd(REG_RX_NB);
    if (n > cap) return -1;
    wr(REG_FIFO_ADDR, rd(REG_FIFO_RX_CUR));
    cs(1); uint8_t a = REG_FIFO; spi_write_blocking(P.spi, &a, 1); spi_read_blocking(P.spi, 0, buf, (size_t)n); cs(0);
    if (snr4) *snr4 = (int8_t)rd(REG_PKT_SNR);
    if (rssi) { int s = (int8_t)rd(REG_PKT_SNR); int r = -164 + rd(REG_PKT_RSSI); if (s < 0) r += s / 4; *rssi = r; }
    return n;
}
