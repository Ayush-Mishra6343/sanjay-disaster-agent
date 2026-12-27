/** Shared staff passcode for the public demo. Fails closed when unset. Not a replacement for real sign-in. */
import { createHash, timingSafeEqual } from "crypto";
import { NextRequest } from "next/server";
import { secureJson } from "./rate-limit";

const digest = (v: string) => createHash("sha256").update(v).digest();

export function requireDemoPasscode(req: NextRequest) {
  const expected = process.env.SANJAY_DEMO_PASSCODE?.trim();
  if (!expected) {
    return secureJson({ error: "Staff passcode is not configured.", code: "AUTH_UNAVAILABLE" }, { status: 503 });
  }
  const rawGiven = req.headers.get("x-sanjay-passcode") ?? "";
  let given = rawGiven;
  try {
    given = decodeURIComponent(rawGiven);
  } catch {
    given = rawGiven;
  }
  if (!timingSafeEqual(digest(given.trim()), digest(expected))) {
    return secureJson({ error: "Staff passcode required.", code: "UNAUTHORIZED" }, { status: 401 });
  }
  return null;
}
