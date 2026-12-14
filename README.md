# competitor-pain-mcp

**Give Claude, Cursor, Windsurf, or Antigravity a live B2B Buying Intent Radar.**

Ask your AI assistant:
> *"Who is complaining about HubSpot or Datadog pricing this week, and what should I reply?"*

In seconds, this MCP server scans **Hacker News, Reddit, GitHub Issues, and Dev.to**, filters out noise and job spam, scores each thread **1–5 for buying intent**, and returns verbatim pain quotes, direct URLs, and a non-spam `safeReplyAngle`.

Powered by [SignalRadar on Apify Store](https://apify.com/seanxin/b2b-buying-intent-pain-radar) (`$0.015` per qualified signal — Apify's `$5` free tier covers ~330 clean leads). Live scans use your own Apify token. You can try the tool once with no token: it returns labeled sample leads so you can see the shape of the output.

## Try it before an Apify token

If `APIFY_TOKEN` is unset, `scan_competitor_pain` returns **sample data** and does not call Apify. The reply is marked `SAMPLE DATA`. Set a token when you want real threads.

## Free vs Pro

| Feature | Free | Pro |
|---|---|---|
| maxResults per scan | 5 | 500 |
| Sample scan with no Apify token | Yes | Yes |
| Price | $0 | $10/mo |

Free works with no license key. A missing, random, expired, or badly signed key stays on Free and the reply includes the checkout link. Pro is not unlocked by a non-empty string.

**Upgrade to Pro ($10/mo):**

1. Open [https://seanxin126.github.io/signalradar/#pro](https://seanxin126.github.io/signalradar/#pro).
2. Pay $10/mo. Paddle is the merchant of record and handles the card.
3. The seller emails one license key after the sale. That email is sent by hand. The same `SIGNALRADAR_PRO_KEY` unlocks this server and [saas-pricing-changelog-mcp](https://github.com/seanxin126/saas-pricing-changelog-mcp). Keys last 35 days; a new key is emailed when the subscription renews.
4. Set `SIGNALRADAR_PRO_KEY` to that key:

```json
{
  "mcpServers": {
    "competitor-pain-radar": {
      "command": "node",
      "args": ["/path/to/competitor-pain-mcp/index.js"],
      "env": {
        "APIFY_TOKEN": "apify_api_YOUR_TOKEN",
        "SIGNALRADAR_PRO_KEY": "SRPRO1...."
      }
    }
  }
}
```

`APIFY_TOKEN` is optional for the sample scan and required for live results. `SIGNALRADAR_PRO_KEY` is optional. Omit it for Free.

## Quick install

1. For live scans, create an Apify token at [console.apify.com](https://console.apify.com/account/integrations). Skip this step if you only want the sample output.
2. Add the server to your MCP config:

```json
{
  "mcpServers": {
    "competitor-pain-radar": {
      "command": "node",
      "args": ["/path/to/competitor-pain-mcp/index.js"],
      "env": {
        "APIFY_TOKEN": "apify_api_YOUR_TOKEN"
      }
    }
  }
}
```

## Available tool

`scan_competitor_pain` monitors `competitors` and `nicheKeywords` across Hacker News, Reddit, GitHub Issues, and Dev.to. Each lead has `intentScore` (1–5), `painCategory`, `url`, `snippet`, and `safeReplyAngle`.

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `APIFY_TOKEN` | No | Apify API token. Omit it for sample output. Set it for a live scan. |
| `SIGNALRADAR_PRO_KEY` | No | Signed Pro license. Omit it, or set a bad key, and the server stays on Free (max 5 results). |
| `SIGNALRADAR_CHECKOUT_URL` | No | Overrides the checkout link shown in the upgrade message. The seller sets this. Buyers do not. |

## Why keys are signed locally

Paddle Billing takes the payment and pays the seller. It does not generate or validate license keys (Paddle Classic did; that fulfillment path is deprecated). Checking a Paddle subscription from this server would require a Paddle API secret or a webhook handler, and a secret cannot be shipped inside an app people install.

The server verifies an Ed25519 signature with Node’s built-in `crypto`. The public key is in `billing.config.js`. The private key stays with the seller. No license call leaves the machine.

New keys use the shared format, which the pricing server also accepts:

| Field | Value |
|---|---|
| Token | `SRPRO1.<base64url payload>.<base64url signature>` |
| Signature | Ed25519 over the exact UTF-8 JSON bytes |
| JSON key order | `exp`, `product`, `sub`, `v` |
| `product` | `signalradar-pro` |
| `sub` | Buyer email |
| `exp` | Unix seconds |

This server still accepts an older key that signed the base64url text and stored `plan: "pro"` plus `email`. That older key does not verify on the pricing server. `scripts/issue-license.mjs` now prints the shared format.

Issuing is **manual**. There is no server that mints a key the moment Paddle is paid, and there is no instant revoke. A key works until its expiry. Canceling in Paddle stops the next key from being sent; it does not cut off a key that was already emailed. A copied key works on any machine until it expires.

## What the owner must set up

`billing.config.js` already has the public checkout URL and the Ed25519 public key. Do not generate a new keypair. A new pair will not match this public key. Do not commit a private key or a Paddle secret API key.

The customer-facing checkout URL is https://seanxin126.github.io/signalradar/#pro. `checkout/index.html` in this repo is not that page. It contains the public Paddle client-side token and price id so a local copy can open checkout. It is not hosted at the landing URL.

Paddle’s own docs, checked for this change:

- [Unsupported seller countries](https://www.paddle.com/help/start/intro-to-paddle/which-countries-are-supported-by-paddle) — mainland China is not on the list.
- [Account verification](https://www.paddle.com/help/start/account-verification/what-is-account-verification) — individuals and sole traders skip business verification and complete identity verification.
- [Payout currencies](https://www.paddle.com/help/manage/get-paid/can-i-be-paid-in-my-local-currency) — CNY is a payout currency. Choose Bank/Wire and CNY in transfer preferences.
- [When you get paid](https://www.paddle.com/help/manage/get-paid/when-and-how-do-i-get-paid) — monthly, minimum balance $100, sent by the 15th.
- [Paddle Billing has no license-key fulfillment](https://developer.paddle.com/migrate/paddle-classic/learn/feature-comparison/) — you issue keys yourself.
- [Default payment link](https://developer.paddle.com/build/transactions/default-payment-link) — checkout URLs are a page you host that loads Paddle.js.

### 1. Paddle account and payout

1. Create a **live** seller account at [paddle.com](https://www.paddle.com) as an individual. A sandbox account can test checkout and does not pay you.
2. Finish identity verification (government ID, and proof of address or a liveness check if Paddle asks). Individuals do not do the business-verification step.
3. In payout / transfer preferences, set the method to **Bank/Wire Transfer**, the currency to **CNY**, and the bank account to one in your legal name. Paddle pays monthly once the balance is at least **$100**. CNY is a documented payout currency. Paddle still has to accept the specific account during review. A wire that is not a local-currency payout can cost a **$15** SWIFT fee (see [payout fees](https://www.paddle.com/help/manage/get-paid/is-there-a-fee-taken-for-payouts)).

### 2. Checkout page

Buyers are sent to https://seanxin126.github.io/signalradar/#pro. That is the public checkout link in `billing.config.js`. Do not change the Paddle default payment link from this repository.

`checkout/index.html` already contains the public client-side token `live_5b12e94dfba4a69d6c66fd02ad7` and price id `pri_01m9tjm4enjy1318m6t366rv39`. Those are not secret API keys. The file is not the page at the landing URL. The legal name and contact email in that file are still placeholders.

The live landing page has to show the $10/mo offer and open Paddle Checkout for that price. Until that `#pro` section is on the hosted site, the link in the free-plan reply does not start a payment.

### 3. Keep the published public key

`licensePublicKey` in `billing.config.js` is `Y5nK9aRTawMDqfgxrfZ1N7HfrGHa_oPIpe2Brr48hL4`. Sign keys with the private key that matches it. Do not run `scripts/generate-license-keypair.mjs` unless you intend to replace that public key everywhere, including the pricing server.

`checkoutUrl` is `https://seanxin126.github.io/signalradar/#pro`. Buyers see that link on the free plan. `SIGNALRADAR_CHECKOUT_URL` overrides it for the process you ship. Buyers should not have to set it.

### 4. Deliver a key after each sale

This is manual.

1. Paddle emails you when a payment succeeds. In the dashboard, copy the buyer email and the transaction id (`txn_...`).
2. Sign a key for 35 days (a month plus a few days of overlap):

```bash
node scripts/issue-license.mjs \
  --key-file license-private.pem \
  --email buyer@example.com
```

The command prints one `SRPRO1.` line. The buyer email is the `sub` field. That line is the whole `SIGNALRADAR_PRO_KEY` for both servers.

3. Email that line to that buyer. Tell them to set `SIGNALRADAR_PRO_KEY`.
4. When the subscription renews, run the command again and email the new key. If the buyer cancels, refunds, or the charge fails, do not send another key. The key they already have keeps working until it expires.
5. Rotating the seller key means publishing a new public key in both MCP servers and reissuing keys. Do not do that for the key already in `billing.config.js`.

## Development

```bash
node test_license.mjs && node test_mcp.mjs
```

Node.js 18 or newer. No npm install is required.
