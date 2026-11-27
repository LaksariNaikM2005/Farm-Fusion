/**
 * Normalize phone numbers by removing spaces, dashes, and parentheses,
 * and verify it contains 10 to 15 digits (optional leading +).
 */
export function normalizePhone(rawPhone) {
  if (typeof rawPhone !== "string") return "";
  return rawPhone.trim().replace(/[\s().-]/g, "");
}

export function isValidPhone(rawPhone) {
  const normalized = normalizePhone(rawPhone);
  return /^\+?\d{10,15}$/.test(normalized);
}
