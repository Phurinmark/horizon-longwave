// Host-side check of the shared protocol helpers: gcc test_protocol.c -I../common -o t && ./t
#include <assert.h>
#include <stdio.h>
#include "protocol.h"

int main(void) {
    // CRC-8 (poly 0x07) of "123456789" is 0xF4
    assert(hlw_crc8((const uint8_t *)"123456789", 9) == 0xF4);

    // SysEx round trip, including bytes above 0x7F
    uint8_t p[6] = {0x01, 0xFF, 0x80, 0x7F, 0x00, 0xAB}, out[64], back[16], cmd;
    size_t k = hlw_sx_encode(SX_CONTROL, p, 6, out, sizeof out);
    assert(k == 18 && out[0] == 0xF0 && out[k - 1] == 0xF7);
    for (size_t i = 1; i < k - 1; i++) assert(out[i] < 0x80);   // valid SysEx data bytes
    assert(hlw_sx_decode(out, k, &cmd, back, sizeof back) == 6 && cmd == SX_CONTROL);
    for (int i = 0; i < 6; i++) assert(back[i] == p[i]);
    out[2] = 0x00;
    assert(hlw_sx_decode(out, k, &cmd, back, sizeof back) == -1);  // not ours

    // Time on air against the Semtech calculator: SF7/125 kHz, 11 bytes = 41.2 ms; SF7/500 kHz = 10.3 ms
    hlw_radio_t a = {7, 0, 8}, b = {7, 2, 8}, c = {10, 0, 8};
    printf("airtime SF7/125 %u us, SF7/500 %u us, SF10/125 %u us\n", hlw_airtime_us(a, LEN_CTRL), hlw_airtime_us(b, LEN_CTRL), hlw_airtime_us(c, LEN_CTRL));
    assert(hlw_airtime_us(a, LEN_CTRL) > 41000 && hlw_airtime_us(a, LEN_CTRL) < 41300);
    assert(hlw_airtime_us(b, LEN_CTRL) > 10200 && hlw_airtime_us(b, LEN_CTRL) < 10400);
    assert(hlw_period_ms(b) == 20);
    assert(hlw_failsafe_ms(b) == 500);
    printf("period SF7/500 %u ms, SF7/125 %u ms, SF10/125 %u ms\n", hlw_period_ms(b), hlw_period_ms(a), hlw_period_ms(c));
    puts("protocol ok");
    return 0;
}
