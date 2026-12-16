// Civil time ↔ Julian day for a place, via the browser's IANA time-zone data
// (daylight saving and historical offset changes included).
//
// Calendar arithmetic is done by ephemera (utcToJd / calendarDate), so dates
// before 1582 follow its calendar; JavaScript Date is only used to ask the
// time-zone database for the UTC offset at an instant.

const fmtCache = new Map();
function formatter(tz) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    });
    fmtCache.set(tz, f);
  }
  return f;
}

/** Is `tz` a time zone this browser knows? */
export function validZone(tz) {
  try { formatter(tz); return true; } catch { return false; }
}

/** UTC offset (minutes, east positive) of zone `tz` at the instant `ms` (Unix ms). */
export function tzOffsetMin(tz, ms) {
  const p = {};
  for (const x of formatter(tz).formatToParts(new Date(ms))) p[x.type] = x.value;
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
}

const UNIX_JD = 2440587.5;
export const jdToMs = (jd) => (jd - UNIX_JD) * 86400000;

/**
 * Local civil time in zone tz → JD (UT).
 * @returns {{jdUt:number, offMin:number} | null}
 */
export function localToJd(eph, { year, month, day, hour = 0, minute = 0, second = 0 }, tz) {
  const wall = Date.UTC(year, month - 1, day, hour, minute, second);
  // The offset depends on the instant; two rounds settle it (also across DST changes).
  let off = tzOffsetMin(tz, wall);
  off = tzOffsetMin(tz, wall - off * 60000);
  const ut = new Date(wall - off * 60000);
  const r = eph.utcToJd(ut.getUTCFullYear(), ut.getUTCMonth() + 1, ut.getUTCDate(), ut.getUTCHours(), ut.getUTCMinutes(), ut.getUTCSeconds());
  return r ? { jdUt: r.jdUt, offMin: off } : null;
}

/** JD (UT) → local civil time in zone tz. */
export function jdToLocal(eph, jd, tz) {
  const offMin = tzOffsetMin(tz, jdToMs(jd));
  const c = eph.calendarDate(jd + offMin / 1440);
  const day = Math.floor(c.day);
  let s = Math.round((c.day - day) * 86400);
  if (s >= 86400) s = 86399; // display never rolls into the next day
  return { year: c.year, month: c.month, day, hour: Math.floor(s / 3600), minute: Math.floor((s % 3600) / 60), second: s % 60, offMin };
}

export const fmtOffset = (min) => {
  const sign = min < 0 ? '−' : '+';
  const a = Math.abs(min);
  return `UTC${sign}${Math.floor(a / 60)}${a % 60 ? `:${String(a % 60).padStart(2, '0')}` : ''}`;
};
