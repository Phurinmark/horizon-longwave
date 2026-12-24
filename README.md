# Horizon Long Wave

A long-range 433 MHz RC link for cars, built on SX1278 (Ra-02) LoRa radios, with a Windows app for driving from a PC.

```
Windows app  ──USB MIDI──▶  Pico transmitter  ──LoRa 433 MHz──▶  RP2040-Tiny receiver ──▶ servos / ESC
 (keyboard / Xbox)            (Ra-02)                                (Ra-02 + LSM6DS3)
```

## What's in 1.0

- **App (Windows):** startup animation, a garage to pick your car (drone coming later), first-time car setup and pairing, settings for radio / steering / throttle / car details, a driving screen, Xbox controller and keyboard with full remapping, and rumble.
- **Transmitter firmware (Raspberry Pi Pico):** shows up as a USB MIDI device called *Horizon Long Wave TX*, so the same firmware can later talk to an iPad app.
- **Receiver firmware (Waveshare RP2040-Tiny):** steering, throttle and one spare channel at 50 Hz, failsafe, arming, IMU steering assist, and road-feel cues for the controller rumble. Settings are kept in the car's flash.

Not in 1.0: GPS, battery reading, force feedback, camera pan.

## Download

Grab the latest files from **Releases**:

| File | Goes on |
|---|---|
| `HorizonLongWave-windows-x64.zip` | Your PC. Unzip and run `HorizonLongWave.exe`. |
| `HorizonLongWave-transmitter-pico.uf2` | The transmitter Pico. Hold BOOTSEL while plugging in, then drop the file on the RPI-RP2 drive. |
| `HorizonLongWave-receiver-rp2040-tiny.uf2` | The car's RP2040-Tiny, same way (BOOT button on the adapter). |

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

1. Flash both boards, plug the transmitter into the PC, open the app.
2. Press **+** in the garage, enter the car's size, then **Pair** within 15 seconds of switching the car on. Pairing is optional: an unpaired car answers any Horizon transmitter.
3. **Select** the car, check the settings, press **Ready**.
4. **Arm** (Menu on the controller, Space on the keyboard) to enable throttle. After any signal dropout the car disarms itself and you have to arm again.

Default controls: left stick steers, RT throttle, LT brake/reverse, D-pad up/down changes the assist. Keyboard: W A S D, Space to arm, Q/E for the assist. Everything can be remapped under Controls.

## Radio

Default: 433.0 MHz, SF7, 500 kHz, 8 dBm, sync word 0x12, about 50 control packets a second. The car replies with telemetry on every 5th packet. You can change SF (7–10), bandwidth (125/250/500 kHz) and power (2–17 dBm) from the app. Both ends switch together, and if the link doesn't come back within 2 seconds, both go back to the old settings. If the two ever end up on different settings, both sides periodically fall back to the defaults until they find each other.

Check your local rules for 433 MHz power; many countries allow only about 10 mW (10 dBm) licence-free.

## Steering assist

The car compares its measured yaw rate with the rate the steering input should give (from wheelbase, steering angle and an estimated speed) and counter-steers when the car rotates too much. There's no GPS in 1.0, so speed is estimated from throttle and the *Top speed* you enter. The assist fades out below about 1 m/s. If it makes slides worse, flip **Gyro direction** under Car details.

## Building

- Firmware: Pico SDK 2.1.1. `cmake -S firmware/transmitter -B build/tx && cmake --build build/tx` (same for `receiver`).
- App: .NET 8. `dotnet run --project app/HorizonLongWave`.
- CI builds everything on every push; each push to `main` publishes the version in `VERSION` as a release. `--shots <dir>` renders every screen to PNG without a display.
- The car pictures are pre-rendered turntable frames from `tools/car-render` (three.js).

Status: written and compiled, not yet tested on hardware.
