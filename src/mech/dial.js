// The dial on the plinth, from the inside out:
//   zodiac ring   – fixed: signs, degrees (the ecliptic frame of the whole machine)
//   house ring    – whole-sign house numerals I–XII; indexes in 30° steps with the Ascendant's sign
//   ASC bezel     – pointers to the Ascendant and Descendant (180° apart)
//   MC bezel      – pointers to the Midheaven and Imum Coeli
// ASC and MC are generally not 90° apart and the ASC moves unevenly through
// the day, so each has its own bezel. Pointers are thin cantilevered tabs that
// pass over the rings inside them, each one higher than everything it crosses.
import * as THREE from 'three';
import { DEG } from '../astro/sky.js';
import { signOf } from '../astro/houses.js';
import { wrap2pi } from './train.js';
import { ring, seg } from './collision.js';

export const DIAL = {
  zodiac: { rIn: 9.45, rOut: 10.65, h: 0.06 },
  houses: { rIn: 10.72, rOut: 11.22, h: 0.06 },
  asc: { rIn: 11.3, rOut: 11.72, h: 0.1, tab: 0.025 },
  mc: { rIn: 11.8, rOut: 12.22, h: 0.165, tab: 0.025 },
  tipR: 9.5, // pointer tips reach just inside the zodiac ring's tick band
  plinthR: 12.6,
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

/** Arrow-shaped pointer lying along +X from rBase (outer) to tip (inner), thickness t. */
function pointerGeometry(tip, rBase, t, w = 0.2) {
  const s = new THREE.Shape();
  s.moveTo(tip, 0);
  s.lineTo(tip + 0.42, w * 0.7);
  s.lineTo(rBase, w * 0.5);
  s.lineTo(rBase, -w * 0.5);
  s.lineTo(tip + 0.42, -w * 0.7);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  return g;
}

/**
 * @param {object} mats createMaterials() output: zodiacFace, houseFace, label(text), brass…
 */
export function buildDial(mats) {
  const group = new THREE.Group();
  const label = typeof mats.label === 'function' ? mats.label : () => mats.brassDark;
  const edge = mats.brassLinear;
  const proxies = [];

  const zodiac = new THREE.Mesh(annulusGeometry(DIAL.zodiac.rIn, DIAL.zodiac.rOut, DIAL.zodiac.h), [mats.zodiacFace, edge]);
  zodiac.receiveShadow = true;
  group.add(zodiac);
  proxies.push(ring(zodiac, 'dial:zodiac', '黄道环', [0, 0], DIAL.zodiac.rIn, DIAL.zodiac.rOut, 0, DIAL.zodiac.h));

  const houses = new THREE.Mesh(annulusGeometry(DIAL.houses.rIn, DIAL.houses.rOut, DIAL.houses.h), [mats.houseFace, edge]);
  houses.receiveShadow = true;
  group.add(houses);
  proxies.push(ring(houses, 'dial:houses', '宫位圈', [0, 0], DIAL.houses.rIn, DIAL.houses.rOut, 0, DIAL.houses.h));

  /** A bezel with two opposite pointers (main at 0°, partner at 180°). */
  function bezel(spec, body, names) {
    const g = new THREE.Group();
    const b = new THREE.Mesh(annulusGeometry(spec.rIn, spec.rOut, spec.h), mats.brassLinear);
    b.castShadow = b.receiveShadow = true;
    g.add(b);
    proxies.push(ring(b, body, `${names[0]}圈`, [0, 0], spec.rIn, spec.rOut, 0, spec.h));
    names.forEach((n, i) => {
      const holder = new THREE.Group();
      holder.rotation.y = i * Math.PI;
      const tab = new THREE.Mesh(pointerGeometry(DIAL.tipR, spec.rOut - 0.04, spec.tab, i === 0 ? 0.24 : 0.17), i === 0 ? mats.blued : mats.brassDark);
      tab.position.y = spec.h;
      tab.castShadow = true;
      const text = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.16), label(n));
      // Lies flat, reads along the pointer from the rim inward, not mirrored seen from above:
      // text right → −X (inward), text up → +Z, face → +Y.
      text.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
        new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)));
      text.position.set(spec.rIn - 0.62, spec.h + spec.tab + 0.002, 0);
      holder.add(tab, text);
      g.add(holder);
      proxies.push(seg(holder, body, `${n}指针`, [DIAL.tipR + 0.1, 0], [spec.rOut - 0.04, 0], 0.12, spec.h, spec.h + spec.tab));
    });
    group.add(g);
    return g;
  }
  const ascBezel = bezel(DIAL.asc, 'dial:asc', ['上升 ASC', '下降 DSC']);
  const mcBezel = bezel(DIAL.mc, 'dial:mc', ['天顶 MC', '天底 IC']);

  let houseTarget = 0, houseAngle = 0;
  return {
    group,
    proxies,
    /** Point the bezels; the house ring indexes to the Ascendant's sign (snap or tween via tick). */
    update(asc, mc, { snap = true } = {}) {
      ascBezel.rotation.y = wrap2pi(asc * DEG);
      mcBezel.rotation.y = wrap2pi(mc * DEG);
      houseTarget = signOf(asc) * 30 * DEG;
      if (snap) houseAngle = houseTarget;
      houses.rotation.y = wrap2pi(houseAngle);
    },
    /** Animate the house ring's 30° indexing step (shortest way round). */
    tick(dt) {
      let d = houseTarget - houseAngle;
      d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
      houseAngle += Math.abs(d) < 1e-4 ? d : d * Math.min(1, dt * 9);
      houses.rotation.y = wrap2pi(houseAngle);
    },
  };
}
