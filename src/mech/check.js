// Measures meshing from the ACTUAL scene graph (world matrices), independent
// of the kinematics that set the angles — catches parent/child angle bugs.
import { meshResidual } from './train.js';

const worldAngle = (o) => { const e = o.matrixWorld.elements; return Math.atan2(-e[2], e[0]); };

/** Max |phase error| over all pairs, in tooth pitches (0 = tooth exactly in gap). */
export function measureMesh(pairs) {
  let worst = 0, worstName = '';
  for (const p of pairs) {
    const ea = p.a.matrixWorld.elements, eb = p.b.matrixWorld.elements;
    const phi = Math.atan2(-(eb[14] - ea[14]), eb[12] - ea[12]);
    const r = Math.abs(meshResidual(p.Za, worldAngle(p.a), p.Zb, worldAngle(p.b), phi));
    if (r > worst) { worst = r; worstName = p.name; }
  }
  return { worst, worstName };
}
