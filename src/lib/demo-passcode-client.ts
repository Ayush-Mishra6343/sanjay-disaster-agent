const KEY = "sanjay_passcode";

export function passcodeHeader(): Record<string, string> {
  try {
    const v = window.localStorage.getItem(KEY);
    return v ? { "x-sanjay-passcode": encodeURIComponent(v) } : {};
  } catch {
    return {};
  }
}

export function promptForPasscode() {
  const hint = (process.env.NEXT_PUBLIC_DEMO_PASSCODE_HINT || "").trim();
  const label = hint
    ? `Staff passcode for competition demo cloud sync (leave empty to lock):\nDemo code: ${hint}`
    : "Staff passcode (leave empty to lock)";
  const v = window.prompt(label, hint);
  if (v === null) return;
  if (v.trim()) window.localStorage.setItem(KEY, v.trim());
  else window.localStorage.removeItem(KEY);
  window.location.reload();
}
