using Avalonia;
using Avalonia.Animation;
using Avalonia.Animation.Easings;
using Avalonia.Controls;
using Avalonia.Controls.Primitives;
using Avalonia.Controls.Shapes;
using Path = Avalonia.Controls.Shapes.Path;
using Avalonia.Input;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Media.Transformation;
using HorizonLongWave.Link;

namespace HorizonLongWave.Views;

// Small factory for the app's look: dark studio, Inter, white primary buttons, quiet cards.
public static class Ui
{
    public static readonly Color Ink = Color.Parse("#F5F5F7"), Mute = Color.Parse("#8E8E94"), Dim = Color.Parse("#5E5E64"),
        Card = Color.Parse("#1C1C1F"), Line = Color.Parse("#2C2C30"), Red = Color.Parse("#FF453A"), Green = Color.Parse("#30D158"),
        Amber = Color.Parse("#FFD60A");
    public static IBrush B(Color c) => new SolidColorBrush(c);
    public static IBrush B(string hex) => new SolidColorBrush(Color.Parse(hex));

    public static TextBlock T(string text, double size = 14, FontWeight weight = FontWeight.Normal, Color? color = null) => new()
    {
        Text = text, FontSize = size, FontWeight = weight, Foreground = B(color ?? Ink), TextWrapping = TextWrapping.Wrap,
    };

    public static IBrush Stage() => new RadialGradientBrush
    {
        Center = new RelativePoint(0.5, 0, RelativeUnit.Relative), GradientOrigin = new RelativePoint(0.5, 0, RelativeUnit.Relative),
        RadiusX = new RelativeScalar(0.7, RelativeUnit.Relative), RadiusY = new RelativeScalar(0.9, RelativeUnit.Relative),
        GradientStops = { new GradientStop(Color.Parse("#2E2E32"), 0), new GradientStop(Color.Parse("#161618"), 0.5), new GradientStop(Color.Parse("#0A0A0B"), 1) },
    };

    // A clickable surface that is not a themed Button, so it keeps exactly this look.
    public static Border Click(Control content, Action onClick, IBrush? bg = null, double radius = 999, Thickness? pad = null, IBrush? border = null)
    {
        var b = new Border
        {
            Child = content, Background = bg ?? Brushes.Transparent, CornerRadius = new CornerRadius(radius),
            Padding = pad ?? new Thickness(0), Cursor = new Cursor(StandardCursorType.Hand),
            BorderBrush = border, BorderThickness = border == null ? new Thickness(0) : new Thickness(1),
            Transitions = new Transitions { new DoubleTransition { Property = Visual.OpacityProperty, Duration = TimeSpan.FromMilliseconds(120) } },
        };
        b.PointerEntered += (_, _) => { if (b.IsEnabled) b.Opacity = 0.82; };
        b.PointerExited += (_, _) => b.Opacity = b.IsEnabled ? 1 : 0.4;
        b.PointerPressed += (_, e) => { if (b.IsEnabled) e.Handled = true; };
        b.PointerReleased += (_, e) => { if (b.IsEnabled && b.IsPointerOver) { e.Handled = true; onClick(); } };
        b.PropertyChanged += (_, e) => { if (e.Property == InputElement.IsEnabledProperty) b.Opacity = b.IsEnabled ? 1 : 0.4; };
        return b;
    }

    public static Border Primary(string text, Action onClick) =>
        Click(T(text, 15, FontWeight.Bold, Color.Parse("#111111")), onClick, B(Ink), 999, new Thickness(30, 12));

    public static Border Secondary(string text, Action onClick) =>
        Click(T(text, 14, FontWeight.SemiBold), onClick, B(Card), 999, new Thickness(20, 10), B(Line));

    public static Border Round(Control icon, Action onClick, double size = 36) => Click(
        new Panel { Width = size, Height = size, Children = { icon } }, onClick, B(Card), size / 2, null, B(Line));

    public static Path Icon(string data, double size = 16, Color? color = null, double stroke = 1.8) => new()
    {
        Data = Geometry.Parse(data), Stroke = B(color ?? Color.Parse("#C8C8CC")), StrokeThickness = stroke,
        StrokeLineCap = PenLineCap.Round, StrokeJoin = PenLineJoin.Round, Width = size, Height = size, Stretch = Stretch.Uniform,
        HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center,
    };
    public const string ChevL = "M15,5 L8,12 L15,19", ChevR = "M9,5 L16,12 L9,19", Plus = "M12,5 L12,19 M5,12 L19,12",
        Gear = "M12,8.5 A3.5,3.5 0 1 1 11.99,8.5 M12,2 L12,5 M12,19 L12,22 M2,12 L5,12 M19,12 L22,12 M4.9,4.9 L7,7 M17,17 L19.1,19.1 M4.9,19.1 L7,17 M17,7 L19.1,4.9",
        Back = "M15,5 L8,12 L15,19";

    // Small "i" after a setting name; tap it for a plain explanation.
    public static Control Info(string text)
    {
        var dot = new Border
        {
            Width = 17, Height = 17, CornerRadius = new CornerRadius(9), BorderBrush = B(Dim), BorderThickness = new Thickness(1.2),
            Child = new TextBlock { Text = "i", FontSize = 11, FontWeight = FontWeight.Bold, Foreground = B(Mute), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center },
            Cursor = new Cursor(StandardCursorType.Hand), Margin = new Thickness(7, 0, 0, 0), VerticalAlignment = VerticalAlignment.Center,
        };
        FlyoutBase.SetAttachedFlyout(dot, new Flyout
        {
            Placement = PlacementMode.Bottom,
            Content = new TextBlock { Text = text, MaxWidth = 280, TextWrapping = TextWrapping.Wrap, FontSize = 13, Foreground = B(Ink) },
        });
        dot.PointerReleased += (_, e) => { e.Handled = true; FlyoutBase.ShowAttachedFlyout(dot); };
        return dot;
    }

    public static StackPanel Label(string name, string? info, double size = 14)
    {
        var p = new StackPanel { Orientation = Orientation.Horizontal };
        p.Children.Add(T(name, size, FontWeight.SemiBold));
        if (info != null) p.Children.Add(Info(info));
        return p;
    }

    // Slider row for an integer setting: name + info, value on the right, slider below.
    public static Control SliderRow(string name, string info, int min, int max, int value, Func<int, string> fmt, Action<int> changed, int step = 1)
    {
        var val = T(fmt(value), 14, FontWeight.Normal, Mute);
        val.HorizontalAlignment = HorizontalAlignment.Right;
        var s = new Slider { Minimum = min, Maximum = max, Value = value, SmallChange = step, LargeChange = step * 5, IsSnapToTickEnabled = true, TickFrequency = step, Margin = new Thickness(0, -4, 0, 0) };
        s.PropertyChanged += (_, e) =>
        {
            if (e.Property != RangeBase.ValueProperty) return;
            int v = (int)Math.Round(s.Value);
            val.Text = fmt(v);
            changed(v);
        };
        var head = new Grid { ColumnDefinitions = new ColumnDefinitions("*,Auto") };
        head.Children.Add(Label(name, info));
        Grid.SetColumn(val, 1); head.Children.Add(val);
        return new StackPanel { Spacing = 2, Children = { head, s } };
    }

    public static Control ToggleRow(string name, string info, bool on, Action<bool> changed)
    {
        var t = new ToggleSwitch { IsChecked = on, OnContent = "", OffContent = "", HorizontalAlignment = HorizontalAlignment.Right, MinWidth = 0 };
        t.IsCheckedChanged += (_, _) => changed(t.IsChecked == true);
        var g = new Grid { ColumnDefinitions = new ColumnDefinitions("*,Auto"), Margin = new Thickness(0, 2) };
        var l = Label(name, info); l.VerticalAlignment = VerticalAlignment.Center;
        g.Children.Add(l); Grid.SetColumn(t, 1); g.Children.Add(t);
        return g;
    }

    // Segmented choice, e.g. bandwidth or drive layout.
    public static Control Segmented(string[] options, int selected, Action<int> changed, bool[]? disabled = null)
    {
        var row = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 2 };
        var box = new Border { Background = B(Card), BorderBrush = B(Line), BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(999), Padding = new Thickness(3), Child = row, HorizontalAlignment = HorizontalAlignment.Left };
        var items = new List<Border>();
        void Paint(int sel)
        {
            for (int i = 0; i < items.Count; i++)
            {
                items[i].Background = i == sel ? B(Ink) : Brushes.Transparent;
                ((TextBlock)items[i].Child!).Foreground = i == sel ? B("#111111") : B(disabled != null && disabled[i] ? Dim : Mute);
            }
        }
        for (int i = 0; i < options.Length; i++)
        {
            int k = i;
            var b = Click(T(options[i], 13, FontWeight.SemiBold), () => { if (disabled != null && disabled[k]) return; Paint(k); changed(k); }, null, 999, new Thickness(16, 7));
            items.Add(b); row.Children.Add(b);
        }
        Paint(selected);
        return box;
    }

    // Centred bar: negative fills left, positive fills right.
    public sealed class CentreBar : Panel
    {
        readonly Border _fill = new() { CornerRadius = new CornerRadius(3), HorizontalAlignment = HorizontalAlignment.Left };
        public CentreBar(Color c, double height = 8)
        {
            Height = height;
            Children.Add(new Border { Background = B("#26262A"), CornerRadius = new CornerRadius(3) });
            Children.Add(new Rectangle { Width = 2, Fill = B(Dim), HorizontalAlignment = HorizontalAlignment.Center });
            _fill.Background = B(c);
            Children.Add(_fill);
        }
        double _v;
        protected override Size ArrangeOverride(Size finalSize) { var r = base.ArrangeOverride(finalSize); Place(finalSize.Width); return r; }
        public void Set(double v) { _v = Math.Clamp(v, -1, 1); Place(Bounds.Width); }
        void Place(double width)
        {
            double v = _v;
            if (width <= 0) return;
            double w = width / 2;
            _fill.Width = Math.Abs(v) * w;
            _fill.Margin = new Thickness(v < 0 ? w - _fill.Width : w, 0, 0, 0);
        }
    }

    public static Transitions Slide(int ms = 650) => new()
    {
        new TransformOperationsTransition { Property = Visual.RenderTransformProperty, Duration = TimeSpan.FromMilliseconds(ms), Easing = new CubicEaseInOut() },
        new DoubleTransition { Property = Visual.OpacityProperty, Duration = TimeSpan.FromMilliseconds(ms * 0.7), Easing = new CubicEaseOut() },
    };

    public static ITransform Tf(string s) => TransformOperations.Parse(s);

    public static string Fmt(CarSetting id, int v) => id switch
    {
        CarSetting.TopSpeed => $"{v / 10.0:0.#} km/h",
        CarSetting.AssistGain => $"{v / 100.0:0.00}×",
        CarSetting.SteerTrim or CarSetting.ThrTrim => $"{v:+0;-0;0} µs",
        CarSetting.Weight => v == 0 ? "not set" : $"{v} g",
        _ => $"{v} {Settings.Get(id).Unit}".Trim(),
    };
}
