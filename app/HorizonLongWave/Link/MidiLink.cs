using NAudio.Midi;

namespace HorizonLongWave.Link;

// Finds the "Horizon Long Wave TX" USB MIDI device and exchanges SysEx with it.
// Events are raised on a MIDI driver thread; the UI marshals them itself.
public sealed class MidiLink : IDisposable
{
    const string DeviceName = "Horizon Long Wave";
    MidiIn? _in;
    MidiOut? _out;
    readonly object _lock = new();
    public bool Connected { get; private set; }
    public string Status { get; private set; } = "Looking for the transmitter";
    public event Action<byte, byte[]>? Message;
    public event Action<bool>? ConnectionChanged;

    // Call every couple of seconds: connects when the transmitter appears, notices when it goes.
    public void Poll()
    {
        if (!OperatingSystem.IsWindows()) { Status = "USB MIDI needs Windows in 1.0"; return; }
        lock (_lock)
        {
            int inIdx = Find(true), outIdx = Find(false);
            if (Connected && (inIdx < 0 || outIdx < 0)) { Close(); Status = "Transmitter unplugged"; ConnectionChanged?.Invoke(false); return; }
            if (Connected || inIdx < 0 || outIdx < 0) { if (!Connected) Status = "Plug in the transmitter (USB)"; return; }
            try
            {
                _in = new MidiIn(inIdx);
                _in.SysexMessageReceived += (_, e) =>
                {
                    if (Protocol.TryDecode(e.SysexBytes, out var cmd, out var p)) Message?.Invoke(cmd, p);
                };
                _in.CreateSysexBuffers(1024, 16);
                _in.Start();
                _out = new MidiOut(outIdx);
                Connected = true;
                Status = "Transmitter connected";
                ConnectionChanged?.Invoke(true);
                Send(Protocol.Hello, Array.Empty<byte>());
            }
            catch (Exception ex)
            {
                Close();
                Status = "Transmitter busy: close other MIDI apps (" + ex.Message + ")";
            }
        }
    }

    static int Find(bool input)
    {
        int n = input ? MidiIn.NumberOfDevices : MidiOut.NumberOfDevices;
        for (int i = 0; i < n; i++)
        {
            string name = input ? MidiIn.DeviceInfo(i).ProductName : MidiOut.DeviceInfo(i).ProductName;
            if (name.Contains(DeviceName, StringComparison.OrdinalIgnoreCase)) return i;
        }
        return -1;
    }

    public void Send(byte cmd, byte[] payload)
    {
        lock (_lock)
        {
            if (!Connected || _out == null) return;
            try { _out.SendBuffer(Protocol.Encode(cmd, payload)); }
            catch { Close(); Status = "Transmitter disconnected"; ConnectionChanged?.Invoke(false); }
        }
    }

    void Close()
    {
        Connected = false;
        try { _in?.Stop(); } catch { }
        try { _in?.Dispose(); } catch { }
        try { _out?.Dispose(); } catch { }
        _in = null; _out = null;
    }

    public void Dispose() { lock (_lock) Close(); }
}
