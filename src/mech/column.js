// The central column: coaxial tubes rising out of the open frame. The
// innermost is the Earth's solid, fixed post; then a pair of tubes per
// epicyclic deck (one per arm deck), the top deck's innermost.
import * as THREE from 'three';
import { ring } from './collision.js';

const BASE = 0.05; // top of the bearing plate

function tubeMesh(rIn, rOut, y0, y1, mat) {
  const s = new THREE.Shape();
  s.absarc(0, 0, rOut, 0, Math.PI * 2, false);
  if (rIn > 0) {
    const h = new THREE.Path();
    h.absarc(0, 0, rIn, 0, Math.PI * 2, true);
    s.holes.push(h);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false, curveSegments: 48 });
  // Successive sleeves expose different portions of the same patina.
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) + 5.31 * rOut, uv.getY(i) + 2.71 * rOut);
  }
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.position.y = y0;
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** @param {{tubes:{name:string,body:string,rIn:number,rOut:number,top:number,mat?:string}[]}} o */
export function buildColumn({ tubes }, mats) {
  const group = new THREE.Group();
  const proxies = [], byBody = new Map();
  for (const t of tubes) {
    const bottom = t.bottom ?? BASE;
    const m = tubeMesh(t.rIn, t.rOut, bottom, t.top, mats[t.mat ?? 'brassLinear']);
    group.add(m);
    const proxy = ring(m, t.body, t.name, [0, 0], t.rIn, t.rOut, 0, t.top - bottom);
    proxies.push(proxy);
    byBody.set(t.body, proxy);
  }
  return { group, proxies, byBody };
}
