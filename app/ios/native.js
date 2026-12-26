// native.js — loaded before the page inside the iPad/iPhone app. Safari has no Web MIDI, so the transmitter's USB MIDI port
// comes from Swift and looks like Web MIDI to core.js. Swift also calls the camera functions that ui.js fills in.
(() => {
  const post = m => webkit.messageHandlers.hlw.postMessage(m);
  const NAME = 'Horizon Long Wave TX';
  const input = { name: NAME, state: 'connected', onmidimessage: null };
  const output = { name: NAME, state: 'connected', send: d => post({ midi: Array.from(d) }) };
  const access = { inputs: new Map(), outputs: new Map(), onstatechange: null };
  navigator.requestMIDIAccess = async () => { post({ ready: 1 }); return access; };
  window.HLW_NATIVE = {
    post,
    port(up) {
      access.inputs.clear(); access.outputs.clear();
      if (up) { access.inputs.set('usb', input); access.outputs.set('usb', output); }
      if (access.onstatechange) access.onstatechange();
    },
    midi(bytes) { if (input.onmidimessage) input.onmidimessage({ data: bytes }); },
    cams() {}, camState() {}, recState() {}
  };
})();
