// The fixed central column: Earth on its post, and the coaxial tubes that come
// up out of the (closed) plinth to drive each deck.
import * as THREE from 'three';
import { ring } from './collision.js';

const tubeMesh = (rIn, rOut, y0, y1, mat) => {
  const s = new THREE.Shape();
  s.absarc(0, 0, rOut, 0, Math.PI * 2, false);
  const h = new THREE.Path();
  h.absarc(0, 0, rIn, 0, Math.PI * 2, true);
  s.holes.push(h);
  const g = new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false, curveSegments: 48 });
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.position.y = y0;
  m.castShadow = m.receiveShadow = true;
  return m;
};

/**
 * @param {object} o
 * @param {{y0:number, tubes:{rIn:number,rOut:number,top:number,body:string,mat:string}[]}} o.layout
 * @param {number} o.earthY Earth centre height
 * @param {number} o.earthR
 */
export function buildColumn({ tubes, earthY, earthR, postR = 0.09 }, mats) {
  const group = new THREE.Group();
  const base = 0.05; // top of the bearing plate
  const proxies = [];
  for (const t of tubes) {
    const m = tubeMesh(t.rIn, t.rOut, base, t.top, mats[t.mat ?? 'brassLinear']);
    group.add(m);
    proxies.push(ring(m, t.body, t.name, [0, 0], t.rIn, t.rOut, 0, t.top - base));
  }
  const post = new THREE.Mesh(new THREE.CylinderGeometry(postR, postR, earthY - base, 24), mats.steel);
  post.position.y = (base + earthY) / 2;
  const earth = new THREE.Mesh(new THREE.SphereGeometry(earthR, 64, 32), mats.earth);
  earth.position.y = earthY;
  earth.castShadow = true;
  group.add(post, earth);
  proxies.push(
    ring(post, 'static', '地球立柱', [0, 0], 0, postR, -(earthY - base) / 2, (earthY - base) / 2 - earthR * 0.9),
    ring(earth, 'static', '地球', [0, 0], 0, earthR, -earthR, earthR),
  );
  return { group, proxies, earth };
}
