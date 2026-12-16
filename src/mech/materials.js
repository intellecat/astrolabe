// PBR materials with procedural (canvas) brushed-metal and wood textures.
import * as THREE from 'three';

function canvas(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  return c;
}

/** Concentric "turned on a lathe" brushing, centred; used as a roughness map. */
function circularBrush(size = 1024) {
  return canvas(size, (g, s) => {
    g.fillStyle = 'rgb(128,128,128)';
    g.fillRect(0, 0, s, s);
    const c = s / 2;
    for (let r = 1; r < s * 0.72; r += 0.7) {
      const v = 110 + Math.random() * 50;
      g.strokeStyle = `rgba(${v},${v},${v},0.55)`;
      g.lineWidth = 0.6 + Math.random() * 0.8;
      g.beginPath();
      g.arc(c, c, r, 0, Math.PI * 2);
      g.stroke();
    }
  });
}

/** Straight brushing along U; used as a roughness map on bars and tubes. */
function linearBrush(size = 512) {
  return canvas(size, (g, s) => {
    g.fillStyle = 'rgb(128,128,128)';
    g.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 0.6) {
      const v = 105 + Math.random() * 60;
      g.fillStyle = `rgba(${v},${v},${v},0.5)`;
      g.fillRect(0, y, s, 0.5 + Math.random());
    }
  });
}

/** Quarter-sawn walnut: long, gently wavy grain bands with fine pores. */
function woodTexture(size = 1024) {
  return canvas(size, (g, s) => {
    const base = g.createLinearGradient(0, 0, 0, s);
    base.addColorStop(0, '#3a2213'); base.addColorStop(0.5, '#2c190d'); base.addColorStop(1, '#38210f');
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    let y = 0;
    while (y < s) { // growth bands
      const w = 6 + Math.random() * 26;
      g.fillStyle = `hsla(${20 + Math.random() * 10}, 50%, ${14 + Math.random() * 12}%, ${0.25 + Math.random() * 0.3})`;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= s; x += 16) g.lineTo(x, y + Math.sin(x * 0.006 + y) * 5);
      for (let x = s; x >= 0; x -= 16) g.lineTo(x, y + w + Math.sin(x * 0.006 + y) * 5);
      g.fill();
      y += w;
    }
    for (let i = 0; i < 2600; i++) { // pores
      const px = Math.random() * s, py = Math.random() * s;
      g.fillStyle = `rgba(10,5,2,${0.15 + Math.random() * 0.25})`;
      g.fillRect(px, py, 3 + Math.random() * 9, 0.8);
    }
  });
}

/** Horizontal cloud bands for a gas giant (equirectangular, v = latitude). */
function bandTexture(colors, size = 512) {
  return canvas(size, (g, s) => {
    let y = 0;
    while (y < s) {
      const h = 4 + Math.random() * 26;
      g.fillStyle = colors[Math.floor(Math.random() * colors.length)];
      g.fillRect(0, y, s, h + 1);
      y += h;
    }
    for (let i = 0; i < 400; i++) { // turbulence streaks
      g.fillStyle = `rgba(255,255,255,${Math.random() * 0.06})`;
      g.fillRect(Math.random() * s, Math.random() * s, 20 + Math.random() * 60, 1 + Math.random() * 2);
    }
  });
}

/** Mottled rocky surface. */
function mottleTexture(base, spots, size = 256) {
  return canvas(size, (g, s) => {
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = spots[i % spots.length];
      g.globalAlpha = 0.15 + Math.random() * 0.3;
      g.beginPath();
      g.arc(Math.random() * s, Math.random() * s, 2 + Math.random() * 14, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  });
}

/** Saturn's rings drawn as concentric bands on a square (RingGeometry has planar UVs). */
function ringTexture(inner, size = 512) {
  return canvas(size, (g, s) => {
    const c = s / 2;
    for (let r = inner * c; r < c; r += 1) {
      const t = (r / c - inner) / (1 - inner);
      const gapA = Math.abs(t - 0.62) < 0.035 ? 0.1 : 1; // Cassini division
      const a = (0.35 + 0.5 * Math.sin(t * 40) ** 2) * gapA * (1 - t * 0.35);
      g.strokeStyle = `rgba(${215 + 25 * Math.random()},${195 + 20 * Math.random()},150,${a})`;
      g.lineWidth = 1.2;
      g.beginPath();
      g.arc(c, c, r, 0, Math.PI * 2);
      g.stroke();
    }
  });
}

const SIGN_GLYPHS = ['♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏', '♐', '♑', '♒', '♓'];
const SIGN_CN = ['白羊', '金牛', '双子', '巨蟹', '狮子', '处女', '天秤', '天蝎', '射手', '摩羯', '水瓶', '双鱼'];
// Enamel by element: fire, earth, air, water.
const ENAMEL = ['#a3231a', '#22552c', '#1f6f86', '#1b2f6e']; // all dark enough to read on brass
const GLYPH_FONT = '"Noto Sans Symbols 2","Segoe UI Symbol","Apple Symbols","DejaVu Sans",serif';
const CJK_FONT = '"Songti SC","Noto Serif CJK SC","Source Han Serif SC","SimSun",serif';

/**
 * Draws an engraved dial face twice — colour, and a metalness/roughness map
 * (G = roughness, B = metalness) — so engraving and enamel read as non-metal.
 * Coordinates: canvas centre = axis, angle θ = ecliptic longitude CCW,
 * radius in world units mapped so the ring's outer edge touches the canvas edge.
 */
function dialFace(rOut, draw, size = 4096) {
  const make = (mode) => canvas(size, (g, S) => {
    const k = S / 2 / rOut;
    const P = {
      brass: mode === 'color' ? '#c9a050' : 'rgb(0,84,255)', // roughness .33, metal
      engrave: mode === 'color' ? '#2a1a0b' : 'rgb(0,150,0)', // dark lacquer in the cuts
      enamel: (c) => (mode === 'color' ? c : 'rgb(0,70,0)'), // glossy, non-metal
    };
    g.fillStyle = P.brass;
    g.fillRect(0, 0, S, S);
    const xy = (r, a) => [S / 2 + r * k * Math.cos(a), S / 2 - r * k * Math.sin(a)];
    const circle = (r, w) => { g.strokeStyle = P.engrave; g.lineWidth = w * k; g.beginPath(); g.arc(S / 2, S / 2, r * k, 0, Math.PI * 2); g.stroke(); };
    const radial = (a, r0, r1, w) => { g.strokeStyle = P.engrave; g.lineWidth = w * k; g.beginPath(); g.moveTo(...xy(r0, a)); g.lineTo(...xy(r1, a)); g.stroke(); };
    /** Text centred at (r, a), its top pointing outward. */
    const text = (str, r, a, px, font, fill) => {
      g.save();
      g.translate(...xy(r, a));
      g.rotate(Math.PI / 2 - a);
      // CSS font shorthand: weight must precede size.
      const [weight, family] = font.startsWith('bold ') ? ['bold ', font.slice(5)] : ['', font];
      g.font = `${weight}${px * k}px ${family}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = fill;
      g.fillText(str, 0, 0);
      g.restore();
    };
    draw({ g, k, P, circle, radial, text });
  });
  return { color: make('color'), mr: make('mr') };
}

function zodiacFace({ rIn, rOut }) {
  return dialFace(rOut, ({ P, circle, radial, text }) => {
    const tickOut = rOut - 0.05, tickIn = rOut - 0.36, glyphR = rOut - 0.68, nameR = rIn + 0.2;
    circle(tickOut, 0.02); circle(tickIn, 0.016); circle(rIn + 0.05, 0.02);
    for (let d = 0; d < 360; d++) {
      const a = d * Math.PI / 180;
      const len = d % 10 === 0 ? 0.31 : d % 5 === 0 ? 0.2 : 0.11;
      radial(a, tickOut, tickOut - len, d % 5 === 0 ? 0.022 : 0.013);
    }
    for (let s = 0; s < 12; s++) {
      radial(s * Math.PI / 6, tickOut, rIn + 0.05, 0.032); // sign boundary
      const mid = (s * 30 + 15) * Math.PI / 180;
      text(`${SIGN_GLYPHS[s]}\uFE0E`, glyphR, mid, 0.56, `bold ${GLYPH_FONT}`, P.enamel(ENAMEL[s % 4]));
      text(SIGN_CN[s], nameR, mid, 0.21, `bold ${CJK_FONT}`, P.engrave);
      for (const d of [10, 20]) text(String(d), tickIn - 0.11, (s * 30 + d) * Math.PI / 180, 0.13, 'bold Georgia,serif', P.engrave);
    }
  });
}

function houseFace({ rIn, rOut }) {
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  return dialFace(rOut, ({ P, circle, radial, text }) => {
    circle(rOut - 0.04, 0.018); circle(rIn + 0.04, 0.018);
    for (let h = 0; h < 12; h++) {
      radial(h * Math.PI / 6, rOut - 0.04, rIn + 0.04, 0.028);
      // Drawn with house I over the first sign; the ring turns by whole signs.
      text(ROMAN[h], (rIn + rOut) / 2, (h * 30 + 15) * Math.PI / 180, 0.27, 'bold Georgia,"Times New Roman",serif', h === 0 ? P.enamel('#7a1d14') : P.engrave);
    }
  });
}

/** Small engraved label for a pointer (transparent background). */
function labelCanvas(str) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 86;
  const g = c.getContext('2d');
  g.font = `600 56px ${CJK_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#f4e6c4';
  g.fillText(str, 256, 46);
  return c;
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

  const brassBase = {
    color: new THREE.Color('#c9a050'),
    metalness: 1,
    roughness: 0.34,
    clearcoat: 0.35, // lacquered brass
    clearcoatRoughness: 0.18,
  };

  /** Brass for a disc-like part of outer radius r: brushing centred on its axis. */
  const brassDisc = (r) => {
    const t = tex(circ);
    // Cap UVs are the shape's (x, y): map [-r, r] → [0, 1].
    t.repeat.set(1 / (2 * r * 1.02), 1 / (2 * r * 1.02));
    t.offset.set(0.5, 0.5);
    return new THREE.MeshPhysicalMaterial({ ...brassBase, roughnessMap: t });
  };
  const brassLinear = new THREE.MeshPhysicalMaterial({ ...brassBase, roughness: 0.3, roughnessMap: tex(lin, { repeat: 2 }) });
  const brassDark = new THREE.MeshPhysicalMaterial({ ...brassBase, color: new THREE.Color('#b08440'), roughness: 0.4 });
  const steel = new THREE.MeshPhysicalMaterial({ color: '#b9bcc0', metalness: 1, roughness: 0.22, roughnessMap: tex(lin, { repeat: 3 }) });
  const blued = new THREE.MeshPhysicalMaterial({ color: '#2b3e66', metalness: 1, roughness: 0.25, clearcoat: 0.6 });
  const wood = new THREE.MeshPhysicalMaterial({
    map: tex(woodTexture(), { srgb: true }),
    roughness: 0.55,
    clearcoat: 0.3, // French-polished
    clearcoatRoughness: 0.35,
  });
  const earth = new THREE.MeshPhysicalMaterial({ color: '#2f6fa8', roughness: 0.35, metalness: 0.1, clearcoat: 0.6, sheen: 0.4, sheenColor: '#7fb6e0' });
  const mars = new THREE.MeshPhysicalMaterial({ color: '#b24a24', roughness: 0.38, metalness: 0.05, clearcoat: 0.7 });

  const planet = (o) => new THREE.MeshPhysicalMaterial({ roughness: 0.42, metalness: 0.05, clearcoat: 0.6, clearcoatRoughness: 0.2, ...o });
  const looks = {
    moon: { ball: planet({ map: tex(mottleTexture('#bdbab2', ['#8d8a83', '#d8d5cc', '#77746e']), { srgb: true }), clearcoat: 0.3 }) },
    mercury: { ball: planet({ map: tex(mottleTexture('#9a9088', ['#6f665f', '#b9afa6']), { srgb: true }) }) },
    venus: { ball: planet({ color: '#ecdcae', roughness: 0.3 }) },
    sun: { ball: new THREE.MeshPhysicalMaterial({ color: '#ffcf6b', emissive: '#ffae3a', emissiveIntensity: 1.6, roughness: 0.3, clearcoat: 1 }) },
    mars: { ball: mars },
    jupiter: { ball: planet({ map: tex(bandTexture(['#d9b98c', '#c49a6c', '#efe0c4', '#a8764e', '#e6cfa6']), { srgb: true }) }) },
    saturn: {
      ball: planet({ map: tex(bandTexture(['#e3cf9a', '#d4bc84', '#ecdcb0', '#c9ad73']), { srgb: true }) }),
      ring: new THREE.MeshStandardMaterial({ map: tex(ringTexture(1.35 / 2.15), { srgb: true }), transparent: true, side: THREE.DoubleSide, roughness: 0.6, depthWrite: false }),
    },
  };
  for (const k of ['jupiter', 'saturn']) looks[k].ball.map.wrapS = looks[k].ball.map.wrapT = THREE.ClampToEdgeWrapping;
  looks.saturn.ring.map.wrapS = looks.saturn.ring.map.wrapT = THREE.ClampToEdgeWrapping;

  /** Dial face material: engraved colour + metalness/roughness, mapped to a ring of outer radius r. */
  const faceMaterial = (face, r) => {
    const fit = (c, srgb) => {
      const t = tex(c, { srgb });
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.repeat.set(1 / (2 * r), 1 / (2 * r)); // cap UVs are the shape's (x, y)
      t.offset.set(0.5, 0.5);
      return t;
    };
    const mr = fit(face.mr, false);
    return new THREE.MeshPhysicalMaterial({ map: fit(face.color, true), metalnessMap: mr, roughnessMap: mr, metalness: 1, roughness: 1, clearcoat: 0.25, clearcoatRoughness: 0.3 });
  };
  const labelCache = new Map();
  const label = (str) => {
    if (!labelCache.has(str)) {
      const t = tex(labelCanvas(str), { srgb: true });
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      labelCache.set(str, new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
    }
    return labelCache.get(str);
  };

  return {
    brassDisc, brassLinear, brassDark, steel, blued, wood, earth, mars, looks, label,
    /** Built lazily by the dial (needs its radii). */
    dialFaces(dial) {
      return { zodiacFace: faceMaterial(zodiacFace(dial.zodiac), dial.zodiac.rOut), houseFace: faceMaterial(houseFace(dial.houses), dial.houses.rOut) };
    },
  };
}
