// front.js — before driving: startup animation, vehicle type and car select (arrows), new-car setup, car setup page.
const Front = (() => {
  const N = 180, FR = [...Array(N)].map((_, i) => { const im = new Image(); im.src = `car/car_${String(i).padStart(3, '0')}.webp`; return im; });
  // the car turntable: spins, or turns the short way round to one pose and stops there
  function turntable(img) {
    const T = { f: 0, goal: null, done: null, spin: true };
    (function step() {
      if (T.goal !== null) {
        const left = ((T.goal - T.f) % N + N) % N, d = left > N / 2 ? left - N : left;
        if (Math.abs(d) < 0.6) { T.f = T.goal; T.goal = null; T.spin = false; if (T.done) { const c = T.done; T.done = null; c(); } }
        else T.f += Math.sign(d) * Math.min(Math.abs(d), Math.max(0.6, Math.abs(d) * 0.12));
      } else if (T.spin) T.f += 0.5;
      T.f = (T.f % N + N) % N;
      const src = FR[Math.round(T.f) % N].src; if (img.getAttribute('src') !== src) img.src = src;
      requestAnimationFrame(step);
    })();
    T.to = (f, done) => { T.goal = f; T.done = done || null; };
    T.go = () => { T.goal = null; T.spin = true; };
    T.at = f => { T.f = f; T.goal = null; img.src = FR[Math.round(f) % N].src; };
    return T;
  }
  const show = id => { document.body.dataset.screen = id; App.driving = id === 'drive'; if (!App.driving && Link.armed) App.send({ t: 'disarm' }); };

  // page change: the browser morphs elements that share a view-transition-name (front.css), so the car and the main button travel between pages
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  function go(change) {
    if (!document.startViewTransition || still.matches) return change();
    const t = document.startViewTransition(change); t.ready.catch(() => {}); t.finished.catch(() => {});
  }

  // ---------- splash: black, logo, credits, garage. Click to skip ----------
  const timers = [];
  function splash() {
    show('splash');
    $id('spVer').textContent = 'Horizon RC · version ' + (window.HORIZON_VERSION === 'dev' ? '1.0' : window.HORIZON_VERSION);
    const at = (ms, f) => timers.push(setTimeout(f, ms));
    at(400, () => $id('spLogo').classList.add('on'));
    at(2300, () => $id('spLogo').classList.remove('on'));
    at(3000, () => $id('spCredits').classList.add('on'));
    at(4600, () => $id('spCredits').classList.remove('on'));
    at(5300, done);
  }
  function done() { timers.forEach(clearTimeout); timers.length = 0; if (document.body.dataset.screen === 'splash') garage(); }
  $id('splash').onclick = done;

  // ---------- garage: arrows through vehicle types, then through cars ----------
  const G = { level: 'type', type: 0, car: Math.min(App.store.get('lastCar', 0), Cars.list.length), busy: false };
  const TYPES = [{ name: 'Car' }, { name: 'Drone', soon: true }];
  const stage = $id('gStage');
  stage.innerHTML = `<div class="g-item" id="gItem"><img class="g-car" id="gCar" alt=""><div class="g-drone" id="gDrone">${droneSvg()}</div>
    <button class="g-plus" id="gPlus" aria-label="Add a car"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>
    <div class="g-plus-text" id="gPlusText"><b></b><span>Name it, enter its size, then pair it</span></div></div>`;
  const gTT = turntable($id('gCar'));
  function droneSvg() {
    return `<svg viewBox="0 0 400 200" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round">
      <path d="M150 104l-70-36M250 104l70-36M150 116l-70 36M250 116l70 36"/><rect x="150" y="92" width="100" height="36" rx="12"/>
      <ellipse cx="80" cy="62" rx="58" ry="10"/><ellipse cx="320" cy="62" rx="58" ry="10"/><ellipse cx="80" cy="160" rx="58" ry="10"/><ellipse cx="320" cy="160" rx="58" ry="10"/>
      <path d="M80 62v14M320 62v14M80 146v14M320 146v14"/><circle cx="200" cy="138" r="9"/></g></svg>`;
  }
  const count = () => G.level === 'type' ? TYPES.length : Cars.list.length + 1;
  const idx = () => G.level === 'type' ? G.type : G.car;
  function fill() {
    const item = $id('gItem'), carMode = G.level === 'car', i = idx();
    const isCar = carMode ? i < Cars.list.length : !TYPES[i].soon, empty = carMode && i >= Cars.list.length;
    item.className = 'g-item' + (empty ? ' empty' : '') + (!carMode && TYPES[i].soon ? ' drone' : '');
    $id('gBack').hidden = !carMode;
    const b = $id('gBadge');
    if (!carMode) {
      const t = TYPES[i];
      $id('gName').textContent = t.name; b.hidden = !t.soon; b.textContent = 'COMING SOON'; b.className = 'badge';
      $id('gSub').textContent = t.soon ? 'Drone support comes later' : Cars.list.length ? Cars.list.length + ' car' + (Cars.list.length > 1 ? 's' : '') + ' in the garage' : 'No cars yet';
      $id('gSelect').disabled = !!t.soon;
    } else if (!empty) {
      const c = Cars.list[i], live = Cars.cur === c && Link.linkUp;
      $id('gName').textContent = c.name; b.hidden = false; b.textContent = live ? 'CONNECTED' : c.paired ? 'PAIRED' : 'NOT PAIRED'; b.className = 'badge' + (live ? ' ok' : '');
      $id('gSub').textContent = `Car ${i + 1} of ${Cars.list.length} · wheelbase ${c.wb} mm`;
      $id('gSelect').disabled = false;
    } else {
      $id('gName').textContent = 'Empty'; b.hidden = true;
      $id('gPlusText').querySelector('b').textContent = Cars.list.length ? 'Add a car' : 'Add your first car';
      $id('gSub').textContent = Cars.list.length ? Cars.list.length + ' car' + (Cars.list.length > 1 ? 's' : '') + ' in the garage' : 'No cars yet';
      $id('gSelect').disabled = true;
    }
    $id('gName').classList.toggle('dim', empty);
    if (isCar) gTT.go();
    $id('gL').hidden = i <= 0; $id('gR').hidden = i >= count() - 1;
    $id('gDots').innerHTML = [...Array(count())].map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('');
  }
  function slide(d, change) {
    if (G.busy) return; G.busy = true;
    stage.style.transition = 'transform .26s ease-in, opacity .26s'; stage.style.transform = `translateX(${-d * 160}px)`; stage.style.opacity = 0;
    setTimeout(() => {
      change(); fill();
      stage.style.transition = 'none'; stage.style.transform = `translateX(${d * 160}px)`; void stage.offsetWidth;
      stage.style.transition = ''; stage.style.transform = ''; stage.style.opacity = 1; G.busy = false;
    }, 260);
  }
  function move(d) {
    const n = Math.max(0, Math.min(count() - 1, idx() + d)); if (n === idx()) return;
    slide(d, () => { if (G.level === 'type') G.type = n; else { G.car = n; if (n < Cars.list.length) App.store.set('lastCar', n); } });
  }
  $id('gL').onclick = () => move(-1); $id('gR').onclick = () => move(1);
  $id('gBack').onclick = () => slide(-1, () => { G.level = 'type'; });
  $id('gSelect').onclick = select;
  function select() {
    if (G.busy || $id('gSelect').disabled) return;
    if (G.level === 'type') { slide(1, () => { G.level = 'car'; G.car = Math.min(G.car, Cars.list.length); }); return; }
    const car = Cars.list[G.car]; if (!car) return;
    G.busy = true; App.store.set('lastCar', G.car);
    gTT.to(0, () => { setupPage(car); G.busy = false; });              // turn to face front, then grow into the setup page
  }
  addEventListener('keydown', e => {
    const sc = document.body.dataset.screen;
    if (sc === 'garage' && $id('add').hidden) {
      if (e.key === 'ArrowLeft') move(-1); if (e.key === 'ArrowRight') move(1);
      if (e.key === 'Enter') { if (G.level === 'car' && G.car >= Cars.list.length) addCar(); else select(); }
      if (e.key === 'Escape' || e.key === 'Backspace') if (G.level === 'car') $id('gBack').click();
    }
  });
  // Xbox in the garage and setup: D-pad / stick to move, A to select, B back
  let padPrev = [];
  setInterval(() => {
    const sc = document.body.dataset.screen, p = Input.pad(); if (!p || (sc !== 'garage' && sc !== 'setup') || !$id('add').hidden) { padPrev = []; return; }
    const b = [p.buttons[0], p.buttons[1], p.buttons[14], p.buttons[15]].map(x => x && x.pressed).concat([(p.axes[0] || 0) < -0.6, (p.axes[0] || 0) > 0.6]);
    const edge = i => b[i] && !padPrev[i];
    if (sc === 'garage') {
      if (edge(2) || edge(4)) move(-1); if (edge(3) || edge(5)) move(1);
      if (edge(0)) { if (G.level === 'car' && G.car >= Cars.list.length) addCar(); else select(); }
      if (edge(1) && G.level === 'car') $id('gBack').click();
    } else { if (edge(1)) { if (sec) menu(); else $id('sBack').click(); } }
    padPrev = b;
  }, 50);
  function garage() { go(() => { if (document.body.dataset.screen === 'setup') gTT.at(sTT.f);
    show('garage'); G.car = Math.min(G.car, Cars.list.length); fill(); }); }
  App.on(m => { if ((m.t === 'carlink' || m.t === 'cfg') && document.body.dataset.screen === 'garage') fill(); });

  // ---------- new car: its size, then pairing ----------
  let draft = null, step = 0;
  const addBody = $id('addBody');
  UI.wire(addBody);
  $id('gPlus').onclick = addCar;
  function addCar() {
    draft = Object.assign({}, CAR_DEFAULTS, { name: 'Car ' + (Cars.list.length + 1), paired: 0 });
    UI.draft(draft); step = 0; addStep();
    $id('add').hidden = false; $id('addScrim').hidden = false;
  }
  function closeAdd() { UI.draft(null); $id('add').hidden = true; $id('addScrim').hidden = true; }
  function addStep() {
    $id('addStep').textContent = 'Step ' + (step + 1) + ' of 2';
    if (step === 0) {
      $id('addTitle').textContent = 'New Car';
      addBody.innerHTML = `<div class="page"><div class="set wide act"><label for="addName">Name<button class="ib" aria-label="What this does">i</button></label><div class="note">What the car is called in the garage.</div>
        <div class="profnew"><input class="txt" id="addName" maxlength="30" autocomplete="off" value="${draft.name.replace(/"/g, '&quot;')}"></div></div>` +
        UI.tiles(['wb', 'max_steer', 'track', 'vtop', 'drive', 'weight']) + '</div>';
      $id('addName').oninput = e => { draft.name = e.target.value.trim() || draft.name; };
      $id('addNext').textContent = 'Next'; $id('addCancel').textContent = 'Cancel';
    } else {
      $id('addTitle').textContent = 'Pair ' + draft.name;
      addBody.innerHTML = `<div class="page pairpage"><div class="set wide howto"><label>Switch the car on within 15 seconds after pressing Pair</label>
        <div class="note">The transmitter must be plugged in by USB. The car then answers only this transmitter. You can also pair later in Settings → Car.</div></div>
        <div class="set wide act"><label id="pairState">${Link.ok ? 'Transmitter ready' : 'Transmitter not connected: plug it in by USB'}</label>
        <div class="profnew"><button class="btn small prominent" id="addPair">Pair</button></div></div></div>`;
      $id('addPair').onclick = () => { if (!Link.ok) { $id('pairState').textContent = 'Plug in the transmitter first'; return; } $id('pairState').textContent = 'Pairing… switch the car on now'; App.send({ t: 'bind' }); };
      $id('addNext').textContent = 'Done'; $id('addCancel').textContent = 'Back';
    }
    UI.paintIn(addBody);
  }
  App.on(m => { if (m.t === 'bind' && m.ok !== undefined && draft && step === 1) {
    if (m.ok) { draft.paired = 1; draft.carId = m.id; $id('pairState').textContent = 'Paired with car ' + m.id; }
    else $id('pairState').textContent = 'No answer. Power the car on and press Pair again.'; } });
  $id('addCancel').onclick = () => { if (step === 1) { step = 0; addStep(); } else closeAdd(); };
  $id('addScrim').onclick = closeAdd;
  $id('addNext').onclick = () => {
    if (step === 0) { step = 1; addStep(); return; }
    const car = Cars.add(draft); closeAdd(); draft = null;
    G.level = 'car'; G.car = Cars.list.indexOf(car); App.store.set('lastCar', G.car); fill();
    const it = $id('gItem'); it.classList.add('reveal'); setTimeout(() => it.classList.remove('reveal'), 1200);
  };

  // ---------- car setup: the car on the left, a settings card on the right, Ready in the corner ----------
  const sTT = turntable($id('sCar'));
  const card = $id('sCard');
  UI.wire(card);
  let sec = null, car = null;
  // where the parts are in the 832 × 384 spin frames: frame 0 = front three-quarter, 90 = rear three-quarter
  const ZOOM = { steering: { f: 0, x: 0.585, y: 0.59, s: 3.1 }, throttle: { f: 90, x: 0.61, y: 0.585, s: 3.1 } };
  function zoom(z) {
    const img = $id('sCar');
    if (!z) { img.style.transform = ''; sTT.go(); return; }
    sTT.to(z.f, () => {
      const w = img.offsetWidth, h = img.offsetHeight;
      const s = z.s / parseFloat(getComputedStyle(img).scale);     // the image already shows enlarged (front.css)
      img.style.transform = `translate(${(0.5 - z.x) * w * z.s}px, ${(0.5 - z.y) * h * z.s}px) scale(${s})`;
    });
  }
  const ROWS = [
    ['radio', 'Radio', '<path d="M5 12a7 7 0 0 1 14 0M8 12a4 4 0 0 1 8 0M12 12v8"/>', c => `SF${c.sf} · ${[125, 250, 500][c.bw]} kHz · ${c.pw} dBm`],
    ['steering', 'Steering', '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M3 12h6M15 12h6"/>', c => `Trim ${c.steer_trim > 0 ? '+' : ''}${c.steer_trim} µs · ${c.steer_epl}/${c.steer_epr} %`],
    ['throttle', 'Throttle', '<path d="M4 18a9 9 0 0 1 16 0M12 18l4-8"/>', c => `Limit ${c.thr_lim} % · trim ${c.thr_trim > 0 ? '+' : ''}${c.thr_trim} µs`],
    ['controls', 'Controls', '<path d="M6 9h12a4 4 0 0 1 0 8H6a4 4 0 0 1 0-8zM8 11v4M6 13h4"/>', () => `${(App.tel.src || 'Keyboard')} · rumble ${Input.P.rumble ? 'on' : 'off'}`],
    ['details', 'Car Details', '<path d="M4 15l2-5h12l2 5v3H4zM7 18v2M17 18v2"/>', c => `Wheelbase ${c.wb} mm · ${['rear', 'all-wheel', 'front'][c.drive]} drive`]];
  function menu() {
    card.classList.toggle('back', !!sec); sec = null; zoom(null);
    card.innerHTML = '<p class="s-head">Car Settings</p>' + ROWS.map(([id, t, ic, sub]) =>
      `<button class="s-row" data-sec="${id}"><span class="s-ic">${SVG(ic)}</span><span class="s-txt"><b>${t}</b><span>${sub(car)}</span></span>${SVG('<path d="M9 6l6 6-6 6"/>')}</button>`).join('');
  }
  function open(id) {
    card.classList.remove('back'); sec = id;
    const BODY = {
      radio: () => UI.radioBox(),
      steering: () => UI.tiles('steer'),
      throttle: () => UI.tiles('thr'),
      controls: () => `<div class="set wide act"><label>Keys and Buttons</label><div class="note">Driving keys, Xbox buttons and shortcuts like arming, for the keyboard and the Xbox controller separately.</div>
        <div class="profnew"><button class="btn small prominent" data-mapping>Open Mapping</button></div></div>` + UI.tiles('feel') + UI.tiles('rumble'),
      details: () => `<div class="set wide act"><label for="sCarName">Name</label><div class="profnew"><input class="txt" id="sCarName" maxlength="30" autocomplete="off"></div></div>` +
        UI.tiles('car') + UI.calBox() + `<div class="set act"><label>Pair Again</label><div class="note">Switch the car on within 15 seconds after pressing.</div><button class="btn small" data-pair>Pair</button></div>`
    };
    const title = ROWS.find(r => r[0] === id)[1];
    card.innerHTML = `<button class="s-back" data-menu>${SVG('<path d="M15 5l-7 7 7 7"/>')}<b>${title}</b></button><div class="page s-page">${BODY[id]()}</div>`;
    if (id === 'details') { const n = $id('sCarName'); n.value = car.name; n.oninput = () => { if (n.value.trim()) { car.name = n.value.trim(); Cars.save(); $id('sName').textContent = car.name; } }; }
    UI.paintIn(card);
    zoom(ZOOM[id] || null);
  }
  card.addEventListener('click', e => {
    const r = e.target.closest('[data-sec]'); if (r) return open(r.dataset.sec);
    if (e.target.closest('[data-menu]')) return menu();
    if (e.target.closest('[data-mapping]')) return UI.setOpen(true, 'Controller');
    if (e.target.closest('[data-pair]')) { App.send({ t: 'bind' }); App.flash('Pairing: switch the car on now'); }
  });
  function setupPage(c) { go(() => {
    car = c; Cars.use(c); show('setup'); sTT.at(gTT.f);
    $id('sName').textContent = c.name;
    menu(); status();
  }); }
  function status() {
    const t = App.tel, el = $id('sStatus');
    el.textContent = !Link.ok ? 'Transmitter not connected: plug it in by USB' : t.lnk ? `Connected · ${t.rssi} dBm · ${t.lq}%` : car && !car.paired ? 'Transmitter ready · car not paired yet' : 'Transmitter ready · car not found';
    el.className = t.lnk ? 'ok' : '';
  }
  setInterval(() => { if (document.body.dataset.screen === 'setup') { status(); if (!sec) { /* keep summaries fresh */ } else if (sec === 'radio') UI.paintIn(card); } }, 500);
  $id('sBack').onclick = () => { G.level = 'car'; G.car = Math.max(0, Cars.list.indexOf(car)); garage(); };
  $id('sReady').onclick = () => { UI.setOpen(false); go(() => show('drive')); if (Link.ok) App.flash('Hold ' + Input.keyName(Input.P.key.arm) + ' or ' + (Input.P.pad.arm >= 0 ? Input.PIN[Input.P.pad.arm] : 'your arm button') + ' for 1 s to arm'); };

  return { splash, garage, setupPage, menu, open, G, fill, addCar };
})();
if (!window.HORIZON_SHOT) Front.splash();
