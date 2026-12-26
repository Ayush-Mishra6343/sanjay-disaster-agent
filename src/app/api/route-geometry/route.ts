import { NextRequest } from "next/server";
import { z } from "zod";
import { enforceRateLimit, secureJson } from "@/lib/security/rate-limit";

const CoordSchema = z.object({
  fromLat: z.coerce.number().min(-90).max(90),
  fromLng: z.coerce.number().min(-180).max(180),
  toLat: z.coerce.number().min(-90).max(90),
  toLng: z.coerce.number().min(-180).max(180),
});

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
  const parsed = CoordSchema.safeParse({
    fromLat: sp.get("fromLat"),
    fromLng: sp.get("fromLng"),
    toLat: sp.get("toLat"),
    toLng: sp.get("toLng"),
  });

  if (!parsed.success) {
    return secureJson(
      { error: "Invalid coordinates", code: "VALIDATION_ERROR" },
      { status: 400 }
    );
  }

  const { fromLat, fromLng, toLat, toLng } = parsed.data;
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
