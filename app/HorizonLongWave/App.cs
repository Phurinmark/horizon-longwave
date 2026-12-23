using Avalonia;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Media;
using Avalonia.Styling;
using Avalonia.Themes.Fluent;
using HorizonLongWave.Models;
using HorizonLongWave.Views;

namespace HorizonLongWave;

public sealed class App : Application
{
    public override void Initialize()
    {
        RequestedThemeVariant = ThemeVariant.Dark;
        Styles.Add(new FluentTheme());
        Resources["SystemAccentColor"] = Color.Parse("#FF453A");
        Resources["SystemAccentColorLight1"] = Color.Parse("#FF6A61");
        Resources["SystemAccentColorDark1"] = Color.Parse("#E0362C");
    }

    public override void OnFrameworkInitializationCompleted()
    {
        if (ApplicationLifetime is IClassicDesktopStyleApplicationLifetime desktop && !Program.Shots)
        {
            var session = new Session(Store.Load());
            desktop.MainWindow = new MainWindow(session);
            desktop.Exit += (_, _) => { session.Input.Pad.Rumble(0, 0); session.Store.Save(); session.Midi.Dispose(); };
        }
        base.OnFrameworkInitializationCompleted();
    }
}
