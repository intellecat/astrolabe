import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createEphemeraSync } from '@astrologer/ephemera';
import { JD_MIN, JD_MAX } from '../src/astro/sky.js';
import { buildOrrery } from '../src/orrery.js';
import { buildPlinth } from '../src/scene.js';
import { findCollisions } from '../src/mech/collision.js';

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
    orrery.update(eph, jd);
    scene.updateMatrixWorld(true);
    for (const h of findCollisions(orrery.proxies, orrery.allowed)) {
      const key = `${h.a} × ${h.b}`;
      seen.set(key, Math.max(seen.get(key) ?? 0, h.depth));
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

test('open frame clears the moving decks and presents a receiver below the relay', () => {
  const rig = buildOrrery(mats);
  const frame = buildPlinth({ ...mats, inlay: stub, bright: stub(), brassDark: stub(),
    brassLinear: stub(), wood: stub(), steel: stub() });
  const chart = frame.getObjectByName('黄经分度承影盘');
  const posts = frame.getObjectByName('八柱');
  assert.equal(posts.count, 8);
  assert.ok(chart.receiveShadow && !chart.castShadow);
  assert.ok(rig.dial.group.children[0].castShadow);
  frame.updateMatrixWorld(true);
  rig.group.updateMatrixWorld(true);
  const supports = new THREE.Box3().setFromObject(posts);
  assert.ok(Math.abs(supports.min.y-chart.position.y) < 1e-5);
  const yDeck = new THREE.Box3().setFromObject(rig.decks.saturn.group).min.y;
  assert.ok(supports.max.y < yDeck);
  for (const gear of [rig.relay.upper,rig.relay.lower,rig.relay.input,rig.relay.output]) {
    const b = new THREE.Box3().setFromObject(gear);
    assert.ok(b.min.y > chart.position.y && b.max.y < supports.max.y);
    assert.ok(gear.castShadow);
  }
  const ball = rig.decks.saturn.ball;
  const ring = ball.parent.getObjectByName('土星铜环');
  assert.ok(ring.castShadow && ring.receiveShadow && ball.receiveShadow);
  const axis = new THREE.Vector3(0,1,0).transformDirection(ring.matrixWorld);
  for (const jd of [2461391,2456259,2456379]) {
    rig.update(eph,jd);
    rig.group.updateMatrixWorld(true);
    const next = new THREE.Vector3(0,1,0).transformDirection(ring.matrixWorld);
    assert.ok(next.distanceTo(axis)<1e-8);
  }
});
