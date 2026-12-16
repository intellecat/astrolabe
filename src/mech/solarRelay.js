// Reverted train below the bearing plate. The solar sleeve ends above
// the sleeves it surrounds. The inner lunar input extends below them all.
import * as THREE from 'three';
import { gearGeometry, gearDims } from './gearGeometry.js';
import { drivenAngle, wrap2pi } from './train.js';
import { ring } from './collision.js';

const Z = 28, m = .05, thickness = .1;
const high = -.34, low = -.84;
const shaftR = .065, centre = Z * m;
const { ra } = gearDims({ Z, m });

export function buildSolarRelay(mats, column) {
  const group = new THREE.Group();
  group.name = '日轴换层轮系';
  const proxies = [], meshPairs = [], allowed = new Set();
  const finish = typeof mats.wheelFinish === 'function' ? mats.wheelFinish : mats.brassDisc;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(shaftR, shaftR, 1.15, 36), mats.steel);
  shaft.position.set(centre, -.575, 0);
  shaft.castShadow = shaft.receiveShadow = true;
  group.add(shaft);
  proxies.push(ring(shaft, 'relay:shaft', '日轴副轴', [0, 0], 0, shaftR, -.575, .575));

  function wheel(parent, bore, y, name) {
    const gear = new THREE.Mesh(gearGeometry({ Z, m, thickness, bore, spokes: 5 }), finish(ra));
    gear.position.y = y - parent.position.y;
    gear.castShadow = gear.receiveShadow = true;
    parent.add(gear);
    // Allow overlap of the tooth envelopes only, never the adjacent shafts.
    gear.name = name;
    proxies.push(ring(gear, name, name, [0, 0], bore, ra, 0, thickness));
    return gear;
  }
  const sun = column.byBody.get('sun:arm'), phase = column.byBody.get('moon:central');
  const input = wheel(sun.obj, sun.rOut, high, '日轴·取力轮');
  const upper = wheel(shaft, shaftR, high, '副轴·上轮');
  const lower = wheel(shaft, shaftR, low, '副轴·下轮');
  const output = wheel(phase.obj, phase.rOut, low, '月相·回传轮');
  for (const [a, b] of [[input, upper], [lower, output]]) {
    meshPairs.push({ a, Za: Z, b, Zb: Z, name: a.name + '–' + b.name });
    allowed.add([a.name, b.name].sort().join('|'));
  }
  return {
    group, meshPairs, proxies, allowed, input, upper, lower, output, shaft,
    update(sunAngle) {
      sun.obj.rotation.y = wrap2pi(sunAngle);
      const through = drivenAngle(sunAngle, Z, Z);
      shaft.rotation.y = wrap2pi(through);
      // Lower pair reverses the first mesh. Use the same centre line from
      // the central wheel to the side wheel, solving for its other end.
      const angle = drivenAngle(through, Z, Z);
      phase.obj.rotation.y = wrap2pi(angle);
      return angle;
    },
  };
}
