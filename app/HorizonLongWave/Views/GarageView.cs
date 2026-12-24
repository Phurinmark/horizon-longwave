using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.Shapes;
using Path = Avalonia.Controls.Shapes.Path;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Threading;
using HorizonLongWave.Link;
using HorizonLongWave.Models;

namespace HorizonLongWave.Views;

// Vehicle select: Car / Drone switch at the top, arrows flip through your cars, then an empty spot with a plus.
public sealed class GarageView : Grid, IDisposable
{
    readonly MainWindow _w;
    readonly Session _s;
    int _index;
    readonly Panel _stage = new();
    readonly Turntable _car = new() { Width = 998, Height = 461 };
    readonly TextBlock _name = Ui.T("", 28, FontWeight.Bold), _sub = Ui.T("", 13, FontWeight.Normal, Ui.Mute);
    readonly Border _badge = new() { CornerRadius = new CornerRadius(6), Background = Ui.B("#2A2A2E"), Padding = new Thickness(8, 2), Margin = new Thickness(10, 0, 0, 0), VerticalAlignment = VerticalAlignment.Center };
    readonly StackPanel _dots = new() { Orientation = Orientation.Horizontal, Spacing = 7, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Bottom, Margin = new Thickness(0, 0, 0, 40) };
    readonly Border _select;
    readonly Control _left, _right;
    bool _busy;

    List<CarProfile> Cars => _s.Store.Cars;

    public GarageView(MainWindow w, int index)
    {
        _w = w; _s = w.S;
        _index = Math.Clamp(index, 0, Cars.Count);
        Background = Ui.Stage();

        // spotlight beam and floor glow
        Children.Add(new Path
        {
            Data = Geometry.Parse("M 470,0 L 630,0 L 1100,560 L 0,560 Z"), Stretch = Stretch.Fill, Opacity = 0.5,
            Fill = new LinearGradientBrush
            {
                StartPoint = new RelativePoint(0.5, 0, RelativeUnit.Relative), EndPoint = new RelativePoint(0.5, 1, RelativeUnit.Relative),
                GradientStops = { new GradientStop(Color.Parse("#12FFFFFF"), 0), new GradientStop(Color.Parse("#00FFFFFF"), 1) },
            },
            Margin = new Thickness(80, 0, 80, 110),
        });
        Children.Add(new Ellipse
        {
            Width = 760, Height = 90, VerticalAlignment = VerticalAlignment.Bottom, Margin = new Thickness(0, 0, 0, 125),
            Fill = new RadialGradientBrush { GradientStops = { new GradientStop(Color.Parse("#14FFFFFF"), 0), new GradientStop(Color.Parse("#00FFFFFF"), 1) } },
        });

        _stage.Transitions = Ui.Slide(420);
        Children.Add(_stage);

        // top bar
        var brand = Ui.T("HORIZON LONG WAVE", 13, FontWeight.SemiBold, Color.Parse("#C8C8CC")); brand.LetterSpacing = 3; brand.VerticalAlignment = VerticalAlignment.Center;
        var type = Ui.Segmented(new[] { "Car", "Drone  ·  soon" }, 0, _ => { }, new[] { false, true });
        type.HorizontalAlignment = HorizontalAlignment.Center;
        var gear = Ui.Round(Ui.Icon(Ui.Gear), () => _w.ShowOverlay(new ControlsOverlay(_w)), 36);
        var top = new Grid { ColumnDefinitions = new ColumnDefinitions("*,Auto,*"), Margin = new Thickness(28, 22), VerticalAlignment = VerticalAlignment.Top };
        top.Children.Add(brand); Grid.SetColumn(type, 1); top.Children.Add(type);
        gear.HorizontalAlignment = HorizontalAlignment.Right; Grid.SetColumn(gear, 2); top.Children.Add(gear);
        Children.Add(top);

        _left = Ui.Click(Ui.Icon(Ui.ChevL, 26), () => Move(-1), null, 22, new Thickness(9));
        _right = Ui.Click(Ui.Icon(Ui.ChevR, 26), () => Move(1), null, 22, new Thickness(9));
        _left.HorizontalAlignment = HorizontalAlignment.Left; _left.VerticalAlignment = VerticalAlignment.Center; _left.Margin = new Thickness(20, 0);
        _right.HorizontalAlignment = HorizontalAlignment.Right; _right.VerticalAlignment = VerticalAlignment.Center; _right.Margin = new Thickness(20, 0);
        Children.Add(_left); Children.Add(_right);

        var info = new StackPanel { VerticalAlignment = VerticalAlignment.Bottom, HorizontalAlignment = HorizontalAlignment.Left, Margin = new Thickness(32, 0, 0, 28) };
        info.Children.Add(new StackPanel { Orientation = Orientation.Horizontal, Children = { _name, _badge } });
        info.Children.Add(_sub);
        Children.Add(info);
        Children.Add(_dots);

        _select = Ui.Primary("Select", Select);
        _select.HorizontalAlignment = HorizontalAlignment.Right; _select.VerticalAlignment = VerticalAlignment.Bottom; _select.Margin = new Thickness(0, 0, 28, 24);
        Children.Add(_select);

        Fill();
        _s.Changed += Refresh;
    }

    public void Dispose() { _s.Changed -= Refresh; _car.Stop(); }

    void Refresh()
    {
        if (_index >= Cars.Count) return;
        bool live = _s.Car == Cars[_index] && _s.LinkUp;
        var t = (TextBlock)_badge.Child!;
        t.Text = live ? "CONNECTED" : Cars[_index].Paired ? "PAIRED" : "NOT PAIRED";
        t.Foreground = Ui.B(live ? Ui.Green : Color.Parse("#C8C8CC"));
    }

    void Fill()
    {
        _stage.Children.Clear();
        _badge.Child = Ui.T("", 11, FontWeight.Bold);
        if (_index < Cars.Count)
        {
            var c = Cars[_index];
            // tyres (row ~326 of 461) land on the centre of the floor glow, 170 px above the bottom
            _car.Margin = new Thickness(0, 0, 0, 35); _car.HorizontalAlignment = HorizontalAlignment.Center; _car.VerticalAlignment = VerticalAlignment.Bottom;
            _stage.Children.Add(_car);
            _car.Spin();
            _name.Text = c.Name; _name.Foreground = Ui.B(Ui.Ink);
            _badge.IsVisible = true;
            _sub.Text = $"Car {_index + 1} of {Cars.Count} · wheelbase {c[CarSetting.Wheelbase]} mm";
            _select.IsEnabled = true;
            Refresh();
        }
        else
        {
            _car.Stop();
            var plus = Ui.Click(new Panel { Width = 84, Height = 84, Children = { new Ellipse { Stroke = Ui.B("#5A5A60"), StrokeThickness = 1.5, StrokeDashArray = new Avalonia.Collections.AvaloniaList<double> { 3, 3 }, Fill = Ui.B("#08FFFFFF") }, Ui.Icon(Ui.Plus, 28) } },
                () => _w.ShowOverlay(new AddCarView(_w)), null, 42);
            var head = Ui.T(Cars.Count == 0 ? "Add your first car" : "Add a car", 18, FontWeight.Bold); head.HorizontalAlignment = HorizontalAlignment.Center;
            var hint = Ui.T("Name it, enter its size, then pair it", 13, FontWeight.Normal, Ui.Mute); hint.HorizontalAlignment = HorizontalAlignment.Center;
            plus.HorizontalAlignment = HorizontalAlignment.Center;
            _stage.Children.Add(new StackPanel { Spacing = 14, VerticalAlignment = VerticalAlignment.Center, HorizontalAlignment = HorizontalAlignment.Center, Margin = new Thickness(0, 30, 0, 0), Children = { plus, head, hint } });
            _name.Text = "Empty"; _name.Foreground = Ui.B(Ui.Dim);
            _badge.IsVisible = false;
            _sub.Text = Cars.Count == 0 ? "No cars yet" : $"{Cars.Count} car{(Cars.Count > 1 ? "s" : "")} in the garage";
            _select.IsEnabled = false;
        }
        _left.IsVisible = _index > 0;
        _right.IsVisible = _index < Cars.Count;
        _dots.Children.Clear();
        for (int i = 0; i <= Cars.Count; i++)
            _dots.Children.Add(new Border { Width = i == _index ? 18 : 6, Height = 6, CornerRadius = new CornerRadius(3), Background = Ui.B(i == _index ? Ui.Ink : Color.Parse("#3A3A3F")) });
    }

    void Move(int d)
    {
        int n = Math.Clamp(_index + d, 0, Cars.Count);
        if (n == _index || _busy) return;
        _busy = true;
        _stage.RenderTransform = Ui.Tf($"translate({-d * 160}px, 0px)"); _stage.Opacity = 0;
        DispatcherTimer.RunOnce(() =>
        {
            _index = n; _s.Store.App.LastCar = n < Cars.Count ? n : _s.Store.App.LastCar; Fill();
            _stage.Transitions = null;
            _stage.RenderTransform = Ui.Tf($"translate({d * 160}px, 0px)");
            Dispatcher.UIThread.Post(() =>
            {
                _stage.Transitions = Ui.Slide(420);
                _stage.RenderTransform = Ui.Tf("translate(0px, 0px)"); _stage.Opacity = 1; _busy = false;
            }, DispatcherPriority.Background);
        }, TimeSpan.FromMilliseconds(260));
    }

    void Select()
    {
        if (_index >= Cars.Count || _busy) return;
        _busy = true;
        var car = Cars[_index];
        _s.Store.App.LastCar = _index; _s.Store.Save();
        _car.SettleFront(() =>
        {
            _car.Transitions = Ui.Slide(650);
            _car.RenderTransform = Ui.Tf("translate(-200px, -10px) scale(1.06)");
            DispatcherTimer.RunOnce(() => _w.ShowSetup(car, true), TimeSpan.FromMilliseconds(520));
        });
    }

    // Called after a new car is added: show it lighting up.
    public void Reveal()
    {
        _car.Opacity = 0.1;
        _car.Transitions = Ui.Slide(1100);
        Dispatcher.UIThread.Post(() => _car.Opacity = 1, DispatcherPriority.Background);
    }
}
