import crypto from "crypto";
import Invitation from "../models/invitation.model.js";

// Unambiguous alphabet excluding 0, O, 1, I, L
export const UNAMBIGUOUS_CHARS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const MIN_CODE_TTL_MS = 60 * 1000; // 1 minute
export const MAX_CODE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const ADMIN_ROLES = Object.freeze(["BUILDER_ADMIN", "CLIENT_ADMIN", "ADMIN"]);

export function isAdminRole(role) {
  return ADMIN_ROLES.includes(String(role || "").toUpperCase().trim());
}

export function normalizeCodeInput(rawCode) {
  return String(rawCode || "")
    .replace(/-/g, "")
    .replace(/\s+/g, "")
    .toUpperCase()
    .trim();
}

export function hashCode(rawCode) {
  return crypto.createHash("sha256").update(normalizeCodeInput(rawCode)).digest("hex");
}

function buildFormattedCode(prefix = "FF") {
  const bytes = crypto.randomBytes(10);
  let codeStr = "";
  for (let i = 0; i < 10; i++) {
    codeStr += UNAMBIGUOUS_CHARS[bytes[i] % UNAMBIGUOUS_CHARS.length];
  }
  return `${prefix}-${codeStr.substring(0, 4)}-${codeStr.substring(4, 8)}-${codeStr.substring(8, 10)}`;
}

/**
 * Generates a cryptographically random, collision-checked unique code and its SHA-256 hash.
 */
export async function generateUniqueCode(prefix = "FF") {
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = buildFormattedCode(prefix);
    const codeHash = hashCode(code);
    const exists = await Invitation.exists({ codeHash });
    if (!exists) {
      return { code, codeHash };
    }
  }
  throw new Error("Failed to generate a unique cryptographic code after multiple attempts");
}

/**
 * Parses a human duration string (e.g. "15m", "2h", "7d") or numeric unit inputs
 * into a validated expiry timestamp bounded between 1 minute and 30 days.
 */
export function resolveExpiryLimit(
  { expiresIn, expiryMinutes, expiryHours, expiryDays } = {},
  defaultDurationMs = 24 * 60 * 60 * 1000
) {
  let durationMs = null;

  if (expiresIn !== undefined && expiresIn !== null && String(expiresIn).trim() !== "") {
    const raw = String(expiresIn).trim().toLowerCase();
    const match = raw.match(/^(\d+(?:\.\d+)?)\s*(m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days)?$/);
    if (!match) {
      const err = new Error("Invalid time limit format. Use formats like '15m', '2h', or '7d'.");
      err.statusCode = 400;
      err.code = "VALIDATION_ERROR";
      throw err;
    }
    const value = Number(match[1]);
    const unit = match[2] || "m";
    const multiplier = unit.startsWith("d")
      ? 24 * 60 * 60 * 1000
      : unit.startsWith("h")
      ? 60 * 60 * 1000
      : 60 * 1000;
    durationMs = value * multiplier;
  } else if (expiryMinutes !== undefined && expiryMinutes !== null && expiryMinutes !== "") {
    durationMs = Number(expiryMinutes) * 60 * 1000;
  } else if (expiryHours !== undefined && expiryHours !== null && expiryHours !== "") {
    durationMs = Number(expiryHours) * 60 * 60 * 1000;
  } else if (expiryDays !== undefined && expiryDays !== null && expiryDays !== "") {
    durationMs = Number(expiryDays) * 24 * 60 * 60 * 1000;
  } else {
    durationMs = defaultDurationMs;
  }

  if (!Number.isFinite(durationMs) || durationMs < MIN_CODE_TTL_MS || durationMs > MAX_CODE_TTL_MS) {
    const err = new Error("Time limit must be between 1 minute and 30 days.");
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  const roundedMs = Math.round(durationMs);
  const expiresAt = new Date(Date.now() + roundedMs);
  const expiresInMinutes = Math.max(1, Math.round(roundedMs / 60000));

  return { expiresAt, durationMs: roundedMs, expiresInMinutes };
}
