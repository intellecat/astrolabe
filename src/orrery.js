// Assembles the seven decks, the coaxial column, the diurnal armillary with
// the Earth on top, and the zodiac-and-calendar ring; drives them from the ephemeris. DOM-free, so the tests build exactly what the page shows.
import * as THREE from 'three';
import { skyAt } from './astro/sky.js';
import { solvePlanet, solveSimple, PLANETS } from './astro/rig.js';
import { buildEpicycleDeck, buildArmDeck, DECK } from './mech/layer.js';
import { buildColumn } from './mech/column.js';
import { buildDial, DIAL } from './mech/dial.js';
import { buildArmillary, ARM } from './mech/armillary.js';

/**
 * Top to bottom, in the Ptolemaic order. Lower decks are wider, so from the
 * side the machine reads as tiers. Tooth counts set the deferent radius
 * R = m(Z + Zi); the ranges below keep every epicycle clear of the column.
 */
export const DECKS = [
  { name: 'moon', label: '月', kind: 'arm', R: 1.6, ballR: 0.17 },
  { name: 'mercury', label: '水', kind: 'epicycle', Z: 22, Zi: 18, m: 0.06, ballR: 0.15 }, // R 2.4
  { name: 'venus', label: '金', kind: 'epicycle', Z: 30, Zi: 25, m: 0.08, ballR: 0.2 }, // R 4.4
  { name: 'sun', label: '日', kind: 'arm', R: 5.2, ballR: 0.34 },
  { name: 'mars', label: '火', kind: 'epicycle', Z: 26, Zi: 22, m: 0.1, ballR: 0.2 }, // R 4.8
  { name: 'jupiter', label: '木', kind: 'epicycle', Z: 34, Zi: 30, m: 0.1, ballR: 0.3 }, // R 6.4
  { name: 'saturn', label: '土', kind: 'epicycle', Z: 32, Zi: 28, m: 0.12, ballR: 0.24, ring: true }, // R 7.2
];

const TUBE_WALL = 0.05, TUBE_GAP = 0.015;
const DECK_CLEARANCE = 0.06; // between one deck's top and the next deck's flange
const BASE = 0.05; // top of the bearing plate

/**
 * Coaxial tubes, innermost first: the solid diurnal shaft, the fixed sleeve,
 * then the decks from the top down (the top deck gets the longest tubes).
 */
export function allocateTubes(decks = DECKS) {
  let r = ARM.shaftR + TUBE_GAP;
  const next = () => { const t = { rIn: r, rOut: r + TUBE_WALL }; r += TUBE_WALL + TUBE_GAP; return t; };
  const sleeve = next();
  const perDeck = decks.map((d) => (d.kind === 'arm' ? { tube: next() } : (() => { const central = next(); return { central, carrier: next() }; })()));
  return { shaft: { rIn: 0, rOut: ARM.shaftR }, sleeve, perDeck };
}

/**
 * @param {object} mats createMaterials() output (or test stubs)
 * @param {Record<string, {ball: THREE.Material, ring?: THREE.Material}>} looks per-deck ball materials
 */
export function buildOrrery(mats, looks = {}, { sunLon, site = { lat: 39.9042, lon: 116.4074 } } = {}) {
  const group = new THREE.Group();
  const alloc = allocateTubes();
  const tubes = alloc.perDeck;
  // Engraved faces need canvases (browser only); tests fall back to plain materials.
  const m2 = typeof mats.faces === 'function' ? Object.assign(Object.create(mats), mats.faces({ zodiac: DIAL.zodiac, ecliptic: ARM.ecliptic, horizon: ARM.horizon }, sunLon)) : mats;
  const built = new Array(DECKS.length);
  let y = BASE + DECK.flangeH + DECK_CLEARANCE;
  for (let i = DECKS.length - 1; i >= 0; i--) { // bottom-up
    const s = DECKS[i];
    const look = looks[s.name] ?? {};
    const common = { ...s, y0: y, ballMat: look.ball ?? mats.brassDark, ringMat: s.ring ? look.ring ?? mats.brassDark : undefined };
    const d = s.kind === 'arm'
      ? buildArmDeck({ ...common, tube: tubes[i].tube }, mats)
      : buildEpicycleDeck({ ...common, k: PLANETS[s.name].k, tubes: tubes[i] }, mats);
    built[i] = d;
    group.add(d.group);
    y = d.topY + DECK_CLEARANCE + DECK.flangeH;
  }

  // The armillary is made for one latitude; a new site means a new instrument.
  const armBase = built[0].topY + 0.1;
  let armillary = buildArmillary({ base: armBase, sleeve: alloc.sleeve, site }, m2);
  group.add(armillary.group);

  const colTubes = [
    { name: '周日轴', body: 'diurnal', ...alloc.shaft, top: armillary.diurnalTop, mat: 'iron' },
    { name: '固定套管', body: 'static', ...alloc.sleeve, top: armillary.sleeveTop },
  ];
  DECKS.forEach((s, i) => {
    const d = built[i];
    if (s.kind === 'arm') colTubes.push({ name: `${s.label}·驱动管`, body: `${s.name}:arm`, ...tubes[i].tube, top: d.carrierTop });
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
  const fixedProxies = [...built.flatMap((d) => d.proxies), ...column.proxies, ...dial.proxies];
  const fixedAllowed = built.flatMap((d) => [...d.allowed]);
  const fixedPairs = built.flatMap((d) => d.meshPairs);
  let proxies, allowed, meshPairs;
  const collect = () => {
    proxies = [...fixedProxies, ...armillary.proxies];
    allowed = new Set([...fixedAllowed, ...armillary.allowed]);
    meshPairs = [...fixedPairs, ...armillary.meshPairs];
  };
  collect();
  /** Rebuild the armillary for another site (no-op if it already fits). */
  function setSite(s) {
    if (s.lat === armillary.lat && s.lon === armillary.lon) return false;
    group.remove(armillary.group);
    armillary.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    armillary = buildArmillary({ base: armBase, sleeve: alloc.sleeve, site: s }, m2);
    group.add(armillary.group);
    collect();
    return true;
  }

  /** Solve one body at jd (only the ephemeris calls it needs). */
  function solve(name, sky, jd) {
    const pl = decks[name].kind === 'epicycle' ? solvePlanet(name, sky, jd) : solveSimple(name, sky, jd);
    pl.retro = pl.speed < 0;
    return pl;
  }
  const needs = (name) => (decks[name].kind === 'epicycle' ? ['sun', name] : [name]);

  return {
    group, decks, column, dial, setSite,
    get armillary() { return armillary; },
    get proxies() { return proxies; },
    get allowed() { return allowed; },
    get meshPairs() { return meshPairs; },
    order: DECKS.map((d) => d.name),
    /**
     * Drive every deck to jd and, given an observing site, the diurnal train.
     * @param {{lat:number, lon:number}} [site] degrees, north and east positive
     * @returns per-body solved state, plus `angles` {asc, mc, armc} when a site is given
     */
    update(eph, jd, site, { driveArmillary = true } = {}) {
      const sky = skyAt(eph, jd);
      const state = {};
      for (const d of built) { state[d.name] = solve(d.name, sky, jd); d.update(state[d.name]); }
      if (site) {
        setSite(site);
        const { armc } = eph.houseAngles(jd, site.lon, site.lat);
        state.angles = { ...eph.ascMc(jd, site.lon, site.lat), armc };
        if (driveArmillary) armillary.update(armc);
      }
      return state;
    },
    /** Ball position (plan) and retrograde flag of one body at jd, for trails. */
    sample(eph, name, jd) {
      const pl = solve(name, skyAt(eph, jd, needs(name)), jd);
      return { ...decks[name].ballXZ(pl), retro: pl.retro };
    },
  };
}
