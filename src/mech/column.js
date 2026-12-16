// The central column: coaxial tubes rising out of the closed plinth. The
// innermost is the solid diurnal shaft, then a fixed sleeve that carries the
// armillary's bracket, then a pair of tubes per epicyclic deck (one per arm deck).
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
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.position.y = y0;
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** @param {{tubes:{name:string,body:string,rIn:number,rOut:number,top:number,mat?:string}[]}} o */
export function buildColumn({ tubes }, mats) {
  const group = new THREE.Group();
  const proxies = [];
  for (const t of tubes) {
    const m = tubeMesh(t.rIn, t.rOut, BASE, t.top, mats[t.mat ?? 'brassLinear']);
    group.add(m);
    proxies.push(ring(m, t.body, t.name, [0, 0], t.rIn, t.rOut, 0, t.top - BASE));
  }
  return { group, proxies };
}
