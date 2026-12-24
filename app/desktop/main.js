// Horizon Long Wave for Windows: the dashboard in its own window, with the capture card and the
// transmitter's USB MIDI port allowed without any browser prompts.
const { app, BrowserWindow } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 900, minHeight: 560,
    backgroundColor: '#000000', autoHideMenuBar: true, title: 'Horizon Long Wave',
    icon: path.join(__dirname, 'icons', 'icon.png'),
    webPreferences: { backgroundThrottling: false }    // keep driving the car when the window is behind another one
  });
  const ses = win.webContents.session;
  ses.setPermissionCheckHandler(() => true);
  ses.setPermissionRequestHandler((wc, permission, done) => done(true));     // camera (capture card), midi + midiSysex (transmitter)
  win.loadFile(path.join(__dirname, 'www', 'index.html'));
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
