// Maps astronomical truth onto rigid deferent + epicycle arms.
//
// Rule: the SMALL circle (epicycle) takes a true direction, the BIG circle
// (deferent) is solved so that the planet, seen from the Earth at the centre,
// lies exactly on its true geocentric longitude. The Earth is inside the
// deferent circle (k < 1), so the solution always exists, is unique and
// continuous.
//   outer planets: epicycle = Sun's geocentric longitude (always parallel to Earth→Sun)
//   inner planets: epicycle = planet's heliocentric longitude
//
// Angles are returned UNWRAPPED (continuous over centuries) by anchoring each
// one to a linear mean longitude; gear phases depend on whole turns, so this
// makes every derived gear angle a pure function of time (scrub-safe).
import { DEG, J2000 } from './sky.js';

// Mean longitude at J2000 (deg) and rate (deg/day), ecliptic & equinox of date (Meeus).
export const MEAN = {
  sun: [280.46646, 0.98564736],
  moon: [218.3165, 13.17639648],
  mercury: [252.25084, 4.09233445],
  venus: [181.97973, 1.60213034],
  mars: [355.433, 0.52402068],
  jupiter: [34.35148, 0.08308529],
  saturn: [50.07747, 0.03344414],
  node: [125.04452, -0.0529537648], // Moon's mean ascending node, regressing
};
export const meanLon = (name, jd) => MEAN[name][0] + MEAN[name][1] * (jd - J2000);

/** Epicycle radius / deferent radius (mean orbit radii ratio). */
export const PLANETS = {
  // The Moon has no epicycle (k = 0); its 'epicycle' gear still follows the
  // Sun, which turns the half-silvered phase ball to face the Sun.
  moon: { kind: 'outer', k: 0 },
  mercury: { kind: 'inner', k: 0.387 },
  venus: { kind: 'inner', k: 0.723 },
  mars: { kind: 'outer', k: 0.656 },
  jupiter: { kind: 'outer', k: 0.192 },
  saturn: { kind: 'outer', k: 0.105 },
};

const wrap180 = (a) => a - 360 * Math.round(a / 360);
/** The representative of `a` (mod 360) closest to `ref`. */
export const unwrapNear = (a, ref) => ref + wrap180(a - ref);

/**
 * Solve the deferent angle. Deferent radius 1, epicycle radius k.
 * @param {number} lambda true geocentric longitude (deg)
 * @param {number} beta epicycle direction (deg)
 * @returns {{alpha:number, dist:number}} deferent angle (deg, wrapped) and
 *   Earth→planet distance in deferent radii.
 */
export function solveDeferent(lambda, beta, k) {
  const l = lambda * DEG, b = beta * DEG;
  const ux = Math.cos(l), uy = Math.sin(l);
  const cx = k * Math.cos(b), cy = k * Math.sin(b);
  const cu = cx * ux + cy * uy;
  const dist = cu + Math.sqrt(Math.max(0, cu * cu - k * k + 1));
  const alpha = Math.atan2(dist * uy - cy, dist * ux - cx) / DEG;
  return { alpha, dist };
}

/**
 * Arm angles for one epicyclic planet.
 * @returns {{alpha:number,beta:number,lambda:number,dist:number,speed:number,retro:boolean}}
 *   alpha/beta unwrapped degrees.
 */
export function solvePlanet(name, sky, jd) {
  const { kind, k } = PLANETS[name];
  const p = sky[name];
  const beta = kind === 'outer'
    ? unwrapNear(sky.sun.lon, meanLon('sun', jd))
    : unwrapNear(p.helio, meanLon(name, jd));
  const { alpha, dist } = solveDeferent(p.lon, beta, k);
  const alphaRef = kind === 'outer' ? meanLon(name, jd) : meanLon('sun', jd);
  return {
    alpha: unwrapNear(alpha, alphaRef),
    beta,
    lambda: p.lon,
    dist,
    speed: p.speed,
    retro: p.speed < 0,
  };
}

/** Single-arm bodies (Sun, Moon): the arm simply points at the true longitude. */
export const solveSimple = (name, sky, jd) => ({
  alpha: unwrapNear(sky[name].lon, meanLon(name, jd)),
  lambda: sky[name].lon,
  speed: sky[name].speed,
});
