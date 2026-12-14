#!/usr/bin/env node
/**
 * Create an Ed25519 keypair. Do not run this if billing.config.js already
 * has the published public key: a new pair will not match keys buyers use.
 * The private key stays offline. The public key is not a secret.
 *
 *   node scripts/generate-license-keypair.mjs --private-out license-private.pem
 */

import { writeFile } from "node:fs/promises";
import { generateKeyPair } from "../license.js";

const args = parseArgs(process.argv.slice(2));
if (!args["private-out"]) {
  process.stderr.write(
    "Pass --private-out <file> so the private key is written to a file you keep offline.\n" +
      "Example: node scripts/generate-license-keypair.mjs --private-out license-private.pem\n"
  );
  process.exit(1);
}

const pair = generateKeyPair();
await writeFile(args["private-out"], pair.privateKeyPem, { mode: 0o600 });
process.stdout.write(`PUBLIC_KEY=${pair.publicKey}\n`);
process.stderr.write(
  "Paste the PUBLIC_KEY value into billing.config.js as licensePublicKey.\n" +
    `The private key was written to ${args["private-out"]}.\n` +
    "Do not commit that file, do not email it, and do not put it in the MCP server.\n"
);

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) {
      out[key] = true;
    } else {
      out[key] = value;
      i++;
    }
  }
  return out;
}
