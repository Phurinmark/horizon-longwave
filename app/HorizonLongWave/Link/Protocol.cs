namespace HorizonLongWave.Link;

// Mirrors firmware/common/protocol.h (SysEx side + setting ids). Keep them in step.
public static class Protocol
{
    public const byte Hdr0 = 0x7D, Hdr1 = 0x48, Hdr2 = 0x4C;

    // app -> transmitter
    public const byte Control = 0x01, CfgSet = 0x02, CfgGet = 0x03, Radio = 0x04, Bind = 0x05, Hello = 0x06;
    // transmitter -> app
    public const byte Telem = 0x11, CfgAck = 0x12, RadioResult = 0x13, BindResult = 0x14, HelloReply = 0x15, Link = 0x16;

    public const byte FlagArmed = 0x01;

    public static byte[] Encode(byte cmd, ReadOnlySpan<byte> payload)
    {
        var o = new byte[6 + 2 * payload.Length];
        int k = 0;
        o[k++] = 0xF0; o[k++] = Hdr0; o[k++] = Hdr1; o[k++] = Hdr2; o[k++] = (byte)(cmd & 0x7F);
        foreach (var b in payload) { o[k++] = (byte)(b >> 4); o[k++] = (byte)(b & 0x0F); }
        o[k] = 0xF7;
        return o;
    }

    public static bool TryDecode(byte[] msg, out byte cmd, out byte[] payload)
    {
        cmd = 0; payload = Array.Empty<byte>();
        int len = msg.Length;
        if (len < 6 || msg[0] != 0xF0 || msg[len - 1] != 0xF7 || msg[1] != Hdr0 || msg[2] != Hdr1 || msg[3] != Hdr2) return false;
        int body = len - 6;
        if ((body & 1) != 0) return false;
        cmd = msg[4];
        payload = new byte[body / 2];
        for (int i = 0; i < payload.Length; i++)
        {
            byte h = msg[5 + 2 * i], l = msg[6 + 2 * i];
            if (h > 15 || l > 15) return false;
            payload[i] = (byte)(h << 4 | l);
        }
        return true;
    }

    public static readonly int[] BandwidthHz = { 125000, 250000, 500000 };

    // LoRa time on air in microseconds for len bytes (same formula as the firmware).
    public static double AirtimeUs(int sf, int bw, int len)
    {
        double tsym = Math.Pow(2, sf) * 1e6 / BandwidthHz[bw];
        int de = tsym > 16000 ? 1 : 0;
        int num = 8 * len - 4 * sf + 28 + 16, den = 4 * (sf - 2 * de);
        int nsym = 8 + (num > 0 ? (num + den - 1) / den * 5 : 0);
        return 12.25 * tsym + nsym * tsym;
    }
    public static int PeriodMs(int sf, int bw) => Math.Max(20, (int)(AirtimeUs(sf, bw, 11) / 1000) + 5);
}

// Car setting ids (S_* in protocol.h)
public enum CarSetting : byte
{
    SteerTrim = 1, SteerEpLeft, SteerEpRight, SteerReverse,
    ThrTrim, ThrEpFwd, ThrEpRev, ThrReverse, ThrLimit,
    Assist, AssistGain, AssistLimit, GyroReverse,
    Wheelbase, Track, MaxSteer, Drive, Weight, TopSpeed,
    Calibrate = 30,
}

public sealed record SettingInfo(CarSetting Id, string Name, int Min, int Max, int Default, string Unit, string Info);

public static class Settings
{
    public static readonly SettingInfo[] All =
    {
        new(CarSetting.SteerTrim, "Trim", -200, 200, 0, "µs",
            "Moves the steering centre. Raise it if the car pulls left when you let go of the stick, lower it if it pulls right."),
        new(CarSetting.SteerEpLeft, "End point left", 20, 120, 100, "%",
            "How far the servo turns at full left. Lower it if the servo strains or buzzes at full lock, raise it for a tighter turn."),
        new(CarSetting.SteerEpRight, "End point right", 20, 120, 100, "%",
            "How far the servo turns at full right. Lower it if the servo strains or buzzes at full lock, raise it for a tighter turn."),
        new(CarSetting.SteerReverse, "Reverse", 0, 1, 0, "",
            "Flips the steering direction. Turn it on if the wheels turn the wrong way."),
        new(CarSetting.ThrTrim, "Trim", -200, 200, 0, "µs",
            "Moves the throttle neutral point. Adjust it if the car creeps forward or backward with the trigger released."),
        new(CarSetting.ThrEpFwd, "End point forward", 20, 120, 100, "%",
            "Signal at full throttle. Lower it to cut top speed at the signal level, raise it if your ESC never reaches full power."),
        new(CarSetting.ThrEpRev, "End point brake/reverse", 20, 120, 100, "%",
            "Signal at full brake or reverse. Lower it for gentler braking and slower reverse."),
        new(CarSetting.ThrReverse, "Reverse", 0, 1, 0, "",
            "Flips the throttle direction. Turn it on if pulling the throttle makes the car go backwards."),
        new(CarSetting.ThrLimit, "Throttle limit", 10, 100, 50, "%",
            "Caps how much throttle the car gets. Keep it low while testing range or learning the car, raise it when you want the speed."),
        new(CarSetting.Assist, "Assist strength", 0, 100, 40, "%",
            "How hard the car corrects slides on its own using the IMU. Higher catches oversteer sooner but feels more filtered; 0 turns the assist off."),
        new(CarSetting.AssistGain, "Gain", 10, 300, 100, "",
            "How strongly the assist reacts to the car rotating too fast. Raise it if the tail still steps out, lower it if the steering wobbles side to side."),
        new(CarSetting.AssistLimit, "Correction limit", 5, 100, 40, "%",
            "The most steering the assist may add. Raise it to let it fight bigger slides, lower it so you always keep most of the control."),
        new(CarSetting.GyroReverse, "Gyro direction", 0, 1, 0, "",
            "Flips the IMU's yaw direction. If the assist makes slides worse instead of better, the IMU is mounted the other way: turn this on."),
        new(CarSetting.Wheelbase, "Wheelbase", 40, 600, 98, "mm",
            "Distance between the front and rear axle centres. The assist uses it with the steering angle to work out how fast the car should be turning."),
        new(CarSetting.Track, "Track width", 30, 500, 80, "mm",
            "Distance between the left and right wheel centres. Stored now for the grip limit and for force feedback later."),
        new(CarSetting.MaxSteer, "Max steering angle", 10, 45, 30, "°",
            "How far the front wheels turn at full lock. Measure it roughly; together with the wheelbase it sets the turn rate the assist expects."),
        new(CarSetting.Drive, "Drive layout", 0, 2, 1, "",
            "Which wheels are driven. Rear-wheel-drive cars get a stronger assist against oversteer by default."),
        new(CarSetting.Weight, "Weight", 0, 20000, 0, "g",
            "Optional. The car's weight, kept for force feedback later."),
        new(CarSetting.TopSpeed, "Top speed (estimate)", 50, 1500, 250, "km/h×10",
            "Roughly how fast the car goes at full throttle. With no GPS in 1.0 the car estimates its speed from the throttle and this number, and the assist uses that."),
    };

    public static SettingInfo Get(CarSetting id) => All.First(s => s.Id == id);
}
