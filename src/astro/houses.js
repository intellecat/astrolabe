// Whole-sign houses: the sign holding the Ascendant is the 1st house, the
// next sign the 2nd, and so on. House cusps are the sign boundaries.

const norm = (a) => ((a % 360) + 360) % 360;

/** Sign index 0 (Aries) … 11 (Pisces) of an ecliptic longitude. */
export const signOf = (lon) => Math.floor(norm(lon) / 30);

/** House 1 … 12 of a longitude, given the Ascendant. */
export const wholeSignHouse = (lon, asc) => ((signOf(lon) - signOf(asc) + 12) % 12) + 1;

export const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

/** Observing sites: preset cities (lat N+, lon E+, IANA zone). */
export const CITIES = [
  { name: '北京', lat: 39.9042, lon: 116.4074, tz: 'Asia/Shanghai' },
  { name: '上海', lat: 31.2304, lon: 121.4737, tz: 'Asia/Shanghai' },
  { name: '广州', lat: 23.1291, lon: 113.2644, tz: 'Asia/Shanghai' },
  { name: '成都', lat: 30.5728, lon: 104.0668, tz: 'Asia/Shanghai' },
  { name: '香港', lat: 22.3193, lon: 114.1694, tz: 'Asia/Hong_Kong' },
  { name: '台北', lat: 25.033, lon: 121.5654, tz: 'Asia/Taipei' },
  { name: '东京', lat: 35.6762, lon: 139.6503, tz: 'Asia/Tokyo' },
  { name: '新加坡', lat: 1.3521, lon: 103.8198, tz: 'Asia/Singapore' },
  { name: '伦敦', lat: 51.5074, lon: -0.1278, tz: 'Europe/London' },
  { name: '巴黎', lat: 48.8566, lon: 2.3522, tz: 'Europe/Paris' },
  { name: '纽约', lat: 40.7128, lon: -74.006, tz: 'America/New_York' },
  { name: '洛杉矶', lat: 34.0522, lon: -118.2437, tz: 'America/Los_Angeles' },
  { name: '悉尼', lat: -33.8688, lon: 151.2093, tz: 'Australia/Sydney' },
];
