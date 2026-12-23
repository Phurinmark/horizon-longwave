using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.Primitives;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Threading;
using HorizonLongWave.Link;
using HorizonLongWave.Models;

namespace HorizonLongWave.Views;

// The car on the left, settings card on the right, Ready in the corner. Opening a section zooms the car to that part.
public sealed class SetupView : Grid, IDisposable
{
    readonly MainWindow _w;
    readonly Session _s;
    readonly CarProfile _car;
    readonly Turntable _img = new() { Width = 700, Height = 323 };
    readonly ContentControl _card = new();
    readonly TextBlock _status = Ui.T("", 12, FontWeight.Normal, Ui.Mute);

    public SetupView(MainWindow w, CarProfile car, bool fromGarage)
    {
        _w = w; _s = w.S; _car = car;
        Background = Ui.Stage();
        ColumnDefinitions = new ColumnDefinitions("*,400");

        _img.HorizontalAlignment = HorizontalAlignment.Center; _img.VerticalAlignment = VerticalAlignment.Center;
        _img.Margin = new Thickness(20, 0, 0, 30);
        _img.RenderTransformOrigin = new RelativePoint(0.5, 0.5, RelativeUnit.Relative);
        Children.Add(_img);
        if (fromGarage)
        {
            _img.RenderTransform = Ui.Tf("translate(150px, -10px) scale(1.12)");
            Dispatcher.UIThread.Post(() => { _img.Transitions = Ui.Slide(700); _img.RenderTransform = Ui.Tf("translate(0px, 0px) scale(1)"); }, DispatcherPriority.Background);
        }
        else _img.Transitions = Ui.Slide(700);

        // top left: back, name
        var back = Ui.Round(Ui.Icon(Ui.Back, 14), () => _w.ShowGarage(_s.Store.Cars.IndexOf(_car)), 34);
        var title = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 14, Margin = new Thickness(28, 22), VerticalAlignment = VerticalAlignment.Top, HorizontalAlignment = HorizontalAlignment.Left };
        title.Children.Add(back);
        title.Children.Add(new StackPanel { Children = { Ui.T(car.Name, 22, FontWeight.Bold), _status } });
        Children.Add(title);

        var cardBorder = new Border
        {
            Background = Ui.B("#E6161618"), BorderBrush = Ui.B(Ui.Line), BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(22),
            Padding = new Thickness(20), Margin = new Thickness(0, 24, 28, 92), Child = _card,
        };
        Grid.SetColumn(cardBorder, 1); Children.Add(cardBorder);

        var ready = Ui.Primary("Ready", () => _w.ShowDrive(_car));
        ready.HorizontalAlignment = HorizontalAlignment.Right; ready.VerticalAlignment = VerticalAlignment.Bottom; ready.Margin = new Thickness(0, 0, 28, 24);
        Grid.SetColumn(ready, 1); Children.Add(ready);

        Menu();
        _s.Changed += UpdateStatus;
        UpdateStatus();
    }

    public void Dispose() => _s.Changed -= UpdateStatus;

    void UpdateStatus()
    {
        _status.Text = !_s.Midi.Connected ? _s.Midi.Status : _s.LinkUp ? $"Connected · signal {_s.Telem.CarRssi} dBm · {_s.Telem.CarLq}%" : "Transmitter ready · car not found";
        _status.Foreground = Ui.B(_s.LinkUp ? Ui.Green : Ui.Mute);
    }

    void Zoom(string tf) => _img.RenderTransform = Ui.Tf(tf);

    public void Menu()
    {
        Zoom("translate(0px, 0px) scale(1)");
        var list = new StackPanel { Spacing = 8 };
        list.Children.Add(Ui.T("Car settings", 13, FontWeight.SemiBold, Ui.Mute));
        string bw = $"{Protocol.BandwidthHz[_car.Bw] / 1000} kHz";
        list.Children.Add(Row("M5,12 A7,7 0 0 1 19,12 M8,12 A4,4 0 0 1 16,12 M12,12 L12,20", "Radio", $"SF{_car.Sf} · {bw} · {_car.Power} dBm", Radio));
        list.Children.Add(Row("M12,3 A9,9 0 1 0 12.01,3 M12,9 A3,3 0 1 0 12.01,9 M3,12 L9,12 M15,12 L21,12", "Steering", $"Trim {Ui.Fmt(CarSetting.SteerTrim, _car[CarSetting.SteerTrim])} · {_car[CarSetting.SteerEpLeft]}/{_car[CarSetting.SteerEpRight]} %", Steering));
        list.Children.Add(Row("M4,18 A9,9 0 0 1 20,18 M12,18 L16,10", "Throttle", $"Limit {_car[CarSetting.ThrLimit]} % · trim {Ui.Fmt(CarSetting.ThrTrim, _car[CarSetting.ThrTrim])}", Throttle));
        list.Children.Add(Row("M6,9 L18,9 A4,4 0 0 1 18,17 L6,17 A4,4 0 0 1 6,9 M8,11 L8,15 M6,13 L10,13", "Controls", $"{_s.Input.Source} · rumble {(_s.Store.App.Rumble ? "on" : "off")}", () => _w.ShowOverlay(new ControlsOverlay(_w))));
        list.Children.Add(Row("M4,15 L6,10 L18,10 L20,15 L20,18 L4,18 Z M7,18 L7,20 M17,18 L17,20", "Car details", $"Wheelbase {_car[CarSetting.Wheelbase]} mm · {DriveName(_car[CarSetting.Drive])}", Details));
        _card.Content = list;
    }

    static string DriveName(int d) => d == 0 ? "rear-wheel drive" : d == 2 ? "front-wheel drive" : "all-wheel drive";

    static Control Row(string icon, string title, string sub, Action open)
    {
        var g = new Grid { ColumnDefinitions = new ColumnDefinitions("Auto,*,Auto") };
        var ic = new Border { Width = 38, Height = 38, CornerRadius = new CornerRadius(11), Background = Ui.B("#26262A"), Child = Ui.Icon(icon, 17) };
        g.Children.Add(ic);
        var txt = new StackPanel { Margin = new Thickness(14, 0), VerticalAlignment = VerticalAlignment.Center, Children = { Ui.T(title, 16, FontWeight.SemiBold), Ui.T(sub, 12, FontWeight.Normal, Ui.Mute) } };
        Grid.SetColumn(txt, 1); g.Children.Add(txt);
        var chev = Ui.Icon(Ui.ChevR, 12, Ui.Dim); Grid.SetColumn(chev, 2); g.Children.Add(chev);
        return Ui.Click(g, open, null, 14, new Thickness(8, 10));
    }

    Control Page(string title, Control body)
    {
        var back = Ui.Click(new StackPanel { Orientation = Orientation.Horizontal, Spacing = 6, Children = { Ui.Icon(Ui.Back, 12), Ui.T(title, 18, FontWeight.Bold) } }, Menu, null, 10, new Thickness(2, 4));
        back.HorizontalAlignment = HorizontalAlignment.Left;
        var dock = new DockPanel();
        DockPanel.SetDock(back, Dock.Top);
        dock.Children.Add(back);
        dock.Children.Add(new ScrollViewer { Content = body, Margin = new Thickness(0, 14, 0, 0), Padding = new Thickness(0, 0, 12, 0), VerticalScrollBarVisibility = ScrollBarVisibility.Auto });
        return dock;
    }

    Control Setting(CarSetting id)
    {
        var i = Settings.Get(id);
        if (i.Max == 1) return Ui.ToggleRow(i.Name, i.Info, _car[id] == 1, on => _s.SetValue(id, on ? 1 : 0));
        int step = id == CarSetting.Weight ? 10 : id == CarSetting.TopSpeed ? 5 : id is CarSetting.SteerTrim or CarSetting.ThrTrim ? 2 : 1;
        return Ui.SliderRow(i.Name, i.Info, i.Min, id == CarSetting.Weight ? 5000 : i.Max, _car[id], v => Ui.Fmt(id, v), v => _s.SetValue(id, v), step);
    }

    void Steering()
    {
        Zoom("translate(-170px, -20px) scale(1.45)");   // front wheel
        _card.Content = Page("Steering", new StackPanel { Spacing = 16, Children =
        {
            Setting(CarSetting.SteerTrim), Setting(CarSetting.SteerEpLeft), Setting(CarSetting.SteerEpRight), Setting(CarSetting.SteerReverse),
        } });
    }

    void Throttle()
    {
        Zoom("translate(170px, -20px) scale(1.45)");    // rear wheel
        _card.Content = Page("Throttle", new StackPanel { Spacing = 16, Children =
        {
            Setting(CarSetting.ThrLimit), Setting(CarSetting.ThrTrim), Setting(CarSetting.ThrEpFwd), Setting(CarSetting.ThrEpRev), Setting(CarSetting.ThrReverse),
        } });
    }

    void Radio()
    {
        Zoom("translate(0px, 70px) scale(1.3)");        // roof and aerial
        int sf = _car.Sf, bw = _car.Bw, pw = _car.Power;
        var rate = Ui.T("", 13, FontWeight.Normal, Ui.Mute);
        var result = Ui.T("", 13, FontWeight.SemiBold, Ui.Mute);
        void Update()
        {
            int p = Protocol.PeriodMs(sf, bw);
            double gain = (sf - 7) * 2.5 + (2 - bw) * 3;   // rough link budget gain vs SF7/500 kHz, dB
            rate.Text = $"Update rate about {1000 / p} Hz ({p} ms per packet). " +
                        (gain <= 0 ? "Shortest range, lowest delay." : $"About {gain:0} dB more link budget than SF7 / 500 kHz: roughly {Math.Pow(10, gain / 20):0.0}× the open-field range.");
        }
        Update();
        Action<string> onResult = msg => { result.Text = msg; result.Foreground = Ui.B(msg.StartsWith("Switched") ? Ui.Green : Ui.Amber); };
        _s.RadioResult += onResult;
        var apply = Ui.Primary("Apply", () =>
        {
            if (!_s.LinkUp) { result.Text = "Needs a live link to the car, so both ends can switch together."; result.Foreground = Ui.B(Ui.Amber); return; }
            result.Text = "Switching… both ends go back if the link doesn't return within 2 seconds."; result.Foreground = Ui.B(Ui.Mute);
            _s.ApplyRadio(sf, bw, pw);
        });
        apply.HorizontalAlignment = HorizontalAlignment.Left;
        var body = new StackPanel { Spacing = 16, Children =
        {
            Ui.SliderRow("Spreading factor", "Higher SF sends each packet more slowly and more robustly: more range and better wall penetration, but fewer updates per second and more delay. SF7 is fastest.",
                7, 10, sf, v => $"SF{v}", v => { sf = v; Update(); }),
            new StackPanel { Spacing = 8, Children =
            {
                Ui.Label("Bandwidth", "Narrower bandwidth hears weaker signals (more range) but is slower, like a higher SF. 500 kHz is fastest; 125 kHz reaches furthest."),
                Ui.Segmented(new[] { "125 kHz", "250 kHz", "500 kHz" }, bw, v => { bw = v; Update(); }),
            } },
            Ui.SliderRow("Power", "Transmit power of both radios. More power means more range and more battery use. Check your local limit for 433 MHz; many countries allow only about 10 mW (10 dBm) for license-free use.",
                2, 17, pw, v => $"{v} dBm ({Math.Pow(10, v / 10.0):0.#} mW)", v => { pw = v; }),
            rate, apply, result,
        } };
        var page = Page("Radio", body);
        page.DetachedFromVisualTree += (_, _) => _s.RadioResult -= onResult;
        _card.Content = page;
    }

    void Details()
    {
        Zoom("translate(0px, 0px) scale(1.06)");
        var name = new TextBox { Text = _car.Name, FontSize = 15 };
        name.TextChanged += (_, _) => { if (!string.IsNullOrWhiteSpace(name.Text)) { _car.Name = name.Text.Trim(); _s.Store.Save(); } };
        var calibMsg = Ui.T("", 12, FontWeight.Normal, Ui.Mute);
        var calibrate = Ui.Secondary("Calibrate IMU", () => { _s.Calibrate(); calibMsg.Text = "Keep the car still and level for 2 seconds."; });
        var pairMsg = Ui.T("", 12, FontWeight.Normal, Ui.Mute);
        Action<bool, string> onBind = (ok, id) => { if (ok) { _car.Paired = true; _car.CarId = id; _s.Store.Save(); } pairMsg.Text = ok ? $"Paired with car {id}." : "No answer. Power the car on and press Pair again within 15 seconds."; };
        _s.BindResult += onBind;
        var pair = Ui.Secondary("Pair again", () => { pairMsg.Text = "Pairing… switch the car on now if it isn't."; _s.Pair(); });
        bool armedDelete = false;
        Border? del = null;
        del = Ui.Secondary("Delete car", () =>
        {
            if (!armedDelete) { armedDelete = true; ((TextBlock)del!.Child!).Text = "Tap again to delete"; ((TextBlock)del.Child!).Foreground = Ui.B(Ui.Red); return; }
            _s.Store.Cars.Remove(_car); _s.Store.App.LastCar = 0; _s.Store.Save(); _w.ShowGarage(0);
        });
        var drive = Settings.Get(CarSetting.Drive);
        var body = new StackPanel { Spacing = 16, Children =
        {
            new StackPanel { Spacing = 6, Children = { Ui.Label("Name", "What the car is called in the garage."), name } },
            Setting(CarSetting.Wheelbase), Setting(CarSetting.MaxSteer), Setting(CarSetting.Track), Setting(CarSetting.TopSpeed), Setting(CarSetting.Weight),
            new StackPanel { Spacing = 8, Children = { Ui.Label(drive.Name, drive.Info), Ui.Segmented(new[] { "Rear", "All-wheel", "Front" }, _car[CarSetting.Drive], v => _s.SetValue(CarSetting.Drive, v)) } },
            Setting(CarSetting.GyroReverse),
            new StackPanel { Spacing = 6, Children = { new StackPanel { Orientation = Orientation.Horizontal, Children = { calibrate, Ui.Info("Zeroes the gyro. The car also re-zeroes by itself whenever it sits still, so you only need this if the assist pulls to one side.") } }, calibMsg } },
            new StackPanel { Spacing = 6, Children = { pair, pairMsg } },
            del,
        } };
        var page = Page("Car details", body);
        page.DetachedFromVisualTree += (_, _) => _s.BindResult -= onBind;
        _card.Content = page;
    }

    // screenshot mode
    public void OpenRadio() => Radio();
}
