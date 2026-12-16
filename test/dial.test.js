import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createEphemeraSync } from '@astrologer/ephemera';
import { DEG } from '../src/astro/sky.js';
import { signOf, wholeSignHouse, CITIES } from '../src/astro/houses.js';
import { localToJd, jdToLocal, tzOffsetMin, jdToMs } from '../src/astro/time.js';
import { buildOrrery } from '../src/orrery.js';

const eph = createEphemeraSync();
const wrap180 = (a) => a - 360 * Math.round(a / 360);
const BEIJING = CITIES[0];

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
      // The Ascendant is the eastern horizon: its ecliptic point sits ~90° ahead of the MC.
      const d = ((asc - mc) % 360 + 360) % 360;
      assert.ok(d > 0 && d < 180, `${c.name}: ASC must lie east of MC (${d})`);
    }
  }
});

test('whole-sign houses: the Ascendant sign is house I, then counter-clockwise', () => {
  assert.equal(wholeSignHouse(5, 12), 1);
  assert.equal(wholeSignHouse(29.9, 0.1), 1);
  assert.equal(wholeSignHouse(30, 0.1), 2);
  assert.equal(wholeSignHouse(355, 0.1), 12);
  assert.equal(wholeSignHouse(100, 250), 8); // Cancer with Sagittarius rising: Sag I … Cancer VIII
  assert.equal(signOf(-1), 11);
});

test('local time ↔ UT through IANA zones, daylight saving included', () => {
  // Beijing 2025-03-20 08:00 = 00:00 UT.
  const bj = localToJd(eph, { year: 2025, month: 3, day: 20, hour: 8 }, 'Asia/Shanghai');
  assert.equal(bj.offMin, 480);
  assert.ok(Math.abs(bj.jdUt - eph.utcToJd(2025, 3, 20, 0, 0, 0).jdUt) < 1e-6);
  // New York: EST in January (−5 h), EDT in July (−4 h).
  assert.equal(localToJd(eph, { year: 2025, month: 1, day: 15, hour: 12 }, 'America/New_York').offMin, -300);
  assert.equal(localToJd(eph, { year: 2025, month: 7, day: 15, hour: 12 }, 'America/New_York').offMin, -240);
  // Round trip.
  const back = jdToLocal(eph, bj.jdUt, 'Asia/Shanghai');
  assert.deepEqual([back.year, back.month, back.day, back.hour, back.minute], [2025, 3, 20, 8, 0]);
  assert.equal(tzOffsetMin('UTC', jdToMs(bj.jdUt)), 0);
});

test('bezels point at the true ASC/MC; the house ring indexes to the rising sign', () => {
  const stub = () => new THREE.MeshBasicMaterial();
  const mats = new Proxy({ brassDisc: stub }, { get: (t, k) => t[k] ?? stub() });
  const o = buildOrrery(mats);
  const scene = new THREE.Scene();
  scene.add(o.group);
  const worldAngle = (obj) => { const e = obj.matrixWorld.elements; return Math.atan2(-e[2], e[0]) / DEG; };
  const [zodiac, houses, ascBezel, mcBezel] = o.dial.group.children;
  for (let jd = 2460000; jd < 2460002; jd += 0.037) {
    const st = o.update(eph, jd, BEIJING);
    scene.updateMatrixWorld(true);
    assert.ok(Math.abs(wrap180(worldAngle(ascBezel) - st.angles.asc)) < 1e-3);
    assert.ok(Math.abs(wrap180(worldAngle(mcBezel) - st.angles.mc)) < 1e-3);
    assert.ok(Math.abs(wrap180(worldAngle(houses) - signOf(st.angles.asc) * 30)) < 1e-3);
    assert.ok(Math.abs(worldAngle(zodiac)) < 1e-9, 'zodiac ring never moves');
  }
});
