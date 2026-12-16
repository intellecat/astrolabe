import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createEphemeraSync } from '@astrologer/ephemera';
import { DEG } from '../src/astro/sky.js';
import { CITIES } from '../src/astro/sites.js';
import { localToJd, jdToLocal, tzOffsetMin, jdToMs } from '../src/astro/time.js';
import { buildOrrery } from '../src/orrery.js';
import { POLE } from '../src/mech/armillary.js';

const eph = createEphemeraSync();
const wrap180 = (a) => a - 360 * Math.round(a / 360);
const stub = () => new THREE.MeshBasicMaterial();
const mats = new Proxy({ brassDisc: stub }, { get: (t, k) => t[k] ?? stub() });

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

test('the armillary\'s rings cross the ecliptic plane at the true ASC and MC', () => {
  const o = buildOrrery(mats);
  const scene = new THREE.Scene();
  scene.add(o.group);
  const Y = new THREE.Vector3(0, 1, 0);
  const col = (obj, i) => new THREE.Vector3().setFromMatrixColumn(obj.matrixWorld, i).normalize();
  const lon = (v) => Math.atan2(-v.z, v.x) / DEG;
  let worstAsc = 0, worstMc = 0;
  for (const c of CITIES) {
    for (let jd = 2287300; jd < 2689000; jd += 977.37) { // 1550–2650, all hours of the day
      const st = o.update(eph, jd, c);
      scene.updateMatrixWorld(true);
      const zenith = col(o.armillary.horizon, 1); // horizon ring normal
      const merN = col(o.armillary.body, 2); // meridian ring normal
      const east = new THREE.Vector3().crossVectors(POLE, zenith);
      const asc = new THREE.Vector3().crossVectors(Y, zenith).normalize();
      if (asc.dot(east) < 0) asc.negate();
      const mc = new THREE.Vector3().crossVectors(Y, merN).normalize();
      if (mc.dot(zenith) < 0) mc.negate();
      worstAsc = Math.max(worstAsc, Math.abs(wrap180(lon(asc) - st.angles.asc)));
      worstMc = Math.max(worstMc, Math.abs(wrap180(lon(mc) - st.angles.mc)));
    }
  }
  // The axle's tilt is fixed at the J2000 obliquity; the true obliquity drifts ~0.07° over the range.
  assert.ok(worstAsc < 0.2, `ASC off by ${worstAsc}°`);
  assert.ok(worstMc < 0.1, `MC off by ${worstMc}°`);
});

test('Hooke\'s joint: each cross arm stays square to its own shaft', () => {
  const o = buildOrrery(mats);
  const scene = new THREE.Scene();
  scene.add(o.group);
  const col = (obj, i) => new THREE.Vector3().setFromMatrixColumn(obj.matrixWorld, i).normalize();
  for (let jd = 2460000; jd < 2460002; jd += 0.0173) {
    o.update(eph, jd, CITIES[0]);
    scene.updateMatrixWorld(true);
    const { cross, body } = o.armillary;
    const inputArm = col(cross, 0), outputArm = col(cross, 2);
    assert.ok(Math.abs(inputArm.y) < 1e-6, 'input arm ⟂ vertical shaft');
    assert.ok(Math.abs(outputArm.dot(POLE)) < 1e-6, 'output arm ⟂ polar axle');
    assert.ok(Math.abs(inputArm.dot(outputArm)) < 1e-6, 'arms ⟂ each other');
    assert.ok(Math.abs(Math.abs(outputArm.dot(col(body, 0))) - 1) < 1e-6, 'output arm in the axle yoke');
    const yoke = col(cross.parent.children.find((c) => c.isGroup && c !== cross && c !== body), 0);
    assert.ok(Math.abs(Math.abs(inputArm.dot(yoke)) - 1) < 1e-6, 'input arm in the shaft yoke');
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
