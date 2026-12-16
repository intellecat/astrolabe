// One epicyclic planet deck:
//   carrier tube → deferent arm (angle α), carrying an idler stud and a planet stud
//   central tube → central gear (angle s = β)
//   central gear → idler → planet gear (equal teeth to central) → epicycle arm (angle β) → ball
// Scene graph:  layer ─┬─ centralGear
//                      └─ carrier ─┬─ arm, counterweight, studs
//                                  ├─ idler
//                                  └─ planetGroup (rot β−α) ─┬─ planetGear (rot = tooth phase)
//                                                            └─ hub, epicycle arm, post, ball
import * as THREE from 'three';
import { DEG } from '../astro/sky.js';
import { gearGeometry, gearDims } from './gearGeometry.js';
import { idlerTrain, wrap2pi } from './train.js';
import { ring, seg } from './collision.js';

export const DECK = {
  armT: 0.12, // deferent arm thickness
  gap: 0.04, // washer gap between levels
  gearT: 0.14, // gear face width
  epiT: 0.1, // epicycle arm thickness
  postH: 0.22, // ball post height
};

/** Rounded bar along +X from x0 to x1 (half-width w/2), optional hole at origin, in XZ plane. */
function barGeometry(x0, x1, w, t, holeR = 0) {
  const r = w / 2;
  const s = new THREE.Shape();
  s.moveTo(x0, -r);
  s.lineTo(x1, -r);
  s.absarc(x1, 0, r, -Math.PI / 2, Math.PI / 2, false);
  s.lineTo(x0, r);
  s.absarc(x0, 0, r, Math.PI / 2, (3 * Math.PI) / 2, false);
  if (holeR > 0) {
    const h = new THREE.Path();
    h.absarc(0, 0, holeR, 0, Math.PI * 2, true);
    s.holes.push(h);
  }
  const b = Math.min(0.02, t * 0.2);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: t - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b * 0.8, bevelOffset: -b * 0.8, bevelSegments: 2, curveSegments: 24,
  });
  g.translate(0, 0, b);
  g.rotateX(-Math.PI / 2);
  return g;
}

/** Flat ring (washer/flange/hub with a bore), bottom at y=0. */
const annulus = (rIn, rOut, h, mat) => {
  const sh = new THREE.Shape();
  sh.absarc(0, 0, rOut, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, rIn, 0, Math.PI * 2, true);
  sh.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 40 });
  g.rotateX(-Math.PI / 2);
  return new THREE.Mesh(g, mat);
};

/** Turned brass counterweight: a short drum with a chamfered, domed top. */
const counterweight = (r, h, mat) => {
  const pts = [[0, 0], [r - 0.02, 0], [r, 0.02], [r, h * 0.72], [r * 0.86, h * 0.92], [r * 0.3, h], [0, h]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.Mesh(new THREE.LatheGeometry(pts, 48), mat);
};

const cyl = (r, h, mat, seg = 40) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat);
  m.geometry.translate(0, h / 2, 0); // bottom at y=0
  return m;
};

/**
 * @param {object} o
 * @param {number} o.k epicycle/deferent ratio
 * @param {number} o.Z central & planet gear teeth
 * @param {number} o.Zi idler teeth
 * @param {number} o.m module; deferent radius R = m(Z + Zi)
 * @param {number} o.y0 deck height (bottom of deferent arm)
 * @param {number} o.ballR
 * @param {THREE.Material} o.ballMat
 * @param {object} mats materials from createMaterials (or test stubs)
 */
export function buildEpicycleDeck(o, mats) {
  const { k, Z, Zi, m, y0, ballR, ballMat } = o;
  const R = m * (Z + Zi);
  const dIdler = (m * (Z + Zi)) / 2;
  const gd = gearDims({ Z, m });
  const gi = gearDims({ Z: Zi, m });
  const { armT, gap, gearT, epiT, postH } = DECK;
  const yG = armT + gap; // gear plane (local to deck)
  const yE = yG + gearT + gap; // epicycle arm
  const ballY = yE + epiT + postH + ballR;
  const tubeR = o.centralTubeR ?? 0.2;

  const deck = new THREE.Group();
  deck.name = `deck`;
  deck.position.y = y0;

  // Central gear on its own (driven) tube.
  const central = new THREE.Mesh(
    gearGeometry({ Z, m, thickness: gearT, bore: tubeR, spokes: 5 }),
    mats.brassDisc(gd.ra),
  );
  central.position.y = yG;
  const collar = cyl(tubeR + 0.1, 0.07, mats.brassDark);
  collar.position.y = gearT;
  central.add(collar);
  deck.add(central);

  // Carrier (deferent arm).
  const carrier = new THREE.Group();
  deck.add(carrier);
  // Counterweight sits on the arm's short end, clear of the central gear's teeth.
  const cwR = 0.4, cwH = 0.3;
  const cwX = -(gd.ra + cwR + 0.12);
  const arm = new THREE.Mesh(barGeometry(cwX, R, 0.55, armT, tubeR + 0.02), mats.brassLinear);
  carrier.add(arm);
  // Flange where the carrier tube is pinned to the arm (under the arm, below every gear).
  const flange = annulus(0.34, 0.46, 0.08, mats.brassDark);
  flange.position.y = -0.08;
  carrier.add(flange);
  const cw = counterweight(cwR, cwH, mats.brassDark);
  cw.position.set(cwX, armT, 0);
  carrier.add(cw);

  const stud = (x, top, withCap) => {
    const p = cyl(0.07, top - armT, mats.steel, 16);
    p.position.set(x, armT, 0);
    carrier.add(p);
    if (!withCap) return;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), mats.blued);
    cap.scale.y = 0.3;
    cap.position.set(x, top, 0);
    carrier.add(cap);
  };

  const idler = new THREE.Mesh(gearGeometry({ Z: Zi, m, thickness: gearT, bore: 0.07, spokes: 4 }), mats.brassDisc(gi.ra));
  idler.position.set(dIdler, yG, 0);
  carrier.add(idler);
  stud(dIdler, yG + gearT + 0.005, true);

  // Planet group: its +X axis is the epicycle arm direction β.
  const planetGroup = new THREE.Group();
  planetGroup.position.set(R, 0, 0);
  carrier.add(planetGroup);
  const planetGear = new THREE.Mesh(gearGeometry({ Z, m, thickness: gearT, bore: 0.07, spokes: 5 }), mats.brassDisc(gd.ra));
  planetGear.position.y = yG;
  planetGroup.add(planetGear);
  // Hub joining planet gear and epicycle arm; it turns on the carrier's stud, so it has a bore.
  const pHub = annulus(0.075, 0.26, gap + 0.002, mats.brassDark);
  pHub.position.y = yG + gearT;
  planetGroup.add(pHub);
  const epiLen = k * R;
  const epi = new THREE.Mesh(barGeometry(0, epiLen, 0.26, epiT), mats.brassLinear);
  epi.position.y = yE;
  planetGroup.add(epi);
  const post = cyl(0.05, postH + ballR * 0.3, mats.brassDark, 16);
  post.position.set(epiLen, yE + epiT, 0);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(ballR, 48, 32), ballMat);
  ball.position.set(epiLen, ballY, 0);
  planetGroup.add(post, ball);
  stud(R, yE - 0.006, false); // ends inside the hub bore, under the epicycle arm

  for (const o3 of [central, arm, cw, flange, idler, planetGear, epi, ball, post]) { o3.castShadow = true; o3.receiveShadow = true; }

  // --- collision proxies (body = one rigid part group) --------------------
  const ci = gd.ra, ii = gi.ra;
  const holeEnd = tubeR + 0.02 + 0.275; // arm stadium stops short of its bore
  const proxies = [
    ring(central, 'central', '中心轮', [0, 0], tubeR, ci, 0, gearT),
    ring(central, 'central', '中心轮轴环', [0, 0], 0.1, tubeR + 0.1, gearT, gearT + 0.07),
    seg(carrier, 'carrier', '均轮摇臂(配重侧)', [cwX, 0], [-holeEnd, 0], 0.275, 0, armT),
    seg(carrier, 'carrier', '均轮摇臂', [holeEnd, 0], [R, 0], 0.275, 0, armT),
    ring(carrier, 'carrier', '摇臂法兰', [0, 0], 0.34, 0.46, -0.08, 0),
    ring(carrier, 'carrier', '平衡配重', [cwX, 0], 0, cwR, armT, armT + cwH),
    ring(carrier, 'carrier', '惰轮轴', [dIdler, 0], 0, 0.07, armT, yG + gearT + 0.005),
    ring(carrier, 'carrier', '惰轮轴帽', [dIdler, 0], 0, 0.1, yG + gearT + 0.005, yG + gearT + 0.035),
    ring(carrier, 'carrier', '本轮轴', [R, 0], 0, 0.07, armT, yE - 0.006),
    ring(idler, 'idler', '惰轮', [0, 0], 0.07, ii, 0, gearT),
    ring(planetGear, 'planet', '本轮齿轮', [0, 0], 0.07, ci, 0, gearT),
    ring(planetGroup, 'planet', '本轮轮毂', [0, 0], 0.075, 0.26, yG + gearT, yG + gearT + gap + 0.002),
    seg(planetGroup, 'planet', '本轮连杆', [0, 0], [epiLen, 0], 0.13, yE, yE + epiT),
    ring(planetGroup, 'planet', '行星立柱', [epiLen, 0], 0, 0.05, yE + epiT, ballY),
    ring(planetGroup, 'planet', '行星', [epiLen, 0], 0, ballR, ballY - ballR, ballY + ballR),
  ];

  function update({ alpha, beta }) {
    const a = alpha * DEG, b = beta * DEG;
    const tr = idlerTrain(a, b, Z, Zi);
    central.rotation.y = wrap2pi(tr.central);
    carrier.rotation.y = wrap2pi(a);
    idler.rotation.y = wrap2pi(tr.idler - a);
    planetGroup.rotation.y = wrap2pi(b - a);
    planetGear.rotation.y = wrap2pi(tr.planet - b);
  }

  return {
    group: deck,
    update,
    R,
    ballY: y0 + ballY,
    /** Tube tops for the column: carrier tube ends under the arm, central tube at the gear top. */
    carrierTop: y0,
    centralTop: y0 + yG + gearT,
    topY: y0 + ballY + ballR,
    ball,
    /** Meshing pairs for the runtime check (measured from world matrices). */
    meshPairs: [
      { a: central, Za: Z, b: idler, Zb: Zi, name: '中心轮–惰轮' },
      { a: idler, Za: Zi, b: planetGear, Zb: Z, name: '惰轮–本轮齿轮' },
    ],
    gearMeshes: [central, idler, planetGear],
    proxies,
    /** Meshing pairs: their tooth tips overlap by design. */
    allowed: new Set(['central|idler', 'idler|planet']),
  };
}
