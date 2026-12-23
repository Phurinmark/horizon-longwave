using Avalonia;
using Avalonia.Animation;
using Avalonia.Animation.Easings;
using Avalonia.Controls;
using Avalonia.Controls.Shapes;
using Path = Avalonia.Controls.Shapes.Path;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Threading;

namespace HorizonLongWave.Views;

// Black screen -> logo -> credits -> garage, like Horizon Vision. Click anywhere to skip.
public sealed class SplashView : Panel
{
    readonly MainWindow _w;
    readonly StackPanel _logo, _credits;
    readonly List<DispatcherTimer> _timers = new();
    bool _done;

    public static Control Logo(double size)
    {
        var g = new Panel { Width = size, Height = size };
        g.Children.Add(new Ellipse { Stroke = Ui.B(Ui.Ink), StrokeThickness = size * 0.045 });
        g.Children.Add(new Path   // rising sun over the horizon line
        {
            Data = Geometry.Parse("M 20,62 L 80,62 M 32,62 A 18,18 0 0 1 68,62"),
            Stroke = Ui.B(Ui.Ink), StrokeThickness = size * 0.045, StrokeLineCap = PenLineCap.Round, Stretch = Stretch.None,
            RenderTransform = new ScaleTransform(size / 100, size / 100), RenderTransformOrigin = new RelativePoint(0, 0, RelativeUnit.Absolute),
        });
        g.Children.Add(new Path
        {
            Data = Geometry.Parse("M 34,72 L 66,72 M 42,80 L 58,80"), Stroke = Ui.B(Ui.Red), StrokeThickness = size * 0.035,
            StrokeLineCap = PenLineCap.Round, Stretch = Stretch.None,
            RenderTransform = new ScaleTransform(size / 100, size / 100), RenderTransformOrigin = new RelativePoint(0, 0, RelativeUnit.Absolute),
        });
        return g;
    }

    public SplashView(MainWindow w)
    {
        _w = w;
        Background = Brushes.Black;
        var fade = new Transitions { new DoubleTransition { Property = OpacityProperty, Duration = TimeSpan.FromMilliseconds(700), Easing = new CubicEaseInOut() } };
        var name = Ui.T("HORIZON", 34, FontWeight.Bold); name.LetterSpacing = 10; name.HorizontalAlignment = HorizontalAlignment.Center;
        var sub = Ui.T("LONG WAVE", 13, FontWeight.SemiBold, Ui.Mute); sub.LetterSpacing = 8; sub.HorizontalAlignment = HorizontalAlignment.Center;
        var logo = Logo(84); logo.HorizontalAlignment = HorizontalAlignment.Center;
        _logo = new StackPanel { Spacing = 18, Opacity = 0, Transitions = fade, VerticalAlignment = VerticalAlignment.Center, HorizontalAlignment = HorizontalAlignment.Center, Children = { logo, name, sub } };

        var built = Ui.T("BUILT WITH", 11, FontWeight.SemiBold, Ui.Dim); built.LetterSpacing = 4; built.HorizontalAlignment = HorizontalAlignment.Center;
        var names = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 34, HorizontalAlignment = HorizontalAlignment.Center };
        foreach (var n in new[] { "Avalonia", "Raspberry Pi Pico SDK", "TinyUSB", "NAudio", "Semtech LoRa" })
            names.Children.Add(Ui.T(n, 15, FontWeight.SemiBold, Color.Parse("#C8C8CC")));
        var by = Ui.T("Horizon RC · version 1.0", 12, FontWeight.Normal, Ui.Dim); by.HorizontalAlignment = HorizontalAlignment.Center;
        _credits = new StackPanel { Spacing = 22, Opacity = 0, Transitions = fade, VerticalAlignment = VerticalAlignment.Center, HorizontalAlignment = HorizontalAlignment.Center, Children = { built, names, by } };

        Children.Add(_logo); Children.Add(_credits);
        PointerReleased += (_, _) => Finish();
        At(400, () => _logo.Opacity = 1);
        At(2300, () => _logo.Opacity = 0);
        At(3000, () => _credits.Opacity = 1);
        At(4600, () => _credits.Opacity = 0);
        At(5300, Finish);
    }

    public void ShowLogoNow() { foreach (var t in _timers) t.Stop(); _done = true; _logo.Opacity = 1; }   // screenshot mode

    void At(int ms, Action a)
    {
        var t = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(ms) };
        t.Tick += (_, _) => { t.Stop(); a(); };
        _timers.Add(t); t.Start();
    }

    void Finish()
    {
        if (_done) return;
        _done = true;
        foreach (var t in _timers) t.Stop();
        _w.ShowGarage();
    }
}
