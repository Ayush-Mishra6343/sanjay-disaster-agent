/**
 * Targeted PR #1 evaluator regression test suite for SANJAY.
 * Usage: node scripts/test-evaluator-regressions.mjs
 * Requires a running server at http://localhost:3000 (or SANJAY_TEST_URL).
 */

const BASE = process.env.SANJAY_TEST_URL || "http://localhost:3000";

let passed = 0;
let failed = 0;

function assert(condition, name, detail = "") {
  if (condition) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    console.error(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function postJson(path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-sanjay-passcode": encodeURIComponent(process.env.SANJAY_DEMO_PASSCODE || ""),
    },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

async function main() {
  console.log(`\nSANJAY PR #1 Evaluator Regression Suite -> ${BASE}\n`);

  // 1. P1-05: Missing coords on /api/route-geometry must return HTTP 400 (not [0,0])
  {
    const res = await fetch(`${BASE}/api/route-geometry`);
    assert(
      res.status === 400,
      "GET /api/route-geometry (missing coords) returns HTTP 400",
      `got ${res.status}`
    );
  }

  // 2. P1-05: Blank coord param on /api/route-geometry must return HTTP 400
  {
    const res = await fetch(
      `${BASE}/api/route-geometry?fromLat=&fromLng=80&toLat=26&toLng=80`
    );
    assert(
      res.status === 400,
      "GET /api/route-geometry (blank fromLat) returns HTTP 400",
      `got ${res.status}`
    );
  }

  const baseCase = {
    tagId: "SJ-042",
    triage: "RED",
    status: "ACCEPTED",
    alertVersion: 1,
    requiresFreshAck: false,
    assignedHospital: "LLR Hospital (Hallett Trauma)",
  };

  // 3. P0-08: Question "is patient unconscious?" must NOT trigger deterioration
  {
    const { status, json } = await postJson("/api/voice/ask", {
      utterance: "is patient unconscious?",
      language: "en-IN",
      activeCase: baseCase,
    });
    assert(
      status === 200 && json.intent !== "deterioration",
      'POST /api/voice/ask ("is patient unconscious?") is NOT deterioration',
      `status=${status}, intent=${json.intent}, replyEn=${json.replyEn}`
    );
  }

  // 4. P0-08: Negated vomiting + active unconsciousness -> deterioration, NO "repeated vomiting"
  {
    const { status, json } = await postJson("/api/voice/ask", {
      utterance: "no vomiting patient is unconscious",
      language: "en-IN",
      activeCase: baseCase,
    });
    const combinedReply = `${json.replyEn ?? ""} ${json.replyHi ?? ""}`.toLowerCase();
    assert(
      status === 200 &&
        json.intent === "deterioration" &&
        !combinedReply.includes("repeated vomiting"),
      'POST /api/voice/ask ("no vomiting patient is unconscious") -> deterioration without "repeated vomiting"',
      `status=${status}, intent=${json.intent}, replyEn=${json.replyEn}`
    );
  }

  // 5. P0-08: Arrival status question -> intent: "status_check"
  {
    const { status, json } = await postJson("/api/voice/ask", {
      utterance: "Has patient arrived at hospital?",
      language: "en-IN",
      activeCase: baseCase,
    });
    assert(
      status === 200 && json.intent === "status_check",
      'POST /api/voice/ask ("Has patient arrived at hospital?") -> status_check',
      `status=${status}, intent=${json.intent}, replyEn=${json.replyEn}`
    );
  }

  // 6. P0-08: Single vomiting episode must NOT say "repeated vomiting"
  {
    const { status, json } = await postJson("/api/voice/ask", {
      utterance: "patient is vomiting once",
      language: "en-IN",
      activeCase: baseCase,
    });
    const combinedReply = `${json.replyEn ?? ""} ${json.replyHi ?? ""}`.toLowerCase();
    assert(
      status === 200 && !combinedReply.includes("repeated vomiting"),
      'POST /api/voice/ask ("patient is vomiting once") does NOT say "repeated vomiting"',
      `status=${status}, intent=${json.intent}, replyEn=${json.replyEn}`
    );
  }

  // 7. Service worker caches core routes and preserves TILE_CACHE_NAME
  {
    const res = await fetch(`${BASE}/sw.js`);
    const body = await res.text();
    assert(res.status === 200, "GET /sw.js returns HTTP 200", `got ${res.status}`);
    const hasRoutes =
      body.includes("/field") &&
      body.includes("/hospital") &&
      body.includes("/family");
    assert(
      hasRoutes,
      "/sw.js caches /field, /hospital, and /family",
      "missing one or more route entries"
    );
    const activateStart = body.indexOf('addEventListener("activate"');
    const fetchStart = body.indexOf('addEventListener("fetch"');
    const activateBlock =
      activateStart >= 0
        ? body.slice(activateStart, fetchStart > activateStart ? fetchStart : undefined)
        : "";
    const preservesTileCache =
      body.includes("TILE_CACHE_NAME") &&
      activateBlock.includes("TILE_CACHE_NAME");
    assert(
      preservesTileCache,
      "/sw.js preserves TILE_CACHE_NAME during activate cleanup",
      "activate cleanup does not protect TILE_CACHE_NAME"
    );
  }

  // 8. All 6 main pages + manifest + sw return 200, and /command redirects 307/308 to /
  {
    const routes = [
      "/",
      "/field",
      "/hospital",
      "/family",
      "/tag",
      "/health",
      "/manifest.json",
      "/sw.js",
    ];
    for (const route of routes) {
      const res = await fetch(`${BASE}${route}`, { redirect: "manual" });
      assert(
        res.status === 200,
        `GET ${route} returns HTTP 200`,
        `got ${res.status}`
      );
    }

    const cmdRes = await fetch(`${BASE}/command`, { redirect: "manual" });
    const location = cmdRes.headers.get("location") ?? "";
    const redirectsToRoot =
      (cmdRes.status === 307 || cmdRes.status === 308) &&
      (location === "/" || location.endsWith("://localhost:3000/") || location === `${BASE}/`);
    assert(
      redirectsToRoot,
      "GET /command redirects 307/308 to /",
      `status=${cmdRes.status}, location=${location}`
    );
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error("Regression suite crashed:", err);
  process.exit(1);
});
