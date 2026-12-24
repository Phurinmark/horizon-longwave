const { chromium } = require('playwright');
const OUT = require('path').resolve(process.argv[2] || 'shots'); require('fs').mkdirSync(OUT, { recursive: true });
// Renders every screen headless with a fake camera, for the screenshots branch: node shots.js <folder>
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const pg = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.addInitScript(() => { window.HORIZON_SHOT = 1; });
  await pg.goto('file://' + require('path').resolve(__dirname, '../www/index.html'));
  await pg.waitForTimeout(800);
  const shot = async n => { await pg.screenshot({ path: OUT + `/${n}.png` }); };
  await pg.evaluate(() => { Front.splash(); }); await pg.waitForTimeout(1200); await shot('01-splash');
  await pg.evaluate(() => Front.garage()); await pg.waitForTimeout(600); await shot('02-type-car');
  await pg.click('#gR'); await pg.waitForTimeout(800); await shot('03-type-drone');
  await pg.click('#gL'); await pg.waitForTimeout(700); await pg.click('#gSelect'); await pg.waitForTimeout(800); await shot('04-empty');
  await pg.click('#gPlus'); await pg.waitForTimeout(600); await shot('05-add');
  await pg.click('.add [data-k=wb] .ib'); await pg.waitForTimeout(300); await shot('05b-add-info');
  await pg.click('#addNext'); await pg.waitForTimeout(400); await shot('06-pair');
  await pg.click('#addNext'); await pg.waitForTimeout(1500); await shot('07-garage-car');
  await pg.click('#gSelect'); await pg.waitForTimeout(1500); await shot('08-grow');
  await pg.waitForTimeout(2500); await shot('09-setup');
  await pg.click('[data-sec=steering]'); await pg.waitForTimeout(3500); await shot('10-steering');
  await pg.click('[data-menu]'); await pg.click('[data-sec=throttle]'); await pg.waitForTimeout(4000); await shot('11-throttle');
  await pg.click('[data-menu]'); await pg.click('[data-sec=radio]'); await pg.waitForTimeout(1500); await shot('12-radio');
  await pg.click('#sReady'); await pg.waitForTimeout(1500); await shot('13-drive');
  await pg.click('#bSet'); await pg.waitForTimeout(800);
  for (const [i, n] of ['Driving', 'Controller', 'Assist', 'Radio', 'Car', 'Alerts', 'Display', 'Recording', 'About'].entries()) { await pg.click('#tab' + i); await pg.waitForTimeout(400); await shot('14-' + i + '-' + n); }
  console.log(errs.join('\n') || 'no errors');
  await b.close();
})();
