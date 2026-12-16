// The fixed zodiac-and-calendar ring on the plinth: the scale against which
// every arm of the machine is read (the Sun's arm also gives the date).
// It does not move, so it needs no drive.
import * as THREE from 'three';
import { ring } from './collision.js';

export const DIAL = {
  zodiac: { rIn: 9.3, rOut: 10.85, h: 0.06 },
  plinthR: 11.25,
};

function annulusGeometry(rIn, rOut, h) {
  const s = new THREE.Shape();
  s.absarc(0, 0, rOut, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, rIn, 0, Math.PI * 2, true);
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 256 });
  g.rotateX(-Math.PI / 2); // shape (x, y) → world (x, ·, −y): shape angle = ecliptic longitude
  return g;
}

/** Turned bead moulding along an edge. */
const bead = (r, tube, y, mat) => {
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 10, 256), mat);
  m.rotation.x = Math.PI / 2;
  m.position.y = y;
  m.castShadow = m.receiveShadow = true;
  return m;
};

/** @param {object} mats needs zodiacFace (or falls back), brassLinear */
export function buildDial(mats) {
  const group = new THREE.Group();
  const { rIn, rOut, h } = DIAL.zodiac;
  const face = mats.zodiacFace ?? mats.brassLinear;
  const plate = new THREE.Mesh(annulusGeometry(rIn, rOut, h), [face, mats.brassDark]);
  plate.castShadow = plate.receiveShadow = true;
  group.add(plate, bead(rOut, 0.035, h, mats.brassDark), bead(rIn, 0.03, h, mats.brassDark));
  return {
    group,
    proxies: [ring(plate, 'static', '黄道历法盘', [0, 0], rIn - 0.03, rOut + 0.035, 0, h + 0.035)],
  };
}
