// input.js — keyboard and Xbox controller (browser Gamepad API), bindings for driving and shortcuts, Xbox rumble.
// Bindings are kept separately for the keyboard and the Xbox controller. Feeds Link.input (core.js) 50 times a second.
const Input = (() => {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // Xbox controller in the standard Gamepad layout: buttons 0..15, then the stick directions
  const PIN = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'Left stick click', 'Right stick click', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right',
    'Left stick left', 'Left stick right', 'Left stick up', 'Left stick down', 'Right stick left', 'Right stick right', 'Right stick up', 'Right stick down'];
  const NONE = -1;
  const ACTIONS = [
    { id: 'steerL', label: 'Steer left', drive: 1, key: 'KeyA', pad: 16 },
    { id: 'steerR', label: 'Steer right', drive: 1, key: 'KeyD', pad: 17 },
    { id: 'thr', label: 'Throttle', drive: 1, key: 'KeyW', pad: 7 },
    { id: 'brk', label: 'Brake / reverse', drive: 1, key: 'KeyS', pad: 6 },
    { id: 'arm', label: 'Arm (hold 1 s) / disarm', key: 'Space', pad: 9 },
    { id: 'asUp', label: 'Assist stronger', key: 'KeyE', pad: 12 },
    { id: 'asDn', label: 'Assist weaker', key: 'KeyQ', pad: 13 },
    { id: 'limUp', label: 'Throttle limit up', key: 'Equal', pad: 15 },
    { id: 'limDn', label: 'Throttle limit down', key: 'Minus', pad: 14 },
    { id: 'trL', label: 'Steering trim left', key: 'BracketLeft', pad: NONE },
    { id: 'trR', label: 'Steering trim right', key: 'BracketRight', pad: NONE },
    { id: 'rec', label: 'Record video', key: 'KeyR', pad: 8 },
    { id: 'kill', label: 'Disarm now', key: 'KeyX', pad: 1 }];
  const P = Object.assign({ key: {}, pad: {}, dead: 0.08, kbS: 6, kbT: 5, rumble: 1, rStr: 0.7, rRoad: 0.5, rBump: 1, rHit: 1, rLink: 1, rNote: 1 }, App.store.get('input', {}));
  ACTIONS.forEach(a => { if (!(a.id in P.key)) P.key[a.id] = a.key; if (!(a.id in P.pad)) P.pad[a.id] = a.pad; });
  const save = () => App.store.set('input', P);

  const pad = () => [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(p => p && p.connected) || null;
  const padVal = (p, i) => {
    if (!p || i < 0) return 0;
    if (i < 16) { const b = p.buttons[i]; return b ? b.value : 0; }
    const ax = [0, 0, 1, 1, 2, 2, 3, 3][i - 16], sg = [-1, 1, -1, 1, -1, 1, -1, 1][i - 16];
    const v = (p.axes[ax] || 0) * sg; return v > P.dead ? (v - P.dead) / (1 - P.dead) : 0;
  };
  const keys = new Set();
  const typing = e => /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox';
  let assign = null;                                                   // { id, kind: 'key' | 'pad' }
  const keyName = c => !c ? 'None' : c.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Arrow/, '').replace('BracketLeft', '[').replace('BracketRight', ']')
    .replace('Equal', '=').replace('Minus', '-');
  const actOfKey = c => ACTIONS.find(a => P.key[a.id] === c);

  addEventListener('keydown', e => {
    if (typing(e)) return;
    if (assign && assign.kind === 'key') {
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.code !== 'Escape') { const o = actOfKey(e.code); if (o && o.id !== assign.id) { P.key[o.id] = ''; App.flash(keyName(e.code) + ' moved from ' + o.label); } P.key[assign.id] = e.code; save(); }
      assign = null; App.emit({ t: 'bind' }); return;
    }
    if (!App.driving) return;
    const a = actOfKey(e.code);
    if (a) { e.preventDefault(); e.stopImmediatePropagation(); keys.add(e.code); if (!e.repeat && !a.drive) press(a.id, true); }
  }, true);
  addEventListener('keyup', e => { keys.delete(e.code); const a = actOfKey(e.code); if (a && !a.drive) press(a.id, false); });
  addEventListener('blur', () => keys.clear());

  // ---------- shortcuts ----------
  let armHold = 0;
  const held = {};
  const bump = (k, d, lo, hi) => { const v = clamp(Math.round((+App.cfg[k] || 0) + d), lo, hi); App.set(k, v); App.flash(STEPNAME[k] + ' ' + v + (k === 'steer_trim' ? ' µs' : ' %')); };
  const STEPNAME = { assist: 'Assist', thr_lim: 'Throttle limit', steer_trim: 'Steering trim' };
  function press(id, down) {
    held[id] = down;
    if (!down) { if (id === 'arm') armHold = 0; return; }
    if (id === 'arm') { if (Link.armed) App.send({ t: 'disarm' }); else armHold = performance.now(); }
    else if (id === 'kill') App.send({ t: 'disarm' });
    else if (id === 'asUp') bump('assist', 10, 0, 100);
    else if (id === 'asDn') bump('assist', -10, 0, 100);
    else if (id === 'limUp') bump('thr_lim', 10, 10, 100);
    else if (id === 'limDn') bump('thr_lim', -10, 10, 100);
    else if (id === 'trL') bump('steer_trim', -2, -200, 200);
    else if (id === 'trR') bump('steer_trim', 2, -200, 200);
    else if (id === 'rec') { const b = $id('bRec'); if (b) b.click(); }
  }
  const padPrev = [];
  let kbSteer = 0, kbThr = 0, last = performance.now(), src = '';
  const approach = (c, t, s) => c + clamp(t - c, -s, s);
  function read() {
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
    const p = pad();
    if (p) {
      const cur = p.buttons.map((b, i) => padVal(p, i) > 0.5).concat([16, 17, 18, 19, 20, 21, 22, 23].map(i => padVal(p, i) > 0.6));
      if (assign && assign.kind === 'pad') {
        const i = cur.findIndex((x, k) => x && !padPrev[k]);
        if (i >= 0) { const o = ACTIONS.find(a => P.pad[a.id] === i && a.id !== assign.id); if (o) { P.pad[o.id] = NONE; App.flash(PIN[i] + ' moved from ' + o.label); }
          P.pad[assign.id] = i; save(); assign = null; App.emit({ t: 'bind' }); }
      } else if (App.driving) ACTIONS.forEach(a => { if (a.drive) return; const i = P.pad[a.id]; if (i < 0) return; if (cur[i] && !padPrev[i]) press(a.id, true); if (!cur[i] && padPrev[i]) press(a.id, false); });
      cur.forEach((x, i) => { padPrev[i] = x; });
    }
    const k = id => keys.has(P.key[id]) ? 1 : 0;
    const ks = k('steerR') - k('steerL'), kt = k('thr') - k('brk');
    kbSteer = approach(kbSteer, ks, dt * P.kbS * (ks === 0 ? 2 : 1));
    kbThr = approach(kbThr, kt, dt * P.kbT * (kt === 0 ? 2 : 1));
    const ps = padVal(p, P.pad.steerR) - padVal(p, P.pad.steerL), pt = padVal(p, P.pad.thr) - padVal(p, P.pad.brk);
    const kbOn = keys.size > 0 || Math.abs(kbSteer) > 0.001 || Math.abs(kbThr) > 0.001;
    if (kbOn) src = 'Keyboard'; else if (p && (Math.abs(ps) > 0.02 || Math.abs(pt) > 0.02 || p.buttons.some(b => b.pressed))) src = 'Xbox';
    else if (!src) src = p ? 'Xbox' : 'Keyboard';
    if (!p && src === 'Xbox') src = 'Keyboard';
    // arming: hold for 1 s, and only with the throttle released
    if (armHold && now - armHold > 1000) { armHold = 0;
      if (Math.abs(kbOn ? kbThr : pt) > 0.05) App.flash('Let go of the throttle to arm'); else App.send({ t: 'arm' }); }
    const steer = kbOn ? kbSteer : clamp(ps, -1, 1), thr = kbOn ? kbThr : clamp(pt, -1, 1);
    return { steer, thr, src, pad: p };
  }
  Link.input = read;

  // ---------- Xbox rumble: rough ground, bumps, hard hits, a weak link, notifications ----------
  let lastFlash = '', lastLq = 100, lastWarnT = 0;
  const rumble = (ms, strong, weak) => {
    const p = pad(); if (!P.rumble || !p) return;
    const g = P.rStr;
    if (NATIVE) { NATIVE.post({ rumble: [ms, clamp(strong * g, 0, 1), clamp(weak * g, 0, 1)] }); return; }
    if (!p.vibrationActuator) return;
    try { p.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: clamp(strong * g, 0, 1), weakMagnitude: clamp(weak * g, 0, 1) }); } catch (e) {}
  };
  setInterval(() => {
    const t = App.tel; if (!App.driving) return;
    if (t.lnk && t.st === 1) {
      const road = (t.ro || 0) / 255 * P.rRoad, b = (t.bu || 0) / 255 * P.rBump, hit = (t.im || 0) / 255 * P.rHit;
      if (hit > 0.15) rumble(220, hit, hit * 0.6);
      else if (b > 0.1) rumble(90, b * 0.7, b);
      else if (road > 0.04) rumble(110, road * 0.3, road);
    }
    const now = performance.now();
    if (P.rLink && t.lnk && t.lq < 50 && (lastLq >= 50 || now - lastWarnT > 4000)) { rumble(160, 0.4, 0.4); setTimeout(() => rumble(160, 0.4, 0.4), 260); lastWarnT = now; }
    lastLq = t.lnk ? t.lq : 0;
    if (P.rNote && App.flashText !== lastFlash && now < App.flashUntil) rumble(60, 0, 0.35);
    lastFlash = App.flashText;
  }, 100);
  App.on(m => {
    if (m.t === 'armed') rumble(250, 0.5, 0.2);
    if (m.t === 'disarmed') rumble(120, 0.2, 0.5);
    if (m.t === 'carlink' && !m.up && App.driving && P.rLink) rumble(500, 0.8, 0.8);
  });

  return { P, PIN, ACTIONS, NONE, save, pad, padVal, keyName, rumble, read, get assign() { return assign; },
    startAssign(id, kind) { assign = assign && assign.id === id && assign.kind === kind ? null : { id, kind }; App.emit({ t: 'bind' }); },
    clear(id, kind) { if (kind === 'key') P.key[id] = ''; else P.pad[id] = NONE; save(); App.emit({ t: 'bind' }); },
    reset() { ACTIONS.forEach(a => { P.key[a.id] = a.key; P.pad[a.id] = a.pad; }); save(); App.emit({ t: 'bind' }); } };
})();
