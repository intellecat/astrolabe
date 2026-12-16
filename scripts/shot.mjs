// Usage: node scripts/shot.mjs <url> <out.png> [jsonActions]
// Opens the app, optionally runs actions, waits, screenshots, prints console errors.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [url, out, actions = '[]'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await page.goto(url);
await page.waitForFunction(() => window.__orrery, null, { timeout: 30000 });
for (const a of JSON.parse(actions)) {
  if (a.eval) await page.evaluate(a.eval);
  if (a.click) await page.click(a.click);
  if (a.wait) await page.waitForTimeout(a.wait);
}
await page.waitForTimeout(1500);
const info = await page.evaluate(() => ({
  bodies: [...document.querySelectorAll('#bodies tr')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()).join(' | '),
  mesh: document.getElementById('o-mesh').textContent,
  clash: document.getElementById('o-clash').textContent,
  local: document.getElementById('o-local').textContent, asc: document.getElementById('o-asc').textContent, mc: document.getElementById('o-mc').textContent,
}));
await page.screenshot({ path: out });
console.log(JSON.stringify(info), '\n' + logs.join('\n'));
await browser.close();
