using Avalonia;
using Avalonia.Controls;
using Avalonia.Layout;
using Avalonia.Media;
using HorizonLongWave.Link;
using HorizonLongWave.Models;

namespace HorizonLongWave.Views;

// First-time car setup: the car itself (name and size), then pairing.
public sealed class AddCarView : Border
{
    readonly MainWindow _w;
    readonly CarProfile _car = new() { Name = "" };
    readonly ContentControl _body = new();
    TextBlock? _pairStatus;

    static readonly CarSetting[] Fields = { CarSetting.Wheelbase, CarSetting.MaxSteer, CarSetting.Track, CarSetting.TopSpeed, CarSetting.Weight };

    public AddCarView(MainWindow w)
    {
        _w = w;
        Width = 560; MaxHeight = 600;
        HorizontalAlignment = HorizontalAlignment.Center; VerticalAlignment = VerticalAlignment.Center;
        Background = Ui.B("#161618"); BorderBrush = Ui.B(Ui.Line); BorderThickness = new Thickness(1); CornerRadius = new CornerRadius(20);
        Padding = new Thickness(28, 24);
        Child = _body;
        _car.Name = $"Car {_w.S.Store.Cars.Count + 1}";
        Details();
        _w.S.BindResult += OnBind;
        DetachedFromVisualTree += (_, _) => _w.S.BindResult -= OnBind;
    }

    Grid Header(string title, string step)
    {
        var g = new Grid { ColumnDefinitions = new ColumnDefinitions("*,Auto"), Margin = new Thickness(0, 0, 0, 16) };
        g.Children.Add(new StackPanel { Children = { Ui.T(step, 12, FontWeight.SemiBold, Ui.Mute), Ui.T(title, 22, FontWeight.Bold) } });
        var close = Ui.Click(Ui.Icon("M6,6 L18,18 M18,6 L6,18", 14), _w.CloseOverlay, null, 14, new Thickness(8));
        Grid.SetColumn(close, 1); g.Children.Add(close);
        return g;
    }

    void Details()
    {
        var list = new StackPanel { Spacing = 14 };
        var nameBox = new TextBox { Text = _car.Name, Watermark = "Name", FontSize = 15 };
        nameBox.TextChanged += (_, _) => _car.Name = string.IsNullOrWhiteSpace(nameBox.Text) ? "My car" : nameBox.Text!.Trim();
        list.Children.Add(new StackPanel { Spacing = 6, Children = { Ui.Label("Name", "What the car is called in the garage. You can change it later."), nameBox } });
        foreach (var id in Fields)
        {
            var info = Settings.Get(id);
            int step = id == CarSetting.Weight ? 10 : id == CarSetting.TopSpeed ? 5 : 1;
            list.Children.Add(Ui.SliderRow(info.Name, info.Info, info.Min, id == CarSetting.Weight ? 5000 : info.Max, _car[id], v => Ui.Fmt(id, v), v => _car[id] = v, step));
        }
        var drive = Settings.Get(CarSetting.Drive);
        list.Children.Add(new StackPanel { Spacing = 8, Children = { Ui.Label(drive.Name, drive.Info), Ui.Segmented(new[] { "Rear", "All-wheel", "Front" }, _car[CarSetting.Drive], v => _car[CarSetting.Drive] = v) } });

        var next = Ui.Primary("Next", Pairing); next.HorizontalAlignment = HorizontalAlignment.Right;
        _body.Content = new DockPanel
        {
            Children =
            {
                Dock(Header("Set up your car", "STEP 1 OF 2"), Avalonia.Controls.Dock.Top),
                Dock(new Border { Child = next, Margin = new Thickness(0, 18, 0, 0) }, Avalonia.Controls.Dock.Bottom),
                new ScrollViewer { Content = list, Padding = new Thickness(0, 0, 14, 0) },
            },
        };
    }

    static Control Dock(Control c, Dock d) { DockPanel.SetDock(c, d); return c; }

    void Pairing()
    {
        var steps = new StackPanel { Spacing = 10 };
        string[] lines =
        {
            "1.  Plug the transmitter into this computer.",
            "2.  Switch the car on.",
            "3.  Within 15 seconds, press Pair.",
        };
        foreach (var l in lines) steps.Children.Add(Ui.T(l, 15));
        _pairStatus = Ui.T(_w.S.Midi.Connected ? "Transmitter ready." : _w.S.Midi.Status + ".", 13, FontWeight.Normal, Ui.Mute);
        var pair = Ui.Primary("Pair", () =>
        {
            if (!_w.S.Midi.Connected) { _pairStatus!.Text = "The transmitter isn't connected yet. Plug it in and wait a moment."; return; }
            _pairStatus!.Text = "Pairing…"; _w.S.Pair();
        });
        var skip = Ui.Secondary("Skip for now", Finish);
        var buttons = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 10, HorizontalAlignment = HorizontalAlignment.Right, Children = { skip, pair } };
        _body.Content = new StackPanel
        {
            Spacing = 18,
            Children =
            {
                Header("Pair it", "STEP 2 OF 2"),
                steps,
                Ui.T("Pairing links this car to your transmitter, so it ignores other transmitters. An unpaired car still works with any Horizon transmitter.", 13, FontWeight.Normal, Ui.Mute),
                _pairStatus,
                buttons,
            },
        };
    }

    void OnBind(bool ok, string id)
    {
        if (_pairStatus == null) return;
        if (ok) { _car.Paired = true; _car.CarId = id; _pairStatus.Text = $"Paired with car {id}."; _pairStatus.Foreground = Ui.B(Ui.Green); Finish(); }
        else { _pairStatus.Text = "No answer. Switch the car off and on, then press Pair within 15 seconds."; _pairStatus.Foreground = Ui.B(Ui.Amber); }
    }

    void Finish()
    {
        var cars = _w.S.Store.Cars;
        if (!cars.Contains(_car)) cars.Add(_car);
        _w.S.Store.App.LastCar = cars.Count - 1;
        _w.S.Store.Save();
        _w.CloseOverlay();
        var g = new GarageView(_w, cars.Count - 1);
        _w.Go(g);
        g.Reveal();
    }
}
