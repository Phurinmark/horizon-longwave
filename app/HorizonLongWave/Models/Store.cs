using System.Text.Json;
using Avalonia.Input;
using HorizonLongWave.Input;
using HorizonLongWave.Link;

namespace HorizonLongWave.Models;

public sealed class CarProfile
{
    public string Name { get; set; } = "My car";
    public string Kind { get; set; } = "car";
    public Dictionary<CarSetting, int> Values { get; set; } = Settings.All.ToDictionary(s => s.Id, s => s.Default);
    public bool Paired { get; set; }
    public string CarId { get; set; } = "";
    public int Sf { get; set; } = 7;
    public int Bw { get; set; } = 2;
    public int Power { get; set; } = 8;

    public int this[CarSetting id]
    {
        get => Values.TryGetValue(id, out var v) ? v : Settings.Get(id).Default;
        set => Values[id] = value;
    }
}

// What a control action is bound to on the controller and on the keyboard.
public sealed class Binding
{
    public PadInput Pad { get; set; }
    public Key Key { get; set; }
}

public enum ControlAction { SteerLeft, SteerRight, Throttle, Brake, Arm, AssistUp, AssistDown }

public sealed class AppSettings
{
    public Dictionary<ControlAction, Binding> Bindings { get; set; } = DefaultBindings();
    public PadInput SteerAxis { get; set; } = PadInput.LeftX;
    public bool Rumble { get; set; } = true;
    public int RumbleStrength { get; set; } = 70;
    public int KeyboardSteerSpeed { get; set; } = 50;   // percent of full lock per 100 ms-ish, see InputMapper
    public int LastCar { get; set; }

    public static Dictionary<ControlAction, Binding> DefaultBindings() => new()
    {
        [ControlAction.SteerLeft] = new() { Pad = PadInput.None, Key = Key.A },
        [ControlAction.SteerRight] = new() { Pad = PadInput.None, Key = Key.D },
        [ControlAction.Throttle] = new() { Pad = PadInput.RightTrigger, Key = Key.W },
        [ControlAction.Brake] = new() { Pad = PadInput.LeftTrigger, Key = Key.S },
        [ControlAction.Arm] = new() { Pad = PadInput.Start, Key = Key.Space },
        [ControlAction.AssistUp] = new() { Pad = PadInput.DPadUp, Key = Key.E },
        [ControlAction.AssistDown] = new() { Pad = PadInput.DPadDown, Key = Key.Q },
    };
}

public sealed class Store
{
    public List<CarProfile> Cars { get; set; } = new();
    public AppSettings App { get; set; } = new();

    static string Dir => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "HorizonLongWave");
    static string FilePath => Path.Combine(Dir, "profiles.json");
    static readonly JsonSerializerOptions Opt = new() { WriteIndented = true };

    public static bool ReadOnly { get; set; }   // screenshot mode never touches the real file

    public static Store Load()
    {
        if (ReadOnly) return new Store();
        try
        {
            if (File.Exists(FilePath))
            {
                var s = JsonSerializer.Deserialize<Store>(File.ReadAllText(FilePath), Opt) ?? new Store();
                foreach (var a in AppSettings.DefaultBindings()) s.App.Bindings.TryAdd(a.Key, a.Value);
                return s;
            }
        }
        catch { }
        return new Store();
    }

    public void Save()
    {
        if (ReadOnly) return;
        try
        {
            Directory.CreateDirectory(Dir);
            var tmp = FilePath + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(this, Opt));
            File.Move(tmp, FilePath, true);
        }
        catch { }
    }
}
