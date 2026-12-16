import test from 'node:test';
import assert from 'node:assert/strict';
import { createEphemeraSync } from '@astrologer/ephemera';
import { DEG } from '../src/astro/sky.js';
import { CITIES } from '../src/astro/sites.js';
import { localToJd, jdToLocal, tzOffsetMin, jdToMs } from '../src/astro/time.js';

const eph = createEphemeraSync();
const wrap180 = (a) => a - 360 * Math.round(a / 360);

test('ASC/MC from the library agree with the textbook formulas (and our lon/lat order)', () => {
  for (const c of CITIES) {
    for (let jd = 2460000; jd < 2460001; jd += 0.0731) {
      const { asc, mc } = eph.ascMc(jd, c.lon, c.lat);
      const { armc } = eph.houseAngles(jd, c.lon, c.lat);
      const eps = eph.trueObliquity(eph.utToTt(jd, 2023)) * DEG, r = armc * DEG, phi = c.lat * DEG;
      const mcF = Math.atan2(Math.sin(r), Math.cos(r) * Math.cos(eps)) / DEG;
      const ascF = Math.atan2(Math.cos(r), -(Math.sin(r) * Math.cos(eps) + Math.tan(phi) * Math.sin(eps))) / DEG;
      assert.ok(Math.abs(wrap180(mc - mcF)) < 0.01, `${c.name} MC ${mc} vs ${mcF}`);
      assert.ok(Math.abs(wrap180(asc - ascF)) < 0.01, `${c.name} ASC ${asc} vs ${ascF}`);
    }
  }
});

test('local time ↔ UT through IANA zones, daylight saving included', () => {
  const bj = localToJd(eph, { year: 2025, month: 3, day: 20, hour: 8 }, 'Asia/Shanghai');
  assert.equal(bj.offMin, 480);
  assert.ok(Math.abs(bj.jdUt - eph.utcToJd(2025, 3, 20, 0, 0, 0).jdUt) < 1e-6);
  assert.equal(localToJd(eph, { year: 2025, month: 1, day: 15, hour: 12 }, 'America/New_York').offMin, -300);
  assert.equal(localToJd(eph, { year: 2025, month: 7, day: 15, hour: 12 }, 'America/New_York').offMin, -240);
  const back = jdToLocal(eph, bj.jdUt, 'Asia/Shanghai');
  assert.deepEqual([back.year, back.month, back.day, back.hour, back.minute], [2025, 3, 20, 8, 0]);
  assert.equal(tzOffsetMin('UTC', jdToMs(bj.jdUt)), 0);
});
