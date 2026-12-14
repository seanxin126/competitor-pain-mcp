/**
 * Offline Pro licenses.
 *
 * Paddle Billing collects the payment, but it does not issue or validate
 * license keys. A webhook fulfiller would need a server. This module instead
 * checks an Ed25519 signature with Node's built-in crypto.
 *
 * The owner signs keys with a private key that never ships in this repo.
 * The matching public key is pasted into billing.config.js. A random string
 * does not verify. An expired signature does not unlock Pro.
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

export function issueLicense(privateKeyPem, options = {}) {
  const email = String(options.email || "").trim();
  if (!email.includes("@") || email.length > 200) {
    throw new Error("issueLicense requires a buyer email");
  }
  const days = options.days === undefined ? DEFAULT_LICENSE_DAYS : Number(options.days);
  if (!Number.isInteger(days) || days < 1 || days > 366) {
    throw new Error("license days must be an integer from 1 to 366");
  }
  const now = typeof options.now === "number" ? options.now : Date.now();
  const iat = Math.floor(now / 1000);
  const payload = {
    v: 1,
    product: PRODUCT_ID,
    plan: "pro",
    email,
    iat,
    exp: iat + days * 86400,
  };
  if (options.txn !== undefined && options.txn !== null && String(options.txn).trim() !== "") {
    const txn = String(options.txn).trim();
    if (txn.length > 80) throw new Error("transaction id is too long");
    payload.txn = txn;
  }
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const privateKey = crypto.createPrivateKey(privateKeyPem);
  const signature = crypto.sign(null, Buffer.from(payloadB64), privateKey);
  return `${KEY_PREFIX}.${payloadB64}.${Buffer.from(signature).toString("base64url")}`;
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

  let payload;
  try {
    const signature = Buffer.from(parts[2], "base64url");
    const signed = Buffer.from(parts[1]);
    const ok = crypto.verify(null, signed, publicKey, signature);
    if (!ok) return { pro: false, reason: "invalid" };
    payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return { pro: false, reason: "invalid" };
  }

  if (!payload || payload.v !== 1 || payload.product !== PRODUCT_ID || payload.plan !== "pro") {
    return { pro: false, reason: "invalid" };
  }
  if (typeof payload.email !== "string" || !payload.email.includes("@")) {
    return { pro: false, reason: "invalid" };
  }
  if (!Number.isFinite(payload.iat) || !Number.isFinite(payload.exp)) {
    return { pro: false, reason: "invalid" };
  }
  if (payload.iat * 1000 > now + MAX_FUTURE_IAT_MS) {
    return { pro: false, reason: "invalid" };
  }
  if (payload.exp * 1000 <= now) {
    return { pro: false, reason: "expired", exp: payload.exp };
  }
  return { pro: true, reason: "ok", email: payload.email, exp: payload.exp };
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
