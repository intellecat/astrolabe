// Assembles the seven decks, the coaxial column with the Earth on its fixed
// post, and the zodiac-and-calendar ring; drives them from the ephemeris.
// DOM-free, so the tests build exactly what the page shows.
import * as THREE from 'three';
import { skyAt, DEG } from './astro/sky.js';
import { solvePlanet, solveSimple, PLANETS } from './astro/rig.js';
import { buildEpicycleDeck, buildArmDeck, DECK } from './mech/layer.js';
import { buildColumn } from './mech/column.js';
import { buildDial, DIAL } from './mech/dial.js';
import { buildSolarRelay } from './mech/solarRelay.js';
import { sphere } from './mech/collision.js';

/**
 * Top to bottom, in the Ptolemaic order. Lower decks are wider, so from the
 * side the machine reads as tiers. Tooth counts set the deferent radius
 * R = m(Z + Zi); the ranges below keep every epicycle clear of the column.
 */
export const DECKS = [
  { name: 'moon', label: '月', kind: 'phase', Z: 20, Zi: 20, m: .04, ballR: 0.17 },
  { name: 'mercury', label: '水', kind: 'epicycle', Z: 22, Zi: 18, m: 0.06, ballR: 0.15 }, // R 2.4
  { name: 'venus', label: '金', kind: 'epicycle', Z: 30, Zi: 25, m: 0.08, ballR: 0.2 }, // R 4.4
  { name: 'sun', label: '日', kind: 'arm', R: 5.2, ballR: 0.34 },
  { name: 'mars', label: '火', kind: 'epicycle', Z: 26, Zi: 22, m: 0.1, ballR: 0.2 }, // R 4.8
  { name: 'jupiter', label: '木', kind: 'epicycle', Z: 34, Zi: 30, m: 0.1, ballR: 0.3 }, // R 6.4
  { name: 'saturn', label: '土', kind: 'epicycle', Z: 32, Zi: 28, m: 0.12, ballR: 0.24, ring: true }, // R 7.2
];

export const EARTH_R = 0.34;
const POST_R = 0.09; // the Earth's fixed post, innermost of the column
const OBLIQUITY = 23.4393 * Math.PI / 180;
const TUBE_WALL = 0.05, TUBE_GAP = 0.015;
const DECK_CLEARANCE = 0.06; // between one deck's top and the next deck's flange
const BASE = 0.05; // top of the bearing plate

/** Coaxial tubes, innermost first: the top deck gets the innermost (longest) tubes. */
export function allocateTubes(decks = DECKS) {
  let r = POST_R + TUBE_GAP;
  const next = () => { const t = { rIn: r, rOut: r + TUBE_WALL }; r += TUBE_WALL + TUBE_GAP; return t; };
  return decks.map((d) => {
    if (d.kind === 'arm') return { tube: next() };
    if (d.kind === 'phase') {
      // Split the previous 0.05 lunar sleeve into two thin-walled tubes.
      // Preserve every lower bore and deck clearance.
      const { rIn, rOut } = next();
      return { central: { rIn, rOut: rIn + .018 }, carrier: { rIn: rOut - .018, rOut } };
    }
    return { central: next(), carrier: next() };
  });
}

/**
 * @param {object} mats createMaterials() output (or test stubs)
 * @param {Record<string, {ball: THREE.Material, ring?: THREE.Material}>} looks per-deck ball materials
 * @param {{sunLon?: number[]}} [o] Sun's longitude per day, for the calendar engraving
 */
export function buildOrrery(mats, looks = {}, { sunLon } = {}) {
  const group = new THREE.Group();
  const tubes = allocateTubes();
  // Engraved faces need canvases (browser only); tests fall back to plain materials.
  const m2 = typeof mats.faces === 'function' ? Object.assign(Object.create(mats), mats.faces({ zodiac: DIAL.zodiac }, sunLon)) : mats;
  const built = new Array(DECKS.length);
  let y = BASE + DECK.flangeH + DECK_CLEARANCE;
  for (let i = DECKS.length - 1; i >= 0; i--) { // bottom-up
    const s = DECKS[i];
    const look = looks[s.name] ?? {};
    const common = { ...s, y0: y, ballMat: look.ball ?? mats.brassDark, ringMat: s.ring ? look.ring ?? mats.brassDark : undefined };
    const d = s.kind === 'arm'
      ? buildArmDeck({ ...common, tube: tubes[i].tube }, mats)
      : buildEpicycleDeck({ ...common, k: s.kind === 'phase' ? 0 : PLANETS[s.name].k, tubes: tubes[i] }, mats);
    built[i] = d;
    group.add(d.group);
    y = d.topY + DECK_CLEARANCE + DECK.flangeH;
  }

  // The Earth stands still on its post at the top. Its axis points at the
  // celestial pole: tilted by the obliquity toward ecliptic longitude 90°.
  const earthY = built[0].topY + .185 + EARTH_R;
  const earth = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R, 256, 128), mats.globe ?? mats.brassDark);
  earth.position.y = earthY;
  earth.rotation.x = -OBLIQUITY; // the globe's pole (+Y) tips toward −Z, i.e. λ = 90°
  earth.castShadow = true;
  // The fixed post bears the globe. Two short brass pins mark the tilted
  // axis without a stationary bow passing in front of the engraving.
  const pivots = new THREE.Mesh(new THREE.CylinderGeometry(.014,.014,.818,24), mats.brassDark);
  pivots.name = '地轴';
  earth.add(pivots);
  // Turned caps stay inside the original 0.452-unit clearance envelope.
  const cap = new THREE.LatheGeometry([[0,.329],[.038,.329],[.038,.342],[.033,.348],[.026,.351],
    [.019,.356],[.016,.36],[.016,.38],[.024,.384],[.024,.39],
    [.019,.395],[.019,.402],[.015,.409],[.008,.413],[0,.414]]
    .map(([r,y]) => new THREE.Vector2(r,y)),40);
  for (const sign of [-1, 1]) {
    const finial = new THREE.Mesh(cap, mats.bright);
    if (sign < 0) finial.rotation.z = Math.PI;
    earth.add(finial);
  }
  earth.traverse(p => { p.castShadow = p.receiveShadow = true; });
  group.add(earth);

  const colTubes = [{ name: '地球立柱', body: 'static', rIn: 0, rOut: POST_R, top: earthY - EARTH_R * 0.9, mat: 'iron' }];
  DECKS.forEach((s, i) => {
    const d = built[i];
    if (s.kind === 'arm') colTubes.push({ name: `${s.label}·驱动管`, body: `${s.name}:arm`, ...tubes[i].tube, top: d.carrierTop });
    else {
      colTubes.push({ name: `${s.label}·中心轮驱动管`, body: `${s.name}:central`, ...tubes[i].central, top: d.centralTop });
      colTubes.push({ name: `${s.label}·均轮驱动管`, body: `${s.name}:carrier`, ...tubes[i].carrier, top: d.carrierTop });
    }
  });
  // Stagger the ends in the open chassis. Between the two relay
  // levels the intervening sleeves must terminate above the return wheel.
  const solarRadius = colTubes.find(t => t.body === 'sun:arm').rOut;
  for (const t of colTubes) {
    t.bottom = t.body === 'static' ? -1.0 : t.body === 'moon:central' ? -.87
      : t.body === 'sun:arm' ? -.37 : t.rOut < solarRadius ? -.52 : -.08;
  }
  const column = buildColumn({ tubes: colTubes }, mats);
  group.add(column.group);
  const dial = buildDial(m2);
  group.add(dial.group);

  const decks = Object.fromEntries(built.map((d) => [d.name, d]));
  const relay = buildSolarRelay(mats, column);
  group.add(relay.group);
  // The upper input and the return wheel rotate as one physical shaft.
  column.byBody.get('moon:central').obj.attach(decks.moon.gearMeshes[0]);
  const proxies = [...relay.proxies, ...built.flatMap((d) => d.proxies), ...column.proxies, ...dial.proxies, sphere(group, 'static', '地球', [0, earthY, 0], .452)];
  const allowed = new Set([...relay.allowed, ...built.flatMap((d) => [...d.allowed])]);
  const meshPairs = [...relay.meshPairs, ...built.flatMap((d) => d.meshPairs)];

  /** Solve one body at jd (only the ephemeris calls it needs). */
  function solve(name, sky, jd) {
    const pl = decks[name].kind === 'epicycle' ? solvePlanet(name, sky, jd) : solveSimple(name, sky, jd);
    pl.retro = pl.speed < 0;
    return pl;
  }
  const needs = (name) => (decks[name].kind === 'epicycle' ? ['sun', name] : [name]);

  return {
    group, decks, column, relay, dial, earth, earthY, proxies, allowed, meshPairs,
    order: DECKS.map((d) => d.name),
    /**
     * Drive every deck to jd. Given an observing site, also report the
     * Ascendant and Midheaven (read-outs only; the instrument has no horizon).
     * @param {{lat:number, lon:number}} [site] degrees, north and east positive
     * @returns per-body solved state, plus `angles` {asc, mc} when a site is given
     */
    update(eph, jd, site) {
      const sky = skyAt(eph, jd);
      const state = {};
      for (const d of built) state[d.name] = solve(d.name, sky, jd);
      const drive = relay.update(state.sun.alpha * DEG);
      for (const d of built) {
        const pl = state[d.name];
        if (d.kind === 'phase') {
          column.byBody.get('moon:carrier').obj.rotation.y = pl.alpha * DEG;
          d.update(pl, drive);
        } else d.update(pl);
      }
      if (site) state.angles = eph.ascMc(jd, site.lon, site.lat);
      return state;
    },
    /** Ball position (plan) and retrograde flag of one body at jd, for trails. */
    sample(eph, name, jd) {
      const pl = solve(name, skyAt(eph, jd, needs(name)), jd);
      return { ...decks[name].ballXZ(pl), retro: pl.retro };
    },
  };
}
