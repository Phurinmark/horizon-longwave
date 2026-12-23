// Minimal SX1278 (Ra-02) LoRa driver on hardware SPI, polling DIO0.
#pragma once
#include <stdint.h>
#include <stdbool.h>
#include "hardware/spi.h"
#include "protocol.h"

typedef struct {
    spi_inst_t *spi;
    uint sck, mosi, miso, nss, rst, dio0;
} sx_pins_t;

bool sx_init(const sx_pins_t *p);          // false if the chip does not answer
void sx_config(hlw_radio_t r);             // frequency, SF, BW, power, sync word
void sx_send(const uint8_t *d, int n);     // starts TX; poll sx_tx_done()
bool sx_tx_done(void);
void sx_rx_continuous(void);
void sx_rx_single(void);
// If a packet is waiting: copies it, returns its length, fills RSSI (dBm) and SNR (dB x4).
// Returns 0 if nothing, -1 if a packet arrived with a bad CRC.
int sx_read(uint8_t *buf, int cap, int *rssi, int *snr4);
void sx_standby(void);
