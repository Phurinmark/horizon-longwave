using Avalonia.Controls;
using Avalonia.Media;
using Avalonia.Media.Imaging;
using Avalonia.Platform;
using Avalonia.Threading;

namespace HorizonLongWave.Views;

// Plays the pre-rendered car spin (180 frames, 2° apart, frame 0 = front three-quarter view).
public sealed class Turntable : Image
{
    public const int Frames = 180;
    static readonly Bitmap?[] Cache = new Bitmap?[Frames];
    readonly DispatcherTimer _timer;
    double _frame;
    int? _stopAt;
    public bool Spinning => _timer.IsEnabled;

    public Turntable()
    {
        Stretch = Stretch.Uniform;
        _timer = new DispatcherTimer(TimeSpan.FromMilliseconds(1000.0 / 12), DispatcherPriority.Render, (_, _) => Step());
        Show(0);
    }

    static Bitmap? Load(int i)
    {
        i = ((i % Frames) + Frames) % Frames;
        if (Cache[i] != null) return Cache[i];
        try
        {
            using var s = AssetLoader.Open(new Uri($"avares://HorizonLongWave/Assets/car/car_{i:000}.webp"));
            return Cache[i] = new Bitmap(s);
        }
        catch { return null; }
    }

    public void Show(int i) { _frame = i; Source = Load(i); }
    public void Spin() { _stopAt = null; _timer.Start(); }
    public void Stop() => _timer.Stop();
    // Ease the spin to a stop on the front three-quarter view, then call done.
    public void SettleFront(Action? done = null)
    {
        if (!_timer.IsEnabled) { Show(0); done?.Invoke(); return; }
        _stopAt = 0; _done = done;
    }
    Action? _done;

    void Step()
    {
        if (_stopAt is int target)
        {
            double left = ((target - _frame) % Frames + Frames) % Frames;
            if (left < 1.5) { Show(target); _timer.Stop(); _stopAt = null; _done?.Invoke(); _done = null; return; }
            _frame += Math.Clamp(left * 0.18, 1, 6);   // fast at first, slowing into the pose
        }
        else _frame += 1;
        _frame %= Frames;
        Source = Load((int)_frame);
    }
}
