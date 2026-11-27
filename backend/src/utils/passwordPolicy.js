const COMMON_BREACHED_PASSWORDS = new Set([
  "password123",
  "password1234",
  "password12345",
  "1234567890",
  "123456789012",
  "qwerty12345",
  "qwertyuiop",
  "admin12345",
  "admin123456",
  "letmein1234",
  "welcome1234",
  "farmfusion123",
  "iloveyou123",
]);

/**
 * Validate password against NIST SP 800-63B & Farm Fusion credential policy.
 * - General accounts: >= 10 chars (up to 64 chars passphrase).
 * - BUILDER_ADMIN: >= 12 chars with upper/lower/digit/symbol OR passphrase >= 15 chars (up to 64).
 */
export function validatePassword(password, { isBuilderAdmin = false } = {}) {
  if (typeof password !== "string" || password.length === 0) {
    return { valid: false, message: "Password is required" };
  }

  if (password.length > 64) {
    return { valid: false, message: "Password must not exceed 64 characters" };
  }

  const normalized = password.trim().toLowerCase();
  if (COMMON_BREACHED_PASSWORDS.has(normalized)) {
    return {
      valid: false,
      message: "Password is too common and blocked by security policy. Choose a stronger password or passphrase.",
    };
  }

  if (isBuilderAdmin) {
    const isLongPassphrase = password.length >= 15;
    const meetsComplex12 =
      password.length >= 12 &&
      /[A-Z]/.test(password) &&
      /[a-z]/.test(password) &&
      /[0-9]/.test(password) &&
      /[^A-Za-z0-9]/.test(password);

    if (!isLongPassphrase && !meetsComplex12) {
      return {
        valid: false,
        message:
          "BUILDER_ADMIN password must be at least 12 characters with upper, lower, number, and symbol — or a passphrase of at least 15 characters.",
      };
    }
    return { valid: true };
  }

  if (password.length < 10) {
    return {
      valid: false,
      message: "Password must be at least 10 characters long (passphrases up to 64 characters are supported).",
    };
  }

  return { valid: true };
}
