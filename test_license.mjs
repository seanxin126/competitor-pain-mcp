#!/usr/bin/env node
/**
 * Pro license rules:
 *   - empty / whitespace key → free, and no signature check is required
 *   - random non-empty key with a real public key → free (not Pro)
 *   - a key signed by the owner's Ed25519 private key → Pro, until it expires
 *   - placeholder public key → free, even if the token looks well formed
 *   - the scan tool enforces the free cap and the demo path with no Apify token
 *
 * Run: node test_license.mjs
 */

import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

import { billingConfig } from "./billing.config.js";
import {
  DEFAULT_LICENSE_DAYS,
  PLACEHOLDER_PUBLIC_KEY,
  PRODUCT_ID,
  generateKeyPair,
  issueLicense,
  verifyLicense,
} from "./license.js";
import { FREE_MAX_RESULTS, PRO_MAX_RESULTS, scanCompetitorPain } from "./index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const results = [];

async function check(name, fn) {
  try {
    await fn();
    results.push(`PASS  ${name}`);
  } catch (err) {
    results.push(`FAIL  ${name}: ${err && err.stack ? err.stack : err}`);
    process.exitCode = 1;
  }
}

const NOW = Date.parse("2026-06-01T00:00:00.000Z");
const pair = generateKeyPair();

function signed(overrides = {}) {
  return issueLicense(pair.privateKeyPem, {
    email: "buyer@example.com",
    txn: "txn_01example",
    days: 35,
    now: NOW,
    ...overrides,
  });
}

await check("empty key is free and does not require a public key", () => {
  for (const key of ["", "   ", null, undefined]) {
    const result = verifyLicense(key, { publicKey: pair.publicKey, now: NOW });
    assert.equal(result.pro, false);
    assert.equal(result.reason, "missing");
  }
});

await check("random non-empty key is free, not Pro", () => {
  for (const key of ["not-a-real-key", "SRPRO1.aaaa.bbbb", "x".repeat(80)]) {
    const result = verifyLicense(key, { publicKey: pair.publicKey, now: NOW });
    assert.equal(result.pro, false, `expected free for ${key}`);
    assert.equal(result.reason, "invalid");
  }
});

await check("signed key is Pro and a different keypair cannot forge one", () => {
  const token = signed();
  const ok = verifyLicense(token, { publicKey: pair.publicKey, now: NOW });
  assert.equal(ok.pro, true);
  assert.equal(ok.reason, "ok");
  assert.equal(ok.email, "buyer@example.com");
  assert.equal(ok.exp, Math.floor(NOW / 1000) + DEFAULT_LICENSE_DAYS * 86400);

  const other = generateKeyPair();
  const forged = issueLicense(other.privateKeyPem, {
    email: "buyer@example.com",
    days: 35,
    now: NOW,
  });
  const rejected = verifyLicense(forged, { publicKey: pair.publicKey, now: NOW });
  assert.equal(rejected.pro, false);
  assert.equal(rejected.reason, "invalid");
});

await check("tampered payload, wrong product, and expired key stay free", () => {
  const token = signed();
  const parts = token.split(".");
  const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  payload.product = "something-else";
  const tamperedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const tampered = `${parts[0]}.${tamperedPayload}.${parts[2]}`;
  assert.equal(verifyLicense(tampered, { publicKey: pair.publicKey, now: NOW }).pro, false);

  // The last base64url character of a 64-byte signature can change without
  // changing the decoded bytes. Flip a character in the middle of the signature.
  const sig = parts[2];
  const mid = Math.floor(sig.length / 2);
  const flippedChar = sig[mid] === "A" ? "B" : "A";
  const flipped = `${parts[0]}.${parts[1]}.${sig.slice(0, mid)}${flippedChar}${sig.slice(mid + 1)}`;
  assert.equal(verifyLicense(flipped, { publicKey: pair.publicKey, now: NOW }).reason, "invalid");

  const expired = signed({ days: 30, now: NOW - 40 * 86400 * 1000 });
  const expiredResult = verifyLicense(expired, { publicKey: pair.publicKey, now: NOW });
  assert.equal(expiredResult.pro, false);
  assert.equal(expiredResult.reason, "expired");
});

await check("published checkout URL and public key reject a random string", () => {
  assert.equal(billingConfig.checkoutUrl, "https://seanxin126.github.io/signalradar/#pro");
  assert.equal(billingConfig.licensePublicKey, "Y5nK9aRTawMDqfgxrfZ1N7HfrGHa_oPIpe2Brr48hL4");
  crypto.createPublicKey({
    key: { kty: "OKP", crv: "Ed25519", x: billingConfig.licensePublicKey },
    format: "jwk",
  });
  const random = verifyLicense("not-a-real-license", {
    publicKey: billingConfig.licensePublicKey,
    now: NOW,
  });
  assert.equal(random.pro, false);
  assert.equal(random.reason, "invalid");
  const foreign = verifyLicense(signed(), {
    publicKey: billingConfig.licensePublicKey,
    now: NOW,
  });
  assert.equal(foreign.pro, false);
});

await check("shared keys verify on both servers; the old format verifies only here", () => {
  const exp = Math.floor(NOW / 1000) + DEFAULT_LICENSE_DAYS * 86400;
  const issuedHere = signed();
  const parsed = JSON.parse(Buffer.from(issuedHere.split(".")[1], "base64url").toString("utf8"));
  assert.deepEqual(Object.keys(parsed), ["exp", "product", "sub", "v"]);
  assert.equal(parsed.sub, "buyer@example.com");
  assert.equal(parsed.product, PRODUCT_ID);

  const pem = crypto.createPublicKey(crypto.createPrivateKey(pair.privateKeyPem)).export({
    type: "spki",
    format: "pem",
  });
  const onPricingServer = verifyPricingServer(issuedHere, pem, NOW);
  assert.equal(onPricingServer.pro, true);
  assert.equal(onPricingServer.subject, "buyer@example.com");

  const raw = JSON.stringify({ exp, product: PRODUCT_ID, sub: "buyer@example.com", v: 1 });
  const sig = crypto.sign(null, Buffer.from(raw), crypto.createPrivateKey(pair.privateKeyPem));
  const issuedThere = `SRPRO1.${Buffer.from(raw).toString("base64url")}.${Buffer.from(sig).toString("base64url")}`;
  assert.equal(issuedThere, issuedHere);
  assert.equal(verifyLicense(issuedThere, { publicKey: pair.publicKey, now: NOW }).pro, true);
  assert.equal(verifyPricingServer(issuedThere, pem, NOW).pro, true);

  const legacy = issueLegacy(pair.privateKeyPem, {
    email: "buyer@example.com",
    iat: Math.floor(NOW / 1000),
    exp,
  });
  assert.equal(verifyLicense(legacy, { publicKey: pair.publicKey, now: NOW }).pro, true);
  assert.equal(verifyPricingServer(legacy, pem, NOW).pro, false);

  const expiredExp = Math.floor(NOW / 1000) - 10;
  const expiredRaw = JSON.stringify({
    exp: expiredExp,
    product: PRODUCT_ID,
    sub: "buyer@example.com",
    v: 1,
  });
  const expiredSig = crypto.sign(
    null,
    Buffer.from(expiredRaw),
    crypto.createPrivateKey(pair.privateKeyPem)
  );
  const expired = `SRPRO1.${Buffer.from(expiredRaw).toString("base64url")}.${Buffer.from(expiredSig).toString("base64url")}`;
  assert.equal(verifyLicense(expired, { publicKey: pair.publicKey, now: NOW }).reason, "expired");
  assert.equal(verifyPricingServer(expired, pem, NOW).reason, "expired");
});

await check("placeholder public key does not unlock Pro", () => {
  const token = signed();
  const result = verifyLicense(token, { publicKey: PLACEHOLDER_PUBLIC_KEY, now: NOW });
  assert.equal(result.pro, false);
  assert.equal(result.reason, "not_configured");
  assert.equal(PRODUCT_ID, "signalradar-pro");
});

function mockFetch(items) {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts, body: JSON.parse(opts.body) });
    return {
      ok: true,
      status: 200,
      async text() {
        return JSON.stringify(items);
      },
    };
  };
  return { fetchImpl, calls };
}

const LIVE_ITEMS = Array.from({ length: 8 }, (_, i) => ({
  intentScore: 4,
  source: "reddit",
  title: `Live signal ${i + 1}`,
  url: `https://example.com/live/${i + 1}`,
  painCategory: "pricing",
  matchedKeywords: ["HubSpot"],
  publishedAt: "2026-05-01",
  author: "user",
  safeReplyAngle: "Acknowledge the complaint.",
  snippet: `quote ${i + 1}`,
}));

await check("scan with empty key stays on free and caps results at 5", async () => {
  const { fetchImpl, calls } = mockFetch(LIVE_ITEMS);
  const result = await scanCompetitorPain(
    { competitors: ["HubSpot"], maxResults: 500 },
    {
      env: { APIFY_TOKEN: "apify_api_test" },
      fetchImpl,
      now: NOW,
      publicKey: pair.publicKey,
      checkoutUrl: "https://example.com/checkout",
    }
  );
  assert.equal(result.isError, false);
  const text = result.content[0].text;
  assert.match(text, /Free plan/);
  assert.match(text, /\$10\/mo/);
  assert.match(text, /https:\/\/example.com\/checkout/);
  assert.doesNotMatch(text, /Pro license active/);
  assert.match(text, /Found 5 qualified/);
  assert.equal(calls[0].body.maxResults, FREE_MAX_RESULTS);
  assert.equal(calls.length, 1);
});

await check("scan with a random key stays on free", async () => {
  const { fetchImpl, calls } = mockFetch(LIVE_ITEMS);
  const result = await scanCompetitorPain(
    { competitors: ["HubSpot"], maxResults: 500 },
    {
      env: { APIFY_TOKEN: "apify_api_test", SIGNALRADAR_PRO_KEY: "definitely-not-valid" },
      fetchImpl,
      now: NOW,
      publicKey: pair.publicKey,
      checkoutUrl: "https://example.com/checkout",
    }
  );
  const text = result.content[0].text;
  assert.match(text, /not accepted/);
  assert.match(text, /Free plan/);
  assert.match(text, /\$10\/mo/);
  assert.equal(calls[0].body.maxResults, FREE_MAX_RESULTS);
  assert.equal(result.isError, false);
});

await check("scan with a signed key is Pro and can request 500", async () => {
  const { fetchImpl, calls } = mockFetch(LIVE_ITEMS);
  const result = await scanCompetitorPain(
    { competitors: ["HubSpot"], maxResults: 500 },
    {
      env: { APIFY_TOKEN: "apify_api_test", SIGNALRADAR_PRO_KEY: signed() },
      fetchImpl,
      now: NOW,
      publicKey: pair.publicKey,
      checkoutUrl: "https://example.com/checkout",
    }
  );
  const text = result.content[0].text;
  assert.match(text, /Pro license active/);
  assert.doesNotMatch(text, /Free plan/);
  assert.match(text, /Found 8 qualified/);
  assert.equal(calls[0].body.maxResults, PRO_MAX_RESULTS);
});

await check("missing Apify token returns sample output and does not call the network", async () => {
  let called = false;
  const result = await scanCompetitorPain(
    { competitors: ["HubSpot"] },
    {
      env: {},
      fetchImpl: async () => {
        called = true;
        throw new Error("network should not be called");
      },
      now: NOW,
      publicKey: pair.publicKey,
      checkoutUrl: "https://example.com/checkout",
    }
  );
  assert.equal(called, false);
  assert.equal(result.isError, false);
  const text = result.content[0].text;
  assert.match(text, /SAMPLE DATA/);
  assert.match(text, /APIFY_TOKEN/);
  assert.match(text, /Free plan/);
  assert.match(text, /\$10\/mo/);
});

await check("owner scripts generate a keypair and issue a key that verifies", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "sr-license-"));
  try {
    const privatePath = path.join(dir, "license-private.pem");
    const generated = await runNode(
      path.join(__dirname, "scripts", "generate-license-keypair.mjs"),
      ["--private-out", privatePath]
    );
    assert.equal(generated.code, 0, generated.stderr);
    const publicKey = generated.stdout
      .split("\n")
      .find((line) => line.startsWith("PUBLIC_KEY="))
      ?.slice("PUBLIC_KEY=".length)
      .trim();
    assert.ok(publicKey, "generate script did not print PUBLIC_KEY=");
    const pem = await readFile(privatePath, "utf8");
    assert.match(pem, /BEGIN PRIVATE KEY/);

    const issued = await runNode(path.join(__dirname, "scripts", "issue-license.mjs"), [
      "--key-file",
      privatePath,
      "--email",
      "buyer@example.com",
      "--txn",
      "txn_01fromscript",
      "--days",
      "35",
      "--now",
      String(NOW),
    ]);
    assert.equal(issued.code, 0, issued.stderr);
    const token = issued.stdout.trim();
    assert.match(token, /^SRPRO1\./);
    const verified = verifyLicense(token, { publicKey, now: NOW });
    assert.equal(verified.pro, true);
    assert.equal(verified.email, "buyer@example.com");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

function issueLegacy(privateKeyPem, { email, iat, exp }) {
  const payload = JSON.stringify({
    v: 1,
    product: "signalradar-pro",
    plan: "pro",
    email,
    iat,
    exp,
  });
  const payloadB64 = Buffer.from(payload).toString("base64url");
  const signature = crypto.sign(
    null,
    Buffer.from(payloadB64),
    crypto.createPrivateKey(privateKeyPem)
  );
  return `SRPRO1.${payloadB64}.${Buffer.from(signature).toString("base64url")}`;
}

// Same checks as verifyProLicense in seanxin126/saas-pricing-changelog-mcp
// license.js on branch cursor/paddle-signed-licenses-e5f8.
function verifyPricingServer(token, publicKeyPem, now) {
  const presented = String(token || "").trim();
  if (!presented) return { pro: false, reason: "missing_key" };
  const parts = presented.split(".");
  if (parts.length !== 3 || parts[0] !== "SRPRO1" || !parts[1] || !parts[2]) {
    return { pro: false, reason: "invalid_key" };
  }
  let payloadBytes;
  let signature;
  try {
    payloadBytes = Buffer.from(parts[1], "base64url");
    signature = Buffer.from(parts[2], "base64url");
  } catch {
    return { pro: false, reason: "invalid_key" };
  }
  let ok = false;
  try {
    ok = crypto.verify(null, payloadBytes, crypto.createPublicKey(publicKeyPem), signature);
  } catch {
    return { pro: false, reason: "seller_not_configured" };
  }
  if (!ok) return { pro: false, reason: "invalid_key" };
  let payload;
  try {
    payload = JSON.parse(payloadBytes.toString("utf8"));
  } catch {
    return { pro: false, reason: "invalid_key" };
  }
  if (!payload || payload.v !== 1 || payload.product !== "signalradar-pro") {
    return { pro: false, reason: "invalid_key" };
  }
  if (typeof payload.sub !== "string" || !payload.sub.trim()) {
    return { pro: false, reason: "invalid_key" };
  }
  if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) {
    return { pro: false, reason: "invalid_key" };
  }
  if (payload.exp * 1000 <= now) return { pro: false, reason: "expired" };
  return { pro: true, reason: "valid", subject: payload.sub.trim(), exp: payload.exp };
}

function runNode(script, args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script, ...args], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

console.log(results.join("\n"));
console.log(process.exitCode ? "\nRESULT: FAILED" : "\nRESULT: PASSED");
