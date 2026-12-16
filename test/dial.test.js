import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createEphemeraSync } from '@astrologer/ephemera';
import { DEG } from '../src/astro/sky.js';
import { CITIES } from '../src/astro/sites.js';
import { localToJd, jdToLocal, tzOffsetMin, jdToMs } from '../src/astro/time.js';
import { buildOrrery } from '../src/orrery.js';
import { measureMesh } from '../src/mech/check.js';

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

test('the turning ecliptic ring cuts the fixed horizon at the ASC and the meridian at the MC', () => {
  const o = buildOrrery(mats);
  const scene = new THREE.Scene();
  scene.add(o.group);
  const col = (obj, i) => new THREE.Vector3().setFromMatrixColumn(obj.matrixWorld, i).normalize();
  let worstAsc = 0, worstMc = 0, where = '';
  for (const c of CITIES) {
    for (let jd = 2287300; jd < 2689000; jd += 977.37) { // 1550–2650, all hours of the day
      const st = o.update(eph, jd, c);
      scene.updateMatrixWorld(true);
      const ring = o.armillary.eclipticRing;
      const n = col(ring, 1), X = col(ring, 0), Z = col(ring, 2);
      const lonOf = (d) => Math.atan2(-d.dot(Z), d.dot(X)) / DEG;
      // Horizon: the level plane through the Earth; east = +X.
      const asc = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), n).normalize();
      if (asc.x < 0) asc.negate();
      // Meridian: the north–south vertical plane (normal X); the MC is above the horizon.
      const mc = new THREE.Vector3().crossVectors(new THREE.Vector3(1, 0, 0), n).normalize();
      if (mc.y < 0) mc.negate();
      const ea = Math.abs(wrap180(lonOf(asc) - st.angles.asc)), em = Math.abs(wrap180(lonOf(mc) - st.angles.mc));
      if (ea > worstAsc) { worstAsc = ea; where = c.name; }
      worstMc = Math.max(worstMc, em);
    }
  }
  // The ring's tilt is fixed at the J2000 obliquity; the true obliquity drifts ~0.07° over the range.
  assert.ok(worstAsc < 0.2, `ASC off by ${worstAsc}° (${where})`);
  assert.ok(worstMc < 0.1, `MC off by ${worstMc}°`);
});

test('heavens turn westward, the Earth stands still, and the bevel wheels mesh', () => {
  const o = buildOrrery(mats);
  const scene = new THREE.Scene();
  scene.add(o.group);
  const col = (obj, i) => new THREE.Vector3().setFromMatrixColumn(obj.matrixWorld, i).normalize();
  for (const c of CITIES) {
    o.setSite(c);
    const a = o.armillary;
    a.update(0); scene.updateMatrixWorld(true);
    const eq0 = col(a.heavens, 0), q0 = a.earth.getWorldQuaternion(new THREE.Quaternion());
    a.update(5); scene.updateMatrixWorld(true);
    assert.ok(col(a.heavens, 0).x < eq0.x - 1e-3, `${c.name}: the equinox must move west as sidereal time grows`);
    assert.ok(a.earth.getWorldQuaternion(new THREE.Quaternion()).angleTo(q0) < 1e-6, 'the Earth never turns'); // acos near 1 is noisy at ~1e-8
    for (let ramc = 0; ramc < 720; ramc += 7.3) {
      a.update(ramc);
      scene.updateMatrixWorld(true);
      assert.ok(Math.abs(a.bevelResidual()) < 1e-4, `${c.name}: bevel residual ${a.bevelResidual()}`);
      assert.ok(measureMesh(a.meshPairs).worst < 1e-4, `${c.name}: great wheels`);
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
