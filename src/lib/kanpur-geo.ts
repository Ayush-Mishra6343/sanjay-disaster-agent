/**
 * Single source of truth for Kanpur geographic safety bounds.
 * Guarantees no redacted/invalid/zero coordinate can ever place a pin
 * on Null Island (0, 0) or zoom the map outside Kanpur metro.
 */

export const KANPUR_CENTER = { lat: 26.4758, lng: 80.3168 };

/** MapLibre [westLng, southLat], [eastLng, northLat] bounds strictly framing Kanpur. */
export const KANPUR_MAX_BOUNDS: [[number, number], [number, number]] = [
  [80.18, 26.36],
  [80.47, 26.58],
];

export const KANPUR_DEMO_SECTORS = [
  { lat: 26.4712, lng: 80.2965, landmark: "Kakadeo Crossing, Kanpur (Demo)" },
  { lat: 26.4865, lng: 80.3125, landmark: "Swaroop Nagar North, Kanpur (Demo)" },
  { lat: 26.4785, lng: 80.334, landmark: "Civil Lines, Kanpur (Demo)" },
  { lat: 26.4622, lng: 80.321, landmark: "Govind Nagar East, Kanpur (Demo)" },
  { lat: 26.4848, lng: 80.3282, landmark: "Tilak Nagar, Kanpur (Demo)" },
  { lat: 26.468, lng: 80.292, landmark: "Shastri Nagar, Kanpur (Demo)" },
  { lat: 26.491, lng: 80.301, landmark: "Kalyanpur Link Rd, Kanpur (Demo)" },
  { lat: 26.4605, lng: 80.3035, landmark: "Kidwai Nagar West, Kanpur (Demo)" },
] as const;

export function isValidKanpurCoord(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat === 0 && lng === 0) return false;
  return lat >= 26.34 && lat <= 26.6 && lng >= 80.16 && lng <= 80.49;
}

export function getKanpurFallbackSector(index: number) {
  const safe = Math.abs(index) % KANPUR_DEMO_SECTORS.length;
  return KANPUR_DEMO_SECTORS[safe];
}
