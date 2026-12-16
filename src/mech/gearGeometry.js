// Procedural involute spur gear → THREE.ExtrudeGeometry lying in the XZ plane.
// A tooth is centred on local angle 0 (+X); angles are CCW seen from +Y,
// which matches Object3D.rotation.y.
import * as THREE from 'three';

const inv = (a) => Math.tan(a) - a;

/**
 * @param {object} o
 * @param {number} o.Z teeth
 * @param {number} o.m module (pitch diameter = m·Z)
 * @param {number} o.thickness face width
 * @param {number} [o.pressureDeg=20]
 * @param {number} [o.backlash=0.05] tooth thinning, in modules
 * @param {number} [o.bore=0] centre hole radius
 * @param {number} [o.spokes=0] number of spokes (0 = solid web)
 */
export function gearDims({ Z, m, pressureDeg = 20 }) {
  const rp = (m * Z) / 2;
  return {
    rp,
    rb: rp * Math.cos((pressureDeg * Math.PI) / 180),
    ra: rp + m,
    rf: rp - 1.25 * m,
  };
}

export function gearShape({ Z, m, pressureDeg = 20, backlash = 0.05, bore = 0, spokes = 0 }) {
  const { rp, rb, ra, rf } = gearDims({ Z, m, pressureDeg });
  const pitch = (2 * Math.PI) / Z;
  // Angular half-thickness at the pitch circle, then the flank angle at the base circle.
  const half = Math.PI / (2 * Z) - (backlash * m) / (2 * rp);
  const offs = half + inv(Math.acos(rb / rp));
  const flank = (r) => offs - (r <= rb ? 0 : inv(Math.acos(rb / r)));

  const pts = [];
  const at = (r, a) => pts.push(new THREE.Vector2(r * Math.cos(a), r * Math.sin(a)));
  const arc = (r, a0, a1, n) => { for (let i = 0; i <= n; i++) at(r, a0 + ((a1 - a0) * i) / n); };
  const FL = 10;
  const r0 = Math.max(rf, rb);
  for (let k = 0; k < Z; k++) {
    const c = k * pitch;
    arc(rf, c - pitch / 2, c - offs, 2); // root, left half
    if (rf < rb) at(rb, c - offs); // radial run below the base circle
    for (let i = 1; i <= FL; i++) { const r = r0 + ((ra - r0) * i) / FL; at(r, c - flank(r)); }
    arc(ra, c - flank(ra), c + flank(ra), 3); // tip land
    for (let i = FL - 1; i >= 1; i--) { const r = r0 + ((ra - r0) * i) / FL; at(r, c + flank(r)); }
    if (rf < rb) at(rb, c + offs);
    arc(rf, c + offs, c + pitch / 2, 2); // root, right half
  }
  const shape = new THREE.Shape(pts);

  if (bore > 0) {
    const h = new THREE.Path();
    h.absarc(0, 0, bore, 0, Math.PI * 2, true);
    shape.holes.push(h);
  }
  if (spokes > 0) {
    // Lightening windows between hub and rim, like a cut clock wheel.
    const rimIn = rf - Math.max(1.45 * m, 0.102 * rp);
    const hubOut = Math.max(bore + Math.max(.075, .105 * rp), 0.22 * rp);
    if (rimIn - hubOut > 0.08 * rp) {
      const web = Math.max(0.82 * m, 0.060 * rp); // spoke width (linear)
      for (let s = 0; s < spokes; s++) {
        const a0 = ((s + 0.5) * 2 * Math.PI) / spokes; // windows centred between spokes
        const spanOut = Math.PI / spokes - web / (2 * rimIn);
        const spanIn = Math.PI / spokes - web / (2 * hubOut);
        if (spanIn <= 0.05) continue;
        const w = new THREE.Path();
        w.absarc(0, 0, rimIn, a0 - spanOut, a0 + spanOut, false);
        w.absarc(0, 0, hubOut, a0 + spanIn, a0 - spanIn, true);
        w.closePath();
        shape.holes.push(w);
      }
    }
  }
  return shape;
}

/** Extruded gear, bottom face at y=0, top at y=thickness. */
export function gearGeometry(o) {
  const t = o.thickness;
  const bevel = Math.min(0.12 * o.m, 0.2 * t);
  const g = new THREE.ExtrudeGeometry(gearShape(o), {
    depth: t - 2 * bevel,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelOffset: -bevel * 0.8,
    bevelSegments: 2,
    curveSegments: 32,
  });
  g.translate(0, 0, bevel);
  g.rotateX(-Math.PI / 2); // shape (x, y) → world (x, ·, −y); extrusion → +Y
  g.computeVertexNormals();
  return g;
}
