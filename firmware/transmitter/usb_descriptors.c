// USB MIDI device: shows up as "Horizon Long Wave TX" on Windows, macOS and iPadOS.
#include "tusb.h"
#include "pico/unique_id.h"

static const tusb_desc_device_t dev = {
    .bLength = sizeof(tusb_desc_device_t), .bDescriptorType = TUSB_DESC_DEVICE, .bcdUSB = 0x0200,
    .bDeviceClass = 0, .bDeviceSubClass = 0, .bDeviceProtocol = 0, .bMaxPacketSize0 = CFG_TUD_ENDPOINT0_SIZE,
    .idVendor = 0x2E8A, .idProduct = 0x10A1, .bcdDevice = 0x0100,   // Raspberry Pi VID, hobby PID
    .iManufacturer = 1, .iProduct = 2, .iSerialNumber = 3, .bNumConfigurations = 1,
};
uint8_t const *tud_descriptor_device_cb(void) { return (uint8_t const *)&dev; }

enum { ITF_MIDI = 0, ITF_MIDI_STREAMING, ITF_TOTAL };
#define CONFIG_LEN (TUD_CONFIG_DESC_LEN + TUD_MIDI_DESC_LEN)
static const uint8_t cfg[] = {
    TUD_CONFIG_DESCRIPTOR(1, ITF_TOTAL, 0, CONFIG_LEN, 0x00, 100),
    TUD_MIDI_DESCRIPTOR(ITF_MIDI, 4, 0x01, 0x81, 64),
};
uint8_t const *tud_descriptor_configuration_cb(uint8_t index) { (void)index; return cfg; }

static const char *strs[] = {"", "Horizon RC", "Horizon Long Wave TX", NULL, "Horizon Long Wave MIDI"};
static uint16_t desc[32];
uint16_t const *tud_descriptor_string_cb(uint8_t index, uint16_t langid) {
    (void)langid;
    char serial[2 * PICO_UNIQUE_BOARD_ID_SIZE_BYTES + 1];
    const char *s;
    uint8_t n;
    if (index == 0) { desc[1] = 0x0409; n = 1; }
    else {
        if (index >= sizeof strs / sizeof strs[0]) return NULL;
        if (index == 3) { pico_get_unique_board_id_string(serial, sizeof serial); s = serial; } else s = strs[index];
        for (n = 0; s[n] && n < 31; n++) desc[1 + n] = (uint8_t)s[n];
    }
    desc[0] = (uint16_t)((TUSB_DESC_STRING << 8) | (2 * n + 2));
    return desc;
}
