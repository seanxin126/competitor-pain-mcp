#!/usr/bin/env node
/**
 * competitor-pain-mcp — zero-dependency stdio MCP server.
 *
 * Wraps the Apify actor `seanxin/b2b-buying-intent-pain-radar` and exposes a
 * single tool, `scan_competitor_pain`, to MCP clients over JSON-RPC 2.0 on
 * stdin/stdout. No runtime dependencies; uses the built-in fetch (Node >= 18).
 *
 * Pro is a $10/mo Paddle subscription. Paddle does not validate license keys
 * for a local app, so this process checks an owner-signed Ed25519 license
 * locally. With no APIFY_TOKEN it returns labeled sample output.
 */

import { createInterface } from "node:readline";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { billingConfig } from "./billing.config.js";
import { verifyLicense } from "./license.js";

const SERVER_NAME = "competitor-pain-mcp";
const SERVER_VERSION = "1.1.0";
const APIFY_ACTOR = "seanxin/b2b-buying-intent-pain-radar";
const APIFY_ENDPOINT =
  "https://api.apify.com/v2/acts/seanxin~b2b-buying-intent-pain-radar/run-sync-get-dataset-items";
const APIFY_ACTOR_PAGE = "https://apify.com/seanxin/b2b-buying-intent-pain-radar";

// Defaults mirror the actor's input schema (.actor/input_schema.json).
const DEFAULT_INPUT = {
  competitors: ["Instantly", "Apollo.io", "Lemlist", "Smartlead"],
  nicheKeywords: ["cold email", "cold outreach", "deliverability"],
  sources: ["hackernews", "reddit_rss", "github_issues", "devto"],
  subreddits: ["coldemail", "sales", "SaaS"],
  daysBack: 30,
  minIntentScore: 3,
  maxResults: 50,
};

export const FREE_MAX_RESULTS = 5;
export const PRO_MAX_RESULTS = 500;
const PRO_KEY_ENV = "SIGNALRADAR_PRO_KEY";
const CHECKOUT_URL_ENV = "SIGNALRADAR_CHECKOUT_URL";

const SAMPLE_ITEMS = [
  {
    intentScore: 5,
    source: "reddit",
    title: "Example only: HubSpot pricing jumped and the team is evaluating alternatives",
    url: "https://example.com/signalradar/sample-hubspot",
    painCategory: "pricing",
    matchedKeywords: ["HubSpot", "pricing"],
    publishedAt: "2026-01-15",
    author: "sample-user",
    safeReplyAngle:
      "Example angle: acknowledge the price increase and offer a short comparison. Do not drop a pitch link.",
    snippet: "SAMPLE: this is not a live post. Set APIFY_TOKEN to scan real threads.",
  },
  {
    intentScore: 4,
    source: "hackernews",
    title: "Example only: looking for a Datadog alternative after the last invoice",
    url: "https://example.com/signalradar/sample-datadog",
    painCategory: "switching",
    matchedKeywords: ["Datadog", "alternative"],
    publishedAt: "2026-02-02",
    author: "sample-user",
    safeReplyAngle:
      "Example angle: ask which part of the bill hurt and share a concrete limit, without pitching.",
    snippet: "SAMPLE: this is not a live post. Set APIFY_TOKEN to scan real threads.",
  },
];

const TOOL = {
  name: "scan_competitor_pain",
  description:
    "Scan HackerNews, Reddit, GitHub Issues, and Dev.to for B2B buying/switching " +
    "intent signals about the competitors you are tracking. Returns qualified leads " +
    "with an intent score, pain category, a verbatim snippet, a source URL, and a " +
    "non-spam safe reply angle. Free plan returns at most 5 signals. Pro ($10/mo) " +
    "can request up to 500. With no APIFY_TOKEN the tool returns labeled sample data.",
  inputSchema: {
    type: "object",
    properties: {
      competitors: {
        type: "array",
        items: { type: "string" },
        description:
          "Competitor / brand names to monitor for complaints and switching intent.",
      },
      nicheKeywords: {
        type: "array",
        items: { type: "string" },
        description:
          "Category keywords to catch buyers asking for tool recommendations without naming a brand.",
      },
      sources: {
        type: "array",
        items: {
          type: "string",
          enum: ["hackernews", "reddit_rss", "github_issues", "devto"],
        },
        description: "Platforms to scan for buying intent signals.",
      },
      daysBack: {
        type: "integer",
        minimum: 1,
        maximum: 90,
        default: 30,
        description: "Only include discussions published within the last N days.",
      },
      subreddits: {
        type: "array",
        items: { type: "string" },
        description: "Optional list of subreddit names to monitor (e.g. ['SaaS', 'coldemail']).",
      },
      minIntentScore: {
        type: "integer",
        minimum: 1,
        maximum: 5,
        default: 3,
        description: "Filter out low-signal noise; 3+ indicates active pain or switching evaluation.",
      },
      maxResults: {
        type: "integer",
        minimum: 5,
        maximum: 500,
        default: 50,
        description:
          "Cap the number of returned signals. Free plan is capped at 5. A valid Pro license can request up to 500.",
      },
    },
    required: ["competitors"],
    additionalProperties: false,
  },
};

function clock(now) {
  if (typeof now === "function") return now();
  if (typeof now === "number") return now;
  return Date.now();
}

function checkoutUrlFrom(env, override) {
  if (typeof override === "string" && override.trim()) return override.trim();
  const fromEnv = (env[CHECKOUT_URL_ENV] || "").trim();
  if (fromEnv) return fromEnv;
  return billingConfig.checkoutUrl;
}

function clampMaxResults(requested, pro) {
  const ceiling = pro ? PRO_MAX_RESULTS : FREE_MAX_RESULTS;
  const min = 5;
  const val = Number(requested);
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(val, ceiling));
}

function formatUtcDate(expSeconds) {
  return new Date(expSeconds * 1000).toISOString().slice(0, 10);
}

function planNotice(license, checkoutUrl) {
  const price = billingConfig.priceLabel;
  if (license.pro) {
    return `\n---\nPro license active until ${formatUtcDate(license.exp)} (UTC).`;
  }
  const lines = [
    "\n---",
    `You are on the Free plan (max ${FREE_MAX_RESULTS} results per scan).`,
  ];
  if (license.reason === "invalid") {
    lines.push("The license key was not accepted, so this scan stayed on the Free plan.");
  } else if (license.reason === "expired") {
    lines.push("The license key has expired, so this scan is on the Free plan.");
  } else if (license.reason === "not_configured") {
    lines.push(
      "Pro license checking is not configured on this server yet, so this scan is on the Free plan."
    );
  }
  lines.push(`Upgrade to Pro (${price}): up to ${PRO_MAX_RESULTS} results per scan.`);
  lines.push(`Buy Pro (${price}): ${checkoutUrl}`);
  lines.push(
    `After you pay, the seller emails a license key. Set ${PRO_KEY_ENV} to that key.`
  );
  return lines.join("\n");
}

function demoBanner() {
  return (
    "SAMPLE DATA — no APIFY_TOKEN is set, so these leads are examples, not live posts.\n" +
    "Create a token at https://console.apify.com/account/integrations and set APIFY_TOKEN for a real scan.\n" +
    `Actor: ${APIFY_ACTOR_PAGE}`
  );
}

function toolText(text, isError = false) {
  return {
    content: [{ type: "text", text }],
    isError,
  };
}

function buildBody(args = {}, pro = false) {
  const requestedMax = args.maxResults ?? DEFAULT_INPUT.maxResults;
  return {
    competitors:
      Array.isArray(args.competitors) && args.competitors.length
        ? args.competitors
        : DEFAULT_INPUT.competitors,
    nicheKeywords: args.nicheKeywords ?? DEFAULT_INPUT.nicheKeywords,
    sources: args.sources ?? DEFAULT_INPUT.sources,
    subreddits: args.subreddits ?? DEFAULT_INPUT.subreddits,
    daysBack: args.daysBack ?? DEFAULT_INPUT.daysBack,
    minIntentScore: args.minIntentScore ?? DEFAULT_INPUT.minIntentScore,
    maxResults: clampMaxResults(requestedMax, pro),
  };
}

function formatResults(items) {
  if (!items.length) {
    return (
      "No qualified buying-intent signals matched the given filters.\n" +
      "Try widening `daysBack`, lowering `minIntentScore`, or adding niche keywords."
    );
  }
  const lines = [`Found ${items.length} qualified buying-intent signal(s).`];
  items.forEach((it, i) => {
    lines.push("");
    lines.push(
      `#${i + 1}  [intent=${it.intentScore ?? "?"}] (${it.source ?? "unknown"}) ${it.title ?? ""}`
    );
    lines.push(`    url:        ${it.url ?? ""}`);
    lines.push(`    pain:       ${it.painCategory ?? ""}`);
    lines.push(
      `    keywords:   ${(Array.isArray(it.matchedKeywords) ? it.matchedKeywords : []).join(", ")}`
    );
    lines.push(`    published:  ${it.publishedAt ?? ""}   author: ${it.author ?? ""}`);
    lines.push(`    safe reply: ${it.safeReplyAngle ?? ""}`);
    lines.push(`    snippet:    ${JSON.stringify(it.snippet ?? "")}`);
  });
  return lines.join("\n");
}

export async function scanCompetitorPain(args, deps = {}) {
  const env = deps.env ?? process.env;
  const fetchImpl = deps.fetchImpl ?? globalThis.fetch;
  const now = clock(deps.now);
  const publicKey = deps.publicKey ?? billingConfig.licensePublicKey;
  const checkoutUrl = checkoutUrlFrom(env, deps.checkoutUrl);
  const license = verifyLicense(env[PRO_KEY_ENV], { publicKey, now });
  const notice = planNotice(license, checkoutUrl);

  const token = (env.APIFY_TOKEN || "").trim();
  if (!token) {
    return toolText(`${demoBanner()}\n\n${formatResults(SAMPLE_ITEMS)}${notice}`, false);
  }

  const body = buildBody(args, license.pro);
  const url = `${APIFY_ENDPOINT}?token=${encodeURIComponent(token)}`;
  let res;
  try {
    res = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (err) {
    const msg = err && err.message ? err.message : String(err);
    return toolText(`Apify request failed (network): ${msg}`, true);
  }

  const rawText = await res.text();
  let parsed = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const detail =
      parsed && parsed.error && parsed.error.message
        ? parsed.error.message
        : rawText || "unknown error";
    return toolText(`Apify API error ${res.status}: ${detail}`, true);
  }

  const items = Array.isArray(parsed)
    ? parsed
    : parsed && Array.isArray(parsed.data)
      ? parsed.data
      : [];
  const capped = items.slice(0, body.maxResults);
  return toolText(`${formatResults(capped)}${notice}`, false);
}

async function dispatch(msg) {
  const isNotification = !("id" in msg);
  const id = msg.id;

  switch (msg.method) {
    case "initialize": {
      const requested = msg.params && msg.params.protocolVersion;
      const protocolVersion = requested ?? "2024-11-05";
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
          instructions:
            "Call scan_competitor_pain to find qualified B2B buying-intent signals. " +
            "Without APIFY_TOKEN the tool returns sample data. " +
            `Free plan caps results at ${FREE_MAX_RESULTS}. Pro (${billingConfig.priceLabel}) requires a signed license in ${PRO_KEY_ENV}.`,
        },
      };
    }
    case "tools/list": {
      return {
        jsonrpc: "2.0",
        id,
        result: { tools: [TOOL] },
      };
    }
    case "tools/call": {
      const name = msg.params && msg.params.name;
      const args = (msg.params && msg.params.arguments) || {};
      if (name === "scan_competitor_pain") {
        try {
          const result = await scanCompetitorPain(args);
          return { jsonrpc: "2.0", id, result };
        } catch (err) {
          const msgText = err && err.message ? err.message : String(err);
          return {
            jsonrpc: "2.0",
            id,
            result: toolText(`Unexpected error: ${msgText}`, true),
          };
        }
      }
      if (isNotification) return undefined;
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32602, message: `Unknown tool: ${name}` },
      };
    }
    default: {
      if (isNotification) return undefined;
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${msg.method}` },
      };
    }
  }
}

function send(obj) {
  if (obj === undefined) return;
  process.stdout.write(JSON.stringify(obj) + "\n");
}

async function main() {
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      process.stderr.write(
        `[competitor-pain-mcp] ignoring malformed line: ${trimmed.slice(0, 200)}\n`
      );
      continue;
    }
    const response = await dispatch(msg);
    send(response);
  }
}

function isMainModule() {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(path.resolve(entry)).href;
}

if (isMainModule()) {
  main().catch((err) => {
    process.stderr.write(
      `[competitor-pain-mcp] fatal: ${err && err.stack ? err.stack : err}\n`
    );
    process.exit(1);
  });
}
