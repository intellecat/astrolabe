import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createEphemeraSync, Body } from '@astrologer/ephemera';
import { skyAt, DEG, JD_MIN, JD_MAX } from '../src/astro/sky.js';
import { solvePlanet, PLANETS } from '../src/astro/rig.js';
import { idlerTrain, meshResidual } from '../src/mech/train.js';
import { buildOrrery } from '../src/orrery.js';
import { measureMesh } from '../src/mech/check.js';

const eph = createEphemeraSync();
const wrap180 = (a) => a - 360 * Math.round(a / 360);
const jd1900 = eph.julianDate(1900, 1, 1), jd2100 = eph.julianDate(2100, 1, 1);

test('rig puts every planet exactly on its true longitude, with continuous arms', () => {
  for (const name of Object.keys(PLANETS)) {
    const { k } = PLANETS[name];
    let prev = null, maxErr = 0, maxStep = 0, maxStepB = 0;
    for (let jd = jd1900; jd < jd2100; jd += 1.5) {
      const pl = solvePlanet(name, skyAt(eph, jd, ['sun', name]), jd);
      // Forward kinematics: R·u(α) + kR·u(β), R = 1.
      const x = Math.cos(pl.alpha * DEG) + k * Math.cos(pl.beta * DEG);
      const y = Math.sin(pl.alpha * DEG) + k * Math.sin(pl.beta * DEG);
      maxErr = Math.max(maxErr, Math.abs(wrap180(Math.atan2(y, x) / DEG - pl.lambda)));
      if (prev) {
        // Unwrapped angles must never jump by a turn.
        maxStep = Math.max(maxStep, Math.abs(pl.alpha - prev.alpha));
        maxStepB = Math.max(maxStepB, Math.abs(pl.beta - prev.beta));
      }
      prev = pl;
    }
    assert.ok(maxErr < 1e-9, `${name}: direction error ${maxErr}°`);
    assert.ok(maxStep < 30, `${name}: deferent step ${maxStep}° in 1.5 d`);
    assert.ok(maxStepB < 30, `${name}: epicycle step ${maxStepB}° in 1.5 d`);
  }
});

test('idler train meshes exactly for arbitrary, non-uniform, unwrapped inputs', () => {
  for (const [Z, Zi] of [[24, 26], [30, 18], [17, 41]]) {
    for (let i = 0; i < 2000; i++) {
      const a = (Math.random() - 0.5) * 5000, s = (Math.random() - 0.5) * 5000;
      const t = idlerTrain(a, s, Z, Zi);
      assert.ok(Math.abs(meshResidual(Z, t.central, Zi, t.idler, a)) < 1e-6);
      assert.ok(Math.abs(meshResidual(Zi, t.idler, Z, t.planet, a)) < 1e-6);
      // Planet gear turns exactly like the central gear (+ constant).
      assert.ok(Math.abs(wrap180((t.planet - s) / DEG - 180 * (1 - Zi / Z))) < 1e-6);
    }
  }
});

test('scene graph: every deck meshes and every ball sits on its true longitude', () => {
  const stub = () => new THREE.MeshBasicMaterial();
  const mats = new Proxy({ brassDisc: stub }, { get: (t, k) => t[k] ?? stub() });
  const orrery = buildOrrery(mats);
  const root = new THREE.Scene();
  root.add(orrery.group);
  const v = new THREE.Vector3();
  let worst = 0, maxErr = 0, worstBody = '';
  for (let jd = JD_MIN + 3; jd < JD_MAX; jd += 47.3) {
    const state = orrery.update(eph, jd);
    root.updateMatrixWorld(true);
    worst = Math.max(worst, measureMesh(orrery.meshPairs).worst);
    for (const name of orrery.order) {
      orrery.decks[name].ball.getWorldPosition(v);
      const e = Math.abs(wrap180(Math.atan2(-v.z, v.x) / DEG - state[name].lambda));
      if (e > maxErr) { maxErr = e; worstBody = name; }
    }
  }
  // float32 world matrices over 1100 years: stay far below a visible slip.
  assert.ok(worst < 1e-3, `mesh residual ${worst} tooth`);
  assert.ok(maxErr < 1e-3, `ball direction error ${maxErr}° (${worstBody})`);
});

test('Mars 2024–25 retrograde stations match the ephemeris (and real sky)', () => {
  const start = eph.utcToJd(2024, 11, 1).jdUt;
  const flips = [];
  let prev = null;
  for (let jd = start; jd < start + 150; jd += 1 / 24) {
    const r = solvePlanet('mars', skyAt(eph, jd, ['sun', 'mars']), jd).retro;
    if (prev !== null && r !== prev) flips.push(jd);
    prev = r;
  }
  assert.equal(flips.length, 2);
  const st1 = eph.station(Body.Mars, eph.utToTt(start, 2024), 1, 200);
  const st2 = eph.station(Body.Mars, st1.jd + 1, 1, 200);
  const d1 = eph.calendarDate(st1.jd), d2 = eph.calendarDate(st2.jd);
  assert.deepEqual([d1.year, d1.month, Math.floor(d1.day), st1.turns], [2024, 12, 6, 'retrograde']);
  assert.deepEqual([d2.year, d2.month, Math.floor(d2.day), st2.turns], [2025, 2, 24, 'direct']);
  // The rig's own retrograde flag flips within the hourly sampling step of the true station.
  assert.ok(flips[0] - st1.jd >= -0.01 && flips[0] - st1.jd < 1 / 24 + 0.01);
  assert.ok(flips[1] - st2.jd >= -0.01 && flips[1] - st2.jd < 1 / 24 + 0.01);
});

test('Moon: ivory hemisphere follows the solar longitude through skips and reversal', () => {
  const stub = () => new THREE.MeshBasicMaterial();
  const mats = new Proxy({ brassDisc: stub }, { get: (t, k) => t[k] ?? stub() });
  const instrument = buildOrrery(mats);
  const moon = instrument.decks.moon.ball;
  const axis = new THREE.Vector3(), towardEarth = new THREE.Vector3();
  const start = eph.julianDate(2026, 12, 1);
  const times = Array.from({ length: 130 }, (_, i) => start + i / 4);
  let min = 1, max = 0;
  for (const jd of [...times, ...times.slice().reverse(), JD_MAX, JD_MIN, start]) {
    const { sun, moon: lunar } = instrument.update(eph, jd);
    instrument.group.updateMatrixWorld(true);
    axis.set(1, 0, 0).transformDirection(moon.matrixWorld);
    assert.ok(Math.abs(wrap180(Math.atan2(-axis.z, axis.x) / DEG - sun.lambda)) < 1e-6);
    moon.getWorldPosition(towardEarth);
    towardEarth.y = 0;
    towardEarth.normalize().negate();
    const fraction = (1 + axis.dot(towardEarth)) / 2;
    const expected = (1 - Math.cos((lunar.lambda - sun.lambda) * DEG)) / 2;
    assert.ok(Math.abs(fraction - expected) < 1e-9);
    min = Math.min(min, fraction);
    max = Math.max(max, fraction);
  }
  assert.ok(min < .001 && max > .999);
});

test('Lunar drivetrain: two fixed meshes and two moving meshes drive the spindle', () => {
  const stub = () => new THREE.MeshBasicMaterial();
  const mats = new Proxy({ brassDisc: stub }, { get: (t, k) => t[k] ?? stub() });
  const instrument = buildOrrery(mats);
  const { relay, decks: { moon, sun } } = instrument;
  const [centre, idler, output] = moon.gearMeshes;
  assert.equal(moon.meshPairs.length, 2);
  assert.equal(relay.meshPairs.length, 2);
  assert.equal(relay.upper.parent, relay.lower.parent);
  assert.equal(relay.output.parent, centre.parent);
  assert.ok(output.getObjectById(moon.ball.id));
  assert.ok(moon.ball.quaternion.equals(new THREE.Quaternion()));
  const at = obj => obj.getWorldPosition(new THREE.Vector3());
  const axis = obj => new THREE.Vector3(1, 0, 0).transformDirection(obj.matrixWorld);
  for (const jd of [JD_MIN, 2461383.5, 2461391.7, 2461398.6, 2461405.3, JD_MAX, 2461383.5]) {
    instrument.update(eph, jd);
    instrument.group.updateMatrixWorld(true);
    const pairs = [...relay.meshPairs, ...moon.meshPairs];
    assert.ok(measureMesh(pairs).worst < 1e-6);
    for (const {a, b, Za, Zb} of pairs) {
      const m = a === centre || a === idler ? .04 : .05;
      assert.ok(Math.abs(at(a).distanceTo(at(b)) - m * (Za + Zb) / 2) < 1e-8);
    }
    const solarArm = at(sun.ball).setY(0).normalize();
    for (const gear of [relay.input, relay.output, centre, output, moon.ball]) {
      assert.ok(axis(gear).distanceTo(solarArm) < 1e-8);
    }
    assert.equal(moon.ball.rotation.y, 0);
    assert.ok(at(moon.ball).setY(0).distanceTo(at(output).setY(0)) < 1e-8);
  }
  // Independent shaft inputs must suffice without ephemeris or ball rotation.
  for (const [arm, solar] of [[0, 0], [270, 40], [-721, 876]]) {
    moon.update({alpha: arm}, relay.update(solar * DEG));
    instrument.group.updateMatrixWorld(true);
    assert.ok(measureMesh([...relay.meshPairs, ...moon.meshPairs]).worst < 1e-8);
    assert.ok(axis(output).distanceTo(new THREE.Vector3(Math.cos(solar * DEG), 0, -Math.sin(solar * DEG))) < 1e-9);
  }
});

test('globe, polar journals and pivot caps stay fixed even across high speed time jumps', () => {
  const stub = () => new THREE.MeshBasicMaterial();
  const model = buildOrrery({ brassDisc: stub, bright: stub(), brassLinear: stub(),
    brassDark: stub(), steel: stub(), blued: stub(), iron: stub() });
  const { earth } = model;
  assert.ok(earth.getObjectByName('地轴'));
  assert.equal(earth.getObjectByName('子午环'), undefined);
  model.group.updateMatrixWorld(true);
  const fixed = [earth, ...earth.children].map(p => [p,p.matrixWorld.clone()]);
  for (const jd of [2456259,2456260,2456264,2456294,JD_MAX-1,JD_MIN+1]) {
    model.update(eph, jd);
    model.group.updateMatrixWorld(true);
    for (const [part,matrix] of fixed) assert.ok(part.matrixWorld.equals(matrix));
  }
});
