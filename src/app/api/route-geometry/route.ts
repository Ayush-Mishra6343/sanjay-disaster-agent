import { NextRequest } from "next/server";
import { enforceRateLimit, secureJson } from "@/lib/security/rate-limit";

function parseStrictCoord(raw: string | null, min: number, max: number): number | null {
  if (raw === null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

function fallbackArc(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): [number, number][] {
  const steps = 16;
  const coords: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const lng = fromLng + (toLng - fromLng) * t;
    const lat = fromLat + (toLat - fromLat) * t;
    const arc = Math.sin(t * Math.PI) * 0.0014;
    coords.push([lng + arc, lat - arc * 0.35]);
  }
  return coords;
}

/**
 * Free keyless road-geometry proxy powered by public OSRM (OpenStreetMap).
 * Always degrades gracefully to a smooth corridor arc if unreachable or rate-limited.
 */
export async function GET(req: NextRequest) {
  const limited = enforceRateLimit(req, "api:route-geometry", 45, 60_000);
  if (limited) return limited;

  const sp = req.nextUrl.searchParams;
  const fromLat = parseStrictCoord(sp.get("fromLat"), -90, 90);
  const fromLng = parseStrictCoord(sp.get("fromLng"), -180, 180);
  const toLat = parseStrictCoord(sp.get("toLat"), -90, 90);
  const toLng = parseStrictCoord(sp.get("toLng"), -180, 180);

  if (fromLat === null || fromLng === null || toLat === null || toLng === null) {
    return secureJson(
      { error: "Invalid coordinates", code: "VALIDATION_ERROR" },
      { status: 400 }
    );
  }
  const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson`;

  try {
    const upstream = await fetch(osrmUrl, {
      signal: AbortSignal.timeout(5_000),
      headers: { "User-Agent": "SANJAY-DisasterResponse-Hackathon/1.0" },
    });
    if (upstream.ok) {
      const data = await upstream.json();
      const route = data?.routes?.[0];
      const coords = route?.geometry?.coordinates;
      if (Array.isArray(coords) && coords.length >= 2) {
        return secureJson(
          {
            source: "osrm_driving",
            distanceKm:
              typeof route.distance === "number"
                ? Math.round((route.distance / 1000) * 100) / 100
                : null,
            durationMin:
              typeof route.duration === "number"
                ? Math.max(1, Math.round(route.duration / 60))
                : null,
            coordinates: coords,
          },
          { headers: { "Cache-Control": "public, max-age=120" } }
        );
      }
    }
  } catch {
    // Graceful offline / timeout fallback
  }

  return secureJson({
    source: "fallback_arc",
    distanceKm: null,
    durationMin: null,
    coordinates: fallbackArc(fromLat, fromLng, toLat, toLng),
  });
}
