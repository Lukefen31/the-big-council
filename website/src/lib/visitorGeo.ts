export interface VisitorLocation {
  label: string;
  lat: number;
  lon: number;
}

// Privacy-first local IANA timezone -> approximate country/city coordinates.
// Zero network requests, zero IP logging, zero browser permission prompts.
const TZ_COORDS: Record<string, VisitorLocation> = {
  'Europe/Malta': { label: 'MALTA', lat: 35.9, lon: 14.5 },
  'Europe/London': { label: 'UNITED KINGDOM', lat: 51.5, lon: -0.1 },
  'Europe/Dublin': { label: 'IRELAND', lat: 53.3, lon: -6.3 },
  'Europe/Paris': { label: 'FRANCE', lat: 48.9, lon: 2.3 },
  'Europe/Berlin': { label: 'GERMANY', lat: 52.5, lon: 13.4 },
  'Europe/Rome': { label: 'ITALY', lat: 41.9, lon: 12.5 },
  'Europe/Madrid': { label: 'SPAIN', lat: 40.4, lon: -3.7 },
  'Europe/Lisbon': { label: 'PORTUGAL', lat: 38.7, lon: -9.1 },
  'Europe/Amsterdam': { label: 'NETHERLANDS', lat: 52.4, lon: 4.9 },
  'Europe/Brussels': { label: 'BELGIUM', lat: 50.8, lon: 4.4 },
  'Europe/Zurich': { label: 'SWITZERLAND', lat: 47.4, lon: 8.5 },
  'Europe/Vienna': { label: 'AUSTRIA', lat: 48.2, lon: 16.4 },
  'Europe/Stockholm': { label: 'SWEDEN', lat: 59.3, lon: 18.1 },
  'Europe/Oslo': { label: 'NORWAY', lat: 59.9, lon: 10.7 },
  'Europe/Copenhagen': { label: 'DENMARK', lat: 55.7, lon: 12.6 },
  'Europe/Helsinki': { label: 'FINLAND', lat: 60.2, lon: 24.9 },
  'Europe/Warsaw': { label: 'POLAND', lat: 52.2, lon: 21.0 },
  'Europe/Prague': { label: 'CZECHIA', lat: 50.1, lon: 14.4 },
  'Europe/Athens': { label: 'GREECE', lat: 38.0, lon: 23.7 },
  'Europe/Bucharest': { label: 'ROMANIA', lat: 44.4, lon: 26.1 },
  'Europe/Istanbul': { label: 'TURKEY', lat: 41.0, lon: 29.0 },
  'Europe/Kyiv': { label: 'UKRAINE', lat: 50.4, lon: 30.5 },
  'Europe/Moscow': { label: 'RUSSIA', lat: 55.8, lon: 37.6 },
  'America/New_York': { label: 'UNITED STATES', lat: 40.7, lon: -74.0 },
  'America/Chicago': { label: 'UNITED STATES', lat: 41.9, lon: -87.6 },
  'America/Denver': { label: 'UNITED STATES', lat: 39.7, lon: -105.0 },
  'America/Los_Angeles': { label: 'UNITED STATES', lat: 34.1, lon: -118.2 },
  'America/Phoenix': { label: 'UNITED STATES', lat: 33.4, lon: -112.1 },
  'America/Toronto': { label: 'CANADA', lat: 43.7, lon: -79.4 },
  'America/Vancouver': { label: 'CANADA', lat: 49.3, lon: -123.1 },
  'America/Mexico_City': { label: 'MEXICO', lat: 19.4, lon: -99.1 },
  'America/Sao_Paulo': { label: 'BRAZIL', lat: -23.5, lon: -46.6 },
  'America/Buenos_Aires': { label: 'ARGENTINA', lat: -34.6, lon: -58.4 },
  'America/Bogota': { label: 'COLOMBIA', lat: 4.7, lon: -74.1 },
  'America/Lima': { label: 'PERU', lat: -12.0, lon: -77.0 },
  'America/Santiago': { label: 'CHILE', lat: -33.4, lon: -70.6 },
  'Africa/Cairo': { label: 'EGYPT', lat: 30.0, lon: 31.2 },
  'Africa/Johannesburg': { label: 'SOUTH AFRICA', lat: -26.2, lon: 28.0 },
  'Africa/Lagos': { label: 'NIGERIA', lat: 6.5, lon: 3.4 },
  'Africa/Nairobi': { label: 'KENYA', lat: -1.3, lon: 36.8 },
  'Africa/Casablanca': { label: 'MOROCCO', lat: 33.6, lon: -7.6 },
  'Asia/Dubai': { label: 'UAE', lat: 25.2, lon: 55.3 },
  'Asia/Riyadh': { label: 'SAUDI ARABIA', lat: 24.7, lon: 46.7 },
  'Asia/Jerusalem': { label: 'ISRAEL', lat: 31.8, lon: 35.2 },
  'Asia/Kolkata': { label: 'INDIA', lat: 22.6, lon: 78.9 },
  'Asia/Bangkok': { label: 'THAILAND', lat: 13.8, lon: 100.5 },
  'Asia/Singapore': { label: 'SINGAPORE', lat: 1.35, lon: 103.8 },
  'Asia/Jakarta': { label: 'INDONESIA', lat: -6.2, lon: 106.8 },
  'Asia/Manila': { label: 'PHILIPPINES', lat: 14.6, lon: 121.0 },
  'Asia/Shanghai': { label: 'CHINA', lat: 31.2, lon: 121.5 },
  'Asia/Hong_Kong': { label: 'HONG KONG', lat: 22.3, lon: 114.2 },
  'Asia/Taipei': { label: 'TAIWAN', lat: 25.0, lon: 121.5 },
  'Asia/Seoul': { label: 'SOUTH KOREA', lat: 37.6, lon: 127.0 },
  'Asia/Tokyo': { label: 'JAPAN', lat: 35.7, lon: 139.7 },
  'Australia/Sydney': { label: 'AUSTRALIA', lat: -33.9, lon: 151.2 },
  'Australia/Melbourne': { label: 'AUSTRALIA', lat: -37.8, lon: 145.0 },
  'Australia/Perth': { label: 'AUSTRALIA', lat: -31.9, lon: 115.9 },
  'Pacific/Auckland': { label: 'NEW ZEALAND', lat: -36.8, lon: 174.8 },
};

export function detectVisitorLocation(): VisitorLocation {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && TZ_COORDS[tz]) {
      return TZ_COORDS[tz];
    }
    // Fallback: derive approximate longitude from UTC offset (15 deg per hour)
    const offsetHours = -new Date().getTimezoneOffset() / 60;
    const lon = Math.max(-180, Math.min(180, offsetHours * 15));
    const region = tz ? tz.split('/').pop()?.replace(/_/g, ' ').toUpperCase() || 'LOCAL REGION' : 'LOCAL REGION';
    return { label: region, lat: 28, lon };
  } catch {
    return { label: 'EUROPE', lat: 46, lon: 14 };
  }
}

export function locationToGlobeAngles(loc: VisitorLocation): { yaw: number; pitch: number } {
  const yaw = ((loc.lon + 90) * Math.PI) / 180;
  const pitch = (-loc.lat * Math.PI) / 180;
  return { yaw, pitch };
}
