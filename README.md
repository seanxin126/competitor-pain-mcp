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

1. Open the checkout page (the seller fills this in — until then the link is the placeholder `REPLACE_WITH_PADDLE_CHECKOUT_URL`).
2. Pay $10/mo. Paddle is the merchant of record and handles the card.
3. The seller emails a license key after the sale. That email is sent by hand. Keys last 35 days; a new key is emailed when the subscription renews.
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

Issuing is **manual**. There is no server that mints a key the moment Paddle is paid, and there is no instant revoke. A key works until its expiry. Canceling in Paddle stops the next key from being sent; it does not cut off a key that was already emailed. A copied key works on any machine until it expires.

## What the owner must set up

Nothing in this repo charges a card yet. `billing.config.js` and `checkout/index.html` ship with `REPLACE_WITH_*` placeholders. Do not invent a checkout URL. Replace the placeholders after the Paddle account exists. Do not commit `license-private.pem` or any Paddle secret API key.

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

Paddle does not give you a single hosted `https://buy.paddle.com/...` link to paste. You host a page, Paddle approves that domain, and the page opens Paddle Checkout.

1. Publish an HTTPS site that shows the product, the **$10/mo** price, your legal name, terms, a refund policy, and a privacy policy. `checkout/index.html` is that page as a template.
2. In the template, replace:
   - `REPLACE_WITH_SELLER_LEGAL_NAME`
   - `REPLACE_WITH_CONTACT_EMAIL`
   - `REPLACE_WITH_PADDLE_CLIENT_TOKEN` — a **client-side** token from Paddle → Developer tools → Authentication. It is public by design. Do not paste a secret API key.
   - `REPLACE_WITH_PADDLE_PRICE_ID` — the `pri_...` id from the price you create below.
3. Read the terms in the template and change anything that does not match what you will actually do. The template is not legal advice.
4. Submit the domain under **Paddle → My account → Settings → Website approval**.
5. Set **Paddle → Checkout → Checkout configuration → Default payment link** to that page’s URL. The page loads Paddle.js and does not auto-open checkout, so Paddle can still append `?_ptxn=` for payment-method updates.
6. Create the product: **Paddle → Catalog → Products → New product** (for example “SignalRadar Pro”). Add a price of **USD 10.00**, billing period **Monthly**. Copy the price id (`pri_...`) into the template. Do not turn on license-key fulfillment; Billing does not offer it.
7. Open the published page and confirm **Subscribe — $10/mo** opens Paddle Checkout.

### 3. Point this server at the page and the public key

1. Paste the published page URL into `billing.config.js`, replacing `REPLACE_WITH_PADDLE_CHECKOUT_URL`. That string is what Free-tier replies show as the buy link. You can instead set `SIGNALRADAR_CHECKOUT_URL` in the environment you distribute. Buyers should not have to set it.
2. On your own computer, generate a keypair:

```bash
node scripts/generate-license-keypair.mjs --private-out license-private.pem
```

3. Paste the printed `PUBLIC_KEY=` value into `billing.config.js` as `licensePublicKey`, replacing `REPLACE_WITH_ED25519_PUBLIC_KEY`.
4. Keep `license-private.pem` offline. It is gitignored. Never commit it, never email it, and never put it in the MCP config. Anyone with that file can mint Pro keys.
5. Ship the updated `billing.config.js` (checkout URL + public key) with the server. Until the public key is replaced, every key stays on Free.

### 4. Deliver a key after each sale

This is manual.

1. Paddle emails you when a payment succeeds. In the dashboard, copy the buyer email and the transaction id (`txn_...`).
2. Sign a key for 35 days (a month plus a few days of overlap):

```bash
node scripts/issue-license.mjs \
  --key-file license-private.pem \
  --email buyer@example.com \
  --txn txn_01h...
```

3. Email the single `SRPRO1....` line to that buyer. Tell them to set `SIGNALRADAR_PRO_KEY`.
4. When the subscription renews, run the command again and email the new key. If the buyer cancels, refunds, or the charge fails, do not send another key. The key they already have keeps working until it expires.
5. To rotate a leaked seller key, generate a new keypair, ship the new public key, and reissue keys to current buyers. Old signatures stop verifying as soon as the new public key is what customers run.

## Development

```bash
node test_license.mjs && node test_mcp.mjs
```

Node.js 18 or newer. No npm install is required.
