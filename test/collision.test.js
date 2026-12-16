import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createEphemeraSync } from '@astrologer/ephemera';
import { skyAt, JD_MIN, JD_MAX } from '../src/astro/sky.js';
import { solvePlanet, PLANETS } from '../src/astro/rig.js';
import { buildEpicycleDeck } from '../src/mech/layer.js';
import { buildColumn } from '../src/mech/column.js';
import { findCollisions } from '../src/mech/collision.js';
import { MARS_DECK, columnLayout } from '../src/layout.js';

const eph = createEphemeraSync();
const stub = () => new THREE.MeshBasicMaterial();
const mats = new Proxy({ brassDisc: stub }, { get: (t, k) => t[k] ?? stub() });

test('no two parts of the Mars deck and column ever pass through each other', () => {
  const scene = new THREE.Scene();
  const deck = buildEpicycleDeck({ ...MARS_DECK, k: PLANETS.mars.k, ballMat: stub() }, mats);
  const col = buildColumn(columnLayout(deck), mats);
  scene.add(deck.group, col.group);
  const proxies = [...deck.proxies, ...col.proxies];
  const seen = new Map();
  // Dense sweep over 1550–2650 (every ~3.7 d) plus every 2 h through one synodic period.
  const times = [];
  for (let jd = JD_MIN + 1; jd < JD_MAX; jd += 3.7) times.push(jd);
  const t0 = eph.julianDate(2024, 6, 1);
  for (let jd = t0; jd < t0 + 800; jd += 1 / 12) times.push(jd);
  for (const jd of times) {
    deck.update(solvePlanet('mars', skyAt(eph, jd, ['sun', 'mars']), jd));
    scene.updateMatrixWorld(true);
    for (const h of findCollisions(proxies, deck.allowed)) {
      const key = `${h.a} × ${h.b}`;
      seen.set(key, Math.max(seen.get(key) ?? 0, h.depth));
    }
  }
  const report = [...seen].map(([k, d]) => `${k}: ${d.toFixed(3)}`).join('\n');
  assert.equal(seen.size, 0, `collisions:\n${report}`);
});
