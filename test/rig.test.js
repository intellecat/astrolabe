import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createEphemeraSync, Body } from '@astrologer/ephemera';
import { skyAt, DEG, JD_MIN, JD_MAX } from '../src/astro/sky.js';
import { solvePlanet, PLANETS } from '../src/astro/rig.js';
import { idlerTrain, meshResidual } from '../src/mech/train.js';
import { buildEpicycleDeck } from '../src/mech/layer.js';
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

test('scene graph: teeth mesh and the ball sits on the true longitude (Mars deck)', () => {
  const stub = () => new THREE.MeshBasicMaterial();
  const mats = { brassDisc: stub, brassLinear: stub(), brassDark: stub(), steel: stub(), blued: stub() };
  const deck = buildEpicycleDeck({ k: PLANETS.mars.k, Z: 24, Zi: 26, m: 0.12, y0: 0.6, ballR: 0.3, ballMat: stub() }, mats);
  const root = new THREE.Scene();
  root.add(deck.group);
  const v = new THREE.Vector3();
  let worst = 0, maxErr = 0;
  for (let jd = JD_MIN + 3; jd < JD_MAX; jd += 97.3) {
    const pl = solvePlanet('mars', skyAt(eph, jd, ['sun', 'mars']), jd);
    deck.update(pl);
    root.updateMatrixWorld(true);
    worst = Math.max(worst, measureMesh(deck.meshPairs).worst);
    deck.ball.getWorldPosition(v);
    maxErr = Math.max(maxErr, Math.abs(wrap180(Math.atan2(-v.z, v.x) / DEG - pl.lambda)));
  }
  // float32 world matrices over 1100 years: stay far below a visible slip.
  assert.ok(worst < 1e-3, `mesh residual ${worst} tooth`);
  assert.ok(maxErr < 1e-3, `ball direction error ${maxErr}°`);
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
