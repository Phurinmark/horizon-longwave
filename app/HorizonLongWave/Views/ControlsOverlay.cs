using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.Primitives;
using Avalonia.Input;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Threading;
using HorizonLongWave.Input;
using HorizonLongWave.Models;

namespace HorizonLongWave.Views;

// Control mapping (Xbox + keyboard, set separately), rumble, keyboard steering speed.
public sealed class ControlsOverlay : Border
{
    readonly MainWindow _w;
    readonly Session _s;
    readonly DispatcherTimer _capture;
    Action<PadInput>? _padCapture;
    readonly StackPanel _rows = new() { Spacing = 6 };

    static readonly (ControlAction a, string name, string info)[] Actions =
    {
        (ControlAction.SteerLeft, "Steer left", "Keyboard: hold to steer left. On the controller this is only needed if you steer with buttons; the stick below is the normal way."),
        (ControlAction.SteerRight, "Steer right", "Keyboard: hold to steer right."),
        (ControlAction.Throttle, "Throttle", "Pull or hold for throttle. A trigger gives proportional throttle; a key ramps up smoothly."),
        (ControlAction.Brake, "Brake / reverse", "Brakes, and with most car ESCs, a second pull after stopping reverses."),
        (ControlAction.Arm, "Arm / disarm", "Toggles the throttle on and off. The car starts disarmed, and after any signal dropout you have to press this again."),
        (ControlAction.AssistUp, "Assist +", "Raises the steering assist by 10 % while driving."),
        (ControlAction.AssistDown, "Assist −", "Lowers the steering assist by 10 % while driving."),
    };

    public ControlsOverlay(MainWindow w)
    {
        _w = w; _s = w.S;
        Width = 620; MaxHeight = 620;
        HorizontalAlignment = HorizontalAlignment.Center; VerticalAlignment = VerticalAlignment.Center;
        Background = Ui.B("#161618"); BorderBrush = Ui.B(Ui.Line); BorderThickness = new Thickness(1); CornerRadius = new CornerRadius(20);
        Padding = new Thickness(28, 24);
        _capture = new DispatcherTimer(TimeSpan.FromMilliseconds(30), DispatcherPriority.Normal, (_, _) =>
        {
            if (_padCapture == null) return;
            _s.Input.Pad.Poll();
            var p = _s.Input.Pad.Pressed();
            if (p != PadInput.None) { var c = _padCapture; _padCapture = null; c(p); }
        });
        _capture.Start();
        DetachedFromVisualTree += (_, _) => { _capture.Stop(); MainWindow.KeyCapture = null; };

        var app = _s.Store.App;
        var head = new Grid { ColumnDefinitions = new ColumnDefinitions("*,Auto"), Margin = new Thickness(0, 0, 0, 12) };
        head.Children.Add(new StackPanel { Children = { Ui.T("CONTROLS", 12, FontWeight.SemiBold, Ui.Mute), Ui.T("Keyboard and Xbox controller", 22, FontWeight.Bold) } });
        var close = Ui.Click(Ui.Icon("M6,6 L18,18 M18,6 L6,18", 14), _w.CloseOverlay, null, 14, new Thickness(8));
        Grid.SetColumn(close, 1); head.Children.Add(close);

        BuildRows();
        var axis = new StackPanel { Spacing = 8, Children =
        {
            Ui.Label("Steering stick", "Which controller stick steers. Left stick suits a normal grip; right stick leaves the left thumb free."),
            Ui.Segmented(new[] { "Left stick", "Right stick" }, app.SteerAxis == PadInput.RightX ? 1 : 0, v => { app.SteerAxis = v == 1 ? PadInput.RightX : PadInput.LeftX; _s.Store.Save(); }),
        } };
        var reset = Ui.Secondary("Reset to defaults", () => { app.Bindings = AppSettings.DefaultBindings(); app.SteerAxis = PadInput.LeftX; _s.Store.Save(); BuildRows(); });
        reset.HorizontalAlignment = HorizontalAlignment.Left;

        var body = new StackPanel { Spacing = 18, Children =
        {
            _rows, axis,
            Ui.SliderRow("Keyboard steering speed", "How quickly the steering moves when you hold a key. Lower is smoother and easier to hold a gentle turn; higher feels sharper.",
                0, 100, app.KeyboardSteerSpeed, v => $"{v} %", v => { app.KeyboardSteerSpeed = v; _s.Store.Save(); }, 5),
            Ui.ToggleRow("Rumble", "Xbox controller vibration: a low buzz on rough ground, a knock for bumps, a jolt for hard hits, pulses when the link gets shaky, and taps for arming and disarming. Road and hit feel arrive about a tenth of a second late, because they come back over the radio.",
                app.Rumble, on => { app.Rumble = on; _s.Store.Save(); }),
            Ui.SliderRow("Rumble strength", "How strong all rumble effects are.", 0, 100, app.RumbleStrength, v => $"{v} %", v => { app.RumbleStrength = v; _s.Store.Save(); }, 5),
            reset,
        } };
        Child = new DockPanel { Children = { Dock(head), new ScrollViewer { Content = body, Padding = new Thickness(0, 0, 14, 0), VerticalScrollBarVisibility = ScrollBarVisibility.Auto } } };
    }

    static Control Dock(Control c) { DockPanel.SetDock(c, Avalonia.Controls.Dock.Top); return c; }

    void BuildRows()
    {
        _rows.Children.Clear();
        var h = new Grid { ColumnDefinitions = new ColumnDefinitions("*,150,150") };
        var c1 = Ui.T("Xbox controller", 12, FontWeight.SemiBold, Ui.Mute); Grid.SetColumn(c1, 1); h.Children.Add(c1);
        var c2 = Ui.T("Keyboard", 12, FontWeight.SemiBold, Ui.Mute); Grid.SetColumn(c2, 2); h.Children.Add(c2);
        h.Children.Add(Ui.T("Action", 12, FontWeight.SemiBold, Ui.Mute));
        _rows.Children.Add(h);
        foreach (var (a, name, info) in Actions)
        {
            var b = _s.Store.App.Bindings[a];
            var g = new Grid { ColumnDefinitions = new ColumnDefinitions("*,150,150") };
            var l = Ui.Label(name, info); l.VerticalAlignment = VerticalAlignment.Center; g.Children.Add(l);
            Border? pad = null, key = null;
            pad = Cell(Gamepad.Name(b.Pad), () =>
            {
                Set(pad!, "Press a button…");
                _padCapture = p => { b.Pad = p; _s.Store.Save(); Set(pad!, Gamepad.Name(p)); };
            });
            key = Cell(b.Key == Key.None ? "—" : b.Key.ToString(), () =>
            {
                Set(key!, "Press a key…");
                MainWindow.KeyCapture = k => { if (k == Key.Escape) k = Key.None; b.Key = k; _s.Store.Save(); Set(key!, k == Key.None ? "—" : k.ToString()); };
            });
            Grid.SetColumn(pad, 1); g.Children.Add(pad);
            Grid.SetColumn(key, 2); g.Children.Add(key);
            _rows.Children.Add(g);
        }
        _rows.Children.Add(Ui.T("Tap a box, then press the new button or key. Esc clears a key.", 12, FontWeight.Normal, Ui.Dim));
    }

    static Border Cell(string text, Action onClick)
    {
        var b = Ui.Click(Ui.T(text, 13, FontWeight.SemiBold), onClick, Ui.B(Ui.Card), 10, new Thickness(12, 8), Ui.B(Ui.Line));
        b.Margin = new Thickness(6, 2, 0, 2);
        return b;
    }
    static void Set(Border b, string text) => ((TextBlock)b.Child!).Text = text;
}
