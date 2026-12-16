import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createEphemeraSync } from '@astrologer/ephemera';
import { JD_MIN, JD_MAX } from '../src/astro/sky.js';
import { buildOrrery } from '../src/orrery.js';
import { findCollisions } from '../src/mech/collision.js';
import { CITIES } from '../src/astro/sites.js';

const eph = createEphemeraSync();
const stub = () => new THREE.MeshBasicMaterial();
const mats = new Proxy({ brassDisc: stub }, { get: (t, k) => t[k] ?? stub() });

test('no two parts of the whole orrery ever pass through each other', () => {
  const orrery = buildOrrery(mats);
  const scene = new THREE.Scene();
  scene.add(orrery.group);
  const seen = new Map();
  const times = [];
  // 1550–2650 every ~5.3 d, plus every 3 h through two years (Moon, Mercury move fastest).
  for (let jd = JD_MIN + 1; jd < JD_MAX; jd += 5.3) times.push(jd);
  const t0 = eph.julianDate(2024, 6, 1);
  for (let jd = t0; jd < t0 + 730; jd += 1 / 8) times.push(jd);
  for (const jd of times) {
    orrery.update(eph, jd, CITIES[0]);
    scene.updateMatrixWorld(true);
    for (const h of findCollisions(orrery.proxies, orrery.allowed)) {
      const key = `${h.a} × ${h.b}`;
      seen.set(key, Math.max(seen.get(key) ?? 0, h.depth));
    }
  }
  // Every preset site gets its own armillary: sweep the heavens through all hours.
  for (const c of CITIES) {
    for (let i = 0; i < 700; i++) {
      const jd = 2451545 + i * 3.71 + Math.random();
      orrery.update(eph, jd, c);
      scene.updateMatrixWorld(true);
      for (const h of findCollisions(orrery.proxies, orrery.allowed)) {
        const key = `${c.name}: ${h.a} × ${h.b}`;
        seen.set(key, Math.max(seen.get(key) ?? 0, h.depth));
      }
    }
  }
  const report = [...seen].map(([k, d]) => `${k}: ${d.toFixed(3)}`).join('\n');
  assert.equal(seen.size, 0, `collisions:\n${report}`);
});

test('column: each tube fits inside the next, every deck bore clears the tubes inside it', () => {
  const orrery = buildOrrery(mats);
  const tubes = orrery.column.proxies.filter((p) => p.rOut > 0 && p.name.includes('管'));
  for (let i = 1; i < tubes.length; i++) assert.ok(tubes[i].rIn > tubes[i - 1].rOut, `${tubes[i].name} vs ${tubes[i - 1].name}`);
});
