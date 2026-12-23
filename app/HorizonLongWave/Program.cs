using Avalonia;
using Avalonia.Headless;
using Avalonia.Threading;
using HorizonLongWave.Link;
using HorizonLongWave.Models;
using HorizonLongWave.Views;

namespace HorizonLongWave;

public static class Program
{
    public static bool Shots;

    [STAThread]
    public static int Main(string[] args)
    {
        if (args.Length >= 2 && args[0] == "--shots") return TakeShots(args[1]);
        BuildAvaloniaApp().StartWithClassicDesktopLifetime(args);
        return 0;
    }

    public static AppBuilder BuildAvaloniaApp() => AppBuilder.Configure<App>().UsePlatformDetect().WithInterFont().LogToTrace();

    // Renders each screen to PNG without a display, so CI can show what the app looks like.
    static int TakeShots(string dir)
    {
        Shots = true;
        Store.ReadOnly = true;
        Directory.CreateDirectory(dir);
        AppBuilder.Configure<App>().UseSkia().UseHeadless(new AvaloniaHeadlessPlatformOptions { UseHeadlessDrawing = false })
            .WithInterFont().SetupWithoutStarting();

        var store = new Store();
        var s = new Session(store, live: false);
        var w = new MainWindow(s, splash: false) { Width = 1100, Height = 660 };
        w.Show();

        void Snap(string name, int settleMs = 900)
        {
            var end = DateTime.UtcNow.AddMilliseconds(settleMs);
            while (DateTime.UtcNow < end) { Dispatcher.UIThread.RunJobs(); AvaloniaHeadlessPlatform.ForceRenderTimerTick(); Thread.Sleep(16); }
            w.CaptureRenderedFrame()?.Save(Path.Combine(dir, name + ".png"));
            Console.WriteLine("shot " + name);
        }

        var splash = new SplashView(w); w.Go(splash); splash.ShowLogoNow(); Snap("1-splash");
        w.ShowGarage(0); Snap("2-garage-empty");
        w.ShowOverlay(new AddCarView(w)); Snap("3-add-car");
        w.CloseOverlay();
        var car = new CarProfile { Name = "K989 Rally", Paired = true, CarId = "A1B2C3D4" };
        car[CarSetting.Drive] = 0;
        store.Cars.Add(car);
        w.ShowGarage(0); Snap("4-garage-car", 1500);
        w.ShowSetup(car, false); Snap("5-setup");
        ((SetupView)w.Page!).OpenRadio(); Snap("6-setup-radio");
        w.ShowOverlay(new ControlsOverlay(w)); Snap("7-controls");
        w.CloseOverlay();
        s.Inject(new Telemetry { CarRssi = -87, CarSnr4 = 28, CarLq = 96, TxRssi = -84, TxLq = 100, Sf = 7, Bw = 2, Power = 8, PeriodMs = 20, Status = 0x04, AssistPct = -12, YawDps = 64 });
        w.ShowDrive(car); Snap("8-drive");
        return 0;
    }
}
