// ui.js — the Horizon RC dashboard for Long Wave: state plate, link chips, warning line, link puck with the assist slider,
// throttle ring, full-screen capture card video, recording, and the settings drawer. Also the car profiles (garage).
const SVG = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;

// ---------- cars: each profile keeps its own settings; the active one is App.cfg ----------
const Cars = {
  list: App.store.get('cars', []),
  cur: null,
  save() { App.store.set('cars', this.list); },
  add(c) { const car = Object.assign({}, CAR_DEFAULTS, c); this.list.push(car); this.save(); return car; },
  use(car) { this.cur = car; App.cfg = car; Link.pushAll(); App.emit({ t: 'cfg' }); },
  remove(car) { this.list = this.list.filter(c => c !== car); this.save(); }
};
App.set = (k, v) => { App.cfg[k] = v; Link.set(k, v); Cars.save(); };

// why the car can't find its IMU, in the order of IMU_WHY_* in firmware/common/protocol.h
const IMU_WHY = ['', 'No answer: check power, GND', 'SDA (GP14) stuck low', 'SCL (GP15) stuck low', 'SDA and SCL swapped', 'Unknown chip', 'Found, setup failed'];

const UI = (() => {
  const STATE = ['Disarmed', 'Armed', 'Failsafe'], STATE_KEY = ['disarmed', 'armed', 'failsafe'];
  const pct = v => Math.round(v) + '%', us = v => (v > 0 ? '+' : '') + Math.round(v) + ' µs';
  const IP = Input.P, ip = k => ({ get: () => IP[k], put: v => { IP[k] = v; Input.save(); } });
  const BW = ['125 kHz', '250 kHz', '500 kHz'];
  // ---------- every setting: name, range, units and an info note ----------
  const S = {
    steer: [
      { k: 'steer_trim', name: 'Steering Trim', lo: -200, hi: 200, st: 2, f: us, note: 'Moves the steering centre. Raise it if the car pulls left when you let go, lower it if it pulls right.' },
      { k: 'steer_epl', name: 'End Point Left', lo: 20, hi: 120, st: 1, f: pct, note: 'How far the servo turns at full left. Lower it if the servo strains or buzzes at full lock, raise it for a tighter turn.' },
      { k: 'steer_epr', name: 'End Point Right', lo: 20, hi: 120, st: 1, f: pct, note: 'How far the servo turns at full right. Lower it if the servo strains or buzzes at full lock, raise it for a tighter turn.' },
      { k: 'steer_rev', name: 'Reverse Steering', sw: 1, note: 'Flips the steering direction. Turn it on if the wheels turn the wrong way.' }],
    thr: [
      { k: 'thr_lim', name: 'Throttle Limit', lo: 10, hi: 100, st: 5, f: pct, note: 'Caps how much throttle the car gets. Keep it low while testing range or learning the car. A shortcut changes it while driving.' },
      { k: 'thr_trim', name: 'Throttle Trim', lo: -200, hi: 200, st: 2, f: us, note: 'Moves the throttle neutral point. Adjust it if the car creeps forward or backward with the trigger released.' },
      { k: 'thr_epf', name: 'End Point Forward', lo: 20, hi: 120, st: 1, f: pct, note: 'Signal at full throttle. Lower it to cut top speed at the signal level, raise it if your ESC never reaches full power.' },
      { k: 'thr_epr', name: 'End Point Brake / Reverse', lo: 20, hi: 120, st: 1, f: pct, note: 'Signal at full brake or reverse. Lower it for gentler braking and slower reverse.' },
      { k: 'thr_rev', name: 'Reverse Throttle', sw: 1, note: 'Flips the throttle direction. Turn it on if pulling the throttle makes the car go backwards.' }],
    assist: [
      { k: 'assist', name: 'Assist Strength', lo: 0, hi: 100, st: 5, f: v => v < 1 ? 'Off' : pct(v), note: 'How hard the car corrects slides on its own using the IMU. Higher catches oversteer sooner but feels more filtered; 0 turns it off. Also on the main screen and on a shortcut.' },
      { k: 'asAdv', name: 'Advanced Gains', sw: 1, get: () => App.store.get('asAdv', 0), put: v => App.store.set('asAdv', v), note: 'Shows the assist tuning below. The strength above is enough for most driving.' },
      { k: 'assist_gain', name: 'Gain', lo: 0.1, hi: 3, st: 0.05, f: v => v.toFixed(2) + '×', adv: 1, note: 'How strongly the assist reacts to the car rotating too fast. Raise it if the tail still steps out, lower it if the steering wobbles side to side.' },
      { k: 'assist_lim', name: 'Correction Limit', lo: 5, hi: 100, st: 5, f: pct, adv: 1, note: 'The most steering the assist may add. Raise it to fight bigger slides, lower it so you always keep most of the control.' },
      { k: 'gyro_rev', name: 'Gyro Direction', sw: 1, adv: 1, note: 'Flips the IMU\'s yaw direction. If the assist makes slides worse instead of better, the IMU is mounted the other way: turn this on.' }],
    car: [
      { k: 'wb', name: 'Wheelbase', lo: 40, hi: 600, st: 1, f: v => Math.round(v) + ' mm', note: 'Front axle centre to rear axle centre. With the steering angle it sets how fast the car should turn, which the assist compares with the IMU.' },
      { k: 'track', name: 'Track Width', lo: 30, hi: 500, st: 1, f: v => Math.round(v) + ' mm', note: 'Left wheel centre to right wheel centre. Kept for the grip limit and for force feedback later.' },
      { k: 'max_steer', name: 'Max Steering Angle', lo: 10, hi: 45, st: 1, f: v => Math.round(v) + '°', note: 'How far the front wheels turn at full lock. Measure it roughly; with the wheelbase it sets the turn rate the assist expects.' },
      { k: 'vtop', name: 'Top Speed (Estimate)', lo: 5, hi: 150, st: 1, f: v => Math.round(v) + ' km/h', note: 'Roughly how fast the car goes at full throttle. There is no GPS, so the car estimates its speed from the throttle and this number for the assist.' },
      { k: 'drive', name: 'Drive Layout', seg: ['Rear', 'All-Wheel', 'Front'], note: 'Which wheels are driven. Rear-wheel-drive cars get a stronger assist against oversteer.' },
      { k: 'weight', name: 'Weight', lo: 0, hi: 20000, st: 10, f: v => v < 1 ? 'Not set' : Math.round(v) + ' g', note: 'Optional. Kept for force feedback later.' }],
    radio: [
      { k: 'sf', name: 'Spreading Factor', seg: ['SF7', 'SF8', 'SF9', 'SF10'], base: 7, note: 'Higher SF sends each packet more slowly and more robustly: more range, fewer updates per second and more delay. SF7 is fastest.' },
      { k: 'bw', name: 'Bandwidth', seg: BW, note: 'Narrower bandwidth hears weaker signals (more range) but is slower, like a higher SF. 500 kHz is fastest; 125 kHz reaches furthest.' },
      { k: 'pw', name: 'Power', lo: 2, hi: 17, st: 1, f: v => v + ' dBm · ' + (10 ** (v / 10)).toFixed(v < 10 ? 1 : 0) + ' mW', note: 'Transmit power of both radios. More power, more range and more battery. Many countries allow only about 10 mW (10 dBm) on 433 MHz without a licence.' }],
    rumble: [
      { k: 'rumble', name: 'Xbox Rumble', sw: 1, ...ip('rumble'), note: 'Lets the controller tell you what the car feels.' },
      { k: 'rStr', name: 'Rumble Strength', lo: 0.1, hi: 1, st: 0.05, f: v => pct(v * 100), ...ip('rStr'), note: 'Overall strength of every rumble.' },
      { k: 'rRoad', name: 'Rough Ground', lo: 0, hi: 1, st: 0.05, f: v => v < 0.01 ? 'Off' : pct(v * 100), ...ip('rRoad'), note: 'A light buzz that follows how rough the ground is under the car.' },
      { k: 'rBump', name: 'Bumps', lo: 0, hi: 1, st: 0.05, f: v => v < 0.01 ? 'Off' : pct(v * 100), ...ip('rBump'), note: 'A short knock for each bump and landing.' },
      { k: 'rHit', name: 'Hard Hits', lo: 0, hi: 1, st: 0.05, f: v => v < 0.01 ? 'Off' : pct(v * 100), ...ip('rHit'), note: 'A strong jolt when the car runs into something hard.' },
      { k: 'rLink', name: 'Weak or Lost Link', sw: 1, ...ip('rLink'), note: 'Two pulses when the link drops below 50 %, a long one when it is lost. Turn back when you feel it.' },
      { k: 'rNote', name: 'Notifications', sw: 1, ...ip('rNote'), note: 'A tiny tap with each message on the screen, and when the car arms or disarms.' }],
    feel: [
      { k: 'dead', name: 'Stick Deadzone', lo: 0, hi: 0.3, st: 0.01, f: v => pct(v * 100), ...ip('dead'), note: 'Ignores small movement around the centre of the sticks and the rest of the triggers.' },
      { k: 'kbS', name: 'Keyboard Steering Speed', lo: 1, hi: 20, st: 0.5, f: v => (1 / v).toFixed(2) + ' s to full lock', ...ip('kbS'), note: 'How fast the keyboard steering moves while a key is held. Letting go returns twice as fast.' },
      { k: 'kbT', name: 'Keyboard Throttle Ramp', lo: 1, hi: 20, st: 0.5, f: v => (1 / v).toFixed(2) + ' s to full throttle', ...ip('kbT'), note: 'How fast the keyboard throttle builds up while W is held.' }]
  };
  const ALL = Object.values(S).flat(), ITEM = Object.fromEntries(ALL.map(it => [it.k, it]));
  let TGT = null;                                                    // a car being added: its tiles edit the draft, nothing goes to the radio
  const getV = it => it.get ? it.get() : (TGT || App.cfg)[it.k];
  const putV = (it, v) => { if (TGT) TGT[it.k] = v; else if (it.put) it.put(v); else if (['sf', 'bw', 'pw'].includes(it.k)) { App.cfg[it.k] = v; Cars.save(); } else App.set(it.k, v); };

  const MINUS = SVG('<path d="M5 12h14"/>'), PLUS = SVG('<path d="M5 12h14M12 5v14"/>');
  const IB = '<button class="ib" aria-label="What this does" title="What this does">i</button>';
  const tile = it => {
    const note = it.note ? `<div class="note">${it.note}</div>` : '';
    const a = `data-k="${it.k}"${it.adv ? ' data-adv' : ''}`;
    if (it.seg) return `<div class="set wide" ${a}><label>${it.name}${IB}</label>${note}<div class="seg" role="group" aria-label="${it.name}">${
      it.seg.map((n, i) => `<button data-v="${i + (it.base || 0)}" aria-pressed="false">${n}</button>`).join('')}</div></div>`;
    if (it.sw) return `<div class="set sw-tile" ${a}><label for="s_${it.k}">${it.name}${IB}</label><input class="sw" type="checkbox" id="s_${it.k}">${note}</div>`;
    return `<div class="set" ${a}><label id="l_${it.k}">${it.name}${IB}</label>${note}<output>--</output>
      <div class="step" role="group" aria-labelledby="l_${it.k}"><button data-d="-1" aria-label="Less">${MINUS}</button><i></i><button data-d="1" aria-label="More">${PLUS}</button></div>
      <span class="bar" aria-hidden="true"><b></b></span></div>`;
  };
  const tiles = (keys, head) => (head ? `<h3>${head}</h3>` : '') + (Array.isArray(keys) ? keys.map(k => ITEM[k]) : S[keys]).map(tile).join('');
  const info = (id, name, note) => `<div class="set info"><label>${name}${note ? IB : ''}</label>${note ? `<div class="note">${note}</div>` : ''}<output id="${id}">--</output></div>`;
  const live = (id, name, note) => `<div class="set info"><label>${name}${note ? IB : ''}</label>${note ? `<div class="note">${note}</div>` : ''}<output id="${id}">--</output><span class="lbar" aria-hidden="true"><b id="${id}B"></b></span></div>`;
  const action = (id, name, note, btn, cls) => `<div class="set act"><label>${name}${IB}</label><div class="note">${note}</div><button class="btn small ${cls || ''}" id="${id}">${btn}</button></div>`;
  const radioBox = () => tiles('radio') + `<div class="set wide act"><label>Apply to Car and Transmitter${IB}</label>
      <div class="note">Both ends switch together. If the link doesn't come back within 2 seconds, both go back to the old settings by themselves.</div>
      <div class="radio-now" data-radio-rate>--</div><div class="profnew"><button class="btn small prominent" data-radio-apply>Apply</button></div></div>`;
  const calBox = () => `<div class="set act"><label>Calibrate IMU${IB}</label><div class="note">Zeroes the gyro. Car still and level for 2 seconds. The car also re-zeroes by itself when it sits still.</div><button class="btn small" data-calibrate>Calibrate</button></div>`;

  // tiles work the same in the drawer and on the setup page
  function paintIn(root) {
    root.querySelectorAll('.set[data-k]').forEach(row => {
      const it = ITEM[row.dataset.k]; if (!it) return;
      const v = getV(it);
      if (it.adv) row.hidden = !App.store.get('asAdv', 0);
      if (v === undefined) return;
      if (it.seg) row.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.v === Math.round(v)));
      else if (it.sw) { const c = row.querySelector('input'); c.checked = v > 0.5; row.classList.toggle('on-tile', c.checked); }
      else {
        row.querySelector('output').textContent = it.f(+v);
        row.querySelector('.bar b').style.setProperty('--p', ((v - it.lo) / (it.hi - it.lo) * 100) + '%');
        const [m, p] = row.querySelectorAll('.step button'); m.disabled = v <= it.lo + 1e-9; p.disabled = v >= it.hi - 1e-9;
      }
    });
    root.querySelectorAll('[data-radio-rate]').forEach(el => {
      const c = App.cfg, p = periodMs(c.sf, c.bw), gain = (c.sf - 7) * 2.5 + (2 - c.bw) * 3;
      el.textContent = `About ${Math.round(1000 / p)} updates a second (${p} ms each). ` + (gain <= 0 ? 'Shortest range, lowest delay.'
        : `About ${gain.toFixed(0)} dB more link budget than SF7 / 500 kHz: roughly ${(10 ** (gain / 20)).toFixed(1)}× the open-field range.`) +
        (App.tel.sf ? ` Now running SF${App.tel.sf} · ${BW[App.tel.bw]} · ${App.tel.pw} dBm.` : '');
    });
  }
  const dec = it => (String(it.st).split('.')[1] || '').length;
  function nudge(root, k, d) {
    const it = ITEM[k], cur = +getV(it);
    const v = Math.max(it.lo, Math.min(it.hi, +(cur + d * it.st).toFixed(dec(it))));
    if (v === cur) return false;
    putV(it, v); paintIn(root); return true;
  }
  function wire(root) {
    let holdT = 0;
    const stop = () => { clearTimeout(holdT); holdT = 0; };
    root.addEventListener('pointerdown', e => {
      const b = e.target.closest('.step button'); if (!b || b.disabled) return;
      const k = b.closest('.set').dataset.k, d = +b.dataset.d;
      e.preventDefault(); nudge(root, k, d);
      let n = 0;
      const go = () => { if (!nudge(root, k, d)) return stop(); n++; holdT = setTimeout(go, n > 12 ? 30 : n > 4 ? 60 : 110); };
      holdT = setTimeout(go, 380);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => root.addEventListener(ev, stop));
    root.addEventListener('keydown', e => { const b = e.target.closest('.step button'); if (!b || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault(); nudge(root, b.closest('.set').dataset.k, +b.dataset.d); });
    root.addEventListener('change', e => { const row = e.target.closest('.set[data-k]'); if (!row || e.target.type !== 'checkbox') return;
      putV(ITEM[row.dataset.k], e.target.checked ? 1 : 0); paintIn(root); });
    root.addEventListener('click', e => {
      const ib = e.target.closest('.ib'); if (ib) { ib.closest('.set').classList.toggle('open'); return; }
      const sb = e.target.closest('.seg button'); if (sb) { putV(ITEM[sb.closest('.set').dataset.k], +sb.dataset.v); paintIn(root); return; }
      if (e.target.closest('[data-radio-apply]')) {
        if (!Link.linkUp) { App.flash('Needs a live link to the car, so both ends can switch together'); return; }
        App.flash('Switching… both ends go back if the link doesn\'t return within 2 s'); App.send({ t: 'radio', sf: App.cfg.sf, bw: App.cfg.bw, pw: App.cfg.pw }); return; }
      if (e.target.closest('[data-calibrate]')) {
        if (!Link.linkUp) { App.flash('No link to the car'); return; }
        if (Link.armed) { App.flash('Disarm first'); return; }
        App.send({ t: 'calibrate' }); App.flash('Calibrating: keep the car still and level for 2 s'); }
    });
  }
  App.on(m => { if (m.t === 'radio' && !m.ok) { const t = App.tel; if (t.sf) { App.cfg.sf = t.sf; App.cfg.bw = t.bw; App.cfg.pw = t.pw; Cars.save(); } } });

  // ---------- Controller tab: live input, bindings for keyboard and Xbox, rumble ----------
  const bindTable = () => `<table class="bind" id="bindTable"></table>`;
  function renderBind() {
    const tb = $id('bindTable'); if (!tb) return;
    const A = Input.assign, p = Input.pad();
    tb.innerHTML = `<tr><th scope="col">Action</th><th scope="col">Keyboard</th><th scope="col">Xbox controller${p ? '' : ' (not connected)'}</th></tr>` +
      Input.ACTIONS.map(a => {
        const kw = A && A.id === a.id && A.kind === 'key', pw = A && A.id === a.id && A.kind === 'pad', pi = Input.P.pad[a.id];
        return `<tr><td>${a.label}</td>
        <td>${kw ? '<i>press a key…</i>' : '<b>' + Input.keyName(Input.P.key[a.id]) + '</b>'}<button class="btn tiny" data-ba="${a.id}" data-bk="key">Set</button><button class="btn tiny" data-ba="${a.id}" data-bk="keyclr">Clear</button></td>
        <td>${pw ? '<i>press a button…</i>' : '<b>' + (pi < 0 ? 'None' : Input.PIN[pi]) + '</b>'}<button class="btn tiny" data-ba="${a.id}" data-bk="pad">Set</button><button class="btn tiny" data-ba="${a.id}" data-bk="padclr">Clear</button></td></tr>`; }).join('');
  }
  App.on(m => { if (m.t === 'bind') renderBind(); });
  addEventListener('gamepadconnected', () => { renderBind(); App.flash('Xbox controller connected'); });
  addEventListener('gamepaddisconnected', () => { renderBind(); App.flash('Xbox controller disconnected'); });

  // ---------- drawer tabs ----------
  const ICON = {
    'Driving': '<path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"/><path d="M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM3.5 10.5l6 1.5M20.5 10.5l-6 1.5M12 14.5V21"/>',
    'Controller': '<path d="M7.5 7h9a4.5 4.5 0 0 1 4.4 3.6l1 5a2.6 2.6 0 0 1-4.6 2.1L15.6 16H8.4l-1.7 1.7a2.6 2.6 0 0 1-4.6-2.1l1-5A4.5 4.5 0 0 1 7.5 7z"/><path d="M8 10v3M6.5 11.5h3"/><circle cx="16" cy="10.5" r=".6"/><circle cx="17.5" cy="12.5" r=".6"/>',
    'Assist': '<path d="M12 3l7 3v5.5c0 4.4-3 8-7 9.5-4-1.5-7-5.1-7-9.5V6z"/><path d="M9 12l2 2 4-4"/>',
    'Radio': '<path d="M5 12a7 7 0 0 1 14 0M8 12a4 4 0 0 1 8 0"/><path d="M12 12v9M9 21h6"/>',
    'Car': '<path d="M5 15.5V11l2-4.5h10l2 4.5v4.5"/><path d="M3.5 15.5h17v2.5h-17z"/><circle cx="7.5" cy="18.5" r="1.5"/><circle cx="16.5" cy="18.5" r="1.5"/><path d="M5 11h14"/>',
    'Alerts': '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    'Display': '<rect x="3" y="4.5" width="18" height="12" rx="2.5"/><path d="M9 20h6M12 16.5V20"/>',
    'Recording': '<path d="M3 17l5-6 4 3.5L17 7l4 4"/><path d="M3 21h18"/>',
    'About': '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>'
  };
  const TABS = [
    { name: 'Driving', html: () => tiles('steer', 'Steering') + tiles('thr', 'Throttle') },
    { name: 'Controller', html: () =>
        `<div class="set wide howto"><label id="ctlState">--</label><div class="note">Keyboard or Xbox controller (USB or Bluetooth). Whichever you touch drives; the keyboard wins while you use it.</div></div>` +
        '<h3>Sent to the car</h3>' + live('lvSteer', 'Steering', 'What goes to the car, before trim and end points.') + live('lvThr', 'Throttle and Brake', 'Before the throttle limit. Zero until you press Ready and arm.') +
        `<div class="set wide act"><label>Controller Test${IB}</label><div class="note">Press buttons and move the sticks: what the app sees lights up here.</div>
         <div class="chips" id="xtBtns">${Input.PIN.slice(0, 16).map((n, i) => `<span data-b="${i}">${n}</span>`).join('')}</div>
         <div class="xtaxes">${['Left X', 'Left Y', 'Right X', 'Right Y'].map((n, i) => `<div><span>${n}</span><span class="lbar"><b id="xa${i}"></b></span></div>`).join('')}</div></div>` +
        '<h3>Controls and shortcuts</h3>' +
        `<div class="set wide act"><label>Mapping${IB}</label><div class="note">Set, then press the key or the controller button. Keyboard and Xbox are kept apart. Arming needs a 1 s hold with the throttle released; disarming is instant.</div>
         ${bindTable()}<div class="profnew"><button class="btn small" id="bBindReset">Back to Default Mapping</button></div></div>` +
        tiles('feel', 'Feel') + tiles('rumble', 'Xbox rumble') +
        `<div class="set act"><label>Test Rumble${IB}</label><div class="note">One rough-ground buzz, a bump and a hard hit.</div><button class="btn small" id="bRumbleTest">Test</button></div>` },
    { name: 'Assist', html: () => tiles('assist') + '<h3>Sensor check</h3>' +
        live('scYaw', 'Yaw Rate', 'How fast the car is rotating, from the IMU.') + live('scAs', 'Assist Correction', 'Steering the assist is adding right now.') +
        live('scRough', 'Road Roughness', 'Bumps the car feels.') + info('scImu', 'IMU', 'Reported by the car, which looks again twice a second while disarmed. SDA is GP14 and SCL is GP15.') + calBox() },
    { name: 'Radio', html: () => radioBox() + '<h3>Signal</h3>' + info('iSig', 'At the Car', 'RSSI and SNR of the transmitter, as the car hears it.') + info('iSigTx', 'At the Transmitter', 'The car\'s replies, as the transmitter hears them.') +
        info('iRate', 'Link', 'Control packets per second, and how many arrive.') },
    { name: 'Car', html: () => `<div class="set wide act"><label for="carName">Name${IB}</label><div class="note">What the car is called in the garage.</div><div class="profnew"><input class="txt" id="carName" maxlength="30" autocomplete="off"></div></div>` +
        tiles('car') + calBox() +
        `<div class="set act"><label>Pair Again${IB}</label><div class="note">Switch the car on within 15 seconds after pressing. The car then answers only this transmitter.</div><button class="btn small" id="bPair">Pair</button></div>
         <div class="set act"><label>Delete This Car${IB}</label><div class="note">Removes the profile from this computer. The car keeps its own settings.</div><button class="btn small danger" id="bDelCar">Delete</button></div>` },
    { name: 'Alerts', html: () => `<div class="set wide act"><label>Connection Log</label><pre class="logbox" id="logBox">Nothing yet</pre><div class="profnew"><button class="btn small" id="bLogCopy">Copy Log</button></div></div>` +
        info('iUsb', 'Transmitter', 'Found by its USB name, Horizon Long Wave TX.') + info('iCar', 'Car', 'Arming and failsafe state, from the car.') },
    { name: 'Display', html: () =>
        `<div class="set sw-tile wide"><label for="camSel">Capture Card${IB}</label><select class="cam" id="camSel"></select><div class="note">The USB capture card that brings in the car's camera: EasyCap or AV-to-HDMI. Found by itself when plugged in, and remembered.</div></div>` +
        `<div class="set sw-tile"><label for="fillSw">Fill the Screen${IB}</label><input class="sw" type="checkbox" id="fillSw"><div class="note">Crops the edges instead of showing black bars.</div></div>` },
    { name: 'Recording', html: () =>
        `<div class="set wide graph"><div class="graph-head"><label>Last 60 Seconds</label><div class="legend"><i class="c1"></i>Steering<i class="c2"></i>Throttle<i class="c3"></i>Assist<i class="c4"></i>Yaw</div></div>
         <canvas id="recGraph" height="170"></canvas></div>` +
        info('rcTime', 'Recorded') + info('rcLq', 'Lowest Link Quality', 'Worst moment this session.') + info('rcAge', 'Slowest Data', 'Oldest the newest message from the car got, this session.') +
        `<div class="set wide act"><label id="rcState">Recording Data</label><div class="note">Every telemetry message is kept, up to 3 hours, until you close the app. Video is recorded with the round button at the top (R).</div>
         <div class="profnew"><button class="btn small" id="bRecPause">Pause</button><button class="btn small prominent" id="bRecCsv">Save as CSV</button><button class="btn small danger" id="bRecClear">Clear</button></div></div>` },
    { name: 'About', html: () => info('abApp', 'This App') + info('abFw', 'Transmitter Firmware', 'Reported by the transmitter when it connects.') +
        `<div class="set wide act"><label>Downloads</label><div class="note">The Windows app and both firmwares: github.com/Phurinmark/horizon-longwave/releases</div></div>` }
  ];
  const body = $id('setBody'), tabsEl = $id('setTabs'), drawer = $id('drawer');
  tabsEl.innerHTML = '<span class="thumb" aria-hidden="true"></span>' + TABS.map((t, i) =>
    `<button role="tab" id="tab${i}" aria-controls="page${i}" aria-selected="false">${SVG(ICON[t.name])}<span>${t.name}</span></button>`).join('');
  body.innerHTML = TABS.map((t, i) => `<div class="page" id="page${i}" role="tabpanel" aria-labelledby="tab${i}" hidden>${t.html()}</div>`).join('');
  wire(body);
  let tab = Math.min(App.store.get('setTab', 0), TABS.length - 1);
  function showTab(i) {
    tab = i; App.store.set('setTab', i);
    tabsEl.querySelectorAll('[role=tab]').forEach((b, j) => { b.setAttribute('aria-selected', j === i); b.tabIndex = j === i ? 0 : -1; });
    body.querySelectorAll('.page').forEach((p, j) => { p.hidden = j !== i; });
    const b = $id('tab' + i), th = tabsEl.querySelector('.thumb');
    th.style.width = b.offsetWidth + 'px'; th.style.transform = `translateX(${b.offsetLeft}px)`;
    b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); body.scrollTop = 0;
    if (TABS[i].name === 'Car') $id('carName').value = Cars.cur ? Cars.cur.name : '';
  }
  tabsEl.addEventListener('click', e => { const b = e.target.closest('[role=tab]'); if (b) showTab(+b.id.slice(3)); });
  tabsEl.addEventListener('keydown', e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); showTab((tab + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length); $id('tab' + tab).focus(); } });
  const setOpen = (o, name) => {
    if (name) tab = TABS.findIndex(t => t.name === name);
    if (o) { const r = $id('bSet').getBoundingClientRect(), w = drawer.offsetWidth, h = drawer.offsetHeight;
      drawer.style.setProperty('--ox', (r.left + r.width / 2 - (innerWidth - w) / 2) + 'px'); drawer.style.setProperty('--oy', (r.top + r.height / 2 - (innerHeight - h) / 2) + 'px'); }
    drawer.hidden = !o; $id('scrim').hidden = !o; $id('bSet').setAttribute('aria-expanded', o);
    if (o) { paintIn(body); renderBind(); requestAnimationFrame(() => showTab(tab)); }
  };
  $id('scrim').onclick = () => setOpen(false);
  $id('bSet').onclick = () => setOpen(drawer.hidden);
  $id('bClose').onclick = $id('bSave').onclick = () => setOpen(false);
  addEventListener('resize', () => { if (!drawer.hidden) showTab(tab); });
  let resetArm = 0;
  $id('bReset').onclick = () => {
    const b = $id('bReset');
    if (!resetArm) { b.textContent = 'Tap Again to Reset'; b.classList.add('confirm'); resetArm = setTimeout(() => { resetArm = 0; b.textContent = 'Reset to Defaults'; b.classList.remove('confirm'); }, 3000); return; }
    clearTimeout(resetArm); resetArm = 0; b.textContent = 'Reset to Defaults'; b.classList.remove('confirm');
    // driving, assist and radio-free settings only: the car's size and the radio stay
    ['steer_trim', 'steer_epl', 'steer_epr', 'steer_rev', 'thr_trim', 'thr_epf', 'thr_epr', 'thr_rev', 'thr_lim', 'assist', 'assist_gain', 'assist_lim', 'gyro_rev'].forEach(k => App.set(k, CAR_DEFAULTS[k]));
    paintIn(body); App.flash('Driving and assist settings back to defaults');
  };
  $id('bBindReset').onclick = () => { Input.reset(); App.flash('Default mapping restored'); };
  $id('bindTable').addEventListener('click', e => { const x = e.target.closest('button'); if (!x) return; const k = x.dataset.bk, id = x.dataset.ba;
    if (k === 'key' || k === 'pad') Input.startAssign(id, k); else Input.clear(id, k === 'keyclr' ? 'key' : 'pad'); });
  $id('bRumbleTest').onclick = () => { if (!Input.pad()) { App.flash('Connect the Xbox controller first'); return; }
    Input.rumble(400, 0.15, 0.5); setTimeout(() => Input.rumble(90, 0.6, 1), 600); setTimeout(() => Input.rumble(220, 1, 0.6), 1000); };
  $id('carName').addEventListener('input', e => { const n = e.target.value.trim(); if (n && Cars.cur) { Cars.cur.name = n; Cars.save(); App.emit({ t: 'cfg' }); } });
  $id('bPair').onclick = () => { App.send({ t: 'bind' }); App.flash('Pairing: switch the car on now if it isn\'t'); };
  App.on(m => { if (m.t !== 'bind') return; if (m.ok === undefined) return;
    if (m.ok && Cars.cur) { Cars.cur.paired = 1; Cars.cur.carId = m.id; Cars.save(); App.flash('Paired with car ' + m.id); Link.pushAll(); } else if (!m.ok) App.flash('No answer: power the car on and press Pair again'); });
  let delArm = 0;
  $id('bDelCar').onclick = () => { const b = $id('bDelCar');
    if (!delArm) { b.textContent = 'Tap Again to Delete'; delArm = setTimeout(() => { delArm = 0; b.textContent = 'Delete'; }, 3000); return; }
    clearTimeout(delArm); delArm = 0; b.textContent = 'Delete'; setOpen(false); Cars.remove(Cars.cur); window.Front && Front.garage(); };

  // ---------- full screen, keys ----------
  const full = () => { document.body.classList.toggle('full'); if (document.body.classList.contains('full') && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {}); };
  $id('bFull').onclick = full;
  $id('stage').addEventListener('dblclick', full);
  addEventListener('keydown', e => {
    if (!App.driving || e.target.closest('input,select,textarea')) return;
    if (e.code === 'KeyF') full();
    if (e.code === 'KeyS' && !Object.values(Input.P.key).includes('KeyS')) setOpen(drawer.hidden);
    if (e.key === 'Escape') { if (!drawer.hidden) setOpen(false); else document.body.classList.remove('full'); }
  });
  $id('bGarage').onclick = () => { if (Link.armed) App.send({ t: 'disarm' }); setOpen(false); Front.setupPage(Cars.cur); };

  // ---------- video from the capture card (Horizon RC: EasyCap and AV-to-HDMI cards work without setup) ----------
  let stream = null, rec = null, chunks = [];
  const BUILT_IN = /front|back|rear|facing|integrated|built-in|facetime|webcam|camera2|ir camera|hd user facing/i;
  const setNote = t => { $id('novideo').querySelector('p').textContent = t; };
  async function listCams(askFirst) {
    let devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
    if (askFirst && devs.length && !devs.some(d => d.label)) {
      const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }); s.getTracks().forEach(t => t.stop());
      devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
    }
    const sel = $id('camSel'); sel.innerHTML = '<option value="">None</option>';
    devs.forEach((d, i) => { const o = document.createElement('option'); o.value = d.deviceId; o.textContent = d.label || 'Camera ' + (i + 1); sel.appendChild(o); });
    return devs;
  }
  if (NATIVE) {                                                      // iPad app: Swift draws the video behind the page, which turns see-through (front.css)
    document.body.classList.add('native');
    NATIVE.cams = list => { const sel = $id('camSel'), saved = App.store.get('cam', ''); sel.innerHTML = '<option value="">Automatic</option><option value="none">None</option>';
      list.forEach(c => { const o = document.createElement('option'); o.value = c.id; o.textContent = c.label; sel.appendChild(o); }); sel.value = saved; };
    NATIVE.camState = (on, text) => { document.body.classList.toggle('hasvid', on); $id('novideo').hidden = on; if (on) App.log('Video: ' + text); else setNote(text); };
    NATIVE.recState = (on, kept) => { const b = $id('bRec'); b.classList.toggle('on', on); b.setAttribute('aria-label', on ? 'Stop recording' : 'Record');
      App.flash(on ? 'Recording video' : kept ? 'Video saved in the Files app, under Horizon Long Wave' : 'The video could not be saved'); };
  }
  async function startCam(manual) {
    if (NATIVE) { NATIVE.post({ cam: App.store.get('cam', '') }); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { setNote('No video support here'); return; }
    let devs;
    try { devs = await listCams(true); } catch (e) { setNote('No capture card found: plug it in, then choose it in Settings → Display'); return; }
    const saved = App.store.get('cam', '');
    const pick = devs.find(d => d.deviceId && d.deviceId === saved)
      || devs.find(d => /usb|uvc|capture|video|ms210|macrosilicon|hdmi|av to|easycap|stk1160|utv007|em28/i.test(d.label) && !BUILT_IN.test(d.label))
      || (manual ? null : devs.find(d => d.label && !BUILT_IN.test(d.label)));
    if (!pick) { setNote(devs.length ? 'No capture card found: plug it in, or choose it in Settings → Display' : 'No capture card found: plug it in'); return; }
    $id('camSel').value = pick.deviceId;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: pick.deviceId ? { deviceId: { exact: pick.deviceId } } : true, audio: false });
      $id('vid').srcObject = stream; $id('novideo').hidden = true; document.body.classList.add('hasvid'); App.log('Video: ' + (pick.label || 'capture card'));
      stream.getVideoTracks()[0].addEventListener('ended', () => { stream = null; $id('novideo').hidden = false; document.body.classList.remove('hasvid'); setNote('Capture card unplugged'); });
    } catch (e) { setNote('Could not open ' + (pick.label || 'the capture card') + ': unplug it and plug it back in'); }
  }
  $id('camSel').onchange = e => {
    App.store.set('cam', e.target.value);
    if (NATIVE) { startCam(); return; }
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
    if (!e.target.value) { $id('vid').srcObject = null; $id('novideo').hidden = false; document.body.classList.remove('hasvid'); setNote('No video'); return; }
    startCam(true);
  };
  $id('bCam').onclick = () => { showTab(TABS.findIndex(t => t.name === 'Display')); setOpen(true); startCam(); };
  navigator.mediaDevices && navigator.mediaDevices.addEventListener && navigator.mediaDevices.addEventListener('devicechange', () => { if (!stream) startCam(); });
  if (NATIVE || navigator.standalone === undefined) startCam();   // iPhone/iPad in Safari: no camera prompt at launch, only from Choose Capture Card
  const fillSw = $id('fillSw');
  const applyFill = on => { if (NATIVE) NATIVE.post({ fill: on }); document.body.classList.toggle('fit', !on); fillSw.checked = on; fillSw.closest('.set').classList.toggle('on-tile', on); };
  applyFill(App.store.get('fill', true));
  fillSw.onchange = () => { App.store.set('fill', fillSw.checked); applyFill(fillSw.checked); };
  $id('bRec').onclick = () => {
    if (NATIVE) { NATIVE.post({ rec: 1 }); return; }
    const b = $id('bRec');
    if (rec) { rec.stop(); return; }
    if (!stream || typeof MediaRecorder === 'undefined') { App.flash('No video to record'); return; }
    rec = new MediaRecorder(stream); chunks = [];
    rec.ondataavailable = e => chunks.push(e.data);
    rec.onstop = () => {
      App.saveFile('horizon-longwave-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + (rec.mimeType.includes('mp4') ? '.mp4' : '.webm'), new Blob(chunks, { type: rec.mimeType }));
      rec = null; b.classList.remove('on'); b.setAttribute('aria-label', 'Record'); App.flash('Video saved');
    };
    rec.start(1000); b.classList.add('on'); b.setAttribute('aria-label', 'Stop recording'); App.flash('Recording video');
  };

  // ---------- data recording: every telemetry message, saved as CSV on request ----------
  const REC = [], REC_MAX = 3 * 3600 * 10, COLS = ['time_s', 'state', 'steer', 'throttle', 'link_pct', 'rssi_dbm', 'snr_db', 'car_hears_pct', 'assist_pct', 'yaw_dps', 'rough', 'bump', 'impact', 'sf', 'bw', 'power_dbm', 'age_ms'];
  let recOn = true, rec0 = 0, recLq = null, recAge = 0, lastRaw = null;
  App.on(m => {
    if (m.t !== 'car' || !recOn || m === lastRaw) return; lastRaw = m;
    const now = performance.now() / 1000; if (!rec0) rec0 = now;
    const t = App.tel, ch = i => Math.max(-1, Math.min(1, ((t.ch || [])[i] - 992) / 819 || 0));
    REC.push([now - rec0, t.st, ch(0), ch(1), m.lq, m.rssi, m.snr, m.txLq, m.asp, m.yaw, m.ro, m.bu, m.im, m.sf, BW[m.bw], m.pw, 0]); if (REC.length > REC_MAX) REC.shift();
    recLq = recLq === null ? m.lq : Math.min(recLq, m.lq);
  });
  $id('bRecPause').onclick = () => { recOn = !recOn; $id('bRecPause').textContent = recOn ? 'Pause' : 'Resume'; $id('rcState').textContent = recOn ? 'Recording Data' : 'Paused'; };
  $id('bRecClear').onclick = () => { REC.length = 0; rec0 = 0; recLq = null; recAge = 0; App.flash('Recording cleared'); };
  $id('bRecCsv').onclick = () => {
    if (!REC.length) { App.flash('Nothing recorded yet'); return; }
    const f = v => typeof v === 'number' ? +v.toFixed(4) : (v ?? '');
    App.saveFile('horizon-longwave-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.csv', COLS.join(',') + '\n' + REC.map(r => r.map(f).join(',')).join('\n'), 'text/csv');
  };
  function drawGraph() {
    const c = $id('recGraph'), d = devicePixelRatio || 1, W = c.clientWidth, H = 170; if (!W) return;
    if (c.width !== W * d) { c.width = W * d; c.height = H * d; }
    const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,.1)'; g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
    if (!REC.length) { g.fillStyle = 'rgba(235,235,245,.5)'; g.font = '500 14px -apple-system, system-ui'; g.textAlign = 'center'; g.fillText('Waiting for data', W / 2, H / 2 - 8); return; }
    const tEnd = REC[REC.length - 1][0];
    for (const [col, color, sc] of [[2, '#0a84ff', v => v], [3, '#30d158', v => v], [8, '#ff9f0a', v => v / 100], [9, '#bf5af2', v => v / 360]]) {
      g.strokeStyle = color; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath(); let pen = false;
      for (let i = REC.length - 1; i >= 0; i--) { const r = REC[i], x = W - (tEnd - r[0]) / 60 * W; if (x < -4) break;
        const y = H / 2 - Math.max(-1, Math.min(1, sc(+r[col]))) * (H / 2 - 6); pen ? g.lineTo(x, y) : g.moveTo(x, y); pen = true; }
      g.stroke();
    }
  }

  // ---------- connection log ----------
  const showLog = () => { const b = $id('logBox'); if (b) b.textContent = App.logs.length ? App.logs.slice(-12).join('\n') : 'Nothing yet'; };
  App.on(m => { if (m.t === 'log' && !drawer.hidden) showLog(); });
  $id('bLogCopy').onclick = () => { (navigator.clipboard ? navigator.clipboard.writeText(App.logs.join('\n') || 'Nothing yet') : Promise.reject()).then(() => App.flash('Log copied'), () => App.flash('Copy failed')); };
  App.on(m => { if (m.t === 'link') App.flash(m.link === 'usb' ? 'Transmitter connected' : 'Transmitter not connected'); });

  // ---------- main screen: assist slider ----------
  const asS = $id('asSlide');
  asS.addEventListener('input', () => { App.set('assist', +asS.value); $id('asVal').textContent = +asS.value ? asS.value + '%' : 'Off'; });

  // ---------- live readings ----------
  const set = (id, v) => { const el = $id(id); if (el && el.textContent !== String(v)) el.textContent = v; };
  const level = (id, cls) => { const el = $id(id).closest('.st'); el.classList.toggle('warn', cls === 'warn'); el.classList.toggle('bad', cls === 'bad'); };
  const ch = (t, i) => t.ch ? Math.max(-1, Math.min(1, (t.ch[i] - 992) / 819)) : 0;
  function liveBar(id, v, txt) { set(id, txt); const b = $id(id + 'B'); if (!b) return; v = Math.max(-1, Math.min(1, v || 0));
    b.style.left = (v < 0 ? 50 + v * 50 : 50) + '%'; b.style.width = Math.abs(v) * 50 + '%'; b.classList.toggle('neg', v < -0.02); }
  function warnings(t) {
    if (!Link.ok) return { red: true, list: ['Transmitter not connected: plug it in by USB'] };
    const w = []; let red = false;
    if (!t.lnk) { w.push(Cars.cur && !Cars.cur.paired ? 'No link to the car: pair it in Settings → Car' : 'No link to the car'); red = true; }
    else {
      if (t.lq < 50) w.push('Weak link, ' + t.lq + '%: turn back');
      if (!t.imu) w.push('Car IMU not found: no steering assist');
      if (!Link.armed && Link.raw && (Link.raw.status & 0x10)) w.push('Link came back: arm again to drive');
    }
    return { red, list: w };
  }
  let prevState = '', minAge = 0;
  const target = { thr: 0, steer: 0 }, shown = { thr: 0, steer: 0 };
  function tick() {
    if (!App.driving) return;
    const t = App.tel, fresh = Link.ok;
    const st = fresh ? STATE_KEY[t.st] : 'none';
    if (st !== document.body.dataset.state) { const pl = $id('plate'); pl.classList.remove('pop'); void pl.offsetWidth; if (prevState) pl.classList.add('pop'); prevState = st; }
    document.body.dataset.state = st;
    set('plateText', !fresh ? 'No Transmitter' : !t.lnk ? 'No Link' : STATE[t.st]);
    set('cMode', t.src || '--');
    const lq = t.lnk ? t.lq : 0;
    $id('cLink').className = 'meta-item ' + (!t.lnk ? 'bad' : lq < 50 ? 'warn' : 'ok');
    $id('cLink').querySelectorAll('.lq i').forEach((b, i) => b.classList.toggle('on', lq >= [10, 30, 50, 70, 90][i]));
    set('cLinkText', t.lnk ? t.lq + '%' : 'No Link');
    set('cRadioText', t.sf ? 'SF' + t.sf + ' · ' + BW[t.bw].replace(' kHz', '') : '--');
    const as = +App.cfg.assist || 0; set('cAssistText', as ? as + '%' : 'Off');
    if (document.activeElement !== asS) { asS.value = as; set('asVal', as ? as + '%' : 'Off'); }
    const asp = t.lnk ? t.asp / 100 : 0, ab = $id('asAct'); ab.style.left = (asp < 0 ? 50 + asp * 50 : 50) + '%'; ab.style.width = Math.abs(asp) * 50 + '%';
    const w = warnings(t);
    if (performance.now() < App.flashUntil) w.list.unshift(App.flashText);
    const wl = $id('warn'); wl.hidden = !w.list.length; wl.className = 'banner glass drive-ui' + (w.red ? ' red' : ''); set('warn', w.list.join('   ·   '));
    set('rLq', t.lnk ? t.lq : '--'); level('rLq', t.lnk && t.lq < 50 ? 'warn' : fresh && !t.lnk ? 'bad' : '');
    set('rRssi', t.lnk ? t.rssi : '--');
    set('rLqb', t.lnk ? t.lqb : '--'); level('rLqb', t.lnk && t.lqb < 50 ? 'warn' : '');
    set('rSnr', t.lnk ? t.snr.toFixed(1) : '--');
    set('rYaw', t.lnk ? Math.round(t.yaw) : '--');
    set('rRough', t.lnk ? Math.round(t.ro / 2.55) : '--');
    set('rAge', t.age !== undefined ? Math.min(9999, t.age) : '--'); level('rAge', t.age > 250 ? 'warn' : '');
    if (t.age !== undefined) recAge = Math.max(recAge, t.age);
    set('rHz', t.pr || '--');
    target.thr = ch(t, 1); target.steer = ch(t, 0);
    if (!drawer.hidden) panelTick(t, fresh);
  }
  function panelTick(t, fresh) {
    const name = TABS[tab].name;
    if (name === 'Controller') {
      const p = Input.pad();
      set('ctlState', 'Driving with: ' + (t.src || 'Keyboard') + (p ? ' · Xbox controller connected' : ' · no Xbox controller'));
      const s = ch(t, 0), th = ch(t, 1);
      liveBar('lvSteer', s, Math.abs(s) < 0.02 ? 'Centre' : Math.round(Math.abs(s) * 100) + '% ' + (s < 0 ? 'Left' : 'Right'));
      liveBar('lvThr', th, Math.abs(th) < 0.02 ? 'Neutral' : Math.round(Math.abs(th) * 100) + '% ' + (th < 0 ? 'Brake' : 'Throttle'));
      $id('xtBtns').querySelectorAll('span').forEach(x => x.classList.toggle('on', !!(p && p.buttons[+x.dataset.b] && p.buttons[+x.dataset.b].value > 0.5)));
      [0, 1, 2, 3].forEach(i => { const b = $id('xa' + i), v = p ? p.axes[i] || 0 : 0; b.style.left = (v < 0 ? 50 + v * 50 : 50) + '%'; b.style.width = Math.abs(v) * 50 + '%'; });
    } else if (name === 'Assist') {
      liveBar('scYaw', t.lnk ? t.yaw / 360 : 0, t.lnk ? Math.round(t.yaw) + ' °/s' : '--');
      liveBar('scAs', t.lnk ? t.asp / 100 : 0, t.lnk ? (t.asp > 0 ? '+' : '') + t.asp + '%' : '--');
      liveBar('scRough', t.lnk ? t.ro / 255 : 0, t.lnk ? Math.round(t.ro / 2.55) + '%' : '--');
      set('scImu', !t.lnk ? 'No link' : t.imu ? (t.cal ? 'Calibrating…' : 'OK') : IMU_WHY[t.imuWhy] || 'Not found');
    } else if (name === 'Radio') {
      const r = Link.raw || {};
      set('iSig', t.lnk ? r.rssi + ' dBm · ' + r.snr + ' dB · ' + t.lq + '%' : 'No link');
      set('iSigTx', t.lnk ? r.txRssi + ' dBm · ' + r.txSnr + ' dB · ' + r.txLq + '%' : 'No link');
      set('iRate', t.lnk ? t.pr + ' Hz · ' + BW[t.bw] + ' · SF' + t.sf + ' · ' + t.pw + ' dBm' : '--');
      paintIn($id('page' + tab));
    } else if (name === 'Alerts') {
      showLog(); set('iUsb', Link.ok ? 'Connected' : 'Not connected'); set('iCar', !t.lnk ? 'No link' : STATE[t.st]);
    } else if (name === 'Recording') {
      const sec = REC.length ? REC[REC.length - 1][0] : 0;
      set('rcTime', Math.floor(sec / 60) + ' min ' + String(Math.floor(sec % 60)).padStart(2, '0') + ' s');
      set('rcLq', recLq === null ? '--' : recLq + '%'); set('rcAge', recAge ? recAge + ' ms' : '--'); drawGraph();
    } else if (name === 'About') {
      set('abApp', 'Version ' + (window.HORIZON_VERSION || 'dev')); set('abFw', Link.ok ? (Link.fw ? '1.' + (Link.fw - 1) : 'Connected') : 'Not connected');
    }
  }
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  function frame() {
    const k = still.matches ? 1 : 0.25;
    for (const n of ['thr', 'steer']) shown[n] += (target[n] - shown[n]) * k;
    if (App.driving) {
      set('spd', Link.ok ? Math.round(shown.thr * 100) : '--');
      const arc = $id('arc'); arc.style.strokeDashoffset = 100 - Math.max(0, shown.thr) * 100; arc.classList.toggle('hot', shown.thr > 0.85);
      const tr = $id('thrRing'); tr.style.strokeDashoffset = 100 - Math.max(0, -shown.thr) * 100; tr.classList.add('brake');   // inner ring: brake
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  setInterval(tick, 100);
  return { draft(o) { TGT = o; }, tiles, wire, paintIn, info, radioBox, calBox, setOpen, S };
})();
