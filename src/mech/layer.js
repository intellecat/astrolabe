// Decks of the orrery.
//
// Epicyclic deck:
//   carrier tube → deferent arm (angle α), carrying an idler stud and a planet stud
//   central tube → central gear (angle s = β)
//   central gear → idler → planet gear (equal teeth to central) → epicycle arm (angle β) → ball
// Scene graph:  deck ─┬─ centralGear (+ collar)
//                     └─ carrier ─┬─ arm, flange, counterweight, studs
//                                 ├─ idler
//                                 └─ planetGroup (rot β−α) ─┬─ planetGear (rot = tooth phase)
//                                                           └─ hub, epicycle arm, post, ball
// Arm deck (Sun, Moon): carrier tube → arm (angle α = true longitude) → post, ball.
//
// Every part also gets a collision proxy (see collision.js); body names are
// prefixed with the deck name so decks can be checked against each other.
import * as THREE from 'three';
import { DEG } from '../astro/sky.js';
import { gearGeometry, gearDims } from './gearGeometry.js';
import { idlerTrain, wrap2pi } from './train.js';
import { ring, seg } from './collision.js';

export const DECK = {
  flangeH: 0.08, // flange under the arm, pinning it to its tube
  armT: 0.1, // deferent arm thickness
  gap: 0.035, // washer gap between levels
  gearT: 0.12, // gear face width
  epiT: 0.08, // epicycle arm thickness
  postH: 0.07, // bare post between arm and ball
  collarH: 0.025, // collar on the central gear (stays inside the gap above it)
};

/** Rounded bar along +X from x0 to x1 (width w), optional hole at origin, in the XZ plane. */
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

/** Flat ring (washer / flange / hub with a bore), bottom at y=0. */
const annulus = (rIn, rOut, h, mat) => {
  const sh = new THREE.Shape();
  sh.absarc(0, 0, rOut, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, rIn, 0, Math.PI * 2, true);
  sh.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 48 });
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

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Ball on a post; Saturn's ring keeps a fixed orientation in space. */
function planetBall(o, at, yBase, ballY) {
  const g = new THREE.Group();
  const post = cyl(0.045, ballY - yBase - o.ballR * 0.7, o.postMat, 16);
  post.position.set(at, yBase, 0);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(o.ballR, 48, 32), o.ballMat);
  ball.position.set(at, ballY, 0);
  g.add(post, ball);
  let ringHolder = null;
  if (o.ringMat) {
    ringHolder = new THREE.Group(); // counter-rotated each frame → fixed in space
    ringHolder.position.copy(ball.position);
    const r = new THREE.Mesh(new THREE.RingGeometry(o.ballR * 1.35, o.ballR * 2.15, 64), o.ringMat);
    r.rotation.x = -Math.PI / 2 + 0.47; // ~27° tilt
    ringHolder.add(r);
    g.add(ringHolder);
  }
  for (const m of [post, ball]) m.castShadow = m.receiveShadow = true;
  return { g, ball, post, ringHolder };
}

/**
 * @param {object} o
 * @param {string} o.name  deck id, e.g. 'mars'
 * @param {string} o.label Chinese label for reports
 * @param {number} o.k epicycle/deferent ratio
 * @param {number} o.Z central & planet gear teeth
 * @param {number} o.Zi idler teeth
 * @param {number} o.m module; deferent radius R = m(Z + Zi)
 * @param {number} o.y0 deck height (bottom of deferent arm)
 * @param {{central:{rIn:number,rOut:number}, carrier:{rIn:number,rOut:number}}} o.tubes
 * @param {number} o.ballR
 * @param {THREE.Material} o.ballMat
 * @param {THREE.Material} [o.ringMat] gives the ball a ring (Saturn)
 * @param {object} mats materials from createMaterials (or test stubs)
 */
export function buildEpicycleDeck(o, mats) {
  const { name, label, k, Z, Zi, m, y0, ballR, tubes } = o;
  const R = m * (Z + Zi);
  const dIdler = R / 2;
  const gd = gearDims({ Z, m });
  const gi = gearDims({ Z: Zi, m });
  const { flangeH, armT, gap, gearT, epiT, postH, collarH } = DECK;
  const yG = armT + gap; // gear plane (local to deck)
  const yE = yG + gearT + gap; // epicycle arm
  const ballY = yE + epiT + postH + ballR;
  const b = (part) => `${name}:${part}`;
  const L = (part) => `${label}·${part}`;

  const deck = new THREE.Group();
  deck.name = name;
  deck.position.y = y0;

  // Central gear on its own (driven) tube; inner tubes pass through its collar.
  const central = new THREE.Mesh(
    gearGeometry({ Z, m, thickness: gearT, bore: tubes.central.rOut, spokes: 5 }),
    mats.brassDisc(gd.ra),
  );
  central.position.y = yG;
  const collarR = tubes.central.rOut + 0.08;
  const collar = annulus(tubes.central.rIn, collarR, collarH, mats.brassDark);
  collar.position.y = gearT;
  central.add(collar);
  deck.add(central);

  // Carrier (deferent arm).
  const carrier = new THREE.Group();
  deck.add(carrier);
  const armW = clamp(0.11 * R, 0.32, 0.55);
  const cwR = clamp(0.06 * R, 0.24, 0.42), cwH = cwR * 0.75;
  const cwX = -(gd.ra + cwR + 0.12); // clear of the central gear's teeth
  const holeR = tubes.carrier.rIn; // inner tubes pass through the arm
  const arm = new THREE.Mesh(barGeometry(cwX, R, armW, armT, holeR), mats.brassLinear);
  carrier.add(arm);
  const flangeR = tubes.carrier.rOut + 0.12;
  const flange = annulus(tubes.carrier.rOut, flangeR, flangeH, mats.brassDark);
  flange.position.y = -flangeH;
  carrier.add(flange);
  const cw = counterweight(cwR, cwH, mats.brassDark);
  cw.position.set(cwX, armT, 0);
  carrier.add(cw);

  const studR = clamp(0.6 * m, 0.04, 0.07);
  const stud = (x, top, withCap) => {
    const p = cyl(studR, top - armT, mats.steel, 16);
    p.position.set(x, armT, 0);
    carrier.add(p);
    if (!withCap) return;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(studR * 1.4, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), mats.blued);
    cap.scale.y = 0.3;
    cap.position.set(x, top, 0);
    carrier.add(cap);
  };
  const capTop = yG + gearT + 0.003 + studR * 1.4 * 0.3;

  const idler = new THREE.Mesh(gearGeometry({ Z: Zi, m, thickness: gearT, bore: studR, spokes: 4 }), mats.brassDisc(gi.ra));
  idler.position.set(dIdler, yG, 0);
  carrier.add(idler);
  stud(dIdler, yG + gearT + 0.003, true);

  // Planet group: its +X axis is the epicycle arm direction β.
  const planetGroup = new THREE.Group();
  planetGroup.position.set(R, 0, 0);
  carrier.add(planetGroup);
  const planetGear = new THREE.Mesh(gearGeometry({ Z, m, thickness: gearT, bore: studR, spokes: 5 }), mats.brassDisc(gd.ra));
  planetGear.position.y = yG;
  planetGroup.add(planetGear);
  // Hub joining planet gear and epicycle arm; it turns on the carrier's stud, so it has a bore.
  const hubR = clamp(armW * 0.45, 0.16, 0.26);
  const pHub = annulus(studR + 0.005, hubR, gap + 0.002, mats.brassDark);
  pHub.position.y = yG + gearT;
  planetGroup.add(pHub);
  const epiLen = k * R;
  const epiW = clamp(armW * 0.5, 0.16, 0.26);
  const epi = new THREE.Mesh(barGeometry(0, epiLen, epiW, epiT), mats.brassLinear);
  epi.position.y = yE;
  planetGroup.add(epi);
  const pb = planetBall({ ...o, postMat: mats.brassDark }, epiLen, yE + epiT, ballY);
  planetGroup.add(pb.g);
  stud(R, yE - 0.006, false); // ends inside the hub bore, under the epicycle arm

  for (const o3 of [central, arm, cw, flange, idler, planetGear, epi, pHub]) { o3.castShadow = true; o3.receiveShadow = true; }

  // --- collision proxies (body = one rigid part group) --------------------
  const holeEnd = holeR + armW / 2; // arm stadium stops short of its bore
  const ballPR = o.ringMat ? ballR * 2.15 : ballR;
  const proxies = [
    ring(central, b('central'), L('中心轮'), [0, 0], tubes.central.rOut, gd.ra, 0, gearT),
    ring(central, b('central'), L('中心轮轴环'), [0, 0], tubes.central.rIn, collarR, gearT, gearT + collarH),
    seg(carrier, b('carrier'), L('均轮摇臂(配重侧)'), [cwX, 0], [-holeEnd, 0], armW / 2, 0, armT),
    seg(carrier, b('carrier'), L('均轮摇臂'), [holeEnd, 0], [R, 0], armW / 2, 0, armT),
    ring(carrier, b('carrier'), L('摇臂法兰'), [0, 0], tubes.carrier.rOut, flangeR, -flangeH, 0),
    ring(carrier, b('carrier'), L('平衡配重'), [cwX, 0], 0, cwR, armT, armT + cwH),
    ring(carrier, b('carrier'), L('惰轮轴'), [dIdler, 0], 0, studR, armT, yG + gearT + 0.003),
    ring(carrier, b('carrier'), L('惰轮轴帽'), [dIdler, 0], 0, studR * 1.4, yG + gearT + 0.003, capTop),
    ring(carrier, b('carrier'), L('本轮轴'), [R, 0], 0, studR, armT, yE - 0.006),
    ring(idler, b('idler'), L('惰轮'), [0, 0], studR, gi.ra, 0, gearT),
    ring(planetGear, b('planet'), L('本轮齿轮'), [0, 0], studR, gd.ra, 0, gearT),
    ring(planetGroup, b('planet'), L('本轮轮毂'), [0, 0], studR + 0.005, hubR, yG + gearT, yG + gearT + gap + 0.002),
    seg(planetGroup, b('planet'), L('本轮连杆'), [0, 0], [epiLen, 0], epiW / 2, yE, yE + epiT),
    ring(planetGroup, b('planet'), L('行星立柱'), [epiLen, 0], 0, 0.045, yE + epiT, ballY),
    ring(planetGroup, b('planet'), L('行星'), [epiLen, 0], 0, ballPR, ballY - ballR, ballY + ballR),
  ];

  function update({ alpha, beta }) {
    const a = alpha * DEG, bb = beta * DEG;
    const tr = idlerTrain(a, bb, Z, Zi);
    central.rotation.y = wrap2pi(tr.central);
    carrier.rotation.y = wrap2pi(a);
    idler.rotation.y = wrap2pi(tr.idler - a);
    planetGroup.rotation.y = wrap2pi(bb - a);
    planetGear.rotation.y = wrap2pi(tr.planet - bb);
    if (pb.ringHolder) pb.ringHolder.rotation.y = wrap2pi(-bb); // planetGroup's world angle is β
  }

  return {
    name, label, kind: 'epicycle',
    group: deck,
    update,
    R,
    ballY: y0 + ballY,
    carrierTop: y0,
    centralTop: y0 + yG + gearT,
    topY: y0 + ballY + Math.max(ballR, 0.05),
    ball: pb.ball,
    /** Earth→ball in the plane: distance in deferent radii along the true longitude. */
    ballXZ: (pl) => { const d = pl.dist * R; return { x: d * Math.cos(pl.lambda * DEG), z: -d * Math.sin(pl.lambda * DEG) }; },
    meshPairs: [
      { a: central, Za: Z, b: idler, Zb: Zi, name: L('中心轮–惰轮') },
      { a: idler, Za: Zi, b: planetGear, Zb: Z, name: L('惰轮–本轮齿轮') },
    ],
    gearMeshes: [central, idler, planetGear],
    proxies,
    /** Meshing pairs: their tooth tips overlap by design. */
    allowed: new Set([[b('central'), b('idler')].sort().join('|'), [b('idler'), b('planet')].sort().join('|')]),
  };
}

/**
 * Single arm on its own tube (Sun, Moon): the arm points at the true longitude.
 * @param {object} o name, label, R, y0, tube {rIn,rOut}, ballR, ballMat, [light]
 */
export function buildArmDeck(o, mats) {
  const { name, label, R, y0, tube, ballR } = o;
  const { flangeH, armT, postH } = DECK;
  const ballY = armT + postH + ballR;
  const b = `${name}:arm`;
  const L = (part) => `${label}·${part}`;

  const deck = new THREE.Group();
  deck.name = name;
  deck.position.y = y0;
  const carrier = new THREE.Group();
  deck.add(carrier);
  const armW = clamp(0.08 * R, 0.24, 0.42);
  const cwR = clamp(0.05 * R, 0.18, 0.32), cwH = cwR * 0.75;
  const cwX = -(tube.rOut + 0.2 + cwR);
  const arm = new THREE.Mesh(barGeometry(cwX, R, armW, armT, tube.rIn), mats.brassLinear);
  const flangeR = tube.rOut + 0.1;
  const flange = annulus(tube.rOut, flangeR, flangeH, mats.brassDark);
  flange.position.y = -flangeH;
  const cw = counterweight(cwR, cwH, mats.brassDark);
  cw.position.set(cwX, armT, 0);
  carrier.add(arm, flange, cw);
  const pb = planetBall({ ...o, postMat: mats.brassDark }, R, armT, ballY);
  carrier.add(pb.g);
  for (const o3 of [arm, flange, cw]) o3.castShadow = o3.receiveShadow = true;
  if (o.light) { // the Sun warms the brass around it
    const l = new THREE.PointLight('#ffc773', 1.6, 7, 1.6);
    l.position.copy(pb.ball.position);
    carrier.add(l);
  }

  const holeEnd = tube.rIn + armW / 2;
  const proxies = [
    seg(carrier, b, L('摇臂(配重侧)'), [cwX, 0], [-holeEnd, 0], armW / 2, 0, armT),
    seg(carrier, b, L('摇臂'), [holeEnd, 0], [R, 0], armW / 2, 0, armT),
    ring(carrier, b, L('摇臂法兰'), [0, 0], tube.rOut, flangeR, -flangeH, 0),
    ring(carrier, b, L('平衡配重'), [cwX, 0], 0, cwR, armT, armT + cwH),
    ring(carrier, b, L('立柱'), [R, 0], 0, 0.045, armT, ballY),
    ring(carrier, b, L('球'), [R, 0], 0, ballR, ballY - ballR, ballY + ballR),
  ];

  return {
    name, label, kind: 'arm',
    group: deck,
    update: ({ alpha }) => { carrier.rotation.y = wrap2pi(alpha * DEG); },
    R,
    ballY: y0 + ballY,
    carrierTop: y0,
    topY: y0 + ballY + ballR,
    ball: pb.ball,
    ballXZ: (pl) => ({ x: R * Math.cos(pl.lambda * DEG), z: -R * Math.sin(pl.lambda * DEG) }),
    meshPairs: [],
    gearMeshes: [],
    proxies,
    allowed: new Set(),
  };
}
