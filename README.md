# Horizon Long Wave

A long-range 433 MHz RC link for cars, built on SX1278 (Ra-02) LoRa radios, with a Windows app for driving from a PC with the car's FPV video full screen.

```
Windows app  ──USB MIDI──▶  Pico transmitter  ──LoRa 433 MHz──▶  RP2040-Tiny receiver ──▶ servos / ESC
 (keyboard / Xbox)            (Ra-02)                                (Ra-02 + LSM6DS3)
```

## What's in 1.1

- **App (Windows):** the Horizon RC dashboard: FPV video from a USB capture card (EasyCap or AV-to-HDMI, found by itself), glass overlays with link quality, signal, data age and packet rate, video and data recording. Before driving: startup animation, a garage (vehicle type, then your cars), first-time car setup and pairing, and a car setup page that zooms to the part you're adjusting. Xbox controller and keyboard with separate remapping, and rumble.
- **Transmitter firmware (Raspberry Pi Pico):** shows up as a USB MIDI device called *Horizon Long Wave TX*, so the same firmware can later talk to an iPad app.
- **Receiver firmware (Waveshare RP2040-Tiny):** steering, throttle and one spare channel at 50 Hz, failsafe, arming, IMU steering assist, and road-feel cues for the controller rumble. Settings are kept in the car's flash.

Not in 1.0: GPS, battery reading, force feedback, camera pan.

## Download

Grab the latest files from **Releases**:

| File | Goes on |
|---|---|
| `HorizonLongWave-1.2.1-Windows-setup.exe` | Your PC. Installs and adds a Start menu entry. |
| `HorizonLongWave-1.2.1-Windows-portable.exe` | Your PC, without installing: just run it. |
| `HorizonLongWave-1.2.1-iPad-iPhone.ipa` | Your iPad or iPhone (iOS 17 or later), installed from a PC with Sideloadly. See below. |
| `HorizonLongWave-transmitter-pico.uf2` | The transmitter Pico. Hold BOOTSEL while plugging in, then drop the file on the RPI-RP2 drive. |
| `HorizonLongWave-transmitter-rp2350.uf2` | The transmitter, if it's a Pico 2 or another Pico-style RP2350 board. Same pins; the drive is called RP2350. |
| `HorizonLongWave-receiver-rp2040-tiny.uf2` | The car's RP2040-Tiny, same way (BOOT button on the adapter). |
| `HorizonLongWave-i2c-scan-rp2040-tiny.uf2` | Only if the app says the IMU is not found: flash it to the Tiny for a moment and read the result in a USB serial monitor. |

## Wiring

**Transmitter (Pico, 5×7 cm board):** Ra-02 on SPI0: MOSI GP3, MISO GP4, SCK GP6, NSS GP2, RST GP10, DIO0 GP11, power from 3V3.

**Receiver (RP2040-Tiny, 4×6 cm board):**

| Part | Pins |
|---|---|
| Ra-02 (SPI1) | SCK GP26, MOSI GP27, MISO GP28, NSS GP2, RST GP29, DIO0 GP3 |
| LSM6DS3 (I2C1) | SDA GP14, SCL GP15, address 0x6A or 0x6B |
| CH1 steering / CH2 throttle / CH3 spare | GP8 / GP9 / GP10 |

CH1 and CH2 share a PWM slice, so both run at 50 Hz.

## Using it

1. Flash both boards, plug the transmitter and the capture card into the PC, open the app.
2. Pick **Car** with the arrows and press **Select**. Press **+**, enter the car's size, then **Pair** within 15 seconds of switching the car on. Pairing is optional: an unpaired car answers any Horizon transmitter.
3. **Select** the car, check the settings, press **Ready**.
4. **Arm** (hold Menu on the controller or Space on the keyboard for 1 s) to enable throttle. After any signal dropout the car disarms itself and you have to arm again.

Default controls: left stick steers, RT throttle, LT brake/reverse, D-pad up/down changes the assist. Keyboard: W A S D, Space to arm, Q/E for the assist. B or X disarms at once. R records video, F full screen, S settings. Everything can be remapped under Settings → Controller.

## Radio

Default: 433.0 MHz, SF7, 500 kHz, 8 dBm, sync word 0x12, about 50 control packets a second. The car replies with telemetry on every 5th packet. You can change SF (7–10), bandwidth (125/250/500 kHz) and power (2–17 dBm) from the app. Both ends switch together, and if the link doesn't come back within 2 seconds, both go back to the old settings. If the two ever end up on different settings, both sides periodically fall back to the defaults until they find each other.

Check your local rules for 433 MHz power; many countries allow only about 10 mW (10 dBm) licence-free.

## Steering assist

The car compares its measured yaw rate with the rate the steering input should give (from wheelbase, steering angle and an estimated speed) and counter-steers when the car rotates too much. There's no GPS in 1.0, so speed is estimated from throttle and the *Top speed* you enter. The assist fades out below about 1 m/s. If it makes slides worse, flip **Gyro direction** under Car details.

## iPad and iPhone

1. Install iTunes from apple.com and [Sideloadly](https://sideloadly.io) on the PC, connect the iPad or iPhone by USB and tap Trust.
2. Drag the `.ipa` into Sideloadly, enter your Apple ID and press Start.
3. On the device, allow it: Settings → General → VPN & Device Management → your Apple ID → Trust. Then turn on Settings → Privacy & Security → Developer Mode and restart.

With a free Apple ID the app stops opening after 7 days; install it again the same way and your cars stay.

Plug the transmitter into the USB-C port. For FPV on a USB-C iPad, use a hub with the transmitter and a standard (UVC) capture card. iPhones don't take video from capture cards. Drive with an Xbox controller over Bluetooth or a hardware keyboard. Videos and CSV files go to the Files app, under Horizon Long Wave.

## Building

- Firmware: Pico SDK 2.1.1. `cmake -S firmware/transmitter -B build/tx && cmake --build build/tx` (same for `receiver`). Add `-DPICO_BOARD=pico2` for an RP2350 transmitter.
- App: the Horizon RC web dashboard (`app/www`) in Electron (`app/desktop`). Copy `app/www` to `app/desktop/www`, then `npm install && npm start` in `app/desktop`. It talks to the transmitter with Web MIDI SysEx, so the same pages can later run on the iPad with a small USB MIDI bridge.
- iPad and iPhone app: `app/ios` (Swift, XcodeGen) wraps the same pages with native USB MIDI, capture card, rumble and file saving. `simtest.sh` runs it on simulators with a pretend transmitter.
- CI builds everything on every push; each push to `main` publishes the version in `VERSION` as a release. `node app/tools/shots.js <dir>` renders every screen to PNG headless.
- The car pictures are pre-rendered turntable frames from `tools/car-render` (three.js).

Status: written and compiled, not yet tested on hardware.
