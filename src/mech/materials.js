// Materials for an antique instrument: aged, unlacquered brass with a soft
// sheen and patina, blackened iron, oiled walnut, hand-painted planet balls,
// and an engraved dial in the manner of an 18th-century maker.
//
// The shared mask stores relief, roughness and metalness in RGB.
import * as THREE from 'three';
import { COAST } from './coast.js';

// Local to one painted surface. Match takes across reloads and avoid
// affecting the application's (or Three's) random number generator.
function grain(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function canvas(size, draw, h = size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = h;
  draw?.(c.getContext('2d', { willReadFrequently: true }), size, h);
  return c;
}

/** Straight file/draw marks; roughness multiplier 0.85–1. */
function linearBrush(size = 512) {
  const random = grain(1335);
  return canvas(size, (g, s) => {
    g.fillStyle = 'rgb(240,240,240)';
    g.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 0.8) {
      const v = 210 + random() * 45;
      g.fillStyle = `rgba(${v},${v},${v},0.55)`;
      g.fillRect(0, y, s, 0.6 + random());
    }
  });
}

// Deterministic, tileable noise. Build once for the whole instrument, never
// sample screen coordinates or time, so patina travels with each moving part.
function weathering(size = 1024) {
  const random = grain(1863);
  const field = new Float32Array(size * size);
  for (const [cells, weight] of [[5, .31], [13, .24], [31, .20], [73, .16], [147, .12], [361, .10]]) {
    const tile = Float32Array.from({ length: cells * cells }, () => random() - .5);
    for (let y = 0; y < size; y++) {
      const v = y * cells / size, row = Math.floor(v), f = v - row;
      const a = row * cells, b = ((row + 1) % cells) * cells;
      const fy = f * f * (3 - 2 * f);
      for (let x = 0; x < size; x++) {
        const u = x * cells / size, i = Math.floor(u), j = (i + 1) % cells;
        const t = u - i, fx = t * t * (3 - 2 * t);
        const p = tile[a + i] + fx * (tile[a + j] - tile[a + i]);
        const q = tile[b + i] + fx * (tile[b + j] - tile[b + i]);
        field[y * size + x] += weight * (p + fy * (q - p));
      }
    }
  }

  // The painted finish and packed height/roughness/metalness mask use the
  // same oxidation field. Exposed teeth are burnished, recessed hubs tarnish.
  function bake(kind) {
    const c = canvas(size), mask = canvas(size);
    const g = c.getContext('2d'), m = mask.getContext('2d');
    const colour = g.createImageData(size, size), physical = m.createImageData(size, size);
    const rgb = colour.data, mr = physical.data;
    const sat = (f) => Math.max(0, Math.min(1, f));
    for (let i = 0; i < field.length; i++) {
      const x = i % size, y = Math.floor(i / size);
      const v = field[i], grit = random() - .5;
      const r = Math.sqrt((x - size / 2) ** 2 + (y - size / 2) ** 2) * 2.04 / size;
      const edge = kind === 'wheel' ? sat((r - .86) * 7) : 0;
      const joint = kind === 'wheel' ? sat((.29 - r) * 7) + .45 * sat(1 - Math.abs(r - .76) * 45) : 0;
      const stain = sat(.41 + 2.12 * v + .15 * grit + .32 * joint - .43 * edge);
      const bloom = sat((v + joint * .07 + .065 * grit - edge * .3 - .199) * 10);
      const pit = random() < .013 ? random() * .45 : 0;
      const tone = .94 - .49 * stain - pit + .046 * grit;
      let red = 226 * tone, green = (178 - 31 * stain) * tone, blue = (106 - 25 * stain) * tone;
      if (kind === 'glaze') {
        // Thin films of faded varnish, with exposed flecks of ground.
        const pale = sat(4 * (v - .12) + .13 * grit);
        red = 79 + 79 * pale;
        green = 69 + 97 * pale;
        blue = 42 + 82 * pale;
        rgb[4 * i + 3] = 255 * sat(.04 + .5 * Math.abs(v) + .14 * grit + pit);
      } else {
        red += (58 - red) * bloom;
        green += (113 - green) * bloom;
        blue += (95 - blue) * bloom;
        rgb[4 * i + 3] = 255;
      }
      rgb[4 * i] = red;
      rgb[4 * i + 1] = green;
      rgb[4 * i + 2] = blue;
      mr[4 * i] = 129 + 13 * grit + 38 * bloom - 106 * pit;
      mr[4 * i + 1] = 66 + 83 * stain + 54 * bloom + 13 * grit;
      mr[4 * i + 2] = 254 - 29 * stain - 151 * bloom;
      mr[4 * i + 3] = 255;
    }
    g.putImageData(colour, 0, 0);
    m.putImageData(physical, 0, 0);
    if (kind === 'wheel') {
      // The recesses of the two tool cuts retain a thin dark residue.
      const c = size / 2;
      for (const r of [.185, .213, .753, .768]) {
        for (const [offset, ink] of [[2, '#ebc885'], [0, '#473824']]) {
          g.beginPath();
          g.arc(c, c, r * c / 1.02 + offset, 0, 2 * Math.PI);
          g.lineWidth = 2.65;
          g.strokeStyle = ink;
          g.stroke();
        }
      }
    }
    return { colour: c, mask };
  }
  return { stock: bake('stock'), wheel: bake('wheel'), glaze: bake('glaze').colour };
}

// Hairlines from handling, interrupted scuffs and uneven oxidised varnish.
function rub(g, size, glaze, seed, strength = 1, height = size) {
  const random = grain(seed);
  g.save();
  g.globalAlpha = Math.min(1, strength);
  g.drawImage(glaze, 0, 0, size, height);
  for (let i = 0; i < 320; i++) {
    const x = random() * size, y = random() * height;
    const a = random() * Math.PI;
    const length = (.002 + .046 * random() ** 3) * size;
    g.lineWidth = size * (.00014 + random() * .00041);
    g.globalAlpha = strength * (.025 + random() * .16);
    g.strokeStyle = i % 3 === 0 ? '#f3dca8' : '#1c130b';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + length * Math.cos(a), y + length * Math.sin(a));
    g.stroke();
  }
  g.restore();
}

// Copperplate print on a matte ground. The inner circumferences correspond
// to actual carrier radii. Angles increase from +X towards -Z as on the dial.
function chart(radius, size = 3072) {
  const rng = grain(1498), D = Math.PI/180;
  return canvas(size, (g,s) => {
    const c = s/2, k = c/radius;
    g.save();
    g.translate(c,c);
    g.scale(k,k);
    const wash = g.createRadialGradient(0,0,0,0,0,radius);
    for (const [pos,ink] of [[0,'#906336'],[.18,'#c29e68'],[.52,'#d7b985'],
      [.77,'#d1ad75'],[.88,'#be965c'],[.95,'#ae8046'],[1,'#835431']]) wash.addColorStop(pos,ink);
    g.fillStyle = wash;
    g.fillRect(-radius,-radius,2*radius,2*radius);
    // Mottled sizing and a few foxed paper fibres, fixed in object space.
    for (let i=0;i<6200;i++) {
      const x=(rng()-.5)*2*radius, y=(rng()-.5)*2*radius;
      const r=.007 + .26*rng()**5;
      const stain = g.createRadialGradient(x,y,0,x,y,r);
      stain.addColorStop(0,i%4 ? 'rgba(93,42,8,.092)' : 'rgba(255,236,178,.14)');
      stain.addColorStop(1,'rgba(130,72,26,0)');
      g.fillStyle = stain;
      g.fillRect(x-r,y-r,2*r,2*r);
    }
    const ink='#513219', red='#863323', fine='rgba(94,54,23,.61)';
    function rule(r,w=.012,color=ink) {
      g.strokeStyle=color; g.lineWidth=w;
      g.beginPath();g.arc(0,0,r,0,2*Math.PI);g.stroke();
    }
    function dash(x,y,w=.011,color=ink) {
      g.strokeStyle=color;g.lineWidth=w;
      g.beginPath();g.moveTo(x,0);g.lineTo(y,0);g.stroke();
    }
    function legend(str,r,a,sz,color=ink) {
      g.save(); g.rotate(-a*D);
      g.translate(r,0);g.rotate(Math.PI/2);
      g.scale(1/k,1/k);
      g.font=(sz*k)+'px '+CAPS;g.textAlign='center';g.textBaseline='middle';
      g.fillStyle=color;g.fillText(str,0,0);g.restore();
    }
    // Graduated in absolute longitude, with a second division every 30°.
    for (const r of [1.6,2.4,4.4,4.8,5.2,6.4,7.2]) {
      rule(r,.016);rule(r-.046,.009,fine);
    }
    for (const r of [2.82,2.86,7.75,7.79,8.10,8.18,8.55,8.62,8.89,8.94,9.06,9.12,9.4,9.43,10.47]) rule(r);
    rule(8.58,.045,red);rule(10.60,.097,red);rule(7.77,.018,red);
    for (let i=0;i<360;i++) {
      g.save();g.rotate(-i*D);
      dash(i%10===0?8.62:i%5===0?8.69:8.78,8.89,i%5?.011:.018);
      if (i%2===0) dash(7.79,i%10?7.92:8.10);
      if (i%10<5) dash(8.94,9.06,.152,ink);
      if (i%5===0) {
        dash(i%30?7.20:1.6,7.75,i%30?.009:.016,i%30?fine:red);
        if (i%30===0) dash(7.75,9.43,.022,red);
        if (i%10===0) dash(2.40,2.82,.01,fine);
        for (const r of [4.4,5.2,6.4]) dash(r,i%30?.054+r:.12+r,.011,fine);
      }
      g.restore();
      if (i%10===0) legend(String(i)+'°',8.36,i+1.8,.205);
      if (i%30===0) legend(SIGNS_LA[i/30],9.26,i+15,.175);
    }
    for (const [i,word] of ['LVNA','MERCVRIVS','VENVS','MARS','SOL','IVPITER','SATVRNVS'].entries()) {
      for (const ang of [15,195]) legend(word,[1.78,2.25,4.23,4.61,5.01,6.23,7.02][i],ang,.145);
    }
    g.restore();
  });
}

/** Oiled walnut: long, gently wavy grain bands with fine pores. */
function woodTexture(size = 1024) {
  const random = grain(1729);
  return canvas(size, (g, s) => {
    const base = g.createLinearGradient(0, 0, 0, s);
    base.addColorStop(0, '#33200f'); base.addColorStop(0.5, '#26170b'); base.addColorStop(1, '#311d0d');
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    let y = 0;
    while (y < s) {
      const w = 3 + random() * 15;
      g.fillStyle = `hsla(${11 + random() * 15}, 45%, ${10 + random() * 9}%, ${0.25 + random() * 0.3})`;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= s; x += 16) g.lineTo(x, y + Math.sin(x * 0.006 + y) * 5);
      for (let x = s; x >= 0; x -= 16) g.lineTo(x, y + w + Math.sin(x * 0.006 + y) * 5);
      g.fill();
      y += w;
    }
    for (let i = 0; i < 2100; i++) {
      const x = random() * s, y = random() * s;
      g.fillStyle = i % 5 ? 'rgba(15,7,3,.18)' : 'rgba(175,96,43,.25)';
      g.fillRect(x, y, 2 + 66 * random() ** 3, random() * 2.2);
    }
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgba(10,5,2,${0.15 + random() * 0.25})`;
      g.fillRect(random() * s, random() * s, 3 + random() * 9, 0.8);
    }
  });
}

/** Painted ball with soft brush strokes and an aged varnish tone. */
function paintedTexture(colors, { bands = false } = {}, size = 512) {
  const random = grain(1926);
  return canvas(size, (g, s, h) => {
    g.fillStyle = colors[0];
    g.fillRect(0, 0, s, h);
    if (bands) {
      let y = 0;
      while (y < h) {
        const bh = 6 + random() * 22;
        g.fillStyle = colors[Math.floor(random() * colors.length)];
        g.globalAlpha = 0.7;
        g.fillRect(0, y, s, bh + 1);
        y += bh;
      }
    }
    for (let i = 0; i < 500; i++) { // brush strokes
      g.globalAlpha = 0.08 + random() * 0.1;
      g.fillStyle = colors[Math.floor(random() * colors.length)];
      g.fillRect(random() * s, random() * h, 10 + random() * 40, 2 + random() * 4);
    }
    g.globalAlpha = 1;
  }, size / 2);
}

/** Antique terrestrial globe: sea, graticule every 15°, equator and tropics. */
function globeTexture(size = 2048) {
  const random = grain(2123);
  return canvas(size, (g, s, h) => {
    g.fillStyle = '#496367';
    g.fillRect(0, 0, s, h);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${random() < 0.5 ? '40,52,44' : '150,150,120'},${random() * 0.07})`;
      g.fillRect(random() * s, random() * h, 8 + random() * 30, 2 + random() * 6);
    }
    g.save();
    g.scale(s / 2160, h / 1080);
    const land = new Path2D(COAST);
    g.lineWidth=10; g.strokeStyle='rgba(207,190,143,.46)'; g.stroke(land);
    g.fillStyle = '#cda867';
    g.fill(land, 'evenodd');
    g.strokeStyle = '#624221';
    g.lineWidth = 3;
    g.stroke(land);
    g.save();
    const flecks = canvas(2160,(ctx) => {
      for (let i=0;i<14000;i++) {
        const x=random()*2160, y=random()*1080;
        ctx.fillStyle=i%3 ? 'rgba(79,56,25,.12)' : 'rgba(245,225,159,.32)';
        ctx.fillRect(x,y,random()*13+2,1+random()*4);
      }
    },1080);
    g.clip(land,'evenodd');g.drawImage(flecks,0,0);
    g.restore();
    g.restore();
    g.strokeStyle = 'rgba(255,232,182,0.55)';
    g.lineWidth = 1.2;
    for (let lon = 0; lon < 360; lon += 15) { const x = (lon / 360) * s; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let lat = -75; lat <= 75; lat += 15) { const y = ((90 - lat) / 180) * h; g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke(); }
    g.strokeStyle = 'rgba(176,58,40,0.85)'; // equator and the two tropics in red
    g.lineWidth = 4;
    for (const lat of [0, 23.44, -23.44]) { const y = ((90 - lat) / 180) * h; g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke(); }
    g.lineWidth = 3; // prime meridian
    g.beginPath(); g.moveTo(s / 2, 0); g.lineTo(s / 2, h); g.stroke();
    g.textAlign='center'; g.textBaseline='middle';
    for (const [title,lon,lat] of [['AMERICA',-105,49],['AVSTRALIS',-59,-13],['AFRICA',19,12],
      ['EVROPA',22,54],['ASIA',90,50],['NOVA HOLLANDIA',134,-25],['MARE',-36,25],['PACIFICVM',-134,-7],['INDICVM',77,-23]]) {
      g.font='small-caps '+(title.length>11 ? 17:24)+'px '+CAPS;
      g.fillStyle = ['MARE','PACIFICVM','INDICVM'].includes(title)?'#f2d8a1':'#452411';
      g.fillText(title,(180+lon)/360*s,(90-lat)/180*h);
    }
  }, size / 2);
}

// Engraved dial: zodiac and calendar, in Latin, as on 18th-century orreries.

const GLYPHS = ['♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏', '♐', '♑', '♒', '♓'];
const SIGNS_LA = ['ARIES', 'TAVRVS', 'GEMINI', 'CANCER', 'LEO', 'VIRGO', 'LIBRA', 'SCORPIO', 'SAGITTARIVS', 'CAPRICORNVS', 'AQVARIVS', 'PISCES'];
const MONTHS_LA = ['IANVARIVS', 'FEBRVARIVS', 'MARTIVS', 'APRILIS', 'MAIVS', 'IVNIVS', 'IVLIVS', 'AVGVSTVS', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
export const ENGRAVE_FONTS = ['"IM Fell English SC"', '"IM Fell English"', '"Noto Sans Symbols"'];
const CAPS = '"IM Fell English SC","IM Fell English",Georgia,"Times New Roman",serif';
const FELL = '"IM Fell English",Georgia,"Times New Roman",serif';
const SYMB = '"Noto Sans Symbols","Segoe UI Symbol","Apple Symbols","DejaVu Sans",serif';

/**
 * Draws an engraved face twice: colour, and a metalness/roughness map
 * (G = roughness multiplier, B = metalness), so the cuts filled with black wax
 * read as non-metal. Canvas centre = axis, angle θ = ecliptic longitude
 * counter-clockwise; radius in world units, the ring's outer edge at the canvas edge.
 */
function engravedFace(rOut, aged, draw, size = 4096) {
  const random = grain(2517);
  const make = (mode) => canvas(size, (g, S) => {
    const k = S / 2 / rOut;
    let ink; // Set by finish() before drawing each band.
    g.fillStyle = mode === 'color' ? '#ca9d59' : 'rgb(0,255,255)';
    g.fillRect(0, 0, S, S);
    if (mode === 'color') {
      // Bronze verdigris collects along the two bezels. Keep the numeral,
      // month and daily divisions clear by applying this below the engraving.
      const c = S / 2;
      const wash = g.createRadialGradient(c, c, 0, c, c, c);
      for (const [r, colour] of [
        [0, '#53402d'], [.858, '#435544'], [.87, '#987348'],
        [.89, '#c0985b'], [.925, '#8c663a'], [.949, '#79613d'],
        [.974, '#c59e61'], [.991, '#b48c55'], [1, '#404636'],
      ]) wash.addColorStop(r, colour);
      g.fillStyle = wash;
      g.fillRect(0, 0, S, S);
      g.save();
      g.globalAlpha = .40;
      g.drawImage(aged.stock.colour, 0, 0, S, S);
      g.restore();
      for (let i = 0; i < 2700; i++) {
        const a = random() * Math.PI * 2;
        const r = c * (.86 + .14 * random());
        g.strokeStyle = random() < .5 ? 'rgba(55,33,12,.25)' : 'rgba(251,235,169,.22)';
        g.lineWidth = .5 + random() * 1.3;
        g.beginPath();
        g.arc(c, c, r, a, a + random() * .12);
        g.stroke();
      }
    }
    const xy = (r, a) => [S / 2 + r * k * Math.cos(a), S / 2 - r * k * Math.sin(a)];
    const finishes = {
      enamel: ['#15221f', 'rgb(0,197,22)'],
      gilt: ['#e5bd78', 'rgb(0,232,160)'],
      wax: ['#120e08', 'rgb(0,255,0)'],
    };
    const api = {
      // Enamel inset and gold lettering have their own metal responses.
      finish(name) {
        ink = finishes[name][mode === 'color' ? 0 : 1];
      },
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
    if (mode === 'color') rub(g, S, aged.glaze, 429, .83);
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
function zodiacCalendarFace({ rIn, rOut }, sunLon, aged) {
  return engravedFace(rOut, aged, ({ circle, radial, sector, text, finish }) => {
    const D = Math.PI / 180;
    const r0 = rOut - 0.06; // outer border
    const rTick = r0 - 0.13, rChk = rTick - 0.07, rNum = rChk - 0.17, rSign = rNum - 0.55, rCal = rIn + 0.05;
    finish('enamel');
    sector(rSign, rNum, 0, Math.PI * 2);
    finish('wax');
    circle(r0, 0.018); circle(r0 - 0.03, 0.008);
    circle(rTick, 0.012); circle(rChk, 0.012); circle(rNum, 0.012);
    circle(rSign, 0.012); circle(rSign - 0.03, 0.008); circle(rCal, 0.016);
    for (let d = 0; d < 360; d++) {
      radial(d * D, r0 - 0.03, d % 5 === 0 ? rTick - 0.0 : rTick + 0.05, d % 5 === 0 ? 0.018 : 0.011);
      if (d % 10 < 5) sector(rChk, rTick, d * D, (d + 1) * D); // checkered: 5° filled, 5° plain
    }
    for (let s = 0; s < 12; s++) {
      const a0 = s * 30 * D;
      radial(a0, r0 - 0.03, rSign - 0.03, 0.02);
      for (const d of [10, 20, 30]) text(String(d), (rChk + rNum) / 2, (s * 30 + d - 1.2) * D, 0.135, FELL);
      const mid = a0 + 15 * D;
      finish('gilt');
      radial(a0, rSign, rNum, 0.032);
      const centre = (rNum + rSign) / 2;
      text(GLYPHS[s] + '\ufe0e', centre, mid + 10.6 * D, 0.37, SYMB);
      text(GLYPHS[s] + '\ufe0e', centre, mid - 10.6 * D, 0.37, SYMB);
      // Crossed punches either side of the lettering.
      for (const side of [-1, 1]) {
        const a = mid + side * 8.2 * D;
        radial(a, centre - 0.074, centre + 0.074, 0.033);
        sector(centre - 0.016, centre + 0.016, a - 0.009, a + 0.009);
      }
      text(SIGNS_LA[s], centre, mid, 0.22, CAPS, 0.10);
      finish('wax');
    }
    if (!sunLon) return;
    // Calendar band: a tick per day, longer on the 1st/10th/20th, month names between.
    const calOut = rSign - 0.03, calMid = calOut - 0.12;
    const monthStart = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365];
    for (let i = 0; i < 365; i++) {
      const day = i - monthStart.filter((m) => m <= i).at(-1) + 1;
      const len = day === 1 ? calOut - rCal : day % 10 === 0 ? 0.16 : day % 5 === 0 ? 0.11 : 0.07;
      radial(sunLon[i] * D, calOut, calOut - len, day === 1 ? 0.022 : 0.011);
      if (day % 10 === 0) text(String(day), calOut - 0.24, sunLon[i] * D, 0.075, FELL);
    }
    for (let m = 0; m < 12; m++) {
      const midDay = Math.floor((monthStart[m] + monthStart[m + 1]) / 2);
      text(MONTHS_LA[m], (calMid + rCal) / 2 - 0.08, sunLon[midDay] * D, 0.16, CAPS, 0.1);
    }
  });
}

// Only the non-casting paper needs a broad penumbra. Probe the shadow
// comparison texture at several depths along the light ray and filter
// wider as the blocker rises. Use a stable kernel in light space for video.
function paperShadows(shader) {
  const original = THREE.ShaderChunk.shadowmap_pars_fragment;
  const signature = 'float getShadow( sampler2DShadow';
  const start = original.indexOf('vec2 radius = shadowRadius', original.indexOf(signature));
  const end = original.indexOf(') * 0.2;',start);
  if (start < 0 || end < 0) return; // future Three versions keep their standard PCF
  const filter = `
    vec3 p = shadowCoord.xyz;
    float distant = 0.;
    for (int i=1; i<=4; i++) {
      distant += 1. - texture(shadowMap, p - vec3(0.,0.,.038*float(i)));
    }
    vec2 radius = texelSize * (1.15 + 1.25*distant);
    shadow = 0.;
    for (int i=0; i<16; i++) {
      vec2 offset = vogelDiskSample(i,16,0.) * radius;
      shadow += texture(shadowMap, vec3(p.xy + offset, p.z));
    }
    shadow *= .0625;
  `;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <shadowmap_pars_fragment>', original.slice(0,start)+filter+original.slice(end+8))
    .replace(' + reflectedLight.indirectDiffuse;', ' + 0.39 * reflectedLight.indirectDiffuse;');
}

export function createMaterials(renderer) {
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const sources = new WeakMap();
  const tex = (c, { repeat = 1, srgb = false } = {}) => {
    // Clones preserve the source GPU allocation while allowing independent UVs.
    if (!sources.has(c)) sources.set(c, new THREE.CanvasTexture(c));
    const t = sources.get(c).clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    t.anisotropy = aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const lin = linearBrush();
  const { stock, wheel, glaze } = weathering();

  function alloy(surface, repeat, offset, options = {}, rotation = 0) {
    const fit = (src, srgb) => {
      const t = tex(src, { srgb });
      t.repeat.set(repeat, repeat);
      t.offset.set(offset, offset);
      t.rotation = rotation;
      return t;
    };
    const mask = fit(surface.mask, false);
    return new THREE.MeshStandardMaterial({
      map: fit(surface.colour, true), metalness: 1, roughness: 1,
      bumpMap: mask, bumpScale: .012, roughnessMap: mask, metalnessMap: mask,
      ...options,
    });
  }
  // The cap UVs are the shape coordinates. Rotate the baked surface per wheel
  // so two equal brass blanks show different patches at their contact point.
  let wheelIndex = 0;
  const brassDisc = (r, cut = false) => alloy(cut ? wheel : stock,
    1 / (2 * r * 1.02), .5, {}, cut ? ++wheelIndex * 2.39996 : 0);
  const brassLinear = alloy(stock, .54, 0);
  const brassDark = alloy(stock, .73, .33, { color: '#967e68', roughness: 1.18 });
  const iron = new THREE.MeshStandardMaterial({ color: '#252925', metalness: 0.8, roughness: 0.49, roughnessMap: tex(lin, { repeat: 3 }) });
  const timber = tex(woodTexture(), { srgb: true });
  timber.repeat.set(9, 1);
  const wood = new THREE.MeshStandardMaterial({ map: timber, roughness: .59, metalness: 0 });
  const bead = alloy(stock, 1, 0, { color: '#b5ac92', roughness: 1.25 });
  for (const map of [bead.map, bead.roughnessMap]) map.repeat.set(19, .19);

  const paint = (colors, o = {}) => {
    const ball = paintedTexture(colors, o);
    rub(ball.getContext('2d'), ball.width, glaze, 557, .95, ball.height);
    const t = tex(ball, { srgb: true });
    t.wrapT = THREE.ClampToEdgeWrapping;
    return new THREE.MeshStandardMaterial({ color: '#f1e2c9', map: t, roughness: 0.49, metalness: 0 });
  };
  // SphereGeometry +X corresponds to the middle of the UV sheet. The
  // opposite half wraps continuously through the seam at u = 0 and 1.
  const lunarPaint = canvas(1024, (g, w, h) => {
    g.fillStyle = '#211f22'; // blue-black lacquer
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#e6cc9a'; // ivory enamel
    g.fillRect(w / 4, 0, w / 2, h);
    rub(g, w, glaze, 1719, .78, h);
  }, 512);
  const lunarMap = tex(lunarPaint, { srgb: true });
  lunarMap.wrapT = THREE.ClampToEdgeWrapping;
  const lunarBall = new THREE.MeshStandardMaterial({
    map: lunarMap, metalness: .08, roughness: .51,
    // A small fill on the ivory prevents the display lights from obscuring it.
    emissive: 0xffffff, emissiveMap: lunarMap, emissiveIntensity: .18,
  });
  const silver = paint(['#8b8780','#756f69','#9a978e']);
  silver.metalness=.77; silver.roughness=.36;
  const ivory = paint(['#dfc799','#d3b689','#f0d8af']);
  ivory.roughness=.28;
  const lacquer = paint(['#922f1b','#6f2115','#b44323']);
  lacquer.roughness=.31;
  const looks = {
    moon: { ball: lunarBall },
    mercury: { ball: silver },
    venus: { ball: ivory },
    // A gilt ball for the Sun, as on period orreries: brighter gold, a touch smoother.
    sun: { ball: new THREE.MeshStandardMaterial({ color: '#ffca59', metalness: .98, roughness: .185, envMapIntensity: 1.62, roughnessMap: tex(lin) }) },
    mars: { ball: lacquer },
    jupiter: { ball: paint(['#be844a', '#b38f66', '#e0cba6', '#894f28'], { bands: true }) },
    saturn: {
      ball: paint(['#d2a65e', '#c8a164', '#e7c586']),
      ring: new THREE.MeshStandardMaterial({ color:'#ba8548', metalness:.86, roughness:.41, roughnessMap:tex(lin) }),
    },
  };
  const earth = globeTexture();
  rub(earth.getContext('2d'), earth.width, glaze, 1912, 1.45, earth.height);
  const globeTex = tex(earth, { srgb: true });
  globeTex.wrapT = THREE.ClampToEdgeWrapping;
  const globe = new THREE.MeshStandardMaterial({ map: globeTex, roughness: 0.51, metalness: 0 });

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
    return new THREE.MeshStandardMaterial({ map: fit(face.color, true), metalnessMap: mr, roughnessMap: mr, metalness: 0.72, roughness: 0.59 });
  };

  return {
    bright: bead,
    inlay(r) {
      const enamel = chart(r);
      const g = enamel.getContext('2d');
      g.resetTransform();
      rub(g, enamel.width, glaze, 791, 1.42);
      const relief = tex(stock.mask, { repeat: 3 });
      const paper = new THREE.MeshStandardMaterial({
        map: tex(enamel, { srgb: true }), color: 0xe3d8c9, metalness: .012, roughness: .93,
        bumpMap: relief, bumpScale: .009,
      });
      paper.onBeforeCompile = paperShadows;
      return paper;
    },
    wheelFinish: (r) => [brassDisc(r, true), brassLinear],
    brassDisc, brassLinear, brassDark, iron, steel: iron, blued: iron, wood, globe, looks,
    /** Engraved faces need radii (and, for the calendar, the Sun's longitude per day). */
    faces({ zodiac }, sunLon) {
      return { zodiacFace: faceMaterial(zodiacCalendarFace(zodiac, sunLon, { stock, glaze }), zodiac.rOut) };
    },
  };
}
