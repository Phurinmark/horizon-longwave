// core.js — App state plus the link to the Pico transmitter over USB MIDI (SysEx).
// Same App API as Horizon RC (App.tel, App.cfg, App.send, App.set, App.on), so the Horizon RC screens work unchanged.
// Here the "transmitter brain" runs in the app: inputs, arming and settings live on this computer; the Pico only relays to the car.
const App = {
  tel: {}, cfg: {}, lastTel: 0, transport: null, fns: [], driving: false,
  flashText: '', flashUntil: 0, logs: [],
  log(m) { const d = new Date(); this.logs.push(d.toTimeString().slice(0, 8) + '  ' + m); if (this.logs.length > 200) this.logs.shift(); this.emit({ t: 'log', m }); },
  saveFile(name, data, mime) { if (NATIVE) { NATIVE.post({ save: name, text: data }); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: mime })); a.download = name; a.click(); },
  on(fn) { this.fns.push(fn); },
  emit(m) { for (const fn of this.fns) { try { fn(m); } catch (e) { console.error(e); } } },
  send(obj) { Link.command(obj); },
  set(k, v) { this.cfg[k] = v; Link.set(k, v); },
  flash(text) { this.flashText = text; this.flashUntil = performance.now() + 2500; },
  fresh() { return performance.now() - this.lastTel < 1500; },
  store: {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  }
};
const $id = id => document.getElementById(id);
const NATIVE = window.HLW_NATIVE || null;                        // set inside the iPad/iPhone app (app/ios/native.js)

// Settings that live in the car (ids shared with firmware/common/protocol.h). App units -> car units.
const CARSET = {
  steer_trim: [1, v => v], steer_epl: [2, v => v], steer_epr: [3, v => v], steer_rev: [4, v => v],
  thr_trim: [5, v => v], thr_epf: [6, v => v], thr_epr: [7, v => v], thr_rev: [8, v => v], thr_lim: [9, v => v],
  assist: [10, v => v], assist_gain: [11, v => Math.round(v * 100)], assist_lim: [12, v => v], gyro_rev: [13, v => v],
  wb: [14, v => v], track: [15, v => v], max_steer: [16, v => v], drive: [17, v => v], weight: [18, v => v], vtop: [19, v => Math.round(v * 10)]
};
const CAR_DEFAULTS = { steer_trim: 0, steer_epl: 100, steer_epr: 100, steer_rev: 0, thr_trim: 0, thr_epf: 100, thr_epr: 100, thr_rev: 0, thr_lim: 50,
  assist: 40, assist_gain: 1, assist_lim: 40, gyro_rev: 0, wb: 98, track: 80, max_steer: 30, drive: 1, weight: 0, vtop: 25,
  sf: 7, bw: 2, pw: 8, rumble: 0.6, x_road: 0.5 };

// ---------- SysEx framing (protocol.h: F0 7D 48 4C cmd <nibbles> F7) ----------
const SX = { CONTROL: 1, CFG_SET: 2, CFG_GET: 3, RADIO: 4, BIND: 5, HELLO: 6, TELEM: 0x11, CFG_ACK: 0x12, RADIO_RESULT: 0x13, BIND_RESULT: 0x14, HELLO_REPLY: 0x15, LINK: 0x16 };
const sxEncode = (cmd, p) => { const o = [0xF0, 0x7D, 0x48, 0x4C, cmd & 0x7F]; for (const b of p) o.push(b >> 4, b & 15); o.push(0xF7); return o; };
function sxDecode(m) {
  if (m.length < 6 || m[0] !== 0xF0 || m[m.length - 1] !== 0xF7 || m[1] !== 0x7D || m[2] !== 0x48 || m[3] !== 0x4C || (m.length - 6) & 1) return null;
  const p = []; for (let i = 5; i < m.length - 1; i += 2) { if (m[i] > 15 || m[i + 1] > 15) return null; p.push(m[i] << 4 | m[i + 1]); }
  return { cmd: m[4], p };
}
const s8 = b => b > 127 ? b - 256 : b;
const BW_HZ = [125000, 250000, 500000];
// LoRa time on air (µs) and the control period, the same sums as the firmware
function airtimeUs(sf, bw, len) {
  const ts = 2 ** sf * 1e6 / BW_HZ[bw], de = ts > 16000 ? 1 : 0, num = 8 * len - 4 * sf + 44, den = 4 * (sf - 2 * de);
  return 12.25 * ts + (8 + (num > 0 ? Math.ceil(num / den) * 5 : 0)) * ts;
}
const periodMs = (sf, bw) => Math.max(20, Math.floor(airtimeUs(sf, bw, 11) / 1000) + 5);

// ---------- the link ----------
const Link = (() => {
  const L = { ok: false, link: 'none', armed: false, linkUp: false, raw: null, rawT: 0, queue: [], sentT: 0, input: null };
  let inPort = null, outPort = null, access = null;
  const setLink = up => { if (L.ok === up) return; L.ok = up; L.link = up ? 'usb' : 'none'; App.log(up ? 'USB: transmitter connected' : 'USB: transmitter disconnected');
    App.emit({ t: 'link', link: L.link }); if (up) { send(SX.HELLO, []); pushAll(); } else carLink(false); };
  function send(cmd, p) { if (outPort) try { outPort.send(sxEncode(cmd, p)); } catch (e) { App.log('USB: ' + e.message); } }
  function find() {
    if (!access) return;
    const pick = m => [...m.values()].find(p => /horizon long wave/i.test(p.name || '') && p.state !== 'disconnected');
    const i = pick(access.inputs), o = pick(access.outputs);
    if (i !== inPort) { if (inPort) inPort.onmidimessage = null; inPort = i || null; if (inPort) inPort.onmidimessage = e => onMidi(e.data); }
    outPort = o || null;
    setLink(!!(inPort && outPort));
  }
  async function start() {
    if (!navigator.requestMIDIAccess) { App.log('This browser has no USB MIDI: use the Windows app, Chrome or Edge'); return; }
    try { access = await navigator.requestMIDIAccess({ sysex: true }); access.onstatechange = find; find(); }
    catch (e) { App.log('USB MIDI blocked: ' + (e.message || e)); App.flash('Allow MIDI access to reach the transmitter'); }
  }
  // the car's answers
  function carLink(up) { if (L.linkUp === up) return; L.linkUp = up; App.log(up ? 'Radio: car found' : 'Radio: car lost');
    App.emit({ t: 'carlink', up }); if (!up && L.armed) { L.armed = false; App.flash('Link lost: car disarmed'); App.emit({ t: 'disarmed', why: 'link' }); } }
  function onMidi(data) {
    const m = sxDecode(data); if (!m) return; const p = m.p;
    switch (m.cmd) {
      case SX.TELEM: if (p.length < 17) return;
        L.raw = { rssi: s8(p[0]), snr: s8(p[1]) / 4, lq: p[2], status: p[3], asp: s8(p[4]), ro: p[5], bu: p[6], im: p[7], yaw: s8(p[8]) * 4,
          txRssi: s8(p[9]), txSnr: s8(p[10]) / 4, txLq: p[11], sf: p[12], bw: p[13], pw: p[14], per: p[15] | p[16] << 8 };
        L.rawT = performance.now(); carLink(true);
        if (L.armed && (L.raw.status & 0x10)) { L.armed = false; App.flash('Link dropped: arm again'); App.emit({ t: 'disarmed', why: 'rearm' }); }
        App.emit({ t: 'car', ...L.raw });
        break;
      case SX.LINK: if (p.length) carLink(!!p[0]); break;
      case SX.HELLO_REPLY: if (p.length >= 5) { L.fw = p[0]; carLink(!!p[4]); } break;
      case SX.CFG_ACK:
        if (p[3] === 0xFE) { L.sentT = 0; break; }                                    // transmitter busy: resend soon
        if (L.queue.length && L.queue[0][0] === p[0]) L.queue.shift();
        L.sentT = 0;
        if (p[3] === 0xFF) App.flash('The car did not answer a setting change');
        break;
      case SX.RADIO_RESULT:
        if (p[0] === 1) { App.flash('Radio switched: SF' + p[1] + ' · ' + BW_HZ[p[2]] / 1000 + ' kHz · ' + p[3] + ' dBm'); App.log('Radio: switched to SF' + p[1] + ' ' + BW_HZ[p[2]] / 1000 + ' kHz ' + p[3] + ' dBm'); }
        else App.flash('Couldn\'t switch: both ends stayed on the old radio settings');
        App.emit({ t: 'radio', ok: p[0] === 1, sf: p[1], bw: p[2], pw: p[3] });
        break;
      case SX.BIND_RESULT:
        App.emit({ t: 'bind', ok: p[0] === 1, id: p.slice(3, 7).map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase() });
        break;
    }
  }
  // settings: one at a time to the car, newest value of each setting wins
  function queueSet(k, v) {
    const c = CARSET[k]; if (!c) return;
    const val = Math.round(c[1](+v)), id = c[0];
    L.queue = L.queue.filter(q => q[0] !== id);
    L.queue.push([id, val & 0xFF, (val >> 8) & 0xFF]);
  }
  function pushAll() { L.queue = []; for (const k in CARSET) if (App.cfg[k] !== undefined) queueSet(k, App.cfg[k]); }
  L.set = (k, v) => { queueSet(k, v); App.emit({ t: 'cfg' }); };
  L.pushAll = pushAll;
  L.command = o => {
    if (o.t === 'disarm') { if (L.armed) { L.armed = false; App.emit({ t: 'disarmed', why: 'user' }); } }
    else if (o.t === 'arm') {
      if (!L.ok) App.flash('Plug in the transmitter first');
      else if (!L.linkUp) App.flash('No link to the car');
      else if (!App.driving) App.flash('Press Ready first');
      else { L.armed = true; App.emit({ t: 'armed' }); }
    }
    else if (o.t === 'calibrate') L.queue.push([30, 1, 0]);
    else if (o.t === 'radio') send(SX.RADIO, [o.sf, o.bw, o.pw]);
    else if (o.t === 'bind') { if (!L.ok) App.flash('Plug in the transmitter first'); else send(SX.BIND, []); }
    else if (o.t === 'save' || o.t === 'get') App.emit({ t: 'cfg' });
  };
  // 50 Hz: sticks to the car, settings queue, telemetry for the screens
  setInterval(() => {
    const now = performance.now(), I = L.input ? L.input() : { steer: 0, thr: 0 };
    if (L.ok) {
      const arm = L.armed && App.driving, s = Math.round(I.steer * 1000), t = Math.round((App.driving ? I.thr : 0) * 1000);
      send(SX.CONTROL, [arm ? 1 : 0, s & 255, (s >> 8) & 255, t & 255, (t >> 8) & 255, 0]);
      if (L.queue.length && now - L.sentT > 1500) { send(SX.CFG_SET, L.queue[0]); L.sentT = now; }
    }
    if (L.linkUp && now - L.rawT > 1500) carLink(false);
    // Horizon RC telemetry shape, so the same screens read it
    const r = L.raw || {}, live = L.linkUp, ch = v => Math.round(992 + v * 819);
    App.tel = {
      st: L.armed && App.driving ? 1 : live && (r.status & 2) && L.armed ? 2 : 0, md: 0, src: I.src || '', usb: L.ok,
      lnk: live ? 1 : 0, lq: live ? r.lq : 0, lqb: live ? r.txLq : 0, rssi: live ? r.rssi : 0, snr: live ? r.snr : 0,
      age: live ? Math.round(now - L.rawT) : undefined, pr: live && r.per ? Math.round(1000 / r.per) : 0,
      sf: r.sf, bw: r.bw, pw: r.pw, ch: [ch(I.steer), ch(App.driving ? I.thr : 0)],
      asp: live ? r.asp : 0, as: live && Math.abs(r.asp) > 3 ? 1 : 0, ro: live ? r.ro : 0, bu: live ? r.bu : 0, im: live ? r.im : 0, yaw: live ? r.yaw : 0,
      imu: !!(r.status & 4), cal: !!(r.status & 8), imuWhy: r.status >> 5
    };
    if (L.ok || window.HORIZON_DEMO) App.lastTel = now;
  }, 20);
  if (!window.HORIZON_DEMO) start();
  return L;
})();
App.transport = Link;
