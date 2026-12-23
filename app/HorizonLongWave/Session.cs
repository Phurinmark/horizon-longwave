using Avalonia.Threading;
using HorizonLongWave.Input;
using HorizonLongWave.Link;
using HorizonLongWave.Models;

namespace HorizonLongWave;

public sealed class Telemetry
{
    public int CarRssi, CarSnr4, CarLq, TxRssi, TxSnr4, TxLq, Sf, Bw, Power, PeriodMs;
    public int Status, AssistPct, Rough, Bump, Impact, YawDps;
    public bool Armed => (Status & 0x01) != 0;
    public bool Failsafe => (Status & 0x02) != 0;
    public bool ImuOk => (Status & 0x04) != 0;
    public bool Calibrating => (Status & 0x08) != 0;
    public bool NeedRearm => (Status & 0x10) != 0;
}

// The live link: sends sticks at 50 Hz, receives telemetry, queues setting writes, drives rumble.
public sealed class Session
{
    public readonly Store Store;
    public readonly MidiLink Midi = new();
    public readonly InputMapper Input = new();
    public CarProfile? Car;
    public Telemetry Telem = new();
    public bool LinkUp { get; private set; }
    public DateTime LastTelem = DateTime.MinValue;
    public bool Armed { get; private set; }
    public bool Driving;                          // only the drive page sends throttle
    public string Notice = "";
    public DateTime NoticeTime;
    public event Action? Changed;
    public event Action<string>? RadioResult;
    public event Action<bool, string>? BindResult;

    readonly Queue<(byte cmd, byte[] p)> _cfg = new();
    DateTime _cfgSent = DateTime.MinValue;
    DateTime _lastPoll = DateTime.MinValue, _lastTick = DateTime.UtcNow;
    readonly DispatcherTimer? _timer;
    // rumble state
    double _pulseLow, _pulseHigh; DateTime _pulseEnd = DateTime.MinValue;
    bool _wasLink;

    public Session(Store store, bool live = true)
    {
        Store = store;
        Midi.Message += (c, p) => Dispatcher.UIThread.Post(() => OnMessage(c, p));
        Midi.ConnectionChanged += up => Dispatcher.UIThread.Post(() => { if (!up) SetLink(false); Changed?.Invoke(); if (up && Car != null) PushAll(); });
        if (live)
        {
            _timer = new DispatcherTimer(TimeSpan.FromMilliseconds(20), DispatcherPriority.Normal, (_, _) => Tick());
            _timer.Start();
        }
    }

    public void UseCar(CarProfile car) { Car = car; PushAll(); }

    // Send every stored setting to the car (the app is the source of truth).
    public void PushAll()
    {
        if (Car == null) return;
        _cfg.Clear();
        foreach (var s in Settings.All) Queue(s.Id, Car[s.Id]);
    }

    public void SetValue(CarSetting id, int v)
    {
        if (Car == null) return;
        var info = Settings.Get(id);
        v = Math.Clamp(v, info.Min, info.Max);
        Car[id] = v;
        Store.Save();
        // replace a queued write for the same id so a dragged slider sends only its last value
        var keep = _cfg.Where(q => !(q.cmd == Protocol.CfgSet && q.p[0] == (byte)id)).ToList();
        _cfg.Clear(); foreach (var q in keep) _cfg.Enqueue(q);
        Queue(id, v);
    }

    void Queue(CarSetting id, int v) => _cfg.Enqueue((Protocol.CfgSet, new[] { (byte)id, (byte)v, (byte)(v >> 8) }));

    public void Calibrate() => _cfg.Enqueue((Protocol.CfgSet, new byte[] { (byte)CarSetting.Calibrate, 1, 0 }));

    public void ApplyRadio(int sf, int bw, int power) => Midi.Send(Protocol.Radio, new[] { (byte)sf, (byte)bw, (byte)power });

    public void Pair() => Midi.Send(Protocol.Bind, Array.Empty<byte>());

    public void ToggleArm()
    {
        if (!LinkUp && !Armed) { Say("No link to the car"); return; }
        Armed = !Armed;
        Pulse(Armed ? 0.0 : 0.6, Armed ? 0.7 : 0.0, Armed ? 120 : 300);
        Say(Armed ? "Armed" : "Disarmed");
    }

    // screenshot / demo mode: pretend a car is talking
    public void Inject(Telemetry t) { Telem = t; LastTelem = DateTime.UtcNow; LinkUp = true; }

    public void Say(string s) { Notice = s; NoticeTime = DateTime.UtcNow; Changed?.Invoke(); }

    void SetLink(bool up)
    {
        if (LinkUp == up) return;
        LinkUp = up;
        if (!up && _wasLink) { Pulse(0.8, 0.8, 400); if (Armed) { Armed = false; Say("Link lost: car disarmed"); } }
        _wasLink = up;
    }

    void Pulse(double low, double high, int ms)
    {
        _pulseLow = Math.Max(_pulseLow, low); _pulseHigh = Math.Max(_pulseHigh, high);
        var end = DateTime.UtcNow.AddMilliseconds(ms);
        if (end > _pulseEnd) _pulseEnd = end;
    }

    void OnMessage(byte cmd, byte[] p)
    {
        switch (cmd)
        {
            case Protocol.Telem when p.Length >= 17:
                var t = new Telemetry
                {
                    CarRssi = (sbyte)p[0], CarSnr4 = (sbyte)p[1], CarLq = p[2], Status = p[3], AssistPct = (sbyte)p[4],
                    Rough = p[5], Bump = p[6], Impact = p[7], YawDps = (sbyte)p[8] * 4,
                    TxRssi = (sbyte)p[9], TxSnr4 = (sbyte)p[10], TxLq = p[11], Sf = p[12], Bw = p[13], Power = p[14],
                    PeriodMs = p[15] | p[16] << 8,
                };
                Telem = t; LastTelem = DateTime.UtcNow; SetLink(true);
                if (t.Bump > 0) Pulse(0, t.Bump / 255.0, 90);
                if (t.Impact > 0) Pulse(1, 1, 250);
                // car dropped out and came back: it waits for the arm switch to go off and on again
                if (Armed && t.NeedRearm) { Armed = false; Say("Link dropped: press Arm to re-arm"); Pulse(0.6, 0, 300); }
                break;
            case Protocol.Link when p.Length >= 1:
                SetLink(p[0] != 0);
                break;
            case Protocol.CfgAck when p.Length >= 4:
                if (p[3] == 0xFE) { _cfgSent = DateTime.MinValue; break; }       // transmitter busy: resend soon
                if (_cfg.Count > 0 && _cfg.Peek().p[0] == p[0]) _cfg.Dequeue();
                _cfgSent = DateTime.MinValue;
                if (p[3] == 0xFF) Say("Car did not answer a setting change");
                break;
            case Protocol.RadioResult when p.Length >= 4:
                if (Car != null && p[0] == 1) { Car.Sf = p[1]; Car.Bw = p[2]; Car.Power = p[3]; Store.Save(); }
                RadioResult?.Invoke(p[0] == 1 ? "Switched: the car is on the new settings"
                                              : "Couldn't switch: both ends stayed on the old settings");
                break;
            case Protocol.BindResult when p.Length >= 8:
                string id = $"{p[3]:X2}{p[4]:X2}{p[5]:X2}{p[6]:X2}";
                BindResult?.Invoke(p[0] == 1, id);
                break;
            case Protocol.HelloReply when p.Length >= 5:
                SetLink(p[4] != 0);
                break;
        }
        Changed?.Invoke();
    }

    void Tick()
    {
        var now = DateTime.UtcNow;
        float dt = (float)Math.Clamp((now - _lastTick).TotalSeconds, 0, 0.1);
        _lastTick = now;
        if ((now - _lastPoll).TotalSeconds > 2) { _lastPoll = now; Midi.Poll(); }

        var pressed = Input.Update(Store.App, dt);
        foreach (var a in pressed)
        {
            if (a == ControlAction.Arm && Driving) ToggleArm();
            if (Car != null && a == ControlAction.AssistUp) SetValue(CarSetting.Assist, Car[CarSetting.Assist] + 10);
            if (Car != null && a == ControlAction.AssistDown) SetValue(CarSetting.Assist, Car[CarSetting.Assist] - 10);
        }
        if (LinkUp && (now - LastTelem).TotalSeconds > 1.5) SetLink(false);

        if (Midi.Connected)
        {
            bool arm = Armed && Driving;
            short steer = (short)Math.Round(Input.Steer * 1000), thr = (short)Math.Round((Driving ? Input.Throttle : 0) * 1000);
            Midi.Send(Protocol.Control, new[] { (byte)(arm ? Protocol.FlagArmed : 0), (byte)steer, (byte)(steer >> 8), (byte)thr, (byte)(thr >> 8), (byte)0 });
            if (_cfg.Count > 0 && (now - _cfgSent).TotalMilliseconds > 1500)
            {
                var (c, p) = _cfg.Peek();
                Midi.Send(c, p);
                _cfgSent = now;
            }
        }
        Rumble(now);
        Changed?.Invoke();
    }

    void Rumble(DateTime now)
    {
        var s = Store.App;
        if (!s.Rumble || !Driving) { Input.Pad.Rumble(0, 0); return; }
        double k = s.RumbleStrength / 100.0, low = 0, high = 0;
        if (Armed && LinkUp) low = Telem.Rough / 255.0 * 0.6;
        if (LinkUp && Telem.CarLq < 60 && (now.Millisecond / 250) % 2 == 0) low = Math.Max(low, 0.3);   // shaky link
        if (now < _pulseEnd) { low = Math.Max(low, _pulseLow); high = Math.Max(high, _pulseHigh); }
        else { _pulseLow = _pulseHigh = 0; }
        Input.Pad.Rumble((float)(low * k), (float)(high * k));
    }
}
