// The diurnal train and the small armillary round the Earth.
//
//   diurnal shaft (innermost of the column) ─ spur gear ═╗
//                                       offset spur gear ╝ on a short vertical shaft
//   offset shaft ─ Hooke's (Cardan) joint ─ polar axle, tilted ε toward ecliptic longitude 90°
//   polar axle carries: the Earth globe, the meridian ring, and the horizon ring
//   (set into the meridian ring at the site's latitude). One turn per sidereal day.
//   A fixed ecliptic ring round the Earth, on a cradle from the fixed sleeve,
//   lies in the plane of the machine: where the horizon ring crosses it is the
//   Ascendant/Descendant, where the meridian ring crosses it the Midheaven.
//
// The polar axis passes through the Earth's centre and meets the column's axis
// only there, so the drive is offset: at depth h below the Earth the axle is
// d = h·tan ε off-axis, and the vertical offset shaft stands exactly there.
//
// Frames: world Y = ecliptic north pole; ecliptic longitude λ points at
// (cos λ, 0, −sin λ). The armillary body's local frame is equatorial, turned
// to the local meridian: local Y = celestial pole, local X = meridian (RA = RAMC),
// local −Z = east.
import * as THREE from 'three';
import { DEG } from '../astro/sky.js';
import { gearGeometry, gearDims } from './gearGeometry.js';
import { wrap2pi } from './train.js';
import { ring, seg } from './collision.js';

export const EPS = 23.4393 * DEG; // obliquity built into the polar axle (J2000)
export const POLE = new THREE.Vector3(0, Math.cos(EPS), -Math.sin(EPS));
const X = new THREE.Vector3(1, 0, 0);

export const ARM = {
  Z: 24, m: 0.025, gearT: 0.06, // equal spur pair, centre distance d = m·Z
  plateT: 0.05,
  shaftR: 0.09, offsetShaftR: 0.035, axleR: 0.035,
  yokeR: 0.12, // yoke prong / cross arm radius from the joint centre
  sphereR: 0.94, // horizon & meridian rings (outer radius)
  earthR: 0.3,
  ecliptic: { rIn: 1.04, rOut: 1.2, t: 0.024 },
  cradleR: 1.2,
};
const D = ARM.m * ARM.Z; // offset of the second shaft (towards ecliptic longitude 270°, world +Z)
const H = D / Math.tan(EPS); // depth of the joint below the Earth's centre
const L = H / Math.cos(EPS); // joint → Earth's centre, along the axle

/** Flat ring in the XZ plane, centred vertically on y = 0 (thickness t). */
function flatRing(rIn, rOut, t, mat, segs = 128) {
  const s = new THREE.Shape();
  s.absarc(0, 0, rOut, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, rIn, 0, Math.PI * 2, true);
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: segs });
  g.translate(0, 0, -t / 2);
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}

const cyl = (r, h, mat, seg = 24) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat);
  m.castShadow = m.receiveShadow = true;
  return m; // centred on its origin, axis Y
};
const box = (x, y, z, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(x, y, z), mat); m.castShadow = true; return m; };

/** Rounded bar between two points in the XZ plane, bottom at y = 0. */
function plateBar(a, b, w, t, mat, y = 0) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const s = new THREE.Shape();
  const r = w / 2;
  s.moveTo(0, -r); s.lineTo(len, -r);
  s.absarc(len, 0, r, -Math.PI / 2, Math.PI / 2, false);
  s.lineTo(0, r);
  s.absarc(0, 0, r, Math.PI / 2, (3 * Math.PI) / 2, false);
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 16 });
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.position.set(a[0], y, a[1]);
  m.rotation.y = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/**
 * @param {object} o
 * @param {number} o.base height of the bracket plate's underside (above the top deck)
 * @param {{rIn:number,rOut:number}} o.sleeve fixed sleeve round the diurnal shaft
 * @param {object} mats createMaterials() output (eclipticFace optional)
 */
export function buildArmillary({ base, sleeve }, mats) {
  const group = new THREE.Group();
  const { Z, m, gearT, plateT, offsetShaftR, axleR, yokeR, sphereR, earthR } = ARM;
  const yB = base, yP = base + plateT; // bracket plate
  const yG = yP + 0.03; // spur gear plane
  const yC = yG + gearT + 0.26; // joint centre
  const earthY = yC + H;
  const C = new THREE.Vector3(0, yC, D);
  const gd = gearDims({ Z, m });
  const proxies = [];
  const P = (...a) => proxies.push(...a);

  // --- fixed bracket and cradle (one rigid body: 'static') -------------------
  const collarR = sleeve.rOut + 0.1;
  const collar = flatRing(sleeve.rOut, collarR, plateT, mats.brassDark, 48);
  collar.position.y = yB + plateT / 2;
  const bearingPost = [0.5, D - 0.143];
  group.add(
    collar,
    plateBar([0, collarR - 0.05], [0, D - 0.14], 0.18, plateT, mats.brassLinear, yB), // ends at the bearing boss
    plateBar([0.06, 0.3], bearingPost, 0.12, plateT, mats.brassLinear, yB),
    plateBar([collarR - 0.05, 0], [ARM.cradleR, 0], 0.14, plateT, mats.brassLinear, yB),
    plateBar([-(collarR - 0.05), 0], [-ARM.cradleR, 0], 0.14, plateT, mats.brassLinear, yB),
  );
  const boss = flatRing(offsetShaftR + 0.006, 0.1, 0.06, mats.brassDark, 32);
  boss.position.set(0, yB + 0.03, D);
  group.add(boss);
  // Cradle posts under the fixed ecliptic ring, outside every ring that turns.
  for (const sx of [1, -1]) {
    const post = cyl(0.035, earthY - yP, mats.brassDark, 16);
    post.position.set(sx * ARM.cradleR, (yP + earthY) / 2 - ARM.ecliptic.t / 2, 0);
    const knop = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), mats.brassDark);
    knop.position.set(sx * ARM.cradleR, yP + 0.05, 0);
    group.add(post, knop);
  }
  const ecl = flatRing(ARM.ecliptic.rIn, ARM.ecliptic.rOut, ARM.ecliptic.t, [mats.eclipticFace ?? mats.brassLinear, mats.brassDark], 192);
  ecl.position.y = earthY;
  group.add(ecl);
  // Post and bearing that steady the polar axle just above the joint.
  const sB = 0.36;
  const bearingAt = C.clone().addScaledVector(POLE, sB);
  const bPost = cyl(0.035, bearingAt.y + 0.03 - yP, mats.brassDark, 16);
  bPost.position.set(bearingPost[0], (yP + bearingAt.y + 0.03) / 2, bearingPost[1]);
  const bArm = box(bearingPost[0], 0.05, 0.06, mats.brassDark);
  bArm.position.set(bearingPost[0] / 2, bearingAt.y, bearingAt.z);
  const bCollar = cyl(0.075, 0.09, mats.brassDark, 24);
  bCollar.position.copy(bearingAt);
  bCollar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), POLE);
  group.add(bPost, bArm, bCollar);

  P(
    ring(group, 'static', '浑仪支架轴环', [0, 0], sleeve.rOut, collarR, yB, yP),
    seg(group, 'static', '浑仪支架', [0, collarR], [0, D - 0.14], 0.09, yB, yP),
    seg(group, 'static', '轴承支臂', [0.06, 0.3], bearingPost, 0.06, yB, yP),
    seg(group, 'static', '托架横梁', [collarR, 0], [ARM.cradleR, 0], 0.07, yB, yP),
    seg(group, 'static', '托架横梁', [-collarR, 0], [-ARM.cradleR, 0], 0.07, yB, yP),
    ring(group, 'static', '副轴轴承座', [0, D], offsetShaftR + 0.006, 0.1, yB, yB + 0.06),
    ring(group, 'static', '托架立柱', [ARM.cradleR, 0], 0, 0.06, yP, earthY - ARM.ecliptic.t / 2),
    ring(group, 'static', '托架立柱', [-ARM.cradleR, 0], 0, 0.06, yP, earthY - ARM.ecliptic.t / 2),
    ring(group, 'static', '小黄道环', [0, 0], ARM.ecliptic.rIn, ARM.ecliptic.rOut, earthY - ARM.ecliptic.t / 2, earthY + ARM.ecliptic.t / 2),
    ring(group, 'static', '极轴轴承立柱', bearingPost, 0, 0.035, yP, bearingAt.y + 0.03),
    ring(group, 'axleBearing', '极轴轴承', [bearingAt.x, bearingAt.z], 0, 0.08, bearingAt.y - 0.07, bearingAt.y + 0.07),
    seg(group, 'axleBearing', '极轴轴承臂', [0.05, bearingAt.z], bearingPost, 0.03, bearingAt.y - 0.025, bearingAt.y + 0.025),
  );

  // --- diurnal shaft's spur gear ('diurnal') ---------------------------------
  const centralGear = new THREE.Mesh(gearGeometry({ Z, m, thickness: gearT, bore: ARM.shaftR, spokes: 4 }), mats.brassDisc(gd.ra));
  centralGear.position.y = yG;
  centralGear.castShadow = true;
  group.add(centralGear);
  P(ring(group, 'diurnal', '周日轴齿轮', [0, 0], ARM.shaftR, gd.ra, yG, yG + gearT));

  // --- offset shaft, its gear and the input yoke ('offset') ------------------
  const offset = new THREE.Group();
  offset.position.set(0, 0, D);
  group.add(offset);
  const offsetGear = new THREE.Mesh(gearGeometry({ Z, m, thickness: gearT, bore: offsetShaftR, spokes: 4 }), mats.brassDisc(gd.ra));
  offsetGear.position.y = yG;
  offsetGear.castShadow = true;
  const shaftBot = yB - 0.03, shaftTop = yC - 0.13;
  const oShaft = cyl(offsetShaftR, shaftTop - shaftBot, mats.iron, 16);
  oShaft.position.y = (shaftBot + shaftTop) / 2;
  const inYokeBase = cyl(0.13, 0.04, mats.brassDark, 32);
  inYokeBase.position.y = yC - 0.13;
  offset.add(offsetGear, oShaft, inYokeBase);
  for (const sx of [1, -1]) {
    const prong = box(0.05, 0.17, 0.07, mats.brassDark);
    prong.position.set(sx * yokeR, yC - 0.045, 0);
    offset.add(prong);
  }
  P(
    ring(group, 'offset', '副轴', [0, D], 0, offsetShaftR, shaftBot, shaftTop),
    ring(group, 'offset', '副轴齿轮', [0, D], offsetShaftR, gd.ra, yG, yG + gearT),
    ring(group, 'offset', '万向节下叉', [0, D], 0, yokeR + 0.04, yC - 0.15, yC + 0.04),
  );

  // --- the cross ('cardan') ----------------------------------------------------
  const cross = new THREE.Group();
  cross.position.copy(C);
  const armA = cyl(0.022, 2 * yokeR + 0.05, mats.iron, 12); armA.rotation.z = Math.PI / 2; // along local X
  const armB = cyl(0.022, 2 * yokeR + 0.05, mats.iron, 12); armB.rotation.x = Math.PI / 2; // along local Z
  cross.add(armA, armB, box(0.06, 0.06, 0.06, mats.iron));
  group.add(cross);
  P(ring(group, 'cardan', '十字轴', [0, D], 0, yokeR + 0.03, yC - 0.07, yC + 0.07));

  // --- armillary body: axle, output yoke, Earth, meridian & horizon rings ----
  const body = new THREE.Group(); // local frame: equatorial, X = local meridian
  body.position.set(0, earthY, 0);
  group.add(body);
  const axleLen = L - 0.1 + sphereR + 0.04;
  const axle = cyl(axleR, axleLen, mats.iron, 16);
  axle.position.y = (-(L - 0.1) + sphereR + 0.04) / 2;
  const outYokeBase = cyl(0.13, 0.04, mats.brassDark, 32);
  outYokeBase.position.y = -L + 0.13;
  body.add(axle, outYokeBase);
  for (const sx of [1, -1]) {
    const prong = box(0.05, 0.17, 0.07, mats.brassDark);
    prong.position.set(sx * yokeR, -L + 0.045, 0);
    body.add(prong);
  }
  const earth = new THREE.Mesh(new THREE.SphereGeometry(earthR, 64, 32), mats.globe ?? mats.brassDark);
  earth.castShadow = true;
  body.add(earth);
  const pin = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.1, 12), mats.brassDark);
  body.add(pin);
  // Meridian ring: a hoop in the local XY plane (holds the poles of the axle).
  const meridian = flatRing(sphereR - 0.06, sphereR, 0.03, mats.brassLinear, 160);
  meridian.rotation.x = Math.PI / 2;
  body.add(meridian);
  for (const sy of [1, -1]) { // pivots where the axle meets the hoop
    const piv = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), mats.brassDark);
    piv.position.y = sy * (sphereR - 0.03);
    body.add(piv);
  }
  // Horizon ring: a broad flat band, set into the meridian ring at the latitude.
  const horizon = new THREE.Group();
  body.add(horizon);
  const hBand = flatRing(sphereR - 0.12, sphereR - 0.005, 0.018, mats.brassLinear, 160);
  horizon.add(hBand);
  P(
    ring(group, 'armillary', '浑仪环', [0, 0], 0, sphereR + 0.02, earthY - sphereR - 0.02, earthY + sphereR + 0.02),
    ...[0.15, 0.4, 0.65, 0.9, 1.15].map((s) => {
      const p = C.clone().addScaledVector(POLE, s);
      return ring(group, 'armillary', s < 0.2 ? '万向节上叉' : '极轴', [p.x, p.z], 0, s < 0.2 ? yokeR + 0.04 : axleR + 0.01, p.y - (s < 0.2 ? 0.09 : 0.05), p.y + 0.05);
    }),
  );

  const qBase = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(X, POLE, new THREE.Vector3().crossVectors(X, POLE)));
  const qSpin = new THREE.Quaternion();
  const Yup = new THREE.Vector3(0, 1, 0);
  const arm2 = new THREE.Vector3(), arm1 = new THREE.Vector3(), third = new THREE.Vector3();

  /**
   * @param {number} ramc local sidereal time as an angle (deg)
   * @param {{lat:number, lon:number}} site degrees
   */
  function update(ramc, site) {
    const phi = site.lat * DEG;
    body.quaternion.copy(qBase).multiply(qSpin.setFromAxisAngle(Yup, wrap2pi(ramc * DEG)));
    horizon.rotation.z = phi - Math.PI / 2; // normal = zenith (cos φ, sin φ, 0)
    earth.rotation.y = -site.lon * DEG; // the site's meridian faces local X
    pin.position.set(Math.cos(phi), Math.sin(phi), 0).multiplyScalar(earthR + 0.045);
    pin.quaternion.setFromUnitVectors(Yup, new THREE.Vector3(Math.cos(phi), Math.sin(phi), 0));

    // Hooke's joint: the output cross-arm turns with the axle (body local X);
    // the input arm is perpendicular to it and to the vertical shaft.
    arm2.set(1, 0, 0).applyQuaternion(body.quaternion);
    arm1.crossVectors(Yup, arm2).normalize();
    third.crossVectors(arm2, arm1);
    cross.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(arm1, third, arm2));
    const inYoke = Math.atan2(-arm1.z, arm1.x);
    offset.rotation.y = wrap2pi(inYoke);
    // Spur pair: centre line from the diurnal shaft to the offset shaft points at ψ = −90°.
    centralGear.rotation.y = wrap2pi(Math.PI / Z - inYoke);
  }

  return {
    group, earth, earthY, body, horizon, cross, proxies, eclipticRing: ecl,
    diurnalTop: yG + gearT, sleeveTop: yP,
    topY: earthY + sphereR,
    update,
    meshPairs: [{ a: centralGear, Za: Z, b: offsetGear, Zb: Z, name: '周日轴齿轮–副轴齿轮' }],
    allowed: ['diurnal|offset', 'cardan|offset', 'armillary|cardan', 'armillary|offset', 'armillary|axleBearing', 'axleBearing|static'],
  };
}
