Version 1.2.1: fixes the car not finding its IMU. The receiver looked only once, right at power-up, possibly before the chip was ready; now it keeps looking while disarmed and also accepts the LSM6DSO. The app says why the IMU is missing (Settings, Assist, IMU), and there is a separate I2C scanner for the receiver board. Update the receiver firmware and the app; the transmitter firmware is unchanged.

- The Horizon RC dashboard: full-screen FPV from an EasyCap or AV-to-HDMI capture card (found by itself), link readouts with data age, video and data recording.
- Garage: vehicle type, then your cars, with arrows. Car setup and pairing; the setup page zooms to the front wheel for steering and the rear wheel for throttle.
- Keyboard and Xbox controller with remapping, rumble for road feel, bumps, hits and link warnings.
- LoRa link at 433 MHz with radio settings you can change from the app (with automatic fallback).
- IMU steering assist with a strength slider and advanced gains.

The link and driving work on real hardware with the PC app. The IMU fix, the iPad app and capture cards are not yet tested on hardware.
