// Astronomical truth: thin wrapper over @astrologer/ephemera.
// All angles in degrees, times as Julian days (UT unless named TT).
import { Body } from '@astrologer/ephemera';

export const J2000 = 2451545.0;
export const DEG = Math.PI / 180;

// ephemera's built-in 1" data covers 1550–2650. Outside that range it still
// returns numbers without complaint, so the time axis is clamped here.
export const JD_MIN = 2287184.5; // 1550-01-01 00:00 UT
export const JD_MAX = 2689016.5; // 2650-01-01 00:00 UT
export const clampJd = (jd) => Math.min(JD_MAX, Math.max(JD_MIN, jd));

export const BODIES = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'node'];
const BODY_ID = {
  sun: Body.Sun, moon: Body.Moon, mercury: Body.Mercury, venus: Body.Venus,
  mars: Body.Mars, jupiter: Body.Jupiter, saturn: Body.Saturn,
  node: Body.MeanNode, // the Moon's mean ascending node (the dragon's head)
};

/** Approximate decimal year of a JD (only used for ΔT). */
export const yearOf = (jd) => 2000 + (jd - J2000) / 365.25;

/**
 * Geocentric apparent ecliptic longitudes (tropical, of date) and,
 * for the inner planets, heliocentric longitudes.
 * @returns {Record<string,{lon:number,speed:number,dist:number,helio?:number}>}
 */
export function skyAt(eph, jdUt, names = BODIES) {
  const out = {};
  let jdTt = null;
  for (const n of names) {
    const p = eph.position(BODY_ID[n], jdUt);
    if (!p) throw new Error(`no ephemeris data for ${n} at JD ${jdUt}`);
    const o = { lon: p.longitude, speed: p.longitudeSpeed, dist: p.distance };
    if (n === 'mercury' || n === 'venus') {
      jdTt ??= eph.utToTt(jdUt, yearOf(jdUt));
      o.helio = eph.heliocentric(BODY_ID[n], jdTt).longitude;
    }
    out[n] = o;
  }
  return out;
}

const SIGNS = ['♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏', '♐', '♑', '♒', '♓'];
export const SIGN_NAMES = ['白羊', '金牛', '双子', '巨蟹', '狮子', '处女', '天秤', '天蝎', '射手', '摩羯', '水瓶', '双鱼'];
/** "♈︎ 12°34′" (text presentation selector keeps glyphs out of emoji fonts). */
export function formatLon(lon) {
  const l = ((lon % 360) + 360) % 360;
  const sign = Math.floor(l / 30);
  const d = l - sign * 30;
  let deg = Math.floor(d);
  let min = Math.round((d - deg) * 60);
  if (min === 60) { min = 0; deg += 1; }
  return `${SIGNS[sign]}︎ ${String(deg).padStart(2, '0')}°${String(min).padStart(2, '0')}′`;
}
