// Assembles the seven decks, the coaxial column with the Earth on its fixed
// post, and the zodiac-and-calendar ring; drives them from the ephemeris.
// DOM-free, so the tests build exactly what the page shows.
import * as THREE from 'three';
import { skyAt } from './astro/sky.js';
import { solvePlanet, solveSimple, PLANETS } from './astro/rig.js';
import { buildEpicycleDeck, buildArmDeck, buildPointerDeck, DECK } from './mech/layer.js';
import { buildColumn } from './mech/column.js';
import { buildDial, DIAL } from './mech/dial.js';
import { sphere } from './mech/collision.js';

/**
 * Top to bottom, in the Ptolemaic order. Lower decks are wider, so from the
 * side the machine reads as tiers. Tooth counts set the deferent radius
 * R = m(Z + Zi); the ranges below keep every epicycle clear of the column.
 */
export const DECKS = [
  // The dragon: a hand pointing at the Moon's ascending node (head) and descending node (tail).
  { name: 'dragon', label: '龙', kind: 'pointer', R: 1.3, source: 'node' },
  // The Moon rides a gear train like the planets; its 'epicycle' gear follows the
  // Sun and turns the half-silvered ball so the bright half faces the Sun (the phase).
  { name: 'moon', label: '月', kind: 'epicycle', Z: 20, Zi: 20, m: 0.04, ballR: 0.17 }, // R 1.6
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
  return decks.map((d) => (d.kind !== 'epicycle' ? { tube: next() } : (() => { const central = next(); return { central, carrier: next() }; })()));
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
    const common = { ...s, y0: y, ballMat: look.ball ?? mats.brassDark, faceMat: look.face, ringMat: s.ring ? look.ring ?? mats.brassDark : undefined };
    const d = s.kind === 'pointer' ? buildPointerDeck({ ...common, tube: tubes[i].tube }, mats)
      : s.kind === 'arm' ? buildArmDeck({ ...common, tube: tubes[i].tube }, mats)
        : buildEpicycleDeck({ ...common, k: PLANETS[s.name].k, tubes: tubes[i] }, mats);
    built[i] = d;
    group.add(d.group);
    y = d.topY + DECK_CLEARANCE + DECK.flangeH;
  }

  // The Earth stands still on its post at the top. Its axis points at the
  // celestial pole: tilted by the obliquity toward ecliptic longitude 90°.
  const earthY = built[0].topY + DECK.flangeH + EARTH_R;
  const earth = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R, 64, 32), mats.globe ?? mats.brassDark);
  earth.position.y = earthY;
  earth.rotation.x = -OBLIQUITY; // the globe's pole (+Y) tips toward −Z, i.e. λ = 90°
  earth.castShadow = true;
  group.add(earth);

  const colTubes = [{ name: '地球立柱', body: 'static', rIn: 0, rOut: POST_R, top: earthY - EARTH_R * 0.9, mat: 'iron' }];
  DECKS.forEach((s, i) => {
    const d = built[i];
    if (s.kind !== 'epicycle') colTubes.push({ name: `${s.label}·驱动管`, body: `${s.name}:arm`, ...tubes[i].tube, top: d.carrierTop });
    else {
      colTubes.push({ name: `${s.label}·中心轮驱动管`, body: `${s.name}:central`, ...tubes[i].central, top: d.centralTop });
      colTubes.push({ name: `${s.label}·均轮驱动管`, body: `${s.name}:carrier`, ...tubes[i].carrier, top: d.carrierTop });
    }
  });
  const column = buildColumn({ tubes: colTubes }, mats);
  group.add(column.group);
  const dial = buildDial(m2);
  group.add(dial.group);

  const decks = Object.fromEntries(built.map((d) => [d.name, d]));
  const proxies = [...built.flatMap((d) => d.proxies), ...column.proxies, ...dial.proxies, sphere(group, 'static', '地球', [0, earthY, 0], EARTH_R)];
  const allowed = new Set(built.flatMap((d) => [...d.allowed]));
  const meshPairs = built.flatMap((d) => d.meshPairs);

  /** Solve one body at jd (only the ephemeris calls it needs). */
  const spec = Object.fromEntries(DECKS.map((s) => [s.name, s]));
  function solve(name, sky, jd) {
    const kind = decks[name].kind;
    const pl = kind === 'epicycle' ? solvePlanet(name, sky, jd) : solveSimple(spec[name].source ?? name, sky, jd);
    pl.retro = kind !== 'pointer' && pl.speed < 0;
    return pl;
  }
  const needs = (name) => (decks[name].kind === 'epicycle' ? ['sun', name] : [spec[name].source ?? name]);

  return {
    group, decks, column, dial, earth, earthY, proxies, allowed, meshPairs,
    order: DECKS.map((d) => d.name),
    /** Decks that carry a body (ball or medallion): trails and the read-out table. */
    bodies: DECKS.filter((d) => d.kind !== 'pointer').map((d) => d.name),
    /**
     * Drive every deck to jd. Given an observing site, also report the
     * Ascendant and Midheaven (read-outs only; the instrument has no horizon).
     * @param {{lat:number, lon:number}} [site] degrees, north and east positive
     * @returns per-body solved state, plus `angles` {asc, mc} when a site is given
     */
    update(eph, jd, site) {
      const sky = skyAt(eph, jd);
      const state = {};
      for (const d of built) { state[d.name] = solve(d.name, sky, jd); d.update(state[d.name]); }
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
