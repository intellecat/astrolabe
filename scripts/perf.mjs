// Times the per-frame CPU work (ephemeris + rig + trails + checks), excluding GPU rendering.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(process.argv[2]);
await page.waitForFunction(() => window.__orrery, null, { timeout: 30000 });
const r = await page.evaluate(async () => {
  const { orrery, eph } = window.__orrery;
  const { findCollisions } = await import('/src/mech/collision.js');
  const { measureMesh } = await import('/src/mech/check.js');
  const t = (f, n) => { const a = performance.now(); for (let i = 0; i < n; i++) f(i); return (performance.now() - a) / n; };
  const jd0 = 2460000;
  return {
    updateMs: t((i) => orrery.update(eph, jd0 + i * 0.37), 300),
    matrixMs: t(() => orrery.group.updateMatrixWorld(true), 300),
    meshMs: t(() => measureMesh(orrery.meshPairs), 300),
    clashMs: t(() => findCollisions(orrery.proxies, orrery.allowed), 300),
    sampleMs: t((i) => orrery.sample(eph, 'venus', jd0 + i), 2000),
    proxies: orrery.proxies.length,
  };
});
console.log(JSON.stringify(r, null, 1));
await browser.close();
