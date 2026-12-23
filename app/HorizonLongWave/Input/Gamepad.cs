using System.Runtime.InteropServices;

namespace HorizonLongWave.Input;

public enum PadInput
{
    None, LeftX, LeftY, RightX, RightY, LeftTrigger, RightTrigger,
    A, B, X, Y, LeftBumper, RightBumper, Start, Back, DPadUp, DPadDown, DPadLeft, DPadRight, LeftStick, RightStick,
}

// Xbox controller through XInput (Windows). On other systems it simply reports "not connected".
public sealed class Gamepad
{
    [StructLayout(LayoutKind.Sequential)]
    struct XState { public uint Packet; public ushort Buttons; public byte LT, RT; public short LX, LY, RX, RY; }
    [StructLayout(LayoutKind.Sequential)]
    struct XVibration { public ushort Left, Right; }

    [DllImport("xinput1_4.dll", EntryPoint = "XInputGetState")] static extern uint GetState(uint user, out XState s);
    [DllImport("xinput1_4.dll", EntryPoint = "XInputSetState")] static extern uint SetState(uint user, ref XVibration v);

    XState _s;
    uint _user;
    public bool Connected { get; private set; }

    public void Poll()
    {
        Connected = false;
        if (!OperatingSystem.IsWindows()) return;
        try
        {
            for (uint u = 0; u < 4; u++)
            {
                uint i = (_user + u) % 4;
                if (GetState(i, out _s) == 0) { _user = i; Connected = true; return; }
            }
        }
        catch (DllNotFoundException) { }
        catch (EntryPointNotFoundException) { }
    }

    // Axes -1..1 (triggers 0..1), buttons 0 or 1.
    public float Value(PadInput i)
    {
        if (!Connected) return 0;
        static float Stick(short v) { float f = v / 32767f; return Math.Abs(f) < 0.08f ? 0 : Math.Clamp((f - Math.Sign(f) * 0.08f) / 0.92f, -1, 1); }
        bool B(ushort mask) => (_s.Buttons & mask) != 0;
        return i switch
        {
            PadInput.LeftX => Stick(_s.LX), PadInput.LeftY => Stick(_s.LY),
            PadInput.RightX => Stick(_s.RX), PadInput.RightY => Stick(_s.RY),
            PadInput.LeftTrigger => _s.LT < 8 ? 0 : _s.LT / 255f, PadInput.RightTrigger => _s.RT < 8 ? 0 : _s.RT / 255f,
            PadInput.DPadUp => B(0x0001) ? 1 : 0, PadInput.DPadDown => B(0x0002) ? 1 : 0,
            PadInput.DPadLeft => B(0x0004) ? 1 : 0, PadInput.DPadRight => B(0x0008) ? 1 : 0,
            PadInput.Start => B(0x0010) ? 1 : 0, PadInput.Back => B(0x0020) ? 1 : 0,
            PadInput.LeftStick => B(0x0040) ? 1 : 0, PadInput.RightStick => B(0x0080) ? 1 : 0,
            PadInput.LeftBumper => B(0x0100) ? 1 : 0, PadInput.RightBumper => B(0x0200) ? 1 : 0,
            PadInput.A => B(0x1000) ? 1 : 0, PadInput.B => B(0x2000) ? 1 : 0,
            PadInput.X => B(0x4000) ? 1 : 0, PadInput.Y => B(0x8000) ? 1 : 0,
            _ => 0,
        };
    }

    // First input pushed well past rest, for "press to bind".
    public PadInput Pressed()
    {
        foreach (PadInput i in Enum.GetValues<PadInput>())
            if (i != PadInput.None && Math.Abs(Value(i)) > 0.6f) return i;
        return PadInput.None;
    }

    public void Rumble(float low, float high)
    {
        if (!Connected || !OperatingSystem.IsWindows()) return;
        var v = new XVibration { Left = (ushort)(Math.Clamp(low, 0, 1) * 65535), Right = (ushort)(Math.Clamp(high, 0, 1) * 65535) };
        try { SetState(_user, ref v); } catch { }
    }

    public static string Name(PadInput i) => i switch
    {
        PadInput.None => "—", PadInput.LeftX => "Left stick ↔", PadInput.LeftY => "Left stick ↕",
        PadInput.RightX => "Right stick ↔", PadInput.RightY => "Right stick ↕",
        PadInput.LeftTrigger => "LT", PadInput.RightTrigger => "RT", PadInput.LeftBumper => "LB", PadInput.RightBumper => "RB",
        PadInput.Start => "Menu", PadInput.Back => "View", PadInput.DPadUp => "D-pad ↑", PadInput.DPadDown => "D-pad ↓",
        PadInput.DPadLeft => "D-pad ←", PadInput.DPadRight => "D-pad →", PadInput.LeftStick => "LS click", PadInput.RightStick => "RS click",
        _ => i.ToString(),
    };
}
