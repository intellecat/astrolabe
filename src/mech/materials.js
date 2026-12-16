// Materials for a 16th-century German instrument (Augsburg / Nuremberg / Kassel):
// fire-gilt brass, worn and darker in the recesses; blued steel; an ebonised
// case; a silvered dial engraved and filled with black wax; painted planet
// balls, a gilt Sun with a face, and a half-silvered Moon that shows its phase.
//
// Note on maps: three.js MULTIPLIES roughness by roughnessMap.g (and
// metalness by metalnessMap.b), so every such map here stays close to 1 and
// the material's own roughness is the real value.
import * as THREE from 'three';

function canvas(size, draw, h = size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = h;
  draw(c.getContext('2d'), size, h);
  return c;
}

/** Concentric turning marks (lathe-finished faces); roughness multiplier 0.85–1. */
function circularBrush(size = 1024) {
  return canvas(size, (g, s) => {
    g.fillStyle = 'rgb(240,240,240)';
    g.fillRect(0, 0, s, s);
    const c = s / 2;
    for (let r = 1; r < s * 0.72; r += 0.9) {
      const v = 215 + Math.random() * 40;
      g.strokeStyle = `rgba(${v},${v},${v},0.6)`;
      g.lineWidth = 0.6 + Math.random();
      g.beginPath();
      g.arc(c, c, r, 0, Math.PI * 2);
      g.stroke();
    }
  });
}

/** Straight file/draw marks; roughness multiplier 0.85–1. */
function linearBrush(size = 512) {
  return canvas(size, (g, s) => {
    g.fillStyle = 'rgb(240,240,240)';
    g.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 0.8) {
      const v = 210 + Math.random() * 45;
      g.fillStyle = `rgba(${v},${v},${v},0.55)`;
      g.fillRect(0, y, s, 0.6 + Math.random());
    }
  });
}

/**
 * Patina: brass darkened unevenly by handling and age. Used as a colour map
 * (multiplies the base colour): mostly 0.8–1 with soft darker clouds.
 */
function patinaTexture(size = 1024) {
  return canvas(size, (g, s) => {
    g.fillStyle = 'rgb(236,232,226)';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 160; i++) {
      const x = Math.random() * s, y = Math.random() * s, r = 20 + Math.random() * 140;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      const dark = Math.random() < 0.7;
      grad.addColorStop(0, dark ? `rgba(120,96,60,${0.12 + Math.random() * 0.18})` : `rgba(255,250,240,${0.1 + Math.random() * 0.1})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    for (let i = 0; i < 3000; i++) { // fine pitting
      g.fillStyle = `rgba(70,50,25,${Math.random() * 0.12})`;
      g.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
  });
}

/** Oiled walnut: long, gently wavy grain bands with fine pores. */
function woodTexture(size = 1024) {
  return canvas(size, (g, s) => {
    const base = g.createLinearGradient(0, 0, 0, s);
    base.addColorStop(0, '#120b07'); base.addColorStop(0.5, '#0c0705'); base.addColorStop(1, '#110a06');
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    let y = 0;
    while (y < s) {
      const w = 6 + Math.random() * 26;
      g.fillStyle = `hsla(${18 + Math.random() * 10}, 30%, ${5 + Math.random() * 7}%, ${0.25 + Math.random() * 0.3})`;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= s; x += 16) g.lineTo(x, y + Math.sin(x * 0.006 + y) * 5);
      for (let x = s; x >= 0; x -= 16) g.lineTo(x, y + w + Math.sin(x * 0.006 + y) * 5);
      g.fill();
      y += w;
    }
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgba(10,5,2,${0.15 + Math.random() * 0.25})`;
      g.fillRect(Math.random() * s, Math.random() * s, 3 + Math.random() * 9, 0.8);
    }
  });
}

/** Painted ball with soft brush strokes and an aged varnish tone. */
function paintedTexture(colors, { bands = false } = {}, size = 512) {
  return canvas(size, (g, s, h) => {
    g.fillStyle = colors[0];
    g.fillRect(0, 0, s, h);
    if (bands) {
      let y = 0;
      while (y < h) {
        const bh = 6 + Math.random() * 22;
        g.fillStyle = colors[Math.floor(Math.random() * colors.length)];
        g.globalAlpha = 0.7;
        g.fillRect(0, y, s, bh + 1);
        y += bh;
      }
    }
    for (let i = 0; i < 500; i++) { // brush strokes
      g.globalAlpha = 0.08 + Math.random() * 0.1;
      g.fillStyle = colors[Math.floor(Math.random() * colors.length)];
      g.fillRect(Math.random() * s, Math.random() * h, 10 + Math.random() * 40, 2 + Math.random() * 4);
    }
    g.globalAlpha = 1;
  }, size / 2);
}

/** Antique terrestrial globe: sea, graticule every 15°, equator and tropics. */
function globeTexture(size = 1024) {
  return canvas(size, (g, s, h) => {
    g.fillStyle = '#5d7369';
    g.fillRect(0, 0, s, h);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? '40,52,44' : '150,150,120'},${Math.random() * 0.07})`;
      g.fillRect(Math.random() * s, Math.random() * h, 8 + Math.random() * 30, 2 + Math.random() * 6);
    }
    g.strokeStyle = 'rgba(232,214,170,0.75)';
    g.lineWidth = 1.4;
    for (let lon = 0; lon < 360; lon += 15) { const x = (lon / 360) * s; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let lat = -75; lat <= 75; lat += 15) { const y = ((90 - lat) / 180) * h; g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke(); }
    g.strokeStyle = 'rgba(176,58,40,0.85)'; // equator and the two tropics in red
    g.lineWidth = 2.6;
    for (const lat of [0, 23.44, -23.44]) { const y = ((90 - lat) / 180) * h; g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke(); }
    g.lineWidth = 3; // prime meridian
    g.beginPath(); g.moveTo(s / 2, 0); g.lineTo(s / 2, h); g.stroke();
  }, size / 2);
}

/** Saturn's rings on a square (RingGeometry has planar UVs). */
function ringTexture(inner, size = 512) {
  return canvas(size, (g, s) => {
    const c = s / 2;
    for (let r = inner * c; r < c; r += 1) {
      const t = (r / c - inner) / (1 - inner);
      const gap = Math.abs(t - 0.62) < 0.035 ? 0.1 : 1; // Cassini division
      const a = (0.4 + 0.45 * Math.sin(t * 40) ** 2) * gap * (1 - t * 0.35);
      g.strokeStyle = `rgba(${190 + 20 * Math.random()},${168 + 16 * Math.random()},120,${a})`;
      g.lineWidth = 1.2;
      g.beginPath();
      g.arc(c, c, r, 0, Math.PI * 2);
      g.stroke();
    }
  });
}

// ---------------------------------------------------------------------------
// Engraved dial: zodiac and calendar, in Latin, as on 18th-century orreries.

const GLYPHS = ['♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏', '♐', '♑', '♒', '♓'];
const SIGNS_LA = ['ARIES', 'TAVRVS', 'GEMINI', 'CANCER', 'LEO', 'VIRGO', 'LIBRA', 'SCORPIO', 'SAGITTARIVS', 'CAPRICORNVS', 'AQVARIVS', 'PISCES'];
const MONTHS_LA = ['IANVARIVS', 'FEBRVARIVS', 'MARTIVS', 'APRILIS', 'MAIVS', 'IVNIVS', 'IVLIVS', 'AVGVSTVS', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
export const ENGRAVE_FONTS = ['"EB Garamond"', '"Noto Sans Symbols"'];
// Garamond: cut in Paris in the 1540s, the roman of the late Renaissance.
const CAPS = '"EB Garamond",Garamond,Georgia,"Times New Roman",serif';
const FELL = CAPS;
const SYMB = '"Noto Sans Symbols","Segoe UI Symbol","Apple Symbols","DejaVu Sans",serif';

/**
 * Draws an engraved face twice: colour, and a metalness/roughness map
 * (G = roughness multiplier, B = metalness), so the cuts filled with black wax
 * read as non-metal. Canvas centre = axis, angle θ = ecliptic longitude
 * counter-clockwise; radius in world units, the ring's outer edge at the canvas edge.
 */
function engravedFace(rOut, draw, size = 4096) {
  const make = (mode) => canvas(size, (g, S) => {
    const k = S / 2 / rOut;
    const ink = mode === 'color' ? '#15110c' : 'rgb(0,255,0)'; // black wax in the cuts: rough, non-metal
    g.fillStyle = mode === 'color' ? '#c6c3ba' : 'rgb(0,215,255)'; // silvered plate
    g.fillRect(0, 0, S, S);
    if (mode === 'color') { // a little wear: lighter where hands have polished it
      for (let i = 0; i < 90; i++) {
        const x = Math.random() * S, y = Math.random() * S, r = 60 + Math.random() * 260;
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, Math.random() < 0.6 ? 'rgba(80,62,40,0.12)' : 'rgba(255,250,235,0.08)'); // tarnish, polish
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr;
        g.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
    }
    const xy = (r, a) => [S / 2 + r * k * Math.cos(a), S / 2 - r * k * Math.sin(a)];
    const api = {
      circle(r, w) { g.strokeStyle = ink; g.lineWidth = w * k; g.beginPath(); g.arc(S / 2, S / 2, r * k, 0, Math.PI * 2); g.stroke(); },
      radial(a, r0, r1, w) { g.strokeStyle = ink; g.lineWidth = w * k; g.beginPath(); g.moveTo(...xy(r0, a)); g.lineTo(...xy(r1, a)); g.stroke(); },
      /** Filled annular sector (for the checkered degree band). */
      sector(r0, r1, a0, a1) {
        g.fillStyle = ink;
        g.beginPath();
        g.arc(S / 2, S / 2, r1 * k, -a0, -a1, true);
        g.arc(S / 2, S / 2, r0 * k, -a1, -a0, false);
        g.closePath();
        g.fill();
      },
      /** Text centred at (r, a), its top toward the centre: upright to someone standing at the rim. */
      text(str, r, a, px, family, spacing = 0) {
        g.save();
        g.translate(...xy(r, a));
        g.rotate(-Math.PI / 2 - a);
        g.font = `${px * k}px ${family}`;
        if ('letterSpacing' in g) g.letterSpacing = `${spacing * px * k}px`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = ink;
        g.fillText(str, 0, 0);
        g.restore();
      },
    };
    draw(api);
  });
  return { color: make('color'), mr: make('mr') };
}

/**
 * Zodiac & calendar ring. Outside in: degree ticks, a checkered 5° band,
 * numerals, signs (glyph + Latin name), then the calendar (day ticks at the
 * Sun's longitude on each day of a common year, Latin month names).
 * @param {{rIn:number,rOut:number}} ring
 * @param {number[]} [sunLon] Sun's longitude (deg) at noon on each day 1…365 of a common year
 */
function zodiacCalendarFace({ rIn, rOut }, sunLon) {
  return engravedFace(rOut, ({ circle, radial, sector, text }) => {
    const D = Math.PI / 180;
    const r0 = rOut - 0.06; // outer border
    const rTick = r0 - 0.13, rChk = rTick - 0.08, rNum = rChk - 0.15, rSign = rNum - 0.52, rCal = rIn + 0.05;
    circle(r0, 0.018); circle(r0 - 0.03, 0.008);
    circle(rTick, 0.012); circle(rChk, 0.012); circle(rNum, 0.012);
    circle(rSign, 0.012); circle(rSign - 0.03, 0.008); circle(rCal, 0.016);
    for (let d = 0; d < 360; d++) {
      radial(d * D, r0 - 0.03, d % 5 === 0 ? rTick - 0.0 : rTick + 0.05, d % 5 === 0 ? 0.012 : 0.008);
      if (d % 10 < 5) sector(rChk, rTick, d * D, (d + 1) * D); // checkered: 5° filled, 5° plain
    }
    for (let s = 0; s < 12; s++) {
      const a0 = s * 30 * D;
      radial(a0, r0 - 0.03, rSign - 0.03, 0.02);
      for (const d of [10, 20, 30]) text(String(d), (rChk + rNum) / 2, (s * 30 + d - 1.2) * D, 0.1, FELL);
      const mid = a0 + 15 * D;
      text(GLYPHS[s] + '︎', rNum - 0.17, mid, 0.24, SYMB);
      text(SIGNS_LA[s], rNum - 0.39, mid, 0.13, CAPS, 0.12);
    }
    if (!sunLon) return;
    // Calendar band: a tick per day, longer on the 1st/10th/20th, month names between.
    const calOut = rSign - 0.03, calMid = calOut - 0.12;
    const monthStart = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365];
    for (let i = 0; i < 365; i++) {
      const day = i - monthStart.filter((m) => m <= i).at(-1) + 1;
      const len = day === 1 ? calOut - rCal : day % 10 === 0 ? 0.16 : day % 5 === 0 ? 0.11 : 0.07;
      radial(sunLon[i] * D, calOut, calOut - len, day === 1 ? 0.016 : 0.007);
      if (day % 10 === 0) text(String(day), calOut - 0.24, sunLon[i] * D, 0.075, FELL);
    }
    for (let m = 0; m < 12; m++) {
      const midDay = Math.floor((monthStart[m] + monthStart[m + 1]) / 2);
      text(MONTHS_LA[m], (calMid + rCal) / 2 - 0.08, sunLon[midDay] * D, 0.115, CAPS, 0.1);
    }
    // The calendar is Gregorian ("new style", from 1582).
    text('STYLO NOVO', calOut - 0.24, (sunLon[0] + 3.6) * D, 0.06, CAPS, 0.12);
  });
}

export function createMaterials(renderer) {
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const tex = (c, { repeat = 1, srgb = false } = {}) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    t.anisotropy = aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const circ = circularBrush();
  const lin = linearBrush();
  const pat = patinaTexture();

  // Fire-gilt brass: warm gold, worn and darker in the recesses (patina map), a soft sheen.
  const GILT = '#c99c45';
  const brassBase = { color: new THREE.Color(GILT), metalness: 1, roughness: 0.46 };

  /** Brass for a disc-like part of outer radius r: turning marks centred on its axis. */
  const brassDisc = (r) => {
    const fit = (src, srgb) => {
      const t = tex(src, { srgb });
      t.repeat.set(1 / (2 * r * 1.02), 1 / (2 * r * 1.02)); // cap UVs are the shape's (x, y)
      t.offset.set(0.5, 0.5);
      return t;
    };
    return new THREE.MeshStandardMaterial({ ...brassBase, roughnessMap: fit(circ, false), map: fit(pat, true) });
  };
  const brassLinear = new THREE.MeshStandardMaterial({ ...brassBase, roughness: 0.48, roughnessMap: tex(lin, { repeat: 2 }), map: tex(pat, { repeat: 0.35, srgb: true }) });
  const brassDark = new THREE.MeshStandardMaterial({ ...brassBase, color: new THREE.Color('#9a7434'), roughness: 0.52, map: tex(pat, { repeat: 0.6, srgb: true }) });
  // Blued steel: screws, studs, posts and the dragon hand.
  const iron = new THREE.MeshStandardMaterial({ color: '#27314c', metalness: 0.85, roughness: 0.4, roughnessMap: tex(lin, { repeat: 3 }) });
  // Ebonised pearwood, satin.
  const wood = new THREE.MeshStandardMaterial({ map: tex(woodTexture(), { srgb: true }), roughness: 0.5, metalness: 0 });

  /** Moon ball: the half centred on local +X silvered, the other painted night blue. */
  function moonPhaseMaterial() {
    const make = (mode) => canvas(512, (g, w, h) => {
      g.fillStyle = mode === 'color' ? '#1b2442' : 'rgb(0,255,0)';
      g.fillRect(0, 0, w, h);
      g.fillStyle = mode === 'color' ? '#d4d2cb' : 'rgb(0,150,255)';
      g.fillRect(w * 0.25, 0, w * 0.5, h); // u ∈ [¼, ¾] faces local +X on a SphereGeometry
      if (mode === 'color') for (let i = 0; i < 40; i++) { // a few gilt stars on the night side
        const u = Math.random() < 0.5 ? Math.random() * 0.23 : 0.77 + Math.random() * 0.23;
        g.fillStyle = 'rgba(214,170,76,0.9)';
        g.beginPath(); g.arc(u * w, (0.15 + Math.random() * 0.7) * h, 1.6, 0, Math.PI * 2); g.fill();
      }
    }, 256);
    const map = tex(make('color'), { srgb: true }), mr = tex(make('mr'));
    for (const t of [map, mr]) t.wrapT = THREE.ClampToEdgeWrapping;
    return new THREE.MeshStandardMaterial({ map, metalnessMap: mr, roughnessMap: mr, metalness: 1, roughness: 0.55 });
  }

  /** A Renaissance sun face in relief: drawn once as a height map, then shaded gilt. */
  function sunFaceMaterial() {
    const draw = (g, S, mode) => {
      const c = S / 2, k = S / 2;
      const H = (v) => (mode === 'height' ? `rgb(${v},${v},${v})` : `rgba(60,38,10,${(1 - v / 255) * 0.75})`);
      g.fillStyle = mode === 'height' ? 'rgb(120,120,120)' : '#d6aa4c';
      g.fillRect(0, 0, S, S);
      const blob = (x, y, r, v0, v1) => {
        const gr = g.createRadialGradient(c + x * k, c - y * k, 0, c + x * k, c - y * k, r * k);
        gr.addColorStop(0, H(v0)); gr.addColorStop(1, mode === 'height' ? H(v1).replace('rgb', 'rgba').replace(')', ',0)') : 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(c + x * k, c - y * k, r * k, 0, Math.PI * 2); g.fill();
      };
      const stroke = (pts, w, v) => {
        g.strokeStyle = H(v); g.lineWidth = w * k; g.lineCap = 'round'; g.lineJoin = 'round';
        g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(c + x * k, c - y * k) : g.moveTo(c + x * k, c - y * k))); g.stroke();
      };
      blob(0, 0, 0.98, 170, 120); // the dome of the face
      blob(-0.42, -0.22, 0.3, 210, 150); blob(0.42, -0.22, 0.3, 210, 150); // cheeks
      blob(0, 0.55, 0.35, 180, 140); // brow
      for (const sx of [-1, 1]) {
        stroke([[sx * 0.62, 0.38], [sx * 0.4, 0.46], [sx * 0.14, 0.4]], 0.07, 225); // eyebrow ridge
        blob(sx * 0.36, 0.2, 0.16, 70, 120); // eye socket
        stroke([[sx * 0.54, 0.2], [sx * 0.36, 0.28], [sx * 0.18, 0.2]], 0.035, 230); // upper lid
        stroke([[sx * 0.52, 0.17], [sx * 0.36, 0.12], [sx * 0.2, 0.17]], 0.02, 200); // lower lid
        blob(sx * 0.36, 0.19, 0.055, 235, 170); // eyeball
      }
      stroke([[0, 0.3], [0.02, 0.05], [0.09, -0.1], [0, -0.14], [-0.09, -0.1]], 0.07, 230); // nose
      stroke([[-0.26, -0.38], [-0.1, -0.33], [0, -0.35], [0.1, -0.33], [0.26, -0.38]], 0.06, 225); // upper lip
      stroke([[-0.2, -0.42], [0, -0.48], [0.2, -0.42]], 0.07, 215); // lower lip
      stroke([[-0.24, -0.4], [0.24, -0.4]], 0.015, 70); // the line of the mouth
      g.lineWidth = 0.05 * k; g.strokeStyle = H(230); g.beginPath(); g.arc(c, c, 0.95 * k, 0, Math.PI * 2); g.stroke(); // rim
    };
    const height = canvas(512, (g, S) => draw(g, S, 'height'));
    const color = canvas(512, (g, S) => { draw(g, S, 'color'); });
    const bump = tex(height), map = tex(color, { srgb: true });
    // The cylinder's cap UVs put the drawing upside down on the medallion: turn it.
    for (const t of [bump, map]) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.center.set(0.5, 0.5); t.rotation = Math.PI; }
    return new THREE.MeshStandardMaterial({ color: '#ffffff', map, bumpMap: bump, bumpScale: 6, metalness: 1, roughness: 0.42 });
  }

  const paint = (colors, o = {}) => {
    const t = tex(paintedTexture(colors, o), { srgb: true });
    t.wrapT = THREE.ClampToEdgeWrapping;
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.68, metalness: 0 });
  };
  const looks = {
    moon: { ball: moonPhaseMaterial() },
    mercury: { ball: paint(['#8f8578', '#a59a8b', '#76695c']) },
    venus: { ball: paint(['#e2d3a8', '#d6c494', '#ece0bc']) },
    // A gilt ball for the Sun, as on period orreries: brighter gold, a touch smoother.
    // The gilt Sun: rays (ball) and a face in relief on both sides (face).
    sun: { ball: new THREE.MeshStandardMaterial({ ...brassBase, color: new THREE.Color('#d6aa4c'), roughness: 0.4, map: tex(pat, { srgb: true }) }), face: sunFaceMaterial() },
    mars: { ball: paint(['#a4492b', '#8d3c22', '#b9603c']) },
    jupiter: { ball: paint(['#cfb08a', '#b38f66', '#e0cba6', '#9c7550'], { bands: true }) },
    saturn: {
      ball: paint(['#d8c491', '#c8b27c', '#e2d3a6'], { bands: true }),
      ring: new THREE.MeshStandardMaterial({ map: tex(ringTexture(1.35 / 2.15), { srgb: true }), transparent: true, side: THREE.DoubleSide, roughness: 0.7, depthWrite: false }),
    },
  };
  looks.saturn.ring.map.wrapS = looks.saturn.ring.map.wrapT = THREE.ClampToEdgeWrapping;
  const globeTex = tex(globeTexture(), { srgb: true });
  globeTex.wrapT = THREE.ClampToEdgeWrapping;
  const globe = new THREE.MeshStandardMaterial({ map: globeTex, roughness: 0.62, metalness: 0 });

  /** Engraved face material, mapped onto a flat ring of outer radius r. */
  const faceMaterial = (face, r) => {
    const fit = (c, srgb) => {
      const t = tex(c, { srgb });
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.repeat.set(1 / (2 * r), 1 / (2 * r));
      t.offset.set(0.5, 0.5);
      return t;
    };
    const mr = fit(face.mr, false);
    return new THREE.MeshStandardMaterial({ map: fit(face.color, true), metalnessMap: mr, roughnessMap: mr, metalness: 1, roughness: 0.52 });
  };

  return {
    brassDisc, brassLinear, brassDark, iron, steel: iron, blued: iron, wood, globe, looks,
    /** Engraved faces need radii (and, for the calendar, the Sun's longitude per day). */
    faces({ zodiac }, sunLon) {
      return { zodiacFace: faceMaterial(zodiacCalendarFace(zodiac, sunLon), zodiac.rOut) };
    },
  };
}
