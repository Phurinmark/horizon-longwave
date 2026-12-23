using Avalonia;
using Avalonia.Controls;
using Avalonia.Layout;
using Avalonia.Media;
using HorizonLongWave.Link;
using HorizonLongWave.Models;

namespace HorizonLongWave.Views;

// Driving screen: link quality, arm state, live sticks, and the assist you can change mid-session.
public sealed class DriveView : Grid, IDisposable
{
    readonly MainWindow _w;
    readonly Session _s;
    readonly CarProfile _car;
    readonly TextBlock _state = Ui.T("SAFE", 15, FontWeight.Bold), _hint = Ui.T("", 13, FontWeight.Normal, Ui.Mute), _notice = Ui.T("", 14, FontWeight.SemiBold, Ui.Amber);
    readonly Border _badge = new() { CornerRadius = new CornerRadius(999), Padding = new Thickness(18, 7), HorizontalAlignment = HorizontalAlignment.Center };
    readonly TextBlock _rssi = Ui.T("—", 40, FontWeight.Bold), _lq = Ui.T("", 13, FontWeight.Normal, Ui.Mute), _radio = Ui.T("", 12, FontWeight.Normal, Ui.Dim);
    readonly StackPanel _bars = new() { Orientation = Orientation.Horizontal, Spacing = 4, VerticalAlignment = VerticalAlignment.Bottom, Height = 30 };
    readonly Ui.CentreBar _steer = new(Ui.Ink), _thr = new(Ui.Ink), _assist = new(Ui.Red);
    readonly TextBlock _steerV = Ui.T("", 12, FontWeight.Normal, Ui.Mute), _thrV = Ui.T("", 12, FontWeight.Normal, Ui.Mute), _assistV = Ui.T("", 12, FontWeight.Normal, Ui.Mute);
    readonly TextBlock _yaw = Ui.T("", 12, FontWeight.Normal, Ui.Dim);
    readonly Slider _strength;
    readonly TextBlock _strengthV = Ui.T("", 14, FontWeight.Normal, Ui.Mute);
    readonly StackPanel _advanced = new() { Spacing = 14, IsVisible = false };
    bool _syncing;

    public DriveView(MainWindow w, CarProfile car)
    {
        _w = w; _s = w.S; _car = car;
        Background = Ui.Stage();
        RowDefinitions = new RowDefinitions("Auto,*,Auto");

        // dimmed car behind everything
        var img = new Turntable { Width = 900, Height = 415, Opacity = 0.16, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
        Grid.SetRowSpan(img, 3); Children.Add(img);

        // top bar
        var back = Ui.Round(Ui.Icon(Ui.Back, 14), () => _w.ShowSetup(_car, false), 34);
        var top = new Grid { ColumnDefinitions = new ColumnDefinitions("*,Auto,*"), Margin = new Thickness(28, 22, 28, 0) };
        top.Children.Add(new StackPanel { Orientation = Orientation.Horizontal, Spacing = 14, Children = { back, new StackPanel { VerticalAlignment = VerticalAlignment.Center, Children = { Ui.T(car.Name, 20, FontWeight.Bold), _hint } } } });
        _badge.Child = _state;
        var mid = new StackPanel { Spacing = 8, Children = { _badge, _notice } };
        _notice.HorizontalAlignment = HorizontalAlignment.Center;
        Grid.SetColumn(mid, 1); top.Children.Add(mid);
        var gear = Ui.Round(Ui.Icon(Ui.Gear), () => _w.ShowOverlay(new ControlsOverlay(_w)), 34);
        gear.HorizontalAlignment = HorizontalAlignment.Right; Grid.SetColumn(gear, 2); top.Children.Add(gear);
        Children.Add(top);

        // middle: signal card + assist card
        var mids = new Grid { ColumnDefinitions = new ColumnDefinitions("*,*"), Margin = new Thickness(28, 18), VerticalAlignment = VerticalAlignment.Center, MaxWidth = 1000 };
        Grid.SetRow(mids, 1); Children.Add(mids);

        for (int i = 0; i < 5; i++) _bars.Children.Add(new Border { Width = 7, Height = 8 + i * 5.5, CornerRadius = new CornerRadius(2), VerticalAlignment = VerticalAlignment.Bottom });
        var signal = CardBox(new StackPanel { Spacing = 10, Children =
        {
            Ui.Label("Signal", "Signal strength at the car in dBm (closer to zero is stronger) and link quality: the share of packets that arrived in the last second. Below about −110 dBm or 60 % you are near the edge of range."),
            new StackPanel { Orientation = Orientation.Horizontal, Spacing = 14, Children = { _bars, _rssi, new TextBlock { Text = "dBm", FontSize = 15, Foreground = Ui.B(Ui.Mute), VerticalAlignment = VerticalAlignment.Bottom, Margin = new Thickness(-8, 0, 0, 8) } } },
            _lq, _radio,
        } });
        mids.Children.Add(signal);

        var a = Settings.Get(CarSetting.Assist);
        _strength = new Slider { Minimum = 0, Maximum = 100, Value = car[CarSetting.Assist], TickFrequency = 5, IsSnapToTickEnabled = true };
        _strength.PropertyChanged += (_, e) =>
        {
            if (e.Property != Avalonia.Controls.Primitives.RangeBase.ValueProperty || _syncing) return;
            _s.SetValue(CarSetting.Assist, (int)_strength.Value);
        };
        var strengthHead = new Grid { ColumnDefinitions = new ColumnDefinitions("*,Auto") };
        strengthHead.Children.Add(Ui.Label("Steering assist", a.Info + " Change it while driving with the Assist + / − buttons."));
        Grid.SetColumn(_strengthV, 1); strengthHead.Children.Add(_strengthV);
        foreach (var id in new[] { CarSetting.AssistGain, CarSetting.AssistLimit })
        {
            var i = Settings.Get(id);
            _advanced.Children.Add(Ui.SliderRow(i.Name, i.Info, i.Min, i.Max, car[id], v => Ui.Fmt(id, v), v => _s.SetValue(id, v), id == CarSetting.AssistGain ? 5 : 1));
        }
        var adv = Ui.ToggleRow("Advanced", "Shows the raw gains behind the strength slider, for tuning like a normal RC gyro.", false, on => _advanced.IsVisible = on);
        var assist = CardBox(new StackPanel { Spacing = 12, Children =
        {
            strengthHead, _strength,
            new StackPanel { Spacing = 6, Children = { Row("Correcting", _assistV), _assist } },
            _yaw, adv, _advanced,
        } });
        Grid.SetColumn(assist, 1); assist.Margin = new Thickness(16, 0, 0, 0);
        mids.Children.Add(assist);
        signal.Margin = new Thickness(0, 0, 16, 0);

        // bottom: live sticks
        var bottom = new Grid { ColumnDefinitions = new ColumnDefinitions("*,*"), Margin = new Thickness(28, 0, 28, 28), MaxWidth = 1000 };
        var st = new StackPanel { Spacing = 6, Margin = new Thickness(0, 0, 16, 0), Children = { Row("Steering", _steerV), _steer } };
        var th = new StackPanel { Spacing = 6, Margin = new Thickness(16, 0, 0, 0), Children = { Row("Throttle  ·  brake ←  → go", _thrV), _thr } };
        bottom.Children.Add(st); Grid.SetColumn(th, 1); bottom.Children.Add(th);
        Grid.SetRow(bottom, 2); Children.Add(bottom);

        _s.Changed += Update;
        Update();
    }

    public void Dispose() => _s.Changed -= Update;

    static Border CardBox(Control c) => new()
    {
        Child = c, Background = Ui.B("#D9161618"), BorderBrush = Ui.B(Ui.Line), BorderThickness = new Thickness(1),
        CornerRadius = new CornerRadius(22), Padding = new Thickness(22, 18),
    };

    static Grid Row(string name, TextBlock value)
    {
        var g = new Grid { ColumnDefinitions = new ColumnDefinitions("*,Auto") };
        g.Children.Add(Ui.T(name, 13, FontWeight.SemiBold, Ui.Mute));
        Grid.SetColumn(value, 1); g.Children.Add(value);
        return g;
    }

    void Update()
    {
        var t = _s.Telem;
        bool link = _s.LinkUp, armed = _s.Armed && link;
        string state = !_s.Midi.Connected && !link ? "NO TRANSMITTER" : !link ? "NO LINK" : t.Calibrating ? "CALIBRATING" : armed ? "ARMED" : "SAFE";
        _state.Text = state;
        _badge.Background = Ui.B(armed ? Ui.Red : link ? Color.Parse("#2A2A2E") : Color.Parse("#3A2A12"));
        _state.Foreground = Ui.B(armed ? Colors.White : link ? Ui.Ink : Ui.Amber);
        var arm = _s.Store.App.Bindings[ControlAction.Arm];
        _hint.Text = $"{_s.Input.Source} · arm with {Input.Gamepad.Name(arm.Pad)} or {arm.Key}";
        _notice.Text = (DateTime.UtcNow - _s.NoticeTime).TotalSeconds < 4 ? _s.Notice : "";

        _rssi.Text = link ? $"{t.CarRssi}" : "—";
        _lq.Text = link ? $"Link quality {t.CarLq} % at the car · {t.TxLq} % back · SNR {t.CarSnr4 / 4.0:0.#} dB" : _s.Midi.Connected ? "Waiting for the car…" : _s.Midi.Status;
        _radio.Text = link ? $"SF{t.Sf} · {Protocol.BandwidthHz[Math.Clamp(t.Bw, 0, 2)] / 1000} kHz · {t.Power} dBm · {1000 / Math.Max(1, t.PeriodMs)} Hz" : "";
        int level = !link ? 0 : t.CarRssi > -80 ? 5 : t.CarRssi > -92 ? 4 : t.CarRssi > -102 ? 3 : t.CarRssi > -110 ? 2 : 1;
        if (link && t.CarLq < 60) level = Math.Min(level, 2);
        for (int i = 0; i < 5; i++) ((Border)_bars.Children[i]).Background = Ui.B(i < level ? (level <= 2 ? Ui.Amber : Ui.Ink) : Color.Parse("#2C2C30"));

        _syncing = true; _strength.Value = _car[CarSetting.Assist]; _syncing = false;
        _strengthV.Text = $"{_car[CarSetting.Assist]} %";
        _assist.Set(link ? t.AssistPct / 100.0 : 0);
        _assistV.Text = link ? $"{t.AssistPct:+0;-0;0} %" : "—";
        _yaw.Text = link ? (t.ImuOk ? $"Yaw rate {t.YawDps} °/s" : "IMU not found: assist is off") : "";
        _steer.Set(_s.Input.Steer); _steerV.Text = $"{_s.Input.Steer * 100:+0;-0;0} %";
        _thr.Set(_s.Input.Throttle); _thrV.Text = $"{_s.Input.Throttle * 100:+0;-0;0} %";
    }
}
