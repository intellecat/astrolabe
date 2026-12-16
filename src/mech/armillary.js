// The armillary on top of the column, after the geocentric tradition: the Earth
// and the observer's horizon and meridian stand still; the heavens turn.
//
//   fixed:  horizon ring (level), meridian ring (north–south), the Earth on a
//           polar sleeve, all on a stand rising from the fixed sleeve
//   turning: the heavens — equator, the two colures, and the engraved ecliptic
//           ring — on the polar axis, westward once a sidereal day
//   drive:  diurnal shaft (innermost of the column) → great spur pair → offset
//           vertical shaft → a pair of bevel wheels at 90° + |latitude| →
//           the polar rod (part of the heavens) below the depressed pole
//
// Like any armillary it is made for one latitude: change the site and a new
// one is built. The Ascendant is read where the ecliptic ring cuts the horizon
// ring in the east; the Midheaven where it cuts the meridian above the horizon.
//
// Frame (observer): east = +X, north = −Z, zenith = +Y. With latitude φ the
// north celestial pole is P = (0, sin φ, −cos φ) and the equator culminates at
// M = (0, cos φ, sin φ). The heavens' local frame is equatorial: X = the
// equinox (RA 0), Y = P; it is turned about P by −RAMC.
import * as THREE from 'three';
import { DEG } from '../astro/sky.js';
import { gearGeometry, gearDims, bevelGearGeometry } from './gearGeometry.js';
import { wrap2pi } from './train.js';
import { ring, seg, sphere } from './collision.js';

export const EPS = 23.4393 * DEG; // obliquity engraved into the heavens (J2000)

export const ARM = {
  shaftR: 0.09, // diurnal shaft (innermost tube of the column)
  plateT: 0.05,
  great: { Z: 50, m: 0.03, t: 0.06 }, // equal spur pair, centre distance = m·Z
  offsetR: 0.035,
  bevel: { Z: 16, m: 0.02, F: 0.06 },
  rodR: 0.028,
  heavensR: 0.9,
  ecliptic: { rIn: 0.78, rOut: 0.9 },
  horizon: { rIn: 0.96, rOut: 1.3, t: 0.022, notch: 0.07 },
  meridian: { rIn: 1.15, rOut: 1.23, t: 0.04 },
  earthR: 0.3,
  standX: 1.24,
};
const ZV = ARM.great.m * ARM.great.Z; // offset shaft's distance from the column axis

function flatRing(rIn, rOut, t, mat, segs = 128) {
  const s = new THREE.Shape();
  s.absarc(0, 0, rOut, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, rIn, 0, Math.PI * 2, true);
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: segs });
  g.translate(0, 0, -t / 2);
  g.rotateX(-Math.PI / 2); // in the XZ plane, centred on y = 0; shape angle θ → (cos θ, ·, −sin θ)
  const m = new THREE.Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}
/**
 * Level horizon ring, notched at north and south where the meridian ring and
 * the polar axis pass through (as on any armillary). Two C-shaped halves.
 */
function notchedHorizon(rIn, rOut, t, notch, mat) {
  const shapes = [-1, 1].map((side) => { // east half (side −1 → angles −90°…90°), west half
    const c = side < 0 ? 0 : Math.PI;
    const dO = Math.asin(notch / rOut), dI = Math.asin(notch / rIn);
    const s = new THREE.Shape();
    s.moveTo(rOut * Math.cos(c - Math.PI / 2 + dO), rOut * Math.sin(c - Math.PI / 2 + dO));
    s.absarc(0, 0, rOut, c - Math.PI / 2 + dO, c + Math.PI / 2 - dO, false);
    s.lineTo(rIn * Math.cos(c + Math.PI / 2 - dI), rIn * Math.sin(c + Math.PI / 2 - dI));
    s.absarc(0, 0, rIn, c + Math.PI / 2 - dI, c - Math.PI / 2 + dI, true);
    s.closePath();
    return s;
  });
  const g = new THREE.ExtrudeGeometry(shapes, { depth: t, bevelEnabled: false, curveSegments: 96 });
  g.translate(0, 0, -t / 2);
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}
const cyl = (r, h, mat, seg = 20) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat); m.castShadow = m.receiveShadow = true; return m; };
/** Rod from a to b (world points). */
function rod(a, b, r, mat) {
  const m = cyl(r, a.distanceTo(b), mat, 12);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}
function plateBar(a, b, w, t, mat, y) {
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
const basisQ = (x, y, z) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
/** Angle of a gear about its axis: its local X against its base frame (angle from X toward −Z). */
const angleIn = (v, X, Z) => Math.atan2(-v.dot(Z), v.dot(X));

/**
 * @param {object} o
 * @param {number} o.base underside of the bracket plate (above the top deck)
 * @param {{rIn:number,rOut:number}} o.sleeve fixed sleeve round the diurnal shaft
 * @param {{lat:number, lon:number}} o.site the latitude the instrument is made for
 * @param {object} mats createMaterials() output (eclipticFace / horizonFace optional)
 */
export function buildArmillary({ base, sleeve, site }, mats) {
  const group = new THREE.Group();
  const proxies = [];
  const phi = site.lat * DEG;
  const sgn = phi >= 0 ? 1 : -1; // which pole stands above the horizon
  const P = new THREE.Vector3(0, Math.sin(phi), -Math.cos(phi)); // north celestial pole
  const M = new THREE.Vector3(0, Math.cos(phi), Math.sin(phi)); // equator on the meridian, above
  const U = P.clone().multiplyScalar(sgn); // elevated pole
  const Dn = U.clone().negate(); // depressed pole (below the horizon)
  const absPhi = Math.abs(phi);

  // --- heights -----------------------------------------------------------------
  const { great, bevel } = ARM;
  const yB = base, yP = base + ARM.plateT, yG = yP + 0.03, yGt = yG + great.t;
  const Sigma = Math.PI / 2 + absPhi; // angle between the bevel wheels' axes
  const gamma = Sigma / 2; // equal wheels
  const bv = bevelGearGeometry({ Z: bevel.Z, m: bevel.m, gamma, F: bevel.F, bore: ARM.offsetR });
  const tipB = bv.rp + bevel.m;
  // The apex lies on the polar axis, ZV off the column axis: depth ZV·tan|φ| below the Earth.
  const yE = Math.max(yGt + 0.12 + ARM.meridian.rOut, yGt + 0.08 + bv.apex + bv.face + ZV * Math.tan(absPhi));
  const E = new THREE.Vector3(0, yE, 0);
  const sApex = ZV / Math.cos(phi); // distance from the Earth to the apex along the depressed pole
  const A = E.clone().addScaledVector(Dn, sApex);
  const zV = A.z; // = sgn · ZV

  // --- fixed: bracket, stand, horizon and meridian rings, Earth ('static' / 'earthMount') ---
  const collarR = sleeve.rOut + 0.1;
  const collar = flatRing(sleeve.rOut, collarR, ARM.plateT, mats.brassDark, 48);
  collar.position.y = yB + ARM.plateT / 2;
  group.add(collar,
    plateBar([0, sgn * (collarR - 0.05)], [0, zV - sgn * 0.14], 0.18, ARM.plateT, mats.brassLinear, yB),
    plateBar([collarR - 0.05, 0], [ARM.standX, 0], 0.14, ARM.plateT, mats.brassLinear, yB),
    plateBar([-(collarR - 0.05), 0], [-ARM.standX, 0], 0.14, ARM.plateT, mats.brassLinear, yB));
  const boss = flatRing(ARM.offsetR + 0.006, 0.1, 0.06, mats.brassDark, 32);
  boss.position.set(0, yB + 0.03, zV);
  group.add(boss);
  const { horizon: H, meridian: Mr } = ARM;
  for (const sx of [1, -1]) {
    const post = cyl(0.035, yE - H.t / 2 - yP, mats.brassDark, 16);
    post.position.set(sx * ARM.standX, (yP + yE - H.t / 2) / 2, 0);
    const knop = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), mats.brassDark);
    knop.position.set(sx * ARM.standX, yP + 0.05, 0);
    group.add(post, knop);
  }
  const horizon = notchedHorizon(H.rIn, H.rOut, H.t, H.notch, [mats.horizonFace ?? mats.brassLinear, mats.brassDark]);
  horizon.position.copy(E);
  const meridian = flatRing(Mr.rIn, Mr.rOut, Mr.t, mats.brassLinear, 192);
  meridian.position.copy(E);
  meridian.rotation.z = Math.PI / 2; // the north–south vertical plane
  const midR = (Mr.rIn + Mr.rOut) / 2;
  const lowBearing = cyl(0.06, 0.08, mats.brassDark, 20);
  lowBearing.position.copy(E).addScaledVector(Dn, midR);
  lowBearing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), U);
  group.add(horizon, meridian, lowBearing);
  // The Earth on a fixed polar sleeve from the elevated pole; the observer stands on top.
  const qEq = basisQ(M, P, M.clone().cross(P));
  const earth = new THREE.Mesh(new THREE.SphereGeometry(ARM.earthR, 64, 32), mats.globe ?? mats.brassDark);
  earth.position.copy(E);
  earth.quaternion.copy(qEq).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -site.lon * DEG));
  earth.castShadow = true;
  const pin = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.1, 12), mats.brassDark);
  pin.position.set(0, yE + ARM.earthR + 0.045, 0);
  const polarSleeve = rod(E.clone().addScaledVector(U, ARM.earthR * 0.9), E.clone().addScaledVector(U, midR), 0.03, mats.iron);
  group.add(earth, pin, polarSleeve);

  P_(proxies,
    ring(group, 'static', '浑仪支架轴环', [0, 0], sleeve.rOut, collarR, yB, yP),
    seg(group, 'static', '浑仪支架', [0, sgn * collarR], [0, zV - sgn * 0.14], 0.09, yB, yP),
    seg(group, 'static', '浑仪托架横梁', [collarR, 0], [ARM.standX, 0], 0.07, yB, yP),
    seg(group, 'static', '浑仪托架横梁', [-collarR, 0], [-ARM.standX, 0], 0.07, yB, yP),
    ring(group, 'static', '副轴轴承座', [0, zV], ARM.offsetR + 0.006, 0.1, yB, yB + 0.06),
    ring(group, 'static', '浑仪立柱', [ARM.standX, 0], 0, 0.06, yP, yE - H.t / 2),
    ring(group, 'static', '浑仪立柱', [-ARM.standX, 0], 0, 0.06, yP, yE - H.t / 2),
    sphere(group, 'earthMount', '地球', [0, yE, 0], ARM.earthR + 0.01),
  );
  // Horizon ring, sampled round the band (its notches at north and south stay open).
  const hMid = (H.rIn + H.rOut) / 2, hHalf = (H.rOut - H.rIn) / 2 + 0.01;
  for (let k = 0; k < 64; k++) {
    const a = (k / 64) * Math.PI * 2;
    const x = hMid * Math.cos(a), z = -hMid * Math.sin(a);
    if (Math.abs(x) < H.notch + hHalf) continue;
    proxies.push(ring(group, 'static', '地平环', [x, z], 0, hHalf, yE - H.t / 2, yE + H.t / 2));
  }
  // Meridian ring, sampled round the hoop (leaving out the two pole bearings).
  for (let k = 0; k < 48; k++) {
    const a = (k / 48) * Math.PI * 2;
    const dir = new THREE.Vector3(0, Math.sin(a), Math.cos(a));
    if (Math.abs(dir.dot(U)) > 0.985) continue;
    const p = E.clone().addScaledVector(dir, midR);
    proxies.push(ring(group, 'static', '子午环', [p.x, p.z], 0, 0.05, p.y - 0.05, p.y + 0.05));
  }

  // --- the heavens ('heavens') -------------------------------------------------------
  const heavens = new THREE.Group();
  heavens.position.copy(E);
  group.add(heavens);
  const R = ARM.heavensR;
  const equator = flatRing(R - 0.06, R, 0.02, mats.brassLinear, 160);
  const ecliptic = flatRing(ARM.ecliptic.rIn, ARM.ecliptic.rOut, 0.018, [mats.eclipticFace ?? mats.brassLinear, mats.brassDark], 192);
  ecliptic.rotation.x = EPS; // tilted about the equinox line
  const solstitial = flatRing(R - 0.035, R, 0.018, mats.brassDark, 128);
  solstitial.rotation.z = Math.PI / 2; // through the poles and the solstices
  const equinoctial = flatRing(R - 0.035, R, 0.018, mats.brassDark, 128);
  equinoctial.rotation.x = Math.PI / 2; // through the poles and the equinoxes
  heavens.add(equator, ecliptic, solstitial, equinoctial);
  for (const sy of [1, -1]) {
    const hub = cyl(0.055, 0.07, mats.brassDark, 20);
    hub.position.y = sy * (R - 0.02);
    heavens.add(hub);
  }
  // Polar rod below the depressed pole, out through the meridian ring's bearing to the bevel wheel.
  const rodEnd = sApex - bv.apex - bv.face * 0.5;
  group.add(rod(E.clone().addScaledVector(Dn, R - 0.04), E.clone().addScaledVector(Dn, rodEnd), ARM.rodR, mats.iron));
  P_(proxies, sphere(group, 'heavens', '诸天环', [0, yE, 0], R + 0.012, 0.36));
  for (let s = R + 0.1; s < rodEnd - 0.05; s += 0.12) {
    const p = E.clone().addScaledVector(Dn, s);
    proxies.push(ring(group, 'heavens', '极轴转杆', [p.x, p.z], 0, ARM.rodR + 0.01, p.y - 0.035, p.y + 0.035));
  }

  // --- bevel pair at the apex -------------------------------------------------------
  const X = new THREE.Vector3(1, 0, 0);
  const oV = new THREE.Vector3(0, -1, 0), oR = U.clone();
  const bV = { X, Y: oV, Z: X.clone().cross(oV) }, bR = { X, Y: oR, Z: X.clone().cross(oR) };
  const qBV = basisQ(bV.X, bV.Y, bV.Z), qBR = basisQ(bR.X, bR.Y, bR.Z);
  const bevelV = new THREE.Mesh(bv.geometry, mats.brassDisc(tipB));
  bevelV.position.copy(A).addScaledVector(oV, bv.apex);
  const bevelR = new THREE.Mesh(bv.geometry, mats.brassDisc(tipB));
  bevelR.position.copy(A).addScaledVector(oR, bv.apex);
  bevelV.castShadow = bevelR.castShadow = true;
  group.add(bevelV, bevelR);
  const contact = oV.clone().add(oR).normalize(); // equal wheels: the pitch cones touch on the bisector
  const psiV = angleIn(contact, bV.X, bV.Z), psiR = angleIn(contact, bR.X, bR.Z);
  {
    const c = A.clone().addScaledVector(oV, bv.apex + bv.face / 2);
    proxies.push(ring(group, 'offset', '立轴伞齿轮', [c.x, c.z], ARM.offsetR, tipB, c.y - bv.face / 2 - 0.01, c.y + bv.face / 2 + 0.01));
    // The rod's wheel stands across the polar axis: footprint is an ellipse, height ± tip·|V_y|.
    const cr = A.clone().addScaledVector(oR, bv.apex + bv.face / 2);
    const V = oR.clone().cross(X);
    const w = Math.max(0.02, tipB * Math.abs(V.z));
    proxies.push(seg(group, 'heavens', '极轴伞齿轮', [cr.x - (tipB - w), cr.z], [cr.x + (tipB - w), cr.z], w,
      cr.y - tipB * Math.abs(V.y) - 0.02, cr.y + tipB * Math.abs(V.y) + 0.02));
  }

  // --- offset shaft and the great spur pair ---------------------------------------
  const gd = gearDims({ Z: great.Z, m: great.m });
  const offset = new THREE.Group();
  offset.position.set(0, 0, zV);
  group.add(offset);
  const offsetGear = new THREE.Mesh(gearGeometry({ Z: great.Z, m: great.m, thickness: great.t, bore: ARM.offsetR, spokes: 6 }), mats.brassDisc(gd.ra));
  offsetGear.position.y = yG;
  const shaftTop = A.y - bv.apex - bv.face;
  const oShaft = cyl(ARM.offsetR, shaftTop - (yB - 0.03), mats.iron, 16);
  oShaft.position.y = (shaftTop + yB - 0.03) / 2;
  offset.add(offsetGear, oShaft);
  const centralGear = new THREE.Mesh(gearGeometry({ Z: great.Z, m: great.m, thickness: great.t, bore: ARM.shaftR, spokes: 6 }), mats.brassDisc(gd.ra));
  centralGear.position.y = yG;
  group.add(centralGear);
  offsetGear.castShadow = centralGear.castShadow = true;
  P_(proxies,
    ring(group, 'diurnal', '周日轴大齿轮', [0, 0], ARM.shaftR, gd.ra, yG, yGt),
    ring(group, 'offset', '副轴大齿轮', [0, zV], ARM.offsetR, gd.ra, yG, yGt),
    ring(group, 'offset', '副轴', [0, zV], 0, ARM.offsetR, yB - 0.03, shaftTop),
  );

  const qHeavens = basisQ(M, P, M.clone().cross(P));
  const qSpin = new THREE.Quaternion();
  const Yax = new THREE.Vector3(0, 1, 0);
  const psiSpur = Math.atan2(-zV, 0); // direction from the column to the offset shaft

  /** Turn the train so the heavens stand at local sidereal angle ramc (deg). */
  function update(ramc) {
    const th = wrap2pi(-ramc * DEG); // heavens about P
    heavens.quaternion.copy(qHeavens).multiply(qSpin.setFromAxisAngle(Yax, th));
    const aR = sgn * th; // rod's wheel about U
    bevelR.quaternion.copy(qBR).multiply(qSpin.setFromAxisAngle(Yax, aR));
    const aV = psiV + (Math.PI - bevel.Z * (aR - psiR)) / bevel.Z; // equal wheels: Z·(αV−ψV) + Z·(αR−ψR) ≡ π
    bevelV.quaternion.copy(qBV).multiply(qSpin.setFromAxisAngle(Yax, aV));
    const thO = -aV; // the offset shaft turns about +Y
    offset.rotation.y = wrap2pi(thO);
    centralGear.rotation.y = wrap2pi(2 * psiSpur + Math.PI + Math.PI / great.Z - thO);
  }
  update(0);

  /** Phase error of the bevel pair from the actual scene graph (fraction of a tooth). */
  function bevelResidual() {
    const xV = new THREE.Vector3().setFromMatrixColumn(bevelV.matrixWorld, 0).normalize();
    const xR = new THREE.Vector3().setFromMatrixColumn(bevelR.matrixWorld, 0).normalize();
    const v = bevel.Z * (angleIn(xV, bV.X, bV.Z) - psiV) + bevel.Z * (angleIn(xR, bR.X, bR.Z) - psiR) - Math.PI;
    return (v - 2 * Math.PI * Math.round(v / (2 * Math.PI))) / (2 * Math.PI);
  }

  return {
    group, earth, heavens, eclipticRing: ecliptic, horizonRing: horizon, meridianRing: meridian,
    earthY: yE, lat: site.lat, lon: site.lon, proxies, update, bevelResidual,
    diurnalTop: yGt, sleeveTop: yP,
    meshPairs: [{ a: centralGear, Za: great.Z, b: offsetGear, Zb: great.Z, name: '周日轴大齿轮–副轴大齿轮' }],
    allowed: ['diurnal|offset', 'heavens|offset', 'earthMount|heavens', 'earthMount|static'],
  };
}

function P_(list, ...items) { list.push(...items); }
