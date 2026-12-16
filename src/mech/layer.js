// Decks of the orrery.
//
// Epicyclic deck:
//   carrier tube → deferent arm (angle α), carrying an idler stud and a planet stud
//   central tube → central gear (angle s = β)
//   central gear → idler → planet gear (equal teeth to central) → epicycle arm (angle β) → ball
// Scene graph:  deck ─┬─ centralGear (+ collar)
//                     └─ carrier ─┬─ arm (hub + cantilever), flange, studs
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
  postH: 0.215, // bare post between arm and ball
  collarH: 0.025, // collar on the central gear (stays inside the gap above it)
};

/** Rounded bar along +X from x0 to x1 (width w), in the XZ plane. */
function barGeometry(x0, x1, w, t) {
  const r = w / 2;
  const s = new THREE.Shape();
  s.moveTo(x0, -r);
  s.lineTo(x1, -r);
  s.absarc(x1, 0, r, -Math.PI / 2, Math.PI / 2, false);
  s.lineTo(x0, r);
  s.absarc(x0, 0, r, Math.PI / 2, (3 * Math.PI) / 2, false);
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

/**
 * Arm cast in one piece with its hub: a ring round the tube (inner tubes pass
 * through its bore) and a cantilever out to x = R with a rounded end.
 * The arm is pinned to its tube by the flange beneath, so it needs no counterweight.
 */
function hubArmGeometry(holeR, hubR, R, w, t) {
  const hw = w / 2;
  const th = Math.asin(Math.min(0.999, hw / hubR));
  const s = new THREE.Shape();
  s.moveTo(hubR * Math.cos(th), hubR * Math.sin(th));
  s.absarc(0, 0, hubR, th, 2 * Math.PI - th, false);
  const start = hubR * Math.cos(th);
  // Neck the arm gently, preserving full metal at both pivot bearings.
  s.bezierCurveTo(start + (R-start)*.28,-hw*.58, R - (R-start)*.24,-hw*.58, R,-hw);
  s.absarc(R, 0, hw, -Math.PI / 2, Math.PI / 2, false);
  s.bezierCurveTo(R - (R-start)*.24,hw*.58, start + (R-start)*.28,hw*.58, start,hw);
  const hole = new THREE.Path();
  hole.absarc(0, 0, holeR, 0, Math.PI * 2, true);
  s.holes.push(hole);
  const bv = Math.min(0.02, t * 0.2);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: t - 2 * bv, bevelEnabled: true, bevelThickness: bv, bevelSize: bv * 0.8, bevelOffset: -bv * 0.8, bevelSegments: 2, curveSegments: 48,
  });
  g.translate(0, 0, bv);
  g.rotateX(-Math.PI / 2);
  return g;
}

const cyl = (r, h, mat, seg = 40) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat);
  m.geometry.translate(0, h / 2, 0); // bottom at y=0
  return m;
};

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Ball on a post; Saturn's ring keeps a fixed orientation in space. */
function planetBall(o, at, yBase, ballY) {
  const g = new THREE.Group();
  const h = ballY - yBase - o.ballR;
  // A stepped collet, thin spindle and shallow ball cup, all one turned part.
  const profile = [[0,0],[.074,0],[.074,.018],[.062,.024],[.062,.042],
    [.047,.054],[.027,.063],[.021,.076],[.021,h-.056],[.031,h-.041],
    [.042,h-.035],[.042,h-.027],[.063,h-.016],[.074,h-.007],
    [.074,h+.007],[.059,h+.011],[.034,h+.011],[.034,h+.032],[0,h+.032]];
  const post = new THREE.Mesh(new THREE.LatheGeometry(profile.map(([x,y]) => new THREE.Vector2(x,y)), 32), o.postMat);
  post.position.set(at, yBase, 0);
  const lunar = o.name === 'moon';
  const ball = new THREE.Mesh(new THREE.SphereGeometry(o.ballR, lunar ? 128 : 80, lunar ? 80 : 48), o.ballMat);
  ball.position.set(at, ballY, 0);
  g.add(post, ball);
  let ringHolder = null;
  if (o.ringMat) {
    ringHolder = new THREE.Group(); // counter-rotated each frame → fixed in space
    ringHolder.position.copy(ball.position);
    const mounting = new THREE.Group();
    mounting.rotation.x = .47;
    ringHolder.add(mounting);
    const R = o.ballR;
    // Spun brass saucer with raised rims, physically held by two fine wires.
    const section = [[1.35,-.030],[1.37,-.043],[1.41,-.043],[1.43,-.024],
      [2.05,-.024],[2.07,-.038],[2.13,-.038],[2.15,-.021],[2.15,.021],
      [2.13,.038],[2.07,.038],[2.05,.024],[1.43,.024],[1.41,.043],
      [1.37,.043],[1.35,.030],[1.35,-.030]];
    const ring = new THREE.Mesh(new THREE.LatheGeometry(
      section.map(([r,y]) => new THREE.Vector2(R*r, R*y)), 128), o.ringMat);
    ring.name = '土星铜环';
    mounting.add(ring);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(.005, .005, 2.76 * R, 12), o.postMat);
    pin.rotation.z = Math.PI / 2;
    mounting.add(pin);
    mounting.traverse(p => { if (p.isMesh) {
      p.userData.satellite = true;
      p.castShadow = p.receiveShadow = true;
    }});
    g.add(ringHolder);
  }
  for (const m of [post, ball]) m.castShadow = m.receiveShadow = true;
  return { g, ball, post, ringHolder };
}

/**
 * @param {object} o
 * @param {string} o.name  deck id, e.g. 'mars'
 * @param {string} o.label Chinese label for reports
 * @param {number} o.k epicycle/deferent ratio (zero for the lunar spindle)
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
  const lunar = o.kind === 'phase';
  const R = m * (Z + Zi);
  const dIdler = R / 2;
  const finish = typeof mats.wheelFinish === 'function' ? mats.wheelFinish : mats.brassDisc;
  const gd = gearDims({ Z, m });
  const gi = gearDims({ Z: Zi, m });
  const { flangeH, armT, gap, gearT, epiT, postH, collarH } = DECK;
  const yG = armT + gap; // gear plane (local to deck)
  const yE = yG + gearT + gap; // epicycle arm
  const seatT = lunar ? .04 : epiT;
  const ballY = yE + seatT + postH + ballR;
  const b = (part) => `${name}:${part}`;
  const L = (part) => `${label}·${part}`;

  const deck = new THREE.Group();
  deck.name = name;
  deck.position.y = y0;

  // Central gear on its own (driven) tube; inner tubes pass through its collar.
  const central = new THREE.Mesh(
    gearGeometry({ Z, m, thickness: gearT, bore: tubes.central.rOut, spokes: 5 }),
    finish(gd.ra),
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
  const armW = clamp(0.082 * R, 0.275, 0.45);
  const holeR = tubes.carrier.rIn; // inner tubes pass through the hub
  const armHubR = Math.max(tubes.carrier.rOut + 0.12, armW / 2 + 0.06);
  const arm = new THREE.Mesh(hubArmGeometry(holeR, armHubR, R, armW, armT), mats.brassLinear);
  carrier.add(arm);
  const flangeR = tubes.carrier.rOut + 0.12;
  const flange = annulus(tubes.carrier.rOut, flangeR, flangeH, mats.brassDark);
  flange.position.y = -flangeH;
  carrier.add(flange);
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

  const idler = new THREE.Mesh(gearGeometry({ Z: Zi, m, thickness: gearT, bore: studR, spokes: 4 }), finish(gi.ra));
  idler.position.set(dIdler, yG, 0);
  carrier.add(idler);
  stud(dIdler, yG + gearT + 0.003, true);

  // Planet group: its +X axis is the epicycle arm direction β.
  const planetGroup = new THREE.Group();
  planetGroup.position.set(R, 0, 0);
  carrier.add(planetGroup);
  const planetGear = new THREE.Mesh(gearGeometry({ Z, m, thickness: gearT, bore: studR, spokes: 5 }), finish(gd.ra));
  planetGear.position.y = yG;
  planetGroup.add(planetGear);
  // Hub joining planet gear and epicycle arm; it turns on the carrier's stud, so it has a bore.
  const hubR = clamp(armW * 0.45, 0.16, 0.26);
  const pHub = annulus(studR + 0.005, hubR, gap + 0.002, mats.brassDark);
  pHub.position.y = yG + gearT;
  planetGroup.add(pHub);
  const epiLen = lunar ? 0 : k * R;
  const epiW = clamp(armW * 0.5, 0.16, 0.26);
  // Lunar output carries the ball on its own axis, without an epicycle.
  // The socket, post and painted sphere are rigid children of the last gear.
  const epi = lunar ? cyl(.115, seatT, mats.brassLinear)
    : new THREE.Mesh(barGeometry(0, epiLen, epiW, epiT), mats.brassLinear);
  const pb = planetBall({ ...o, postMat: mats.bright }, epiLen, seatT, ballY - yE);
  epi.add(pb.g);
  if (lunar) {
    epi.position.y = yE - yG;
    planetGear.add(epi);
  } else {
    epi.position.y = yE;
    planetGroup.add(epi);
  }
  stud(R, yE - 0.006, false); // ends inside the hub bore, under the epicycle arm

  for (const o3 of [central, arm, flange, idler, planetGear, epi, pHub]) { o3.castShadow = true; o3.receiveShadow = true; }

  // --- collision proxies (body = one rigid part group) --------------------
  const ballPR = o.ringMat ? ballR * 2.151 : ballR;
  const proxies = [
    ring(central, b('central'), L('中心轮'), [0, 0], tubes.central.rOut, gd.ra, 0, gearT),
    ring(central, b('central'), L('中心轮轴环'), [0, 0], tubes.central.rIn, collarR, gearT, gearT + collarH),
    ring(carrier, b('carrier'), L('均轮摇臂轮毂'), [0, 0], holeR, armHubR, 0, armT),
    seg(carrier, b('carrier'), L('均轮摇臂'), [armHubR + armW / 2, 0], [R, 0], armW / 2, 0, armT), // the stadium's back cap meets the hub
    ring(carrier, b('carrier'), L('摇臂法兰'), [0, 0], tubes.carrier.rOut, flangeR, -flangeH, 0),
    ring(carrier, b('carrier'), L('惰轮轴'), [dIdler, 0], 0, studR, armT, yG + gearT + 0.003),
    ring(carrier, b('carrier'), L('惰轮轴帽'), [dIdler, 0], 0, studR * 1.4, yG + gearT + 0.003, capTop),
    ring(carrier, b('carrier'), L('本轮轴'), [R, 0], 0, studR, armT, yE - 0.006),
    ring(idler, b('idler'), L('惰轮'), [0, 0], studR, gi.ra, 0, gearT),
    ring(planetGear, b('planet'), L(lunar ? '月球轴轮' : '本轮齿轮'), [0, 0], studR, gd.ra, 0, gearT),
    ring(planetGroup, b('planet'), L('本轮轮毂'), [0, 0], studR + 0.005, hubR, yG + gearT, yG + gearT + gap + 0.002),
    lunar ? ring(epi, b('planet'), L('月球轴座'), [0, 0], 0, .115, 0, seatT)
      : seg(planetGroup, b('planet'), L('本轮连杆'), [0, 0], [epiLen, 0], epiW / 2, yE, yE + seatT),
    ring(planetGroup, b('planet'), L('行星立柱'), [epiLen, 0], 0, 0.074, yE + seatT, ballY),
    ring(planetGroup, b('planet'), L('行星'), [epiLen, 0], 0, ballPR, ballY - ballR, ballY + ballR),
  ];

  function update({ alpha, beta }, relayAngle) {
    const a = alpha * DEG, bb = lunar ? relayAngle : beta * DEG;
    const tr = idlerTrain(a, bb, Z, Zi);
    // The lunar centre is keyed to the relay sleeve in buildOrrery.
    if (!lunar) central.rotation.y = wrap2pi(tr.central);
    carrier.rotation.y = wrap2pi(a);
    idler.rotation.y = wrap2pi(tr.idler - a);
    const output = lunar ? tr.planet : bb;
    planetGroup.rotation.y = wrap2pi(output - a);
    planetGear.rotation.y = wrap2pi(tr.planet - output);
    if (pb.ringHolder) pb.ringHolder.rotation.y = wrap2pi(-bb); // planetGroup's world angle is β
  }

  return {
    name, label, kind: lunar ? 'phase' : 'epicycle',
    group: deck,
    update,
    R,
    ballY: y0 + ballY,
    carrierTop: y0,
    centralTop: y0 + yG + gearT,
    topY: y0 + ballY + Math.max(ballR, 0.05),
    ball: pb.ball,
    /** Earth→ball in the plane: distance in deferent radii along the true longitude. */
    ballXZ: (pl) => { const d = lunar ? R : pl.dist * R; return { x: d * Math.cos(pl.lambda * DEG), z: -d * Math.sin(pl.lambda * DEG) }; },
    meshPairs: [
      { a: central, Za: Z, b: idler, Zb: Zi, name: L('中心轮–惰轮') },
      { a: idler, Za: Zi, b: planetGear, Zb: Z, name: L(lunar ? '惰轮–月球轴轮' : '惰轮–本轮齿轮') },
    ],
    gearMeshes: [central, idler, planetGear],
    proxies,
    /** Meshing pairs: their tooth tips overlap by design. */
    allowed: new Set([[b('central'), b('idler')].sort().join('|'), [b('idler'), b('planet')].sort().join('|')]),
  };
}

/**
 * Single arm on its own tube (Sun, Moon): the arm points at the true longitude.
 * @param {object} o name, label, R, y0, tube {rIn,rOut}, ballR, ballMat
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
  const hubR = Math.max(tube.rOut + 0.1, armW / 2 + 0.05);
  const arm = new THREE.Mesh(hubArmGeometry(tube.rIn, hubR, R, armW, armT), mats.brassLinear);
  const flangeR = tube.rOut + 0.1;
  const flange = annulus(tube.rOut, flangeR, flangeH, mats.brassDark);
  flange.position.y = -flangeH;
  carrier.add(arm, flange);
  const pb = planetBall({ ...o, postMat: mats.bright }, R, armT, ballY);
  carrier.add(pb.g);
  for (const o3 of [arm, flange]) o3.castShadow = o3.receiveShadow = true;

  const proxies = [
    ring(carrier, b, L('摇臂轮毂'), [0, 0], tube.rIn, hubR, 0, armT),
    seg(carrier, b, L('摇臂'), [hubR + armW / 2, 0], [R, 0], armW / 2, 0, armT),
    ring(carrier, b, L('摇臂法兰'), [0, 0], tube.rOut, flangeR, -flangeH, 0),
    ring(carrier, b, L('立柱'), [R, 0], 0, 0.074, armT, ballY),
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
