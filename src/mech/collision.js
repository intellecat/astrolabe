// Interference check for the mechanism ("no part passes through another").
//
// Every part gets a simple proxy: a vertical prism between two heights, whose
// footprint is either an annulus (gears with their bore, tubes, discs, balls)
// or a stadium around a segment (arms). Parts only rotate about Y, so this is
// exact enough to catch real clashes while staying cheap to sweep over
// centuries. Parts of one rigid body never clash with each other; meshing gear
// pairs are allowed to overlap at their tips.
import * as THREE from 'three';

const v3 = ([x, z]) => new THREE.Vector3(x, 0, z);

/** Annulus around local (x, z), between local heights y0..y1 of obj. rIn = 0 → solid. */
export const ring = (obj, body, name, c, rIn, rOut, y0, y1) => ({ kind: 'ring', obj, body, name, c: v3(c), rIn, rOut, y0, y1 });
/** Stadium of half-width w around local segment a→b (x, z), between local heights y0..y1. */
export const seg = (obj, body, name, a, b, w, y0, y1) => ({ kind: 'seg', obj, body, name, a: v3(a), b: v3(b), w, y0, y1 });

const tmp = new THREE.Vector3();
function resolve(p) {
  const y = p.obj.matrixWorld.elements[13];
  const at = (v) => { tmp.copy(v).applyMatrix4(p.obj.matrixWorld); return [tmp.x, tmp.z]; };
  const w = { ...p, y0w: y + p.y0, y1w: y + p.y1 };
  if (p.kind === 'ring') w.cw = at(p.c);
  else { w.aw = at(p.a); w.bw = at(p.b); }
  return w;
}

const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
function pointSeg(p, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const L = dx * dx + dz * dz;
  const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
}
function segSeg(a, b, c, d) {
  const cross = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
  if (d1 * d2 < 0 && d3 * d4 < 0) return 0;
  return Math.min(pointSeg(a, c, d), pointSeg(b, c, d), pointSeg(c, a, b), pointSeg(d, a, b));
}

/** Penetration depth in plan view (> 0 means overlap). */
function planOverlap(A, B) {
  if (A.kind === 'seg' && B.kind === 'ring') [A, B] = [B, A];
  if (A.kind === 'ring' && B.kind === 'ring') {
    const d = dist(A.cw, B.cw);
    return Math.min(
      A.rOut + B.rOut - d, // outer discs touch
      d + A.rOut - B.rIn, // A not wholly inside B's bore
      d + B.rOut - A.rIn, // B not wholly inside A's bore
    );
  }
  if (A.kind === 'ring') { // ring vs stadium
    const dmin = pointSeg(A.cw, B.aw, B.bw);
    const dmax = Math.max(dist(A.cw, B.aw), dist(A.cw, B.bw));
    return Math.min(A.rOut - (dmin - B.w), dmax + B.w - A.rIn);
  }
  return A.w + B.w - segSeg(A.aw, A.bw, B.aw, B.bw);
}

/**
 * @param {object[]} proxies
 * @param {Set<string>} allowed body pairs "a|b" (sorted) that may overlap (meshing)
 * @param {number} tol penetration tolerated (world units)
 * @returns {{a:string,b:string,depth:number}[]}
 */
export function findCollisions(proxies, allowed = new Set(), tol = 0.004) {
  const w = proxies.map(resolve);
  const hits = [];
  for (let i = 0; i < w.length; i++) {
    for (let j = i + 1; j < w.length; j++) {
      const A = w[i], B = w[j];
      if (A.body === B.body) continue;
      if (allowed.has([A.body, B.body].sort().join('|'))) continue;
      const dy = Math.min(A.y1w, B.y1w) - Math.max(A.y0w, B.y0w);
      if (dy <= tol) continue;
      const dp = planOverlap(A, B);
      if (dp > tol) hits.push({ a: A.name, b: B.name, depth: Math.min(dp, dy) });
    }
  }
  return hits;
}
