using Avalonia.Input;
using HorizonLongWave.Models;

namespace HorizonLongWave.Input;

// Turns keyboard + Xbox controller into steering / throttle / button presses.
public sealed class InputMapper
{
    readonly HashSet<Key> _down = new();
    readonly Dictionary<ControlAction, bool> _was = new();
    public readonly Gamepad Pad = new();
    float _kbSteer, _kbThr;

    public float Steer { get; private set; }      // -1 left .. 1 right
    public float Throttle { get; private set; }   // -1 brake/reverse .. 1 full
    public string Source { get; private set; } = "Keyboard";

    public void KeyDown(Key k) => _down.Add(k);
    public void KeyUp(Key k) => _down.Remove(k);
    public bool IsDown(Key k) => _down.Contains(k);

    // Returns the actions that were pressed (edge) since the last update.
    public List<ControlAction> Update(AppSettings s, float dt)
    {
        Pad.Poll();
        bool K(ControlAction a) => s.Bindings.TryGetValue(a, out var b) && b.Key != Key.None && _down.Contains(b.Key);
        float P(ControlAction a) => s.Bindings.TryGetValue(a, out var b) ? Pad.Value(b.Pad) : 0;

        // keyboard steering eases towards the target so taps don't jerk the servo
        float target = (K(ControlAction.SteerRight) ? 1 : 0) - (K(ControlAction.SteerLeft) ? 1 : 0);
        float rate = 2f + s.KeyboardSteerSpeed / 100f * 10f;           // 2..12 full-lock per second
        float back = target == 0 ? rate * 1.5f : rate;
        _kbSteer = MoveTo(_kbSteer, target, back * dt);
        float thrTarget = (K(ControlAction.Throttle) ? 1 : 0) - (K(ControlAction.Brake) ? 1 : 0);
        _kbThr = MoveTo(_kbThr, thrTarget, (thrTarget == 0 ? 8f : 3f) * dt);

        float padSteer = Pad.Value(s.SteerAxis) + P(ControlAction.SteerRight) - P(ControlAction.SteerLeft);
        float padThr = P(ControlAction.Throttle) - P(ControlAction.Brake);

        bool padActive = Pad.Connected && (Math.Abs(padSteer) > 0.02f || Math.Abs(padThr) > 0.02f);
        bool kbActive = Math.Abs(_kbSteer) > 0.001f || Math.Abs(_kbThr) > 0.001f;
        if (padActive) Source = "Xbox controller"; else if (kbActive) Source = "Keyboard";
        else if (Pad.Connected) Source = "Xbox controller";

        Steer = Math.Clamp(padActive ? padSteer : _kbSteer, -1, 1);
        Throttle = Math.Clamp(padActive ? padThr : _kbThr, -1, 1);

        var pressed = new List<ControlAction>();
        foreach (var a in new[] { ControlAction.Arm, ControlAction.AssistUp, ControlAction.AssistDown })
        {
            bool now = K(a) || P(a) > 0.5f;
            _was.TryGetValue(a, out bool before);
            if (now && !before) pressed.Add(a);
            _was[a] = now;
        }
        return pressed;
    }

    static float MoveTo(float v, float t, float step) => v < t ? Math.Min(t, v + step) : Math.Max(t, v - step);
}
