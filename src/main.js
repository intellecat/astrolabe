import { fromWasm } from '@astrologer/ephemera';
import wasmUrl from '@astrologer/ephemera/wasm/ephemeris-1as.wasm?url';
import { clampJd, JD_MIN, JD_MAX, formatLon } from './astro/sky.js';
import { createMaterials } from './mech/materials.js';
import { measureMesh } from './mech/check.js';
import { findCollisions } from './mech/collision.js';
import { createStage, buildPlinth } from './scene.js';
import { buildOrrery } from './orrery.js';
import { Trail } from './trail.js';
import './style.css';

const $ = (id) => document.getElementById(id);

// Display data per body: glyph, trail window (≈ one synodic cycle) and colour.
const BODY = {
  moon: { glyph: '☽', name: '月亮', window: 27.3, step: 0.2, color: '#d9dde3' },
  mercury: { glyph: '☿', name: '水星', window: 116, step: 0.5, color: '#b8c2cc' },
  venus: { glyph: '♀', name: '金星', window: 584, step: 1, color: '#f3e3b5' },
  sun: { glyph: '☉', name: '太阳', window: 365.25, step: 2, color: '#ffc96b' },
  mars: { glyph: '♂', name: '火星', window: 780, step: 1, color: '#f0a070' },
  jupiter: { glyph: '♃', name: '木星', window: 399, step: 2, color: '#e3c49a' },
  saturn: { glyph: '♄', name: '土星', window: 378, step: 2, color: '#e9dcae' },
};
const STATION = 0.02; // °/day: below this a planet is shown as stationary (留)

async function main() {
  const eph = await fromWasm(await (await fetch(wasmUrl)).arrayBuffer());
  const stage = createStage($('view'));
  const mats = createMaterials(stage.renderer);
  const { scene } = stage;

  scene.add(buildPlinth(mats));
  const orrery = buildOrrery(mats, mats.looks);
  scene.add(orrery.group);

  // The bodies (and Saturn's ring) stay when the mechanism is hidden ("齿轮" toggle).
  const keep = new Set([orrery.column.earth]);
  for (const d of Object.values(orrery.decks)) {
    keep.add(d.ball);
    d.ball.parent.traverse((o) => { if (o.isMesh && o.geometry.type === 'RingGeometry') keep.add(o); });
  }

  // --- trails ---------------------------------------------------------------
  const trails = {};
  for (const name of orrery.order) {
    const b = BODY[name];
    const t = new Trail({ sample: (jd) => orrery.sample(eph, name, jd), windowDays: b.window, step: b.step, y: orrery.decks[name].ballY, pro: b.color, width: name === 'sun' ? 1.4 : 2 });
    trails[name] = t;
    scene.add(t.line);
  }
  const syncRes = () => Object.values(trails).forEach((t) => t.setResolution($('view').clientWidth, $('view').clientHeight));
  syncRes();
  stage.onResize.push(syncRes);

  // --- read-out table ---------------------------------------------------------
  $('bodies').innerHTML = orrery.order.map((n) => `<tr id="row-${n}"><td class="g">${BODY[n].glyph}︎</td><td>${BODY[n].name}</td><td class="lon"></td><td class="st"></td></tr>`).join('');
  const rows = Object.fromEntries(orrery.order.map((n) => {
    const r = $(`row-${n}`);
    return [n, { lon: r.querySelector('.lon'), st: r.querySelector('.st') }];
  }));

  // --- time -------------------------------------------------------------------
  const nowJd = () => {
    const d = new Date();
    return eph.utcToJd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()).jdUt;
  };
  const S = { jd: nowJd(), playing: true, dir: 1, speed: 4, showTrail: false, showGears: true }; // trails start hidden

  // Speed slider: logarithmic, real-time (1/86400 d/s) … 100 d/s.
  const LMIN = Math.log10(1 / 86400), LMAX = Math.log10(100);
  const speedFromSlider = (v) => 10 ** (LMIN + (v / 1000) * (LMAX - LMIN));
  const sliderFromSpeed = (s) => ((Math.log10(s) - LMIN) / (LMAX - LMIN)) * 1000;
  const speedLabel = (s) => (s < 1 / 24 ? `${Math.round(s * 86400).toLocaleString()}× 实时` : `${s < 10 ? s.toFixed(2) : s.toFixed(0)} 天/秒`);

  // --- UI ---------------------------------------------------------------------
  $('speed').value = sliderFromSpeed(S.speed);
  const pad = (n) => String(n).padStart(2, '0');
  const fmtDate = (jd) => {
    const c = eph.calendarDate(jd);
    const h = (c.day % 1) * 24, mi = Math.floor((h % 1) * 60);
    return `${c.year}-${pad(c.month)}-${pad(Math.floor(c.day))} ${pad(Math.floor(h))}:${pad(mi)} UT`;
  };
  const setPlay = (p) => { S.playing = p; $('play').textContent = p ? '⏸' : '▶'; };
  const setSpeed = (s) => { S.speed = s; $('speed').value = sliderFromSpeed(s); };
  $('play').onclick = () => setPlay(!S.playing);
  $('rev').onclick = () => { S.dir = -S.dir; $('rev').classList.toggle('on', S.dir < 0); };
  $('now').onclick = () => { S.jd = nowJd(); };
  $('speed').oninput = (e) => { S.speed = speedFromSlider(+e.target.value); };
  $('time').min = JD_MIN; $('time').max = JD_MAX; $('time').step = 0.5;
  $('time').oninput = (e) => { S.jd = +e.target.value; };
  $('time').onpointerdown = () => { S.wasPlaying = S.playing; setPlay(false); };
  $('time').onpointerup = () => setPlay(S.wasPlaying);
  $('preset').onclick = () => { S.jd = eph.utcToJd(2024, 10, 1).jdUt; setSpeed(6); setTrails(true); S.dir = 1; $('rev').classList.remove('on'); setPlay(true); };
  $('date').onchange = (e) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(e.target.value);
    if (m) { const r = eph.utcToJd(+m[1], +m[2], +m[3], +m[4], +m[5], 0); if (r) S.jd = clampJd(r.jdUt); }
  };
  const viewBtns = { '3d': $('v3d'), top: $('vtop') };
  for (const [v, b] of Object.entries(viewBtns)) b.onclick = () => { stage.setView(v); Object.values(viewBtns).forEach((x) => x.classList.toggle('on', x === b)); };
  const setTrails = (on) => {
    S.showTrail = on;
    Object.values(trails).forEach((t) => { t.line.visible = on; });
    $('trail').classList.toggle('on', on);
    $('trail').setAttribute('aria-pressed', on);
    $('legend').hidden = !on;
  };
  setTrails(S.showTrail);
  $('trail').onclick = () => setTrails(!S.showTrail);
  $('gears').onclick = () => {
    S.showGears = !S.showGears;
    $('gears').classList.toggle('on', S.showGears);
    orrery.group.traverse((o) => { if (o.isMesh) o.visible = S.showGears || keep.has(o); });
    stage.key.castShadow = S.showGears; // bare balls' shadows read as smudges on the chart
  };
  window.addEventListener('keydown', (e) => { if (e.code === 'Space' && e.target.tagName !== 'INPUT') { e.preventDefault(); setPlay(!S.playing); } });

  const text = (el, s) => { if (el.textContent !== s) el.textContent = s; };

  // --- loop -------------------------------------------------------------------
  let last = performance.now();
  let meshWorst = 0, frame = 0, clashes = 0;
  function tick(now) {
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    if (S.playing) {
      S.jd += S.dir * S.speed * dt;
      if (S.jd <= JD_MIN || S.jd >= JD_MAX) setPlay(false);
    }
    S.jd = clampJd(S.jd);

    const state = orrery.update(eph, S.jd);
    if (S.showTrail) for (const n of orrery.order) trails[n].update(S.jd, { ...orrery.decks[n].ballXZ(state[n]), retro: state[n].retro });

    scene.updateMatrixWorld();
    const m = measureMesh(orrery.meshPairs);
    meshWorst = Math.max(meshWorst * 0.999, m.worst);
    if (m.worst > 0.01) console.error(`meshing slip ${m.worst.toFixed(4)} tooth at ${m.worstName}`, S.jd);
    if (frame++ % 2 === 0) { // interference: every other frame is plenty
      const hits = findCollisions(orrery.proxies, orrery.allowed);
      clashes = hits.length;
      if (hits.length) console.error('parts intersect:', hits.map((h) => `${h.a} × ${h.b}`).join(', '), S.jd);
    }

    stage.render();

    text($('o-date'), fmtDate(S.jd));
    for (const n of orrery.order) {
      const st = state[n];
      text(rows[n].lon, formatLon(st.lambda));
      const label = n === 'sun' || n === 'moon' ? '' : Math.abs(st.speed) < STATION ? '留' : st.retro ? '逆' : '';
      text(rows[n].st, label);
      rows[n].st.className = `st ${label === '逆' ? 'retro' : label === '留' ? 'station' : ''}`;
    }
    text($('o-mesh'), `${(meshWorst * 100).toFixed(4)}% 齿距`);
    text($('o-clash'), clashes ? `${clashes} 处` : '无');
    $('o-clash').className = clashes ? 'bad' : '';
    text($('o-speed'), speedLabel(S.speed));
    if (document.activeElement !== $('time')) $('time').value = S.jd;
    requestAnimationFrame(tick);
  }
  $('loading').remove();
  window.__orrery = { S, eph, stage, orrery }; // for automated checks
  requestAnimationFrame(tick);
}

main().catch((e) => { $('loading').textContent = `加载失败：${e.message}`; console.error(e); });
