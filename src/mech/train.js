// Gear-train kinematics as angle constraints (not speeds), so meshing holds
// exactly for any non-uniform input motion.
//
// Convention: angles in radians, counter-clockwise seen from above (+Y);
// every gear geometry has a tooth centred on its local angle 0.
// Two external gears A, B whose centre line points from A to B at angle φ mesh
// (tooth into gap) when
//     Z_A(θ_A − φ) + Z_B(θ_B − φ − π) ≡ π   (mod 2π)

/** Phase error of a meshing pair, as a fraction of one tooth pitch (0 = perfect). */
export function meshResidual(Za, ta, Zb, tb, phi) {
  const v = Za * (ta - phi) + Zb * (tb - phi - Math.PI) - Math.PI;
  return (v - 2 * Math.PI * Math.round(v / (2 * Math.PI))) / (2 * Math.PI);
}

/** Driven external gear, centre line pointing from the driver to the follower. */
export function drivenAngle(driver, Za, Zb, phi = 0) {
  return phi + Math.PI + (Math.PI - Za * (driver - phi)) / Zb;
}

/**
 * Epicyclic train: central gear (Z, driven, angle s) → idler (Zi) → planet
 * gear (Z), idler and planet carried by an arm at angle α.
 * With equal central/planet teeth the planet gear turns exactly like the
 * central gear (Willis), so driving s = β makes the epicycle arm point at β.
 * Inputs must be unwrapped (the idler phase depends on whole turns).
 */
export function idlerTrain(alpha, s, Z, Zi) {
  const idler = drivenAngle(s, Z, Zi, alpha);
  return { central: s, idler, planet: drivenAngle(idler, Zi, Z, alpha) };
}

/** Wrap to [0, 2π) in double precision before handing to Three (float32 matrices). */
export const wrap2pi = (a) => a - 2 * Math.PI * Math.floor(a / (2 * Math.PI));
