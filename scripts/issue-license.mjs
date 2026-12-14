#!/usr/bin/env node
/**
 * Sign one Pro license after a Paddle sale. Email the printed line to the buyer.
 * Issuing is manual: this script does not talk to Paddle.
 *
 *   node scripts/issue-license.mjs \
 *     --key-file license-private.pem \
 *     --email buyer@example.com \
 *     --txn txn_01h... \
 *     --days 35
 */

import { readFile } from "node:fs/promises";
import { issueLicense } from "../license.js";

const args = parseArgs(process.argv.slice(2));
const pem = args["key-file"]
  ? await readFile(args["key-file"], "utf8")
  : process.env.SIGNALRADAR_LICENSE_PRIVATE_KEY;
if (!pem) {
  process.stderr.write("Pass --key-file <private key pem> (the file from generate-license-keypair).\n");
  process.exit(1);
}
if (!args.email) {
  process.stderr.write("Pass --email <buyer email from the Paddle sale>.\n");
  process.exit(1);
}

const now = args.now === undefined ? undefined : Number(args.now);
if (args.now !== undefined && !Number.isFinite(now)) {
  process.stderr.write("--now must be a unix time in milliseconds.\n");
  process.exit(1);
}

try {
  const token = issueLicense(pem, {
    email: args.email,
    txn: args.txn,
    days: args.days === undefined ? undefined : Number(args.days),
    now,
  });
  process.stdout.write(token + "\n");
} catch (err) {
  process.stderr.write(`${err && err.message ? err.message : err}\n`);
  process.exit(1);
}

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
