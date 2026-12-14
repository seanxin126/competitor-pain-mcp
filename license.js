/**
 * Offline Pro licenses for product "signalradar-pro".
 *
 * One Paddle purchase, one SIGNALRADAR_PRO_KEY, shared with
 * saas-pricing-changelog-mcp. New keys use that server's format:
 *   SRPRO1.<base64url(JSON)>.<base64url(ed25519 signature)>
 *   JSON keys in order exp, product, sub, v
 *   The signature covers those exact UTF-8 JSON bytes.
 *
 * This verifier also accepts an older key from this repo that signed the
 * base64url payload text and carried plan "pro" plus email. Those older
 * keys do not verify on the pricing server. Unsigned, forged, and expired
 * keys stay on the free plan.
 *
 * Paddle Billing does not issue or validate license keys. The owner signs
 * a key locally after payment. The private key never ships in this program.
 */

import crypto from "node:crypto";

export const PRODUCT_ID = "signalradar-pro";
export const KEY_PREFIX = "SRPRO1";
export const PLACEHOLDER_PUBLIC_KEY = "REPLACE_WITH_ED25519_PUBLIC_KEY";
export const DEFAULT_LICENSE_DAYS = 35;
const MAX_TOKEN_LENGTH = 4000;
const MAX_FUTURE_IAT_MS = 5 * 60 * 1000;

export function generateKeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  return {
    publicKey: publicKey.export({ format: "jwk" }).x,
    privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }),
  };
}

export function canonicalPayload({ v = 1, product = PRODUCT_ID, sub, exp }) {
  return JSON.stringify({ exp, product, sub, v });
}

export function issueLicense(privateKeyPem, options = {}) {
  const sub = String(options.sub ?? options.email ?? "").trim();
  if (!sub.includes("@") || sub.length > 200) {
    throw new Error("issueLicense requires a buyer email");
  }
  let exp;
  if (options.exp !== undefined) {
    exp = Number(options.exp);
    if (!Number.isInteger(exp)) throw new Error("exp must be an integer unix timestamp");
  } else {
    const days = options.days === undefined ? DEFAULT_LICENSE_DAYS : Number(options.days);
    if (!Number.isInteger(days) || days < 1 || days > 366) {
      throw new Error("license days must be an integer from 1 to 366");
    }
    const now = typeof options.now === "number" ? options.now : Date.now();
    exp = Math.floor(now / 1000) + days * 86400;
  }
  const payload = canonicalPayload({ sub, exp });
  const privateKey = crypto.createPrivateKey(privateKeyPem);
  const signature = crypto.sign(null, Buffer.from(payload), privateKey);
  return `${KEY_PREFIX}.${Buffer.from(payload).toString("base64url")}.${Buffer.from(signature).toString("base64url")}`;
}

export function verifyLicense(token, options = {}) {
  const key = typeof token === "string" ? token.trim() : "";
  if (!key) return { pro: false, reason: "missing" };
  if (key.length > MAX_TOKEN_LENGTH) return { pro: false, reason: "invalid" };

  let publicKey;
  try {
    publicKey = importPublicKey(options.publicKey);
  } catch {
    return { pro: false, reason: "not_configured" };
  }

  const now = typeof options.now === "number" ? options.now : Date.now();
  const parts = key.split(".");
  if (parts.length !== 3 || parts[0] !== KEY_PREFIX || !parts[1] || !parts[2]) {
    return { pro: false, reason: "invalid" };
  }

  let payloadBytes;
  let signature;
  try {
    payloadBytes = Buffer.from(parts[1], "base64url");
    signature = Buffer.from(parts[2], "base64url");
  } catch {
    return { pro: false, reason: "invalid" };
  }

  const sharedOk = signatureOk(payloadBytes, publicKey, signature);
  const legacyOk = !sharedOk && signatureOk(Buffer.from(parts[1]), publicKey, signature);
  if (!sharedOk && !legacyOk) return { pro: false, reason: "invalid" };

  let payload;
  try {
    payload = JSON.parse(payloadBytes.toString("utf8"));
  } catch {
    return { pro: false, reason: "invalid" };
  }

  if (!payload || payload.v !== 1 || payload.product !== PRODUCT_ID) {
    return { pro: false, reason: "invalid" };
  }
  if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) {
    return { pro: false, reason: "invalid" };
  }
  if (payload.exp * 1000 <= now) {
    return { pro: false, reason: "expired", exp: payload.exp };
  }

  if (sharedOk) {
    if (typeof payload.sub !== "string" || !payload.sub.trim()) {
      return { pro: false, reason: "invalid" };
    }
    return { pro: true, reason: "ok", email: payload.sub.trim(), exp: payload.exp };
  }

  if (payload.plan !== "pro") return { pro: false, reason: "invalid" };
  if (typeof payload.email !== "string" || !payload.email.includes("@")) {
    return { pro: false, reason: "invalid" };
  }
  if (typeof payload.iat !== "number" || !Number.isFinite(payload.iat)) {
    return { pro: false, reason: "invalid" };
  }
  if (payload.iat * 1000 > now + MAX_FUTURE_IAT_MS) {
    return { pro: false, reason: "invalid" };
  }
  return { pro: true, reason: "ok", email: payload.email, exp: payload.exp };
}

function signatureOk(message, publicKey, signature) {
  try {
    return crypto.verify(null, message, publicKey, signature);
  } catch {
    return false;
  }
}

function importPublicKey(value) {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw || raw === PLACEHOLDER_PUBLIC_KEY || raw.startsWith("REPLACE_WITH_")) {
    throw new Error("public key is not configured");
  }
  return crypto.createPublicKey({
    key: { kty: "OKP", crv: "Ed25519", x: raw },
    format: "jwk",
  });
}
