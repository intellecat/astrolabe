import { fromWasm } from '@astrologer/ephemera';
import wasmUrl from '@astrologer/ephemera/wasm/ephemeris-1as.wasm?url';
import { clampJd, JD_MIN, JD_MAX, formatLon, skyAt } from './astro/sky.js';
import { CITIES } from './astro/sites.js';
import { localToJd, jdToLocal, fmtOffset, validZone } from './astro/time.js';
import { DIAL } from './mech/dial.js';
import { createMaterials, ENGRAVE_FONTS } from './mech/materials.js';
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
  // Clean frame for filming, leaving orbit and playback active.
  const setClean = (clean) => {
    if (clean && document.activeElement.closest('#bar,#panel')) document.activeElement.blur();
    $('panel').style.display = $('bar').style.display = clean ? 'none' : '';
  };
  setClean(new URLSearchParams(location.search).has('clean'));
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyH' && !e.repeat && !e.altKey && !e.ctrlKey && !e.metaKey &&
        !e.target.closest('input:not([type=range]),select,textarea,[contenteditable]')) {
      setClean($('panel').style.display !== 'none');
    }
  });
  const eph = await fromWasm(await (await fetch(wasmUrl)).arrayBuffer());
  const stage = createStage($('view'));
  // Engraving fonts must be loaded before the dial is drawn onto its canvases.
  const fontsReady = Promise.all(ENGRAVE_FONTS.map((f) => document.fonts.load(`64px ${f}`, f.includes('Symbols') ? '♈♉♊' : 'AQVARIVS 10')));
  await Promise.race([fontsReady.catch(() => {}), new Promise((r) => setTimeout(r, 4000))]);
  const mats = createMaterials(stage.renderer);
  // Calendar ring: the Sun's longitude at noon on each day of a common year.
  const jan1 = eph.utcToJd(2025, 1, 1, 12, 0, 0).jdUt;
  const sunLon = Array.from({ length: 365 }, (_, i) => skyAt(eph, jan1 + i, ['sun']).sun.lon);
  const { scene } = stage;

  const plinth = buildPlinth(mats, DIAL.plinthR);
  scene.add(plinth);
  const orrery = buildOrrery(mats, mats.looks, { sunLon });
  scene.add(orrery.group);

  // The bodies (and Saturn's ring) stay when the mechanism is hidden ("齿轮" toggle).
  // With the mechanism hidden, the bodies, the Earth and the dial stay.
  const keep = new Set();
  const keepAll = (root) => root.traverse((o) => { if (o.isMesh) keep.add(o); });
  keepAll(orrery.dial.group);
  keep.add(orrery.earth);
  for (const d of Object.values(orrery.decks)) {
    keep.add(d.ball);
    d.ball.parent.traverse((o) => { if (o.isMesh && o.userData.satellite) keep.add(o); });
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
  const S = { jd: nowJd(), playing: true, dir: 1, speed: 4, showTrail: false, showGears: true, follow: true }; // trails start hidden

  // --- observing site (remembered in this browser) ------------------------------
  const loadSite = () => {
    try {
      const v = JSON.parse(localStorage.getItem('orrery.site'));
      if (v && Number.isFinite(v.lat) && Number.isFinite(v.lon) && validZone(v.tz)) return v;
    } catch { /* storage unavailable */ }
    return { ...CITIES[0] };
  };
  S.site = loadSite();
  const saveSite = () => { try { localStorage.setItem('orrery.site', JSON.stringify(S.site)); } catch { /* ignore */ } };
  const ownZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const zones = [...new Set([...CITIES.map((c) => c.tz), 'UTC', ownZone].filter(validZone))];
  $('tz').innerHTML = zones.map((z) => `<option value="${z}">${z}</option>`).join('');
  $('city').innerHTML = [...CITIES.map((c, i) => `<option value="${i}">${c.name}</option>`), '<option value="custom">自定义</option>'].join('');
  const showSite = () => {
    const i = CITIES.findIndex((c) => c.lat === S.site.lat && c.lon === S.site.lon && c.tz === S.site.tz);
    $('city').value = i >= 0 ? String(i) : 'custom';
    $('tz').value = S.site.tz;
    $('lat').value = S.site.lat;
    $('lon').value = S.site.lon;
  };
  showSite();
  $('city').onchange = (e) => { if (e.target.value !== 'custom') { S.site = { ...CITIES[+e.target.value] }; showSite(); saveSite(); } };
  $('tz').onchange = (e) => { S.site = { ...S.site, name: '自定义', tz: e.target.value }; showSite(); saveSite(); };
  for (const id of ['lat', 'lon']) {
    $(id).onchange = (e) => {
      const v = +e.target.value, lim = id === 'lat' ? 89.9 : 180;
      if (!Number.isFinite(v) || Math.abs(v) > lim) { showSite(); return; }
      S.site = { ...S.site, name: '自定义', [id]: v };
      showSite();
      saveSite();
    };
  }

  // Speed slider: logarithmic, real-time (1/86400 d/s) … 100 d/s.
  const LMIN = Math.log10(1 / 86400), LMAX = Math.log10(100);
  const speedFromSlider = (v) => 10 ** (LMIN + (v / 1000) * (LMAX - LMIN));
  const sliderFromSpeed = (s) => ((Math.log10(s) - LMIN) / (LMAX - LMIN)) * 1000;
  const speedLabel = (s) => (s < 1 / 24 ? `${Math.round(s * 86400).toLocaleString()}× 实时` : `${s < 10 ? s.toFixed(2) : s.toFixed(0)} 天/秒`);

  // --- UI ---------------------------------------------------------------------
  $('speed').value = sliderFromSpeed(S.speed);
  const pad = (n) => String(n).padStart(2, '0');
  const fmt = (t) => `${t.year}-${pad(t.month)}-${pad(t.day)} ${pad(t.hour)}:${pad(t.minute)}`;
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
    // Local wall-clock time at the chosen site.
    if (m) { const r = localToJd(eph, { year: +m[1], month: +m[2], day: +m[3], hour: +m[4], minute: +m[5] }, S.site.tz); if (r) S.jd = clampJd(r.jdUt); }
  };
  // Inspection cameras never change the simulation or the user's orbit.
  const viewBtns = { '3d': $('v3d'), top: $('vtop') };
  let detail = null;
  const setDetail = (mode) => {
    detail = mode;
    const planet = mode?.startsWith('body:') ? mode.slice(5) : null;
    const subject = orrery.decks[planet || 'moon'];
    const earthView = mode === 'earth';
    stage.setDetail(mode, earthView ? orrery.earth : mode === 'shadows' ? orrery.decks.saturn.gearMeshes[2] : subject.ball);
    const base = mode === 'base';
    plinth.visible = orrery.dial.group.visible = orrery.earth.visible = !base;
    if (earthView) plinth.visible = orrery.dial.group.visible = false;
    if (planet || mode === 'shadows') orrery.earth.visible = false;
    for (const deck of Object.values(orrery.decks)) {
      deck.group.visible = !base && !earthView && (!planet || deck === subject) &&
        (mode !== 'train' || deck.name === 'moon') &&
        (mode !== 'shadows' || deck.name === 'saturn');
    }
    for (const [v, b] of Object.entries(viewBtns)) b.classList.toggle('on', !mode && v === stage.view);
    for (const t of Object.values(trails)) t.line.visible = S.showTrail && !mode;
  };
  for (const [v, b] of Object.entries(viewBtns)) b.onclick = () => {
    stage.setView(v);
    setDetail(null);
  };
  const shortcuts = { KeyZ: 'dial', KeyE: 'earth', KeyM: 'phase', KeyG: 'train', KeyB: 'base', KeyS: 'shadows' };
  orrery.order.forEach((name,i) => { shortcuts['Digit' + (i + 1)] = 'body:' + name; });
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.altKey || e.metaKey || e.ctrlKey ||
        e.target.closest('input:not([type=range]),select,textarea,[contenteditable]')) return;
    if (/^Digit/.test(e.code) && e.target.closest('input')) return;
    if (detail === 'dial' && ['ArrowLeft','ArrowRight'].includes(e.code) && !e.target.closest('input')) {
      e.preventDefault();
      stage.dialSign = (stage.dialSign + (e.code === 'ArrowLeft' ? 11 : 1)) % 12;
      return;
    }
    const mode = shortcuts[e.code];
    if (mode) {
      if (mode !== 'phase' && mode !== 'dial' && !S.showGears) $('gears').click();
      setDetail(detail === mode ? null : mode);
    }
    if (e.code === 'Escape' && detail) setDetail(null);
  });
  $('follow').onclick = () => {
    S.follow = !S.follow;
    $('follow').classList.toggle('on', S.follow);
    $('follow').setAttribute('aria-pressed', S.follow);
  };
  // Top view: roll the camera so the Ascendant sits on the left (standard chart);
  // without following, 0° Aries is on the right. Faster than ~1 h/s the roll is held.
  // Top-view roll is held while playing faster than ~2 h/s (the chart would spin).
  const FOLLOW_MAX_SPEED = 1 / 12;
  const tooFast = () => S.playing && S.speed > FOLLOW_MAX_SPEED;
  let chartUp = (180 - 90) * Math.PI / 180;
  const rollChart = (asc) => {
    const fast = tooFast();
    if (S.follow && !fast) chartUp = ((asc - 90) * Math.PI) / 180;
    else if (!S.follow) chartUp = Math.PI / 2;
    stage.ortho.up.set(Math.cos(chartUp), 0, -Math.sin(chartUp));
    $('follow').classList.toggle('held', S.follow && fast);
  };
  const setTrails = (on) => {
    S.showTrail = on;
    Object.values(trails).forEach((t) => { t.line.visible = on && !detail; });
    $('trail').classList.toggle('on', on);
    $('trail').setAttribute('aria-pressed', on);
    $('legend').hidden = !on;
  };
  setTrails(S.showTrail);
  $('trail').onclick = () => setTrails(!S.showTrail);
  $('gears').onclick = () => {
    if (detail && detail !== 'phase') setDetail(null);
    S.showGears = !S.showGears;
    $('gears').classList.toggle('on', S.showGears);
    // A ball rides on its output gear. Hiding the parent would hide it too.
    orrery.group.traverse((o) => {
      if (o.isMesh && !keep.has(o)) {
        if (S.showGears) o.layers.enable(0);
        else o.layers.disable(0);
      }
    });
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

    const state = orrery.update(eph, S.jd, S.site);
    const { asc, mc } = state.angles;
    rollChart(asc);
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

    const loc = jdToLocal(eph, S.jd, S.site.tz);
    text($('o-local'), `${fmt(loc)}  ${S.site.name} ${fmtOffset(loc.offMin)}`);
    text($('o-brief'), `${fmt(loc)} ${S.site.name}`);
    text($('o-ut'), `UT ${fmt(jdToLocal(eph, S.jd, 'UTC'))}`);
    text($('o-asc'), formatLon(asc));
    text($('o-mc'), formatLon(mc));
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
