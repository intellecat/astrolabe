import { fromWasm } from '@astrologer/ephemera';
import wasmUrl from '@astrologer/ephemera/wasm/ephemeris-1as.wasm?url';
import { clampJd, JD_MIN, JD_MAX, SIGN_NAMES, skyAt } from './astro/sky.js';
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
  moon: { glyph: '☽', name: 'Moon', window: 27.3, step: 0.2, color: '#d9dde3' },
  mercury: { glyph: '☿', name: 'Mercury', window: 116, step: 0.5, color: '#b8c2cc' },
  venus: { glyph: '♀', name: 'Venus', window: 584, step: 1, color: '#f3e3b5' },
  sun: { glyph: '☉', name: 'Sun', window: 365.25, step: 2, color: '#ffc96b' },
  mars: { glyph: '♂', name: 'Mars', window: 780, step: 1, color: '#f0a070' },
  jupiter: { glyph: '♃', name: 'Jupiter', window: 399, step: 2, color: '#e3c49a' },
  saturn: { glyph: '♄', name: 'Saturn', window: 378, step: 2, color: '#e9dcae' },
};
const STATION = 0.02; // °/day: below this a planet is shown as stationary

async function main() {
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
  $('bodies').innerHTML = orrery.order.map((n) => `<tr id="row-${n}"><td><button data-body="${n}" title="View ${BODY[n].name} close-up"><span class="g" aria-hidden="true">${BODY[n].glyph}︎</span>${BODY[n].name}</button></td><td class="lon"></td><td class="st"></td></tr>`).join('');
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
  const siteIndex = site => CITIES.findIndex(c => c.lat === site.lat && c.lon === site.lon && c.tz === site.tz);
  const loadSite = () => {
    try {
      const v = JSON.parse(localStorage.getItem('orrery.site'));
      if (v && Number.isFinite(v.lat) && Number.isFinite(v.lon) && validZone(v.tz)) {
        // Resolve saved sites by coordinates so older display names follow the UI language.
        const { lat, lon, tz } = v;
        return { lat, lon, tz, name: CITIES[siteIndex(v)]?.name ?? 'Custom' };
      }
    } catch { /* storage unavailable */ }
    return { ...CITIES.find(city => city.tz === 'Europe/London') };
  };
  S.site = loadSite();
  const saveSite = () => { try { localStorage.setItem('orrery.site', JSON.stringify(S.site)); } catch { /* ignore */ } };
  const pad=n=>String(n).padStart(2,'0');
  function formatLon(degrees){
    const minutes=Math.round(((degrees%360+360)%360)*60)%21600;
    return SIGN_NAMES[Math.floor(minutes/1800)]+' '+pad(Math.floor(minutes/60)%30)+'°'+pad(minutes%60)+'′';
  }
  const fmt=t=>t.year+'-'+pad(t.month)+'-'+pad(t.day)+' '+pad(t.hour)+':'+pad(t.minute);
  const text=(el,s)=>{if(el.textContent!==s)el.textContent=s;};
  function setPlay(p){
    S.playing=p;
    $('play').classList.toggle('paused',!p);
    $('play').title=(p?'Pause':'Play')+' (Space)';
    $('play').setAttribute('aria-label',p?'Pause':'Play');
  }

  // A single open panel. Editing holds time until the user applies or cancels.
  function layoutChart(open){
    document.body.classList.toggle('chart-open',open);
    window.dispatchEvent(new Event('resize'));
  }
  let opener=null,resume=false,edited=false;
  function closePop(focus=true){
    if(!opener)return;
    const btn=opener;
    opener=null;
    $(btn.dataset.pop).hidden=true;
    if(btn.id==='data')layoutChart(false);
    btn.setAttribute('aria-expanded',false);
    if(btn.id==='when')setPlay(resume);
    if(focus)btn.focus({preventScroll:true});
  }
  for(const btn of document.querySelectorAll('[data-pop]')){
    const panel=$(btn.dataset.pop);
    btn.setAttribute('aria-controls',panel.id);
    btn.onclick=()=>{
      const open=opener===btn;
      closePop(false);
      if(open)return;
      opener=btn;
      if(btn.id==='when')edit();
      panel.hidden=false;
      if(btn.id==='data')layoutChart(true);
      btn.setAttribute('aria-expanded',true);
      (panel.querySelector('[aria-pressed=true]')||panel.querySelector('button,input'))?.focus({preventScroll:true});
    };
  }
  $('close').onclick=()=>closePop();
  document.addEventListener('pointerdown',e=>{
    if(!e.target.closest('.pop,[data-pop]'))closePop(false);
  });
  $('play').onclick=()=>{closePop(false);setPlay(!S.playing);};
  const rates=[[1/86400,'Real time'],[1/24,'1 h/s'],[.25,'6 h/s'],[1,'1 d/s'],
    [4,'4 d/s'],[10,'10 d/s'],[30,'30 d/s'],[100,'100 d/s']];
  function showRate(){
    rates.forEach(([speed,label],i)=>{
      const active=speed===S.speed;
      $('rates').children[i].setAttribute('aria-pressed',active);
      if(active)text($('o-speed'),(S.dir<0?'−':'')+label);
    });
  }
  for(const [speed,label] of rates){
    const btn=document.createElement('button');
    btn.textContent=label;
    btn.onclick=()=>{S.speed=speed;showRate();closePop();};
    $('rates').append(btn);
  }
  $('rev').onchange=()=>{S.dir=$('rev').checked?-1:1;showRate();};
  showRate();

  const zones=new Set([...CITIES.map(c=>c.tz),'UTC',S.site.tz,
    Intl.DateTimeFormat().resolvedOptions().timeZone,...(Intl.supportedValuesOf?.('timeZone')??[])]);
  for(const zone of zones)$('tz').add(new Option(zone,zone));
  CITIES.forEach((c,i)=>$('city').add(new Option(c.name,String(i))));
  $('city').add(new Option('Custom coordinates','custom'));
  function draft(){
    return $('city').value==='custom'
      ? {name:'Custom',tz:$('tz').value,lat:+$('lat').value,lon:+$('lon').value}
      : {...CITIES[+$('city').value]};
  }
  const civil=(jd,tz)=>fmt(jdToLocal(eph,jd,tz)).replace(' ','T');
  function showDraft(){
    const custom=$('city').value==='custom';
    const site=draft();
    $('custom').hidden=!custom;
    for(const id of ['tz','lat','lon']){
      $(id).disabled=!custom;
      if(!custom)$(id).value=site[id];
    }
    $('date').min=civil(JD_MIN,site.tz);
    $('date').max=civil(JD_MAX,site.tz);
    if(!edited)$('date').value=civil(S.jd,site.tz);
  }
  function edit(){
    resume=S.playing;setPlay(false);edited=false;
    const i=siteIndex(S.site);
    $('city').value=i<0?'custom':String(i);
    for(const id of ['lat','lon','tz'])$(id).value=S.site[id];
    $('error').hidden=true;
    showDraft();
  }
  function apply(jd){
    S.jd=clampJd(jd);S.site=draft();saveSite();
    resume=false;closePop();setPlay(false);
  }
  $('city').onchange=$('tz').onchange=showDraft;
  $('date').oninput=()=>{edited=true;};
  $('editor').oninput=()=>{$('error').hidden=true;};
  $('now').onclick=()=>{
    const jd=nowJd();
    $('date').value=civil(jd,draft().tz);edited=true;
    if($('editor').reportValidity())apply(jd);
  };
  $('editor').onsubmit=e=>{
    e.preventDefault();
    if(!edited){apply(S.jd);return;}
    const [year,month,day,hour,minute]=$('date').value.split(/[-T:]/).map(Number);
    const {tz}=draft();
    const r=localToJd(eph,{year,month,day,hour,minute},tz);
    if(!r||civil(r.jdUt,tz)!==$('date').value){
      $('error').textContent='This local time does not exist. Check the date and daylight saving time.';
      $('error').hidden=false;return;
    }
    apply(r.jdUt);
  };

  const clean=()=>document.body.classList.contains('clean');
  let timer,touch;
  function setClean(value,announce=true){
    closePop(false);
    document.body.classList.toggle('clean',value);
    $('notice').hidden=!value||!announce;
    $('notice').textContent='Tap or press H to restore controls';
    clearTimeout(timer);timer=setTimeout(()=>{$('notice').hidden=true;},1900);
    window.dispatchEvent(new Event('resize'));
  }
  $('hide').onclick=()=>setClean(true);
  $('view').addEventListener('pointerdown',e=>{touch=e.isPrimary?[e.clientX,e.clientY]:null;});
  $('view').addEventListener('pointerup',e=>{
    if(clean()&&touch&&Math.hypot(touch[0]-e.clientX,touch[1]-e.clientY)<6)setClean(false);
    touch=null;
  });
  if(new URLSearchParams(location.search).has('clean'))setClean(true,false);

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
    for(const [v,b] of Object.entries(viewBtns))b.setAttribute('aria-pressed',!mode&&v===stage.view);
    $('exit').hidden=!mode;
    text($('o-camera'),mode?'Detail':stage.view==='3d'?'3D':'Top');
    $('follow-row').hidden=stage.view!=='top'||!!mode;
    for (const t of Object.values(trails)) t.line.visible = S.showTrail && !mode;
  };
  for (const [v, b] of Object.entries(viewBtns)) b.onclick = () => {
    closePop();stage.setView(v);
    setDetail(null);
  };
  const shortcuts = { KeyZ: 'dial', KeyE: 'earth', KeyM: 'phase', KeyG: 'train', KeyB: 'base', KeyS: 'shadows' };
  orrery.order.forEach((name,i) => { shortcuts['Digit' + (i + 1)] = 'body:' + name; });
  $('exit').onclick=()=>setDetail(null);
  $('reset').onclick=()=>{closePop();setDetail(null);stage.resetView();};
  function inspect(mode){
    closePop(false);
    if(mode!=='phase'&&mode!=='dial'&&!S.showGears)$('gears').click();
    setDetail(detail===mode?null:mode);
  }
  $('bodies').onclick=e=>{
    const button=e.target.closest('[data-body]');
    if(button)inspect('body:'+button.dataset.body);
  };
  window.addEventListener('keydown',e=>{
    if(e.repeat||e.altKey||e.metaKey||e.ctrlKey)return;
    if(e.code==='Escape'){
      if(opener)closePop();
      else if(clean())setClean(false);
      else if(detail)setDetail(null);
      return;
    }
    if(opener&&e.code==='Tab'){
      const list=[...$(opener.dataset.pop).querySelectorAll('button,input,select')].filter(n=>n.offsetWidth&&!n.disabled);
      if(document.activeElement===list[e.shiftKey?0:list.length-1]){
        e.preventDefault();list[e.shiftKey?list.length-1:0].focus();
      }
    }
    if(e.target.closest('input,select,textarea,[contenteditable]'))return;
    if(e.code==='KeyH'){setClean(!clean());return;}
    if(e.code==='Space'&&(!e.target.closest('button')||(!opener&&e.target.matches('#bar button:not(:focus-visible)')))){
      e.preventDefault();closePop(false);setPlay(!S.playing);return;
    }
    if (detail === 'dial' && ['ArrowLeft','ArrowRight'].includes(e.code) && !e.target.closest('input')) {
      e.preventDefault();
      stage.dialSign = (stage.dialSign + (e.code === 'ArrowLeft' ? 11 : 1)) % 12;
      return;
    }
    if(shortcuts[e.code])inspect(shortcuts[e.code]);
  });
  $('follow').onchange=()=>{S.follow=$('follow').checked;};
  // Top view: roll the camera so the Ascendant sits on the left (standard chart);
  // Without following, 0° Aries is on the right.
  // Top-view roll is held while playing faster than ~2 h/s (the chart would spin).
  const FOLLOW_MAX_SPEED = 1 / 12;
  const tooFast = () => S.playing && S.speed > FOLLOW_MAX_SPEED;
  let chartUp = (180 - 90) * Math.PI / 180;
  const rollChart = (asc) => {
    const fast = tooFast();
    if (S.follow && !fast) chartUp = ((asc - 90) * Math.PI) / 180;
    else if (!S.follow) chartUp = Math.PI / 2;
    stage.ortho.up.set(Math.cos(chartUp), 0, -Math.sin(chartUp));
    $('held').hidden=!S.follow||!fast||$('follow-row').hidden;
  };
  const setTrails = (on) => {
    S.showTrail = on;
    Object.values(trails).forEach((t) => { t.line.visible = on && !detail; });
    $('trail').checked=on;
    $('legend').hidden = !on;
  };
  setTrails(S.showTrail);
  $('trail').onclick = () => setTrails(!S.showTrail);
  $('gears').onclick = () => {
    if (detail && detail !== 'phase') setDetail(null);
    S.showGears = !S.showGears;
    $('gears').checked=S.showGears;
    // A ball rides on its output gear. Hiding the parent would hide it too.
    orrery.group.traverse((o) => {
      if (o.isMesh && !keep.has(o)) {
        if (S.showGears) o.layers.enable(0);
        else o.layers.disable(0);
      }
    });
    stage.key.castShadow = S.showGears; // bare balls' shadows read as smudges on the chart
  };
  const debug=new URLSearchParams(location.search).has('debug');
  // Stop re-drawing expensive shadows when a paused camera has settled.
  let dirty=true;
  const invalidate=()=>{dirty=true;};
  stage.onResize.push(invalidate);
  for(const control of stage.controls)control.addEventListener('change',invalidate);
  for(const event of ['click','change','keydown','submit','webglcontextrestored']){
    document.addEventListener(event,invalidate,true);
  }
  let last=performance.now(),frame=0;
  function tick(now) {
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    if(!S.playing&&!dirty){requestAnimationFrame(tick);return;}
    dirty=false;
    if (S.playing) {
      S.jd += S.dir * S.speed * dt;
      if (S.jd <= JD_MIN || S.jd >= JD_MAX) setPlay(false);
    }
    S.jd = clampJd(S.jd);

    const state = orrery.update(eph, S.jd, S.site);
    const { asc, mc } = state.angles;
    rollChart(asc);
    if (S.showTrail) for (const n of orrery.order) trails[n].update(S.jd, { ...orrery.decks[n].ballXZ(state[n]), retro: state[n].retro });

    if(debug&&frame++%2===0){
      scene.updateMatrixWorld();
      const m=measureMesh(orrery.meshPairs);
      const hits=findCollisions(orrery.proxies,orrery.allowed);
      if(m.worst>.01||hits.length)console.warn('Mechanical check',S.jd,m,hits);
    }
    stage.render();

    const loc = jdToLocal(eph, S.jd, S.site.tz);
    text($('o-local'),fmt(loc));
    text($('o-site'),S.site.name+' · '+fmtOffset(loc.offMin));
    if(!$('panel').hidden){
      text($('o-ut'), `UTC ${fmt(jdToLocal(eph, S.jd, 'UTC'))}`);
      text($('o-asc'), formatLon(asc));
      text($('o-mc'), formatLon(mc));
      for (const n of orrery.order) {
        const st = state[n];
        text(rows[n].lon, formatLon(st.lambda));
        const label = n === 'sun' || n === 'moon' ? 'Direct' : Math.abs(st.speed) < STATION ? 'Stationary' : st.retro ? 'Retrograde' : 'Direct';
        text(rows[n].st, label);
        rows[n].st.className = `st ${label === 'Retrograde' ? 'retro' : label === 'Stationary' ? 'station' : ''}`;
      }
    }
    requestAnimationFrame(tick);
  }
  $('loading').remove();
  window.__orrery = { S, eph, stage, orrery }; // for automated checks
  requestAnimationFrame(tick);
}

main().catch((e) => { $('loading').textContent = `Unable to load the orrery. ${e.message}`; console.error(e); });
