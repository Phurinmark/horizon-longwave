using Avalonia;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Media;
using Avalonia.Threading;
using HorizonLongWave.Models;

namespace HorizonLongWave.Views;

public sealed class MainWindow : Window
{
    public readonly Session S;
    readonly Panel _root = new();
    readonly Panel _overlay = new() { IsVisible = false };
    public Control? Page { get; private set; }
    public static Action<Key>? KeyCapture;   // set while a binding row waits for a key

    public MainWindow(Session s, bool splash = true)
    {
        S = s;
        Title = "Horizon Long Wave";
        Width = 1100; Height = 660; MinWidth = 960; MinHeight = 600;
        Background = new SolidColorBrush(Color.Parse("#0A0A0B"));
        FontFamily = new FontFamily("fonts:Inter#Inter, $Default");
        Content = new Panel { Children = { _root, _overlay } };
        AddHandler(KeyDownEvent, OnKeyDown, RoutingStrategies.Tunnel);
        AddHandler(KeyUpEvent, OnKeyUp, RoutingStrategies.Tunnel);
        Deactivated += (_, _) => { foreach (Key k in Enum.GetValues<Key>()) S.Input.KeyUp(k); };
        if (splash) Go(new SplashView(this)); else ShowGarage();
    }

    void OnKeyDown(object? sender, KeyEventArgs e)
    {
        if (KeyCapture is { } cap) { KeyCapture = null; cap(e.Key); e.Handled = true; return; }
        if (e.Source is TextBox) return;
        S.Input.KeyDown(e.Key);
        // while driving, bound keys belong to the car, not to whichever control has focus
        if (S.Driving && S.Store.App.Bindings.Values.Any(b => b.Key == e.Key)) e.Handled = true;
    }
    void OnKeyUp(object? sender, KeyEventArgs e)
    {
        S.Input.KeyUp(e.Key);
        if (S.Driving && S.Store.App.Bindings.Values.Any(b => b.Key == e.Key)) e.Handled = true;
    }

    // Cross-fade to a new page.
    public void Go(Control page)
    {
        if (Page is IDisposable d) d.Dispose();
        S.Driving = page is DriveView;
        page.Opacity = 0;
        page.Transitions = Ui.Slide(450);
        _root.Children.Clear();
        _root.Children.Add(page);
        Page = page;
        Dispatcher.UIThread.Post(() => page.Opacity = 1, DispatcherPriority.Background);
    }

    public void ShowGarage(int index = -1) => Go(new GarageView(this, index < 0 ? S.Store.App.LastCar : index));
    public void ShowSetup(CarProfile car, bool fromGarage) { S.UseCar(car); Go(new SetupView(this, car, fromGarage)); }
    public void ShowDrive(CarProfile car) { S.UseCar(car); Go(new DriveView(this, car)); }

    public void ShowOverlay(Control c)
    {
        _overlay.Children.Clear();
        _overlay.Children.Add(new Border { Background = new SolidColorBrush(Color.Parse("#B0000000")) });
        _overlay.Children.Add(c);
        _overlay.IsVisible = true;
    }
    public void CloseOverlay() { _overlay.IsVisible = false; _overlay.Children.Clear(); }
}
