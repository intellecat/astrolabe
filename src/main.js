import * as THREE from 'three';
import { fromWasm } from '@astrologer/ephemera';
import wasmUrl from '@astrologer/ephemera/wasm/ephemeris-1as.wasm?url';
import { skyAt, clampJd, JD_MIN, JD_MAX, DEG, formatLon } from './astro/sky.js';
import { solvePlanet, PLANETS } from './astro/rig.js';
import { createMaterials } from './mech/materials.js';
import { buildEpicycleDeck } from './mech/layer.js';
import { measureMesh } from './mech/check.js';
import { createStage, buildPlinth, tube } from './scene.js';
import { Trail } from './trail.js';
import './style.css';

const $ = (id) => document.getElementById(id);

async function main() {
  const eph = await fromWasm(await (await fetch(wasmUrl)).arrayBuffer());
  const stage = createStage($('view'));
  const mats = createMaterials(stage.renderer);
  const { scene } = stage;

  scene.add(buildPlinth(mats));

  // --- Mars deck (phase 1) ---------------------------------------------
  const mars = buildEpicycleDeck(
    { k: PLANETS.mars.k, Z: 26, Zi: 22, m: 0.1, y0: 0.6, ballR: 0.28, ballMat: mats.mars, centralTubeR: 0.2 },
    mats,
  );
  scene.add(mars.group);
  // Coaxial column: carrier tube (outer, ends under the arm), central tube (inner,
  // ends at the central gear), fixed Earth post (innermost).
  scene.add(tube(0.34, 0.05, 0.6, mats.brassLinear));
  scene.add(tube(0.2, 0.05, 0.6 + 0.12 + 0.04 + 0.14, mats.brassLinear));
  const earthR = 0.34;
  scene.add(tube(0.09, 0.05, mars.ballY - earthR * 0.9, mats.steel));
  const earth = new THREE.Mesh(new THREE.SphereGeometry(earthR, 64, 32), mats.earth);
  earth.position.y = mars.ballY;
  earth.castShadow = true;
  scene.add(earth);

  // --- truth → mechanism ------------------------------------------------
  const sampleMars = (jd) => {
    const pl = solvePlanet('mars', skyAt(eph, jd, ['sun', 'mars']), jd);
    const d = pl.dist * mars.R;
    return { pl, x: d * Math.cos(pl.lambda * DEG), z: -d * Math.sin(pl.lambda * DEG), retro: pl.retro };
  };
  const trail = new Trail({ sample: sampleMars, windowDays: 780, step: 1, y: mars.ballY });
  scene.add(trail.line);
  const syncRes = () => trail.setResolution($('view').clientWidth, $('view').clientHeight);
  syncRes();
  stage.onResize.push(syncRes);

  // --- time ---------------------------------------------------------------
  const nowJd = () => {
    const d = new Date();
    return eph.utcToJd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()).jdUt;
  };
  const S = { jd: nowJd(), playing: true, dir: 1, speed: 4, showTrail: true, showGears: true };

  // Speed slider: logarithmic, real-time (1/86400 d/s) … 100 d/s.
  const LMIN = Math.log10(1 / 86400), LMAX = Math.log10(100);
  const speedFromSlider = (v) => 10 ** (LMIN + (v / 1000) * (LMAX - LMIN));
  const sliderFromSpeed = (s) => ((Math.log10(s) - LMIN) / (LMAX - LMIN)) * 1000;
  const speedLabel = (s) => (s < 1 / 24 ? `${Math.round(s * 86400).toLocaleString()}× 实时` : `${s < 10 ? s.toFixed(2) : s.toFixed(0)} 天/秒`);

  // --- UI -----------------------------------------------------------------
  $('speed').value = sliderFromSpeed(S.speed);
  const pad = (n) => String(n).padStart(2, '0');
  const fmtDate = (jd) => {
    const c = eph.calendarDate(jd);
    const h = (c.day % 1) * 24, mi = Math.floor((h % 1) * 60);
    const y = c.year > 0 ? c.year : `${1 - c.year} BC`;
    return `${y}-${pad(c.month)}-${pad(Math.floor(c.day))} ${pad(Math.floor(h))}:${pad(mi)} UT`;
  };
  const setPlay = (p) => { S.playing = p; $('play').textContent = p ? '⏸' : '▶'; };
  $('play').onclick = () => setPlay(!S.playing);
  $('rev').onclick = () => { S.dir = -S.dir; $('rev').classList.toggle('on', S.dir < 0); };
  $('now').onclick = () => { S.jd = nowJd(); };
  $('speed').oninput = (e) => { S.speed = speedFromSlider(+e.target.value); };
  $('time').min = JD_MIN; $('time').max = JD_MAX; $('time').step = 0.5;
  $('time').oninput = (e) => { S.jd = +e.target.value; };
  $('time').onpointerdown = () => { S.wasPlaying = S.playing; setPlay(false); };
  $('time').onpointerup = () => setPlay(S.wasPlaying);
  $('preset').onclick = () => { S.jd = eph.utcToJd(2024, 10, 1).jdUt; S.speed = 6; S.dir = 1; $('rev').classList.remove('on'); $('speed').value = sliderFromSpeed(S.speed); setPlay(true); };
  $('date').onchange = (e) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(e.target.value);
    if (m) { const r = eph.utcToJd(+m[1], +m[2], +m[3], +m[4], +m[5], 0); if (r) S.jd = clampJd(r.jdUt); }
  };
  const viewBtns = { '3d': $('v3d'), top: $('vtop') };
  for (const [v, b] of Object.entries(viewBtns)) b.onclick = () => { stage.setView(v); Object.values(viewBtns).forEach((x) => x.classList.toggle('on', x === b)); };
  $('trail').onclick = () => { S.showTrail = !S.showTrail; trail.line.visible = S.showTrail; $('trail').classList.toggle('on', S.showTrail); };
  $('gears').onclick = () => {
    S.showGears = !S.showGears;
    $('gears').classList.toggle('on', S.showGears);
    mars.group.traverse((o) => { if (o.isMesh) o.visible = S.showGears || o === mars.ball; });
  };
  window.addEventListener('keydown', (e) => { if (e.code === 'Space' && e.target.tagName !== 'INPUT') { e.preventDefault(); setPlay(!S.playing); } });

  const text = (id, s) => { const el = $(id); if (el.textContent !== s) el.textContent = s; };

  // --- loop -----------------------------------------------------------------
  let last = performance.now();
  let meshWorst = 0;
  function frame(now) {
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    if (S.playing) {
      S.jd += S.dir * S.speed * dt;
      if (S.jd <= JD_MIN || S.jd >= JD_MAX) setPlay(false);
    }
    S.jd = clampJd(S.jd);

    const sky = skyAt(eph, S.jd, ['sun', 'mars']);
    const pl = solvePlanet('mars', sky, S.jd);
    mars.update(pl);
    const d = pl.dist * mars.R;
    if (S.showTrail) trail.update(S.jd, { x: d * Math.cos(pl.lambda * DEG), z: -d * Math.sin(pl.lambda * DEG), retro: pl.retro });

    scene.updateMatrixWorld();
    const m = measureMesh(mars.meshPairs);
    meshWorst = Math.max(meshWorst * 0.999, m.worst);
    if (m.worst > 0.01) console.error(`meshing slip ${m.worst.toFixed(4)} tooth at ${m.worstName}`, S.jd);

    stage.render();

    text('o-date', fmtDate(S.jd));
    text('o-sun', formatLon(sky.sun.lon));
    text('o-mars', formatLon(sky.mars.lon));
    text('o-mspd', `${sky.mars.speed >= 0 ? '+' : ''}${sky.mars.speed.toFixed(3)}°/日`);
    const st = Math.abs(sky.mars.speed) < 0.02 ? '留' : pl.retro ? '逆行' : '顺行';
    text('o-mstate', st);
    $('o-mstate').className = st === '逆行' ? 'retro' : st === '留' ? 'station' : 'direct';
    text('o-mesh', `${(meshWorst * 100).toFixed(4)}% 齿距`);
    text('o-speed', speedLabel(S.speed));
    if (document.activeElement !== $('time')) $('time').value = S.jd;
    requestAnimationFrame(frame);
  }
  $('loading').remove();
  window.__orrery = { S, eph, stage }; // for automated checks
  requestAnimationFrame(frame);
}

main().catch((e) => { $('loading').textContent = `加载失败：${e.message}`; console.error(e); });
