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
  const v = window.prompt("Staff passcode (leave empty to lock)");
  if (v === null) return;
  if (v.trim()) window.localStorage.setItem(KEY, v.trim());
  else window.localStorage.removeItem(KEY);
  window.location.reload();
}
