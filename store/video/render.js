// Draws every frame of scenes.html (30 a second, 30 seconds). See make.sh.
const { chromium } = require('playwright');
const path = require('node:path');
const out = process.argv[2], FPS = 30, FRAMES = 900;
(async () => {
  const browser = await chromium.launch();
  let next = 0;
  await Promise.all([0, 1, 2, 3].map(async () => {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    page.on('pageerror', e => { console.error(e.message); process.exitCode = 1; });
    await page.goto('file://' + path.join(__dirname, 'scenes.html'));
    await page.evaluate(async () => { await Promise.all([500, 600, 700, 800].map(w => document.fonts.load(w + ' 50px Gabarito'))); await ph.decode(); });
    while (next < FRAMES) {
      const n = next++;
      await page.evaluate(t => draw(t), n / FPS);
      await page.screenshot({ path: path.join(out, String(n).padStart(4, '0') + '.jpg'), type: 'jpeg', quality: 95 });
    }
  }));
  await browser.close();
})();
